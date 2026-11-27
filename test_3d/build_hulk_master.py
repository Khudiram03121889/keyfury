import bpy
import math
import os
import json
import struct
from mathutils import Vector, Matrix, Quaternion, Euler

RAW_GLB = r"D:\Keyboard stickman warrior\scratch\hulk_raw_backup.glb"
OUT_BLEND = r"D:\Keyboard stickman warrior\test_3d\Hulk_Rigged.blend"
OUT_GLB = r"D:\Keyboard stickman warrior\apps\web\public\assets\3d\characters\hulk.glb"
RENDER_DIR = r"D:\Keyboard stickman warrior\scratch\hulk_blender_renders"
DONE_MARKER = r"D:\Keyboard stickman warrior\test_3d\build_hulk_master.py.done"
LOG_PATH = r"D:\Keyboard stickman warrior\scratch\hulk_master_build.log"

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

if os.path.exists(LOG_PATH):
    os.remove(LOG_PATH)

def log(msg):
    s = str(msg)
    print(s)
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(s + "\n")

def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_GLB)
    bpy.context.view_layer.update()

    ico = bpy.data.objects.get("Icosphere")
    if ico:
        bpy.data.objects.remove(ico, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    hulk_mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    hulk_mesh.name = "Hulk_Body"

    mw = hulk_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in hulk_mesh.data.vertices)
    if abs(min_z) > 1e-4:
        arm.location.z -= min_z
        bpy.context.view_layer.update()

    clean_head_and_jaw_weights(hulk_mesh)
    log(f"Loaded Hulk: Armature loc={tuple(arm.location)}, Mesh verts={len(hulk_mesh.data.vertices)}, bones={len(arm.data.bones)}")
    return arm, hulk_mesh


def clean_head_and_jaw_weights(hulk_mesh):
    """
    Eliminate Mixamo's Spine2/Shoulder/Neck weight bleed across Hulk's chin, lips, cheeks, and nose
    so his entire face and jawline move rigidly with mixamorig:Head without waving or distorting.
    """
    mw = hulk_mesh.matrix_world
    vg_head = hulk_mesh.vertex_groups.get("mixamorig:Head")
    vg_neck = hulk_mesh.vertex_groups.get("mixamorig:Neck")
    if not vg_head or not vg_neck:
        return

    all_vgs = list(hulk_mesh.vertex_groups)
    y_center = 0.0344
    rigid_count = 0
    collar_count = 0

    for v in hulk_mesh.data.vertices:
        wco = mw @ v.co
        dy = abs(wco.y - y_center)
        max_dy = 0.084 if wco.z >= 0.885 else 0.056
        if dy > max_dy or wco.x < -0.065 or wco.z < 0.822:
            continue

        # Anatomical 3D jaw/skull floor:
        # - Front chin tip (x >= 0.070): z >= 0.844 (entire chin, lips, nose, brow = 100% rigid Head!)
        # - Sub-chin throat hollow (x < 0.070, dy < 0.038): lifts z_jaw up ~2.4cm so soft throat flexes on Neck
        #   instead of welding a hanging block below the chin!
        t_x = max(0.0, min(1.0, (0.070 - wco.x) / 0.090))
        z_jaw = 0.844 + 0.051 * t_x
        if wco.x < 0.070 and dy < 0.038:
            throat_lift = (1.0 - dy / 0.038) * max(0.0, min(1.0, (0.070 - wco.x) / 0.020))
            z_jaw = max(z_jaw, 0.844 + 0.024 * throat_lift + 0.027 * t_x)

        if wco.z >= z_jaw:
            for vg in all_vgs:
                vg.remove([v.index])
            vg_head.add([v.index], 1.0, 'REPLACE')
            rigid_count += 1
        elif wco.z >= z_jaw - 0.022 and dy <= 0.052 and wco.x >= 0.008:
            # C0-continuous blend into original Neck/Spine2 weights (prevents collarbone spikes on forward shrug!)
            alpha = ((wco.z - (z_jaw - 0.022)) / 0.022) * 0.72
            orig = {}
            for g in v.groups:
                if g.weight > 1e-4:
                    orig[g.group] = g.weight
            head_idx = vg_head.index
            for vg in all_vgs:
                vg.remove([v.index])
            for g_idx, w in orig.items():
                if g_idx != head_idx:
                    hulk_mesh.vertex_groups[g_idx].add([v.index], w * (1.0 - alpha), 'REPLACE')
            head_w = alpha + orig.get(head_idx, 0.0) * (1.0 - alpha)
            vg_head.add([v.index], head_w, 'REPLACE')
            collar_count += 1

    log(f"Cleaned Hulk face/jaw weights: rigid_head={rigid_count}, smooth_neck_collar={collar_count}")

# ==============================================================================
# WORLD-SPACE POSE & ANALYTICAL 2-BONE IK HELPERS
# ==============================================================================
def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))

def to_arm_pos(arm, pos_w):
    return arm.matrix_world.inverted() @ Vector(pos_w)

def set_hips(arm, pos_offset_w=(0, 0, 0), euler_deg=(0, 0, 0)):
    pb = arm.pose.bones["mixamorig:Hips"]
    pb.rotation_mode = 'QUATERNION'
    R_rest = arm.data.bones["mixamorig:Hips"].matrix_local.to_quaternion().normalized()
    q_world = Euler(tuple(math.radians(a) for a in euler_deg), 'YXZ').to_quaternion()
    pb.rotation_quaternion = R_rest.inverted() @ q_world @ R_rest
    R3 = arm.data.bones["mixamorig:Hips"].matrix_local.to_3x3().normalized()
    pb.location = R3.inverted() @ Vector(pos_offset_w)
    bpy.context.view_layer.update()

def set_bone_world_abs(arm, bname, abs_euler_deg):
    pb = arm.pose.bones[bname]
    b = arm.data.bones[bname]
    pb.rotation_mode = 'QUATERNION'
    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    R_rest = b.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    q_abs = Euler(tuple(math.radians(a) for a in abs_euler_deg), 'YXZ').to_quaternion()
    R_des = q_abs.to_matrix() @ R_rest
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    bpy.context.view_layer.update()

def set_bone_aim_world(arm, bname, target_dir_w, twist_deg=0.0, ref_axis_w=None, ref_local_axis='Z'):
    pb = arm.pose.bones[bname]
    b = arm.data.bones[bname]
    pb.rotation_mode = 'QUATERNION'

    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ b.matrix_local.to_3x3().normalized()
    R_zero = (P_curr @ L_rest).normalized()

    y_des = Vector(target_dir_w).normalized()
    if ref_axis_w is not None:
        ref = Vector(ref_axis_w)
        if ref_local_axis == 'Z':
            x_des = y_des.cross(ref).normalized()
            if x_des.length < 1e-4:
                x_des = y_des.cross(Vector((1, 0, 0))).normalized()
            z_des = x_des.cross(y_des).normalized()
        else:
            z_des = ref.cross(y_des).normalized()
            if z_des.length < 1e-4:
                z_des = Vector((0, 0, 1)).cross(y_des).normalized()
            x_des = y_des.cross(z_des).normalized()
        R_des = Matrix((x_des, y_des, z_des)).transposed()
    else:
        y_cur = R_zero.col[1].normalized()
        q_align = y_cur.rotation_difference(y_des)
        R_des = q_align.to_matrix() @ R_zero

    if abs(twist_deg) > 1e-4:
        q_twist = Quaternion(y_des, math.radians(twist_deg))
        R_des = q_twist.to_matrix() @ R_des

    pb.rotation_quaternion = (R_zero.inverted() @ R_des).to_quaternion().normalized()
    bpy.context.view_layer.update()

def solve_two_bone_ik(arm, upper_name, lower_name, end_name, target_pos_w, pole_dir_w, lock_twist_local_axis=None, lock_sign=1.0, max_ext_ratio=0.985):
    bpy.context.view_layer.update()
    pb_u = arm.pose.bones[upper_name]
    root_pos = pb_u.head.copy()
    target_pos_arm = to_arm_pos(arm, target_pos_w)

    L1 = (arm.data.bones[upper_name].tail_local - arm.data.bones[upper_name].head_local).length
    L2 = (arm.data.bones[lower_name].tail_local - arm.data.bones[lower_name].head_local).length

    to_target = target_pos_arm - root_pos
    dist = to_target.length
    max_reach = (L1 + L2) * max_ext_ratio
    min_reach = abs(L1 - L2) + 0.030
    if dist > max_reach:
        to_target = to_target.normalized() * max_reach
        dist = max_reach
    elif dist < min_reach:
        to_target = to_target.normalized() * min_reach
        dist = min_reach

    fwd = to_target.normalized()
    pole = Vector(pole_dir_w).normalized()
    bend_dir = pole - fwd * pole.dot(fwd)
    if bend_dir.length < 1e-4:
        bend_dir = Vector((0, 1, 0)).cross(fwd)
    bend_dir.normalize()

    cos_a = max(-1.0, min(1.0, (L1*L1 + dist*dist - L2*L2) / (2.0 * L1 * dist)))
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
    mid_pos = root_pos + (fwd * cos_a + bend_dir * sin_a) * L1

    u_dir = (mid_pos - root_pos).normalized()
    l_dir = ((root_pos + to_target) - mid_pos).normalized()

    if lock_twist_local_axis is not None:
        ref = bend_dir * lock_sign
        set_bone_aim_world(arm, upper_name, u_dir, ref_axis_w=ref, ref_local_axis=lock_twist_local_axis)
        set_bone_aim_world(arm, lower_name, l_dir, ref_axis_w=ref, ref_local_axis=lock_twist_local_axis)
    else:
        # Swing-only aim preserves natural rest anatomical roll with zero twisting!
        set_bone_aim_world(arm, upper_name, u_dir)
        set_bone_aim_world(arm, lower_name, l_dir)
    bpy.context.view_layer.update()

def orient_hand_palm(arm, side, palm_target_dir_w, max_forearm_roll_deg=42.0, max_wrist_roll_deg=25.0):
    """
    Smoothly turns the hand's anatomical palm toward `palm_target_dir_w` while strictly clamping
    ForeArm axial roll (<= 42 deg) so the single-bone Mixamo forearm skin NEVER twists or pinches!
    """
    bpy.context.view_layer.update()
    pb_f = arm.pose.bones[f"mixamorig:{side}ForeArm"]
    pb_h = arm.pose.bones[f"mixamorig:{side}Hand"]
    pb_h.rotation_mode = 'QUATERNION'
    pb_h.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    b_hand = arm.pose.bones[f"mixamorig:{side}Hand"]
    b_mid1 = arm.pose.bones[f"mixamorig:{side}HandMiddle1"]
    b_idx1 = arm.pose.bones[f"mixamorig:{side}HandIndex1"]
    b_pnk1 = arm.pose.bones[f"mixamorig:{side}HandPinky1"]

    distal = (b_mid1.head - b_hand.head).normalized()
    across = (b_pnk1.head - b_idx1.head).normalized()
    palm_cur = (across.cross(distal) if side == "Left" else distal.cross(across)).normalized()

    lf_dir = (pb_f.tail - pb_f.head).normalized()
    t_dir = Vector(palm_target_dir_w).normalized()
    c_perp = palm_cur - lf_dir * palm_cur.dot(lf_dir)
    t_perp = t_dir - lf_dir * t_dir.dot(lf_dir)
    if c_perp.length > 1e-4 and t_perp.length > 1e-4:
        c_perp.normalize()
        t_perp.normalize()
        dot_v = max(-1.0, min(1.0, c_perp.dot(t_perp)))
        ang = math.acos(dot_v)
        sign = 1.0 if c_perp.cross(t_perp).dot(lf_dir) >= 0 else -1.0
        signed_deg = math.degrees(ang) * sign

        fa_deg = max(-max_forearm_roll_deg, min(max_forearm_roll_deg, signed_deg * 0.65))
        wr_deg = max(-max_wrist_roll_deg, min(max_wrist_roll_deg, signed_deg - fa_deg))

        if abs(fa_deg) > 1e-2:
            q_roll = Quaternion(lf_dir, math.radians(fa_deg))
            R_cur = pb_f.matrix.to_3x3().normalized()
            R_new = q_roll.to_matrix() @ R_cur
            P_curr = pb_f.parent.matrix.to_3x3().normalized()
            P_rest = pb_f.bone.parent.matrix_local.to_3x3().normalized()
            L_rest = P_rest.inverted() @ pb_f.bone.matrix_local.to_3x3().normalized()
            R_zero = (P_curr @ L_rest).normalized()
            pb_f.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
            bpy.context.view_layer.update()

        if abs(wr_deg) > 1e-2:
            q_wr = Quaternion(lf_dir, math.radians(wr_deg))
            R_cur_h = pb_h.matrix.to_3x3().normalized()
            R_new_h = q_wr.to_matrix() @ R_cur_h
            P_curr_h = pb_h.parent.matrix.to_3x3().normalized()
            P_rest_h = pb_h.bone.parent.matrix_local.to_3x3().normalized()
            L_rest_h = P_rest_h.inverted() @ pb_h.bone.matrix_local.to_3x3().normalized()
            R_zero_h = (P_curr_h @ L_rest_h).normalized()
            pb_h.rotation_quaternion = (R_zero_h.inverted() @ R_new_h).to_quaternion().normalized()
            bpy.context.view_layer.update()

def curl_hand(arm, side, mode="fist"):
    bpy.context.view_layer.update()
    b_hand = arm.pose.bones[f"mixamorig:{side}Hand"]
    b_mid1 = arm.pose.bones[f"mixamorig:{side}HandMiddle1"]
    b_idx1 = arm.pose.bones[f"mixamorig:{side}HandIndex1"]
    b_pnk1 = arm.pose.bones[f"mixamorig:{side}HandPinky1"]

    distal = (b_mid1.head - b_hand.head).normalized()
    across = (b_pnk1.head - b_idx1.head).normalized()
    palm_in = (across.cross(distal) if side == "Left" else distal.cross(across)).normalized()

    if mode == "fist":
        angles = (72.0, 158.0, 222.0)
        thumb_angles = (38.0, 82.0, 114.0)
    elif mode == "open":
        angles = (10.0, 16.0, 12.0)
        thumb_angles = (-6.0, 4.0, 4.0)
    else:
        angles = (48.0, 102.0, 140.0)
        thumb_angles = (22.0, 44.0, 62.0)

    for fname in ("Index", "Middle", "Ring", "Pinky"):
        for j, deg in enumerate(angles, start=1):
            bname = f"mixamorig:{side}Hand{fname}{j}"
            rad = math.radians(deg)
            target_dir = (distal * math.cos(rad) + palm_in * math.sin(rad)).normalized()
            set_bone_aim_world(arm, bname, target_dir)

    for j, deg in enumerate(thumb_angles, start=1):
        bname = f"mixamorig:{side}HandThumb{j}"
        rad = math.radians(deg)
        base_t = (distal * 0.72 - across * 0.65 + palm_in * 0.22).normalized()
        curl_t = (across * 0.75 + palm_in * 0.65).normalized()
        target_dir = (base_t * math.cos(rad) + curl_t * math.sin(rad)).normalized()
        set_bone_aim_world(arm, bname, target_dir)

def rot_local(arm, bname, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb = arm.pose.bones.get(bname)
    if not pb:
        return
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ').to_quaternion()

def get_rest_ankle_z_world(arm):
    amw = arm.matrix_world
    zl = (amw @ arm.data.bones["mixamorig:LeftFoot"].head_local).z
    zr = (amw @ arm.data.bones["mixamorig:RightFoot"].head_local).z
    return zl, zr

def set_foot_flat(arm, foot_name, toe_name, forward_dir_w, pitch_deg=0.0):
    bpy.context.view_layer.update()
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    R_rest = b.matrix_local.to_3x3().normalized()
    toe_dir_rest = b_toe.tail_local - b_toe.head_local
    rest_fwd = Vector((toe_dir_rest.x, toe_dir_rest.y, 0.0))
    if rest_fwd.length < 1e-4:
        rest_fwd = Vector((R_rest.col[1].x, R_rest.col[1].y, 0.0))
    rest_fwd.normalize()

    des_fwd = Vector((forward_dir_w[0], forward_dir_w[1], 0.0)).normalized()
    yaw = math.atan2(des_fwd.y, des_fwd.x) - math.atan2(rest_fwd.y, rest_fwd.x)
    q_yaw = Quaternion(Vector((0.0, 0.0, 1.0)), yaw)
    R_des = q_yaw.to_matrix() @ R_rest

    if abs(pitch_deg) > 1e-3:
        side_axis = Vector((0.0, 0.0, 1.0)).cross(des_fwd).normalized()
        R_des = Quaternion(side_axis, math.radians(pitch_deg)).to_matrix() @ R_des

    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    rot_local(arm, toe_name, rx_deg=0, ry_deg=0, rz_deg=0)
    bpy.context.view_layer.update()

def auto_ground_hips(arm, hulk_mesh, extra_z=0.0):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = hulk_mesh.evaluated_get(depsgraph)
    mw = eval_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in eval_mesh.data.vertices)
    dz = extra_z - min_z
    pb = arm.pose.bones["mixamorig:Hips"]
    R_hips = arm.data.bones["mixamorig:Hips"].matrix_local.to_3x3().normalized()
    pb.location = pb.location + (R_hips.inverted() @ Vector((0.0, 0.0, dz)))
    bpy.context.view_layer.update()

def enforce_quat_continuity(arm, prev_quats):
    for pb in arm.pose.bones:
        q = pb.rotation_quaternion.normalized()
        prev = prev_quats.get(pb.name)
        if prev is not None and q.dot(prev) < 0.0:
            q = -q
        pb.rotation_quaternion = q
        prev_quats[pb.name] = q.copy()

def get_joint_angle_deg(arm, upper_name, lower_name):
    bpy.context.view_layer.update()
    u = arm.pose.bones[upper_name]
    l = arm.pose.bones[lower_name]
    v1 = (u.head - l.head).normalized()
    v2 = (l.tail - l.head).normalized()
    return math.degrees(math.acos(max(-1.0, min(1.0, v1.dot(v2)))))

# ==============================================================================
# NAMED POSE BUILDERS (WORLD-SPACE COORDINATES, +X FORWARD, +Y LEFT, +Z UP)
# ==============================================================================
def pose_fighting_stance(arm, hulk_mesh, breath=0.0):
    """
    Hulk Fighting Stance (referencing hulk.jpg):
    - Wide grounded powerhouse stance, bare feet planted flat on floor angled outward.
    - Coiled brawler torso, massive traps/pecs forward, chin tucked glaring straight +X.
    - Arms flared wide clear of pecs and thighs (swing-only IK = zero forearm/shoulder twist!),
      both giant hands clenched in tight anatomical fists ready to brawl.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    set_hips(arm, pos_offset_w=(0.0, 0.0, -0.020 + breath * 0.005), euler_deg=(0.0, 3.0, -5.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 4.5, -7.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + breath * 1.0, -9.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + breath * 1.4, -12.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -5.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 0.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.10, 0.220, az_l), pole_dir_w=(1.0, 0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.24, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.09, -0.215, az_r), pole_dir_w=(0.9, -0.34, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.34, 0.0))

    # Left Arm: proud flared brawler guard matching hulk.jpg A-frame silhouette (zero chest hunch)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.17, 0.285, 0.485 + breath * 0.007), pole_dir_w=(-0.35, 0.95, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.30, -0.95, 0.0)), max_forearm_roll_deg=26.0)
    curl_hand(arm, "Left", "fist")

    # Right Arm: coiled power fist held wide beside right hip matching hulk.jpg
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=(0.12, -0.285, 0.475 + breath * 0.006), pole_dir_w=(-0.35, -0.95, -0.45))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.96, 0.0)), max_forearm_roll_deg=26.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_boulder_cross(arm, hulk_mesh, f, load=0.0):
    """
    Short Shot A: Boulder Cross
    Heavy straight right punch that rocks the camera.
    Right arm extends strongly (~145-155 deg elbow) straight forward (+X);
    Left arm pulls back cleanly into a natural guard (~75-85 deg elbow) clear of chest.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    lunge_x = 0.20 * f - 0.03 * load
    hips_z = -0.024 - 0.024 * f - 0.008 * load
    hips_pitch = 5.0 + 10.0 * f - 2.0 * load
    hips_yaw = -6.0 + 20.0 * f - 8.0 * load

    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 7.0 * f - 2.0 * load, -8.0 + 22.0 * f - 10.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 8.0 * f - 2.0 * load, -11.0 + 28.0 * f - 12.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 9.0 * f - 3.0 * load, -14.0 + 34.0 * f - 14.0 * load))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 5.0 + 4.0 * f, -5.0 + 16.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0 + 3.0 * f, 8.0 * f))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.10 + 0.16 * f - 0.01 * load, 0.220, az_l), pole_dir_w=(1.0, 0.24, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.20, 0.0))

    r_pole = Vector((0.9, -0.34, 0.1)).lerp(Vector((1.0, 0.02, 0.1)), f)
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.09 + 0.07 * f, -0.215, az_r), pole_dir_w=r_pole, lock_twist_local_axis='X')
    r_fwd = Vector((0.92, -0.34, 0.0)).lerp(Vector((1.0, 0.05, 0.0)), f)
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", r_fwd, pitch_deg=0.0)

    # Right Arm: crisp straight heavy boulder cross (~162 deg elbow) with smooth deltoid roll (zero shoulder pinch)
    rot_local(arm, "mixamorig:RightShoulder", ry_deg=6.0 * f, rz_deg=-14.0 * f)
    stance_rh = Vector((0.12, -0.285, 0.475))
    load_rh = Vector((0.03, -0.285, 0.54))
    peak_rh = Vector((0.67, -0.040, 0.70))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    pole_r = Vector((-0.35, -0.95, -0.45)).lerp(Vector((0.10, -1.0, -0.15)), f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r, max_ext_ratio=0.992)
    orient_hand_palm(arm, "Right", Vector((-0.10, 0.55, -0.82)).lerp(Vector((0.0, 0.25, -0.96)), f), max_forearm_roll_deg=32.0)
    curl_hand(arm, "Right", "fist")

    # Left Arm: pulls back into clean balanced guard clear of chest/deltoid (elbow ~78 deg)
    stance_lh = Vector((0.25, 0.245, 0.54))
    load_lh = Vector((0.26, 0.235, 0.56))
    peak_lh = Vector((0.22, 0.275, 0.61))
    lh_target = stance_lh.lerp(load_lh, load) if load > 0.001 else stance_lh.lerp(peak_lh, f)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.35, 0.85, -0.65))
    orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)), max_forearm_roll_deg=28.0)
    curl_hand(arm, "Left", "fist")

    auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_rising_uppercut(arm, hulk_mesh, f, load=0.0):
    """
    Short Shot B (Alternate): Rising Uppercut
    Massive rising left fist that lifts the opponent off the ground.
    True uppercut L-hook silhouette: elbow tucked low-forward in front of ribs (~82 deg bend),
    left fist rocketing straight UP above head height (0.33, +0.11, 0.96).
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    lunge_x = 0.14 * f - 0.02 * load
    hips_z = -0.024 + 0.048 * f - 0.072 * load
    hips_pitch = 5.0 - 10.0 * f + 12.0 * load
    hips_yaw = -6.0 - 14.0 * load + 16.0 * f

    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 - 9.0 * f + 12.0 * load, -8.0 - 14.0 * load + 18.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 - 11.0 * f + 14.0 * load, -11.0 - 16.0 * load + 22.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 - 13.0 * f + 16.0 * load, -14.0 - 18.0 * load + 26.0 * f))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 - 9.0 * f + 6.0 * load, -6.0 + 12.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0 - 8.0 * f, 4.0 * f))
    rot_local(arm, "mixamorig:LeftShoulder", rx_deg=-8.0 * f, rz_deg=18.0 * f)

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.10 + 0.11 * f, 0.220, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.20, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.09 + 0.07 * f, -0.215, az_r), pole_dir_w=(0.95, -0.25, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.24, 0.0), pitch_deg=0.0)

    # Left Arm: scoops low-wide on load -> drives UPWARD clearly outside jaw so face stays visible & lat never pinches
    rot_local(arm, "mixamorig:LeftShoulder", ry_deg=-8.0 * f, rz_deg=22.0 * f)
    stance_lh = Vector((0.17, 0.285, 0.485))
    load_lh = Vector((0.15, 0.335, 0.40))
    peak_lh = Vector((0.52, 0.365, 0.78))
    if load > 0.001:
        lh_target = stance_lh.lerp(load_lh, load)
        pole_l = Vector((-0.35, 0.95, -0.45)).lerp(Vector((-0.35, 0.90, -0.65)), load)
        palm_l = Vector((-0.30, -0.95, 0.0))
    else:
        # Arc low forward before rising straight up
        lh_target = stance_lh.lerp(peak_lh, f) + Vector((0.06 * math.sin(math.pi * f), 0.03 * math.sin(math.pi * f), -0.06 * math.sin(math.pi * f)))
        pole_l = Vector((-0.35, 0.95, -0.45)).lerp(Vector((0.35, 0.55, -0.95)), f)
        palm_l = Vector((-0.30, -0.95, 0.0)).lerp(Vector((-0.90, -0.35, 0.15)), f)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=pole_l)
    orient_hand_palm(arm, "Left", palm_l)
    curl_hand(arm, "Left", "fist")

    # Right Arm: tight protective guard beside right chest/jaw
    stance_rh = Vector((0.15, -0.265, 0.52))
    load_rh = Vector((0.17, -0.250, 0.58))
    peak_rh = Vector((0.16, -0.260, 0.65))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=(-0.35, -1.0, -0.45))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.96, 0.0)))
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_earthquake_stomp(arm, hulk_mesh, windup, impact, recover=0.0):
    """
    Medium Shot A: Earthquake Stomp
    High right knee raise -> violent forward downward stomp smashing into floor
    -> heavy grounded impact settle & floor-hugging slide back to stance (never re-floating mid-air!).
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if recover > 0.001:
        # Post-impact grounded settle -> smooth return to fighting stance with BOTH feet planted on Z=0
        r = recover
        # Peak-impact targets (same as windup=1, impact=1)
        hips_x = 0.12 * (1.0 - r)
        hips_z = -0.113 * (1.0 - r) - 0.024 * r - 0.025 * math.sin(math.pi * min(1.0, r * 1.4)) * (1.0 - r)
        hips_pitch = 14.0 * (1.0 - r) + 5.0 * r
        hips_yaw = -2.0 * (1.0 - r) - 6.0 * r

        set_hips(arm, pos_offset_w=(hips_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 15.0 * (1.0 - r) + 7.0 * r, -6.0 * (1.0 - r) - 8.0 * r))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 18.0 * (1.0 - r) + 9.0 * r, -15.0 * (1.0 - r) - 11.0 * r))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 20.0 * (1.0 - r) + 11.0 * r, -18.0 * (1.0 - r) - 14.0 * r))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 10.0 * (1.0 - r) + 4.0 * r, -6.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 8.0 * (1.0 - r) - 2.0 * r, 0.0))

        # Left foot stays flat on floor returning from (-0.01) to stance (+0.10)
        lf_x = (-0.01) * (1.0 - r) + 0.10 * r
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(lf_x, 0.225 - 0.005 * r, az_l), pole_dir_w=(1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.24 - 0.02 * r, 0.0), pitch_deg=0.0)

        # Right foot STAYS GROUNDED on floor after impact (gliding along Z=az_r, zero mid-air hover!)
        rf_x = 0.26 * (1.0 - r) + (-0.09) * r
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(rf_x, -0.220 + 0.005 * r, az_r), pole_dir_w=(0.92, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.26, 0.0), pitch_deg=0.0)

        # Arms hold wide power-crunch brace, settling smoothly to fighting stance
        lh_t = Vector((0.35, 0.275, 0.49)).lerp(Vector((0.17, 0.285, 0.485)), r)
        l_pole_arm = Vector((-0.55, 0.90, 0.05)).lerp(Vector((-0.35, 0.95, -0.45)), r)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=lh_t, pole_dir_w=l_pole_arm)
        orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)), max_forearm_roll_deg=26.0)
        curl_hand(arm, "Left", "fist")

        rh_t = Vector((0.33, -0.275, 0.49)).lerp(Vector((0.12, -0.285, 0.475)), r)
        r_pole_arm = Vector((-0.55, -0.90, 0.05)).lerp(Vector((-0.35, -0.95, -0.45)), r)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          target_pos_w=rh_t, pole_dir_w=r_pole_arm)
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.95, 0.0)), max_forearm_roll_deg=26.0)
        curl_hand(arm, "Right", "fist")

        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)
        return

    hips_x = 0.02 * windup + 0.12 * impact
    hips_z = -0.024 + 0.036 * windup - 0.125 * impact
    hips_pitch = 5.0 - 13.0 * windup + 22.0 * impact
    hips_yaw = -6.0 - 6.0 * windup + 10.0 * impact

    set_hips(arm, pos_offset_w=(hips_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 7.0 - 15.0 * windup + 23.0 * impact, -8.0 + 10.0 * impact))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 9.0 - 16.0 * windup + 25.0 * impact, -11.0 + 12.0 * impact))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 11.0 - 18.0 * windup + 27.0 * impact, -14.0 + 14.0 * impact))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0 - 6.0 * windup + 12.0 * impact, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -2.0 + 8.0 * windup + 2.0 * impact, 0.0))

    # Planted Left Leg anchored flat within easy reach at Z=0 (zero floating rear heel!)
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.04 - 0.05 * impact, 0.225, az_l - 0.005 * impact), pole_dir_w=(1.0, 0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.24, 0.0), pitch_deg=0.0)

    # Stomping Right Leg: raises knee high in air -> slams flat and heavy into floor!
    stance_rf = Vector((-0.09, -0.215, az_r))
    raise_rf = Vector((0.18, -0.215, 0.36))
    stomp_rf = Vector((0.26, -0.220, az_r))
    if windup > 0.001 and impact < 0.001:
        rf_target = stance_rf.lerp(raise_rf, windup)
        r_pitch = -20.0 * windup
    else:
        rf_target = raise_rf.lerp(stomp_rf, impact) if impact > 0.001 else stance_rf
        r_pitch = -20.0 * (1.0 - impact)
    r_pole = Vector((0.9, -0.34, 0.1)).lerp(Vector((0.85, -0.28, 0.65)), max(windup, 1.0 - impact) if (windup > 0 or impact > 0) else 0.0)
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=rf_target, pole_dir_w=r_pole, lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.98, -0.22, 0.0), pitch_deg=r_pitch)

    # Arms raise up on knee lift -> drive forward/down in tight bent-elbow brawler crunch
    stance_lh = Vector((0.17, 0.285, 0.485))
    raise_lh = Vector((0.16, 0.310, 0.72))
    stomp_lh = Vector((0.35, 0.275, 0.49))
    lh_target = stance_lh.lerp(raise_lh, windup) if impact < 0.001 else raise_lh.lerp(stomp_lh, impact)
    l_pole_arm = Vector((-0.35, 0.95, -0.45)).lerp(Vector((-0.55, 0.90, 0.05)), impact)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=l_pole_arm)
    orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)), max_forearm_roll_deg=26.0)
    curl_hand(arm, "Left", "fist")

    stance_rh = Vector((0.12, -0.285, 0.475))
    raise_rh = Vector((0.12, -0.310, 0.72))
    stomp_rh = Vector((0.33, -0.275, 0.49))
    rh_target = stance_rh.lerp(raise_rh, windup) if impact < 0.001 else raise_rh.lerp(stomp_rh, impact)
    r_pole_arm = Vector((-0.35, -0.95, -0.45)).lerp(Vector((-0.55, -0.90, 0.05)), impact)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=r_pole_arm)
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.95, 0.0)), max_forearm_roll_deg=26.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_brute_shoulder_tackle(arm, hulk_mesh, f, load=0.0):
    """
    Medium Shot B (Alternate): Brute Shoulder Tackle
    Charges forward like a freight train, driving massive right shoulder and forearm shield cleanly
    IN FRONT OF chest (100% clear of pecs/abs) to ram directly into the opponent.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    # Smooth spinal forward-drive + heavy shoulder-lead coil (max <= 12 deg neck step -> zero jaw stretch!)
    hips_x = 0.30 * f - 0.04 * load
    hips_z = -0.020 - 0.085 * f - 0.045 * load
    hips_pitch = 4.0 + 23.0 * f + 10.0 * load
    hips_yaw = -5.0 + 24.0 * f - 10.0 * load

    set_hips(arm, pos_offset_w=(hips_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 24.0 * f + 10.0 * load, -7.0 + 26.0 * f - 11.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 25.0 * f + 11.0 * load, -9.0 + 29.0 * f - 12.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 26.0 * f + 12.0 * load, -12.0 + 32.0 * f - 14.0 * load))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0 + 16.0 * f + 6.0 * load, -5.0 + 22.0 * f - 4.0 * load))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0 + 13.0 * f + 2.0 * load, 17.0 * f))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.10 + 0.30 * f - 0.02 * load, 0.220, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.18, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.09 + 0.14 * f - 0.06 * load, -0.215, az_r), pole_dir_w=(0.95, -0.25, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.15, 0.0), pitch_deg=0.0)

    # Right Arm: protracted shoulder + forward forearm battering-ram guard held 100% OUTSIDE pecs (never clipped in torso!)
    rot_local(arm, "mixamorig:RightShoulder", ry_deg=8.0 * f, rz_deg=-18.0 * f)
    stance_rh = Vector((0.12, -0.285, 0.475))
    load_rh = Vector((0.04, -0.310, 0.48))
    peak_rh = Vector((0.52, -0.215, 0.62))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    r_pole = Vector((-0.35, -0.95, -0.45)).lerp(Vector((0.35, -1.0, -0.20)), f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=r_pole)
    orient_hand_palm(arm, "Right", Vector((-0.55, 0.80, -0.15)), max_forearm_roll_deg=24.0, max_wrist_roll_deg=15.0)
    curl_hand(arm, "Right", "fist")

    # Left Arm: balanced wide outside left hip (zero torso/thigh clip)
    stance_lh = Vector((0.17, 0.285, 0.485))
    load_lh = Vector((0.15, 0.305, 0.49))
    peak_lh = Vector((0.14, 0.320, 0.48))
    lh_target = stance_lh.lerp(load_lh, load) if load > 0.001 else stance_lh.lerp(peak_lh, f)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.30, 0.95, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.30, -0.92, -0.15)), max_forearm_roll_deg=16.0, max_wrist_roll_deg=14.0)
    curl_hand(arm, "Left", "fist")

    auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_double_fist_ground_slam(arm, hulk_mesh, phase):
    """
    Long Shot A: Double-Fist Ground Slam
    Clasps both giant hands cleanly overhead (clear above brow), then crashes down into a deep primal squat
    smashing both clasped fists right onto the floor (Z ~ 0.14m) in front of his bent knees!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'crouch':
        set_hips(arm, pos_offset_w=(0.02, 0.0, -0.075), euler_deg=(0.0, 10.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 12.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 15.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 18.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -4.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.08, 0.225, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.07, -0.225, az_r), (0.95, -0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.22, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.30, 0.200, 0.48), (-0.10, 1.0, -0.35))
        orient_hand_palm(arm, "Left", Vector((0.0, -1.0, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.30, -0.200, 0.48), (-0.10, -1.0, -0.35))
        orient_hand_palm(arm, "Right", Vector((0.0, 1.0, 0.0)))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)

    elif phase in ('rise_mid', 'apex'):
        is_apex = (phase == 'apex')
        hx = 0.08 if is_apex else 0.06
        hz = 0.17 if is_apex else 0.06
        pitch = -8.0 if is_apex else 0.0
        fz = 0.24 if is_apex else 0.12
        # Raise clasped fists cleanly forward-above head so face stays unobstructed and shoulders don't pinch!
        hand_pos_l = (0.16, 0.048, 1.15) if is_apex else (0.26, 0.120, 0.88)
        hand_pos_r = (0.16, -0.048, 1.15) if is_apex else (0.26, -0.120, 0.88)
        pole_l = (0.55, 0.70, 0.55) if is_apex else (0.30, 0.85, 0.40)
        pole_r = (0.55, -0.70, 0.55) if is_apex else (0.30, -0.85, 0.40)

        set_hips(arm, pos_offset_w=(hx, 0.0, hz), euler_deg=(0.0, pitch, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, pitch, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, pitch * 1.2, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, pitch * 1.4, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -2.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", rz_deg=-12.0 if is_apex else -8.0)
        rot_local(arm, "mixamorig:RightShoulder", rz_deg=12.0 if is_apex else 8.0)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.11, 0.220, fz), (1.0, 0.28, 0.45), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.20, 0.0), pitch_deg=16.0 if is_apex else 8.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.04, -0.220, fz), (1.0, -0.28, 0.45), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.20, 0.0), pitch_deg=16.0 if is_apex else 8.0)

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          hand_pos_l, pole_l)
        orient_hand_palm(arm, "Left", Vector((0.0, -1.0, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          hand_pos_r, pole_r)
        orient_hand_palm(arm, "Right", Vector((0.0, 1.0, 0.0)))
        curl_hand(arm, "Right", "fist")

    elif phase == 'swing_down':
        set_hips(arm, pos_offset_w=(0.15, 0.0, 0.05), euler_deg=(0.0, 16.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 18.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 22.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 26.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.16, 0.235, az_l + 0.07), (1.0, 0.32, 0.2), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0), pitch_deg=6.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.06, -0.235, az_r + 0.07), (1.0, -0.32, 0.2), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.22, 0.0), pitch_deg=6.0)

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.40, 0.048, 0.60), (0.15, 0.85, 0.25))
        orient_hand_palm(arm, "Left", Vector((0.0, -1.0, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.40, -0.048, 0.60), (0.15, -0.85, 0.25))
        orient_hand_palm(arm, "Right", Vector((0.0, 1.0, 0.0)))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.055)

    elif phase in ('smash', 'smash_hold'):
        # Deep wide squat + smooth spinal cascade (max <= 14 deg step -> zero jaw stretch) so both clasped fists
        # pass cleanly BETWEEN flared knees/pecs with shoulders protracted wide clear of chest and fists hitting Z=0 floor!
        set_hips(arm, pos_offset_w=(0.14, 0.0, -0.340), euler_deg=(0.0, 35.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 39.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 43.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 47.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 33.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 21.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", ry_deg=14.0, rz_deg=34.0)
        rot_local(arm, "mixamorig:RightShoulder", ry_deg=14.0, rz_deg=-34.0)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.14, 0.305, az_l), (0.95, 0.78, 0.15), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.36, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.08, -0.305, az_r), (0.95, -0.78, 0.15), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.36, 0.0))

        z_smash = 0.025 if phase == 'smash' else 0.022
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.42, 0.026, z_smash), (0.35, 1.0, -0.05), max_ext_ratio=0.992)
        orient_hand_palm(arm, "Left", Vector((0.0, -1.0, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.42, -0.026, z_smash), (0.35, -1.0, -0.05), max_ext_ratio=0.992)
        orient_hand_palm(arm, "Right", Vector((0.0, 1.0, 0.0)))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)

    elif phase == 'recover':
        set_hips(arm, pos_offset_w=(0.08, 0.0, -0.060), euler_deg=(0.0, 14.0, -3.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 16.0, -4.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 18.0, -6.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 20.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0, -3.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -3.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.13, 0.225, az_l), (1.0, 0.30, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.24, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.08, -0.220, az_r), (0.95, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.30, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.28, 0.220, 0.44), (-0.15, 1.0, -0.45))
        orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.22, -0.240, 0.42), (-0.25, -1.0, -0.45))
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.95, 0.0)))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


def pose_iconic_thunderclap(arm, hulk_mesh, phase):
    """
    Long Shot B (Alternate): Iconic Thunderclap
    Wide chest-opening open-palm windup -> explosive horizontal clap cleanly aligned with ZERO finger crossing!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'open_start':
        set_hips(arm, pos_offset_w=(-0.01, 0.0, -0.032), euler_deg=(0.0, 0.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -2.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -4.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -6.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 0.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 0.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.11, 0.220, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.09, -0.220, az_r), (0.95, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.30, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.14, 0.370, 0.63), (-0.45, 0.70, -0.55))
        orient_hand_palm(arm, "Left", Vector((0.85, -0.50, 0.0)))
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.14, -0.370, 0.63), (-0.45, -0.70, -0.55))
        orient_hand_palm(arm, "Right", Vector((0.85, 0.50, 0.0)))
        curl_hand(arm, "Right", "open")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)

    elif phase == 'wide_windup':
        set_hips(arm, pos_offset_w=(-0.03, 0.0, -0.040), euler_deg=(0.0, -6.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -10.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -14.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 2.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 4.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.12, 0.225, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.10, -0.225, az_r), (0.95, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.30, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.04, 0.450, 0.67), (-0.85, 0.35, -0.40))
        orient_hand_palm(arm, "Left", Vector((0.95, -0.25, 0.0)))
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.04, -0.450, 0.67), (-0.85, -0.35, -0.40))
        orient_hand_palm(arm, "Right", Vector((0.95, 0.25, 0.0)))
        curl_hand(arm, "Right", "open")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)

    elif phase == 'sweep_in':
        set_hips(arm, pos_offset_w=(0.06, 0.0, -0.045), euler_deg=(0.0, 8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 10.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 12.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 15.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 1.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.14, 0.220, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.08, -0.220, az_r), (0.95, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.30, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.32, 0.235, 0.65), (-0.15, 0.70, -0.68))
        orient_hand_palm(arm, "Left", Vector((0.15, -0.98, 0.0)), max_forearm_roll_deg=68.0, max_wrist_roll_deg=30.0)
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.32, -0.235, 0.65), (-0.15, -0.70, -0.68))
        orient_hand_palm(arm, "Right", Vector((0.15, 0.98, 0.0)), max_forearm_roll_deg=68.0, max_wrist_roll_deg=30.0)
        curl_hand(arm, "Right", "open")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)

    elif phase in ('clap', 'clap_hold'):
        set_hips(arm, pos_offset_w=(0.13, 0.0, -0.052), euler_deg=(0.0, 15.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 18.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 21.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 20.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 14.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 9.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.16, 0.220, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.08, -0.220, az_r), (0.95, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.30, 0.0))

        # Vertical clap: parallel flat palms meet cleanly without finger interlacing at chest height below chin!
        y_sep = 0.044 if phase == 'clap' else 0.050
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.42, y_sep, 0.56), (-0.25, 0.12, -0.97))
        orient_hand_palm(arm, "Left", Vector((0.22, -1.0, 0.0)), max_forearm_roll_deg=72.0, max_wrist_roll_deg=35.0)
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.42, -y_sep, 0.56), (-0.25, -0.12, -0.97))
        orient_hand_palm(arm, "Right", Vector((0.22, 1.0, 0.0)), max_forearm_roll_deg=72.0, max_wrist_roll_deg=35.0)
        curl_hand(arm, "Right", "open")
        auto_ground_hips(arm, hulk_mesh, extra_z=0.0)


# ==============================================================================
# BUILD ALL NLA CLIPS
# ==============================================================================
def set_action_auto_clamped(act):
    fcurves = []
    if hasattr(act, "fcurves"):
        fcurves = list(act.fcurves)
    elif hasattr(act, "layers"):
        for layer in act.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for cb in strip.channelbags:
                        fcurves.extend(cb.fcurves)
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'

def keyframe_all_bones(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if pb.name == "mixamorig:Hips":
            pb.keyframe_insert(data_path="location", frame=frame)

def push_action_nla(arm, act, start_f, end_f):
    set_action_auto_clamped(act)
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, start_f, act)
    strip.action_frame_start = start_f
    strip.action_frame_end = end_f
    arm.animation_data.action = None

def build_all_animations(arm, hulk_mesh):
    bpy.context.scene.render.fps = 30
    if not arm.animation_data:
        arm.animation_data_create()
    az_l, az_r = get_rest_ankle_z_world(arm)

    # 0. Idle_Stance (1..48 loop)
    act_idle = bpy.data.actions.new("Idle_Stance")
    arm.animation_data.action = act_idle
    prev_q = {}
    for fr, br in [(1, 0.0), (13, 1.0), (25, 0.0), (37, -1.0), (48, 0.0)]:
        pose_fighting_stance(arm, hulk_mesh, breath=br)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_idle, 1, 48)

    # 1. Boulder_Cross (1..16, peak @ f=6 = 38%)
    act_bc = bpy.data.actions.new("Boulder_Cross")
    arm.animation_data.action = act_bc
    prev_q = {}
    for fr, fv, lv in [(1, 0.0, 0.0), (2, 0.0, 0.5), (3, 0.0, 1.0), (4, 0.35, 0.0), (5, 0.72, 0.0), (6, 1.0, 0.0), (7, 0.94, 0.0), (9, 0.48, 0.0), (12, 0.16, 0.0), (16, 0.0, 0.0)]:
        pose_boulder_cross(arm, hulk_mesh, fv, load=lv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_bc, 1, 16)

    # 2. Rising_Uppercut (1..18, peak @ f=8 = 44%)
    act_ru = bpy.data.actions.new("Rising_Uppercut")
    arm.animation_data.action = act_ru
    prev_q = {}
    for fr, fv, lv in [(1, 0.0, 0.0), (3, 0.0, 0.6), (4, 0.0, 1.0), (6, 0.45, 0.0), (7, 0.80, 0.0), (8, 1.0, 0.0), (10, 0.92, 0.0), (13, 0.42, 0.0), (15, 0.14, 0.0), (18, 0.0, 0.0)]:
        pose_rising_uppercut(arm, hulk_mesh, fv, load=lv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_ru, 1, 18)

    # 3. Earthquake_Stomp (1..20, windup @ f=6, stomp impact @ f=9 = 45%, grounded settle @ f=11..17, stance @ f=20)
    act_es = bpy.data.actions.new("Earthquake_Stomp")
    arm.animation_data.action = act_es
    prev_q = {}
    for fr, wv, iv, rv in [
        (1, 0.0, 0.0, 0.0), (3, 0.45, 0.0, 0.0), (5, 0.85, 0.0, 0.0), (6, 1.0, 0.0, 0.0),
        (7, 1.0, 0.35, 0.0), (8, 1.0, 0.78, 0.0), (9, 1.0, 1.0, 0.0),
        (11, 0.0, 0.0, 0.10), (14, 0.0, 0.0, 0.45), (17, 0.0, 0.0, 0.80), (20, 0.0, 0.0, 1.0)
    ]:
        if fr in (1, 20):
            pose_fighting_stance(arm, hulk_mesh, 0.0)
        else:
            pose_earthquake_stomp(arm, hulk_mesh, wv, iv, recover=rv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_es, 1, 20)

    # 4. Brute_Shoulder_Tackle (1..20, load @ f=4, ram peak @ f=9 = 45%)
    act_bst = bpy.data.actions.new("Brute_Shoulder_Tackle")
    arm.animation_data.action = act_bst
    prev_q = {}
    for fr, fv, lv in [(1, 0.0, 0.0), (2, 0.0, 0.5), (4, 0.0, 1.0), (6, 0.45, 0.0), (8, 0.88, 0.0), (9, 1.0, 0.0), (11, 0.95, 0.0), (14, 0.48, 0.0), (17, 0.15, 0.0), (20, 0.0, 0.0)]:
        pose_brute_shoulder_tackle(arm, hulk_mesh, fv, load=lv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_bst, 1, 20)

    # 5. Double_Fist_Ground_Slam (1..26, apex @ f=9, slam impact @ f=14 = 54%)
    act_dfgs = bpy.data.actions.new("Double_Fist_Ground_Slam")
    arm.animation_data.action = act_dfgs
    prev_q = {}
    for fr, ph in [
        (1, 'stance'), (4, 'crouch'), (6, 'rise_mid'), (9, 'apex'), (11, 'apex'),
        (12, 'swing_down'), (14, 'smash'), (17, 'smash_hold'), (20, 'recover'), (26, 'stance')
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, hulk_mesh, 0.0)
        else:
            pose_double_fist_ground_slam(arm, hulk_mesh, ph)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_dfgs, 1, 26)

    # 6. Iconic_Thunderclap (1..26, wide windup @ f=8, clap impact @ f=13 = 50%)
    act_tc = bpy.data.actions.new("Iconic_Thunderclap")
    arm.animation_data.action = act_tc
    prev_q = {}
    for fr, ph in [
        (1, 'stance'), (4, 'open_start'), (7, 'wide_windup'), (9, 'wide_windup'),
        (11, 'sweep_in'), (13, 'clap'), (16, 'clap_hold'), (20, 'open_start'), (26, 'stance')
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, hulk_mesh, 0.0)
        else:
            pose_iconic_thunderclap(arm, hulk_mesh, ph)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_tc, 1, 26)

    # 7. Walk_Stride (1..20 loop)
    act_walk = bpy.data.actions.new("Walk_Stride")
    arm.animation_data.action = act_walk
    prev_q = {}
    for fr, stride in [(1, 1.0), (6, 0.0), (11, -1.0), (16, 0.0), (20, 1.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0.0, 0.0, -0.025 + abs(stride) * 0.01), euler_deg=(0.0, 6.0, -4.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 8.0, -5.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 10.0, -6.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 12.0, -7.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 4.0, -3.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -2.0, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.14 * stride, 0.215, az_l + max(0.0, -stride) * 0.04), (1.0, 0.24, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.20, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.14 * stride, -0.215, az_r + max(0.0, stride) * 0.04), (1.0, -0.24, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.20, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.18 - 0.08 * stride, 0.260, 0.52), (-0.25, 1.0, -0.40))
        orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)))
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.18 + 0.08 * stride, -0.260, 0.52), (-0.25, -1.0, -0.40))
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.95, 0.0)))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_walk, 1, 20)

    # 8. Hit_Light (1..10)
    act_hl = bpy.data.actions.new("Hit_Light")
    arm.animation_data.action = act_hl
    prev_q = {}
    pose_fighting_stance(arm, hulk_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.03, 0.0, -0.025), euler_deg=(0.0, -3.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -4.0, -8.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -6.0, -10.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -8.0, -12.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -8.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -10.0, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.09, 0.220, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.11, -0.215, az_r), (0.9, -0.34, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.34, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.20, 0.270, 0.58), (-0.2, 1.0, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.30, -0.95, 0.0))); curl_hand(arm, "Left", "fist")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.12, -0.275, 0.54), (-0.35, -1.0, -0.35))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.96, 0.0))); curl_hand(arm, "Right", "fist")
    auto_ground_hips(arm, hulk_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 4)
    pose_fighting_stance(arm, hulk_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 10)
    push_action_nla(arm, act_hl, 1, 10)

    # 9. Hit_Heavy (1..16)
    act_hh = bpy.data.actions.new("Hit_Heavy")
    arm.animation_data.action = act_hh
    prev_q = {}
    pose_fighting_stance(arm, hulk_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.09, 0.0, -0.040), euler_deg=(0.0, -14.0, -5.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -16.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -19.0, -8.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -22.0, -10.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -16.0, -4.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -18.0, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.08, 0.220, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.13, -0.215, az_r), (0.9, -0.34, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.34, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.10, 0.320, 0.62), (-0.35, 1.0, -0.35))
    orient_hand_palm(arm, "Left", Vector((-0.30, -0.95, 0.0))); curl_hand(arm, "Left", "fist")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.04, -0.320, 0.60), (-0.35, -1.0, -0.35))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.96, 0.0))); curl_hand(arm, "Right", "fist")
    auto_ground_hips(arm, hulk_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 6)
    pose_fighting_stance(arm, hulk_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 16)
    push_action_nla(arm, act_hh, 1, 16)

    # 10. Knockout (1..24): genuine ground collapse — pelvis, shoulders, bent heels, and splayed palms rest on Z=0!
    act_ko = bpy.data.actions.new("Knockout")
    arm.animation_data.action = act_ko
    prev_q = {}
    pose_fighting_stance(arm, hulk_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    for fr, t in [(4, 0.18), (8, 0.42), (12, 0.68), (16, 0.88), (24, 1.0)]:
        reset_pose(arm)
        # Lay glutes, mid-back, and heels flush on Z=0 while arms rest beside torso without propping body up
        p_hips = -86.0 * t
        p_spine = -84.0 * t
        p_spine1 = -80.0 * t
        p_spine2 = -78.0 * t
        hx = -0.18 * t
        hz = -0.02 - 0.34 * t
        set_hips(arm, pos_offset_w=(hx, 0.0, hz), euler_deg=(0.0, p_hips, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, p_spine, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, p_spine1, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, p_spine2, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -70.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -60.0 * t, 0.0))
        # Heels drop to glute floor height with relaxed slightly-bent knees & toes pointed up (-72 deg pitch)
        lf_t = Vector((0.10, 0.220, az_l)).lerp(Vector((0.34, 0.230, az_l - 0.06)), t)
        rf_t = Vector((-0.09, -0.215, az_r)).lerp(Vector((0.32, -0.240, az_r - 0.06)), t)
        l_pole = Vector((1.0, 0.28, 0.1)).lerp(Vector((0.30, 0.40, 0.92)), t)
        r_pole = Vector((0.9, -0.34, 0.1)).lerp(Vector((0.30, -0.40, 0.92)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", lf_t, l_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.25, 0.0), pitch_deg=-72.0 * t)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", rf_t, r_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.25, 0.0), pitch_deg=-72.0 * t)
        # Arms rest beside torso/hips at z=0.14 (never levering shoulders/back off floor!)
        lh_t = Vector((0.17, 0.285, 0.485)).lerp(Vector((-0.18, 0.360, 0.14)), t)
        rh_t = Vector((0.12, -0.285, 0.475)).lerp(Vector((-0.18, -0.360, 0.14)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", lh_t, (-0.15, 0.95, 0.55))
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", rh_t, (-0.15, -0.95, 0.55))
        curl_hand(arm, "Right", "open")
        auto_ground_hips(arm, hulk_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_ko, 1, 24)

    # 11. Victory_Stance (1..36 loop): Iconic Hulk Double-Bicep Gamma Roar!
    act_vic = bpy.data.actions.new("Victory_Stance")
    arm.animation_data.action = act_vic
    prev_q = {}
    for fr, br in [(1, 0.0), (18, 1.0), (36, 0.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0.0, 0.0, -0.020), euler_deg=(0.0, -6.0 - 2.0 * br, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -8.0 - 2.0 * br, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -10.0 - 2.0 * br, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -14.0 - 3.0 * br, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -12.0 - 3.0 * br, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -18.0 - 4.0 * br, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.10, 0.225, az_l), (1.0, 0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.24, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.08, -0.225, az_r), (1.0, -0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.24, 0.0))
        # Classic Hulk flexed double-bicep roar pose (elbow ~78 deg, fists flexed up-inward beside head)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.05, 0.300, 0.87 + 0.02 * br), (0.20, 0.55, -0.85))
        orient_hand_palm(arm, "Left", Vector((0.35, -0.92, 0.0))); curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.05, -0.300, 0.87 + 0.02 * br), (0.20, -0.55, -0.85))
        orient_hand_palm(arm, "Right", Vector((0.35, 0.92, 0.0))); curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, hulk_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_vic, 1, 36)

    arm.animation_data.action = act_idle
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

# ==============================================================================
# STUDIO RENDERING & GEOMETRIC AUDIT
# ==============================================================================
def setup_render_studio():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16

    if not scene.world:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.06, 0.08, 0.12, 1.0)
        bg.inputs[1].default_value = 1.5

    if "KeyLight" not in bpy.data.objects:
        for nm, energy, rot_deg in [("KeyLight", 3.5, (45, 0, -45)), ("FillLight", 1.9, (30, 0, 120)), ("RimLight", 2.4, (-35, 0, 180))]:
            ld = bpy.data.lights.new(nm, 'SUN')
            ld.energy = energy
            lo = bpy.data.objects.new(nm, ld)
            lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
            scene.collection.objects.link(lo)

    cam_obj = bpy.data.objects.get("AuditCam")
    if not cam_obj:
        cam_obj = bpy.data.objects.new("AuditCam", bpy.data.cameras.new("AuditCam"))
        scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj

def check_ground_and_joints(arm, hulk_mesh):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = hulk_mesh.evaluated_get(depsgraph)
    mw = eval_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in eval_mesh.data.vertices)

    elb_l = get_joint_angle_deg(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm")
    elb_r = get_joint_angle_deg(arm, "mixamorig:RightArm", "mixamorig:RightForeArm")
    knee_l = get_joint_angle_deg(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg")
    knee_r = get_joint_angle_deg(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg")

    amw = arm.matrix_world
    arm_eval = arm.evaluated_get(depsgraph)
    lh = amw @ arm_eval.pose.bones["mixamorig:LeftHand"].head
    rh = amw @ arm_eval.pose.bones["mixamorig:RightHand"].head
    hand_dist = (lh - rh).length
    return min_z, elb_l, elb_r, knee_l, knee_r, hand_dist, lh, rh

def audit_all_clips(arm, hulk_mesh):
    scene = bpy.context.scene
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    clips = [
        ("Idle_Stance", 1, 48),
        ("Boulder_Cross", 1, 16),
        ("Rising_Uppercut", 1, 18),
        ("Earthquake_Stomp", 1, 20),
        ("Brute_Shoulder_Tackle", 1, 20),
        ("Double_Fist_Ground_Slam", 1, 26),
        ("Iconic_Thunderclap", 1, 26),
        ("Walk_Stride", 1, 20),
        ("Hit_Light", 1, 10),
        ("Hit_Heavy", 1, 16),
        ("Knockout", 1, 24),
        ("Victory_Stance", 1, 36),
    ]
    issues = []
    for name, sf, ef in clips:
        arm.animation_data.action = bpy.data.actions[name]
        min_z_all = 999.0
        for fr in range(sf, ef + 1):
            scene.frame_set(fr)
            min_z, el, er, kl, kr, hdist, lh, rh = check_ground_and_joints(arm, hulk_mesh)
            min_z_all = min(min_z_all, min_z)
            if min_z < -0.015:
                issues.append(f"{name} f={fr}: min_z={min_z:.4f}")
        log(f"Audit {name} ({sf}..{ef}): min_z={min_z_all:.4f}m")
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    return issues

def render_pose_views(arm, hulk_mesh, action_name, frame, prefix, views=("front", "3q_left", "right")):
    scene, cam_obj = setup_render_studio()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = bpy.data.actions[action_name]
    scene.frame_set(frame)

    min_z, el, er, kl, kr, hdist, lh, rh = check_ground_and_joints(arm, hulk_mesh)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    hips_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Hips"].head
    log(f"[{prefix}] {action_name} f={frame}: min_z={min_z:.4f}m, elb=({el:.1f},{er:.1f}), knee=({kl:.1f},{kr:.1f}), hand_dist={hdist:.3f}m, lh=({lh.x:.2f},{lh.y:.2f},{lh.z:.2f}), rh=({rh.x:.2f},{rh.y:.2f},{rh.z:.2f})")

    def look_at(target, pos):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    z_c = 0.56 if "apex" in prefix else 0.50
    dist = 2.05 if "apex" in prefix else 1.85
    target = (hips_w.x + 0.08, 0.0, z_c)

    if "front" in views:
        look_at(target, (hips_w.x + dist, 0.0, z_c + 0.04))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_front.png")
        bpy.ops.render.render(write_still=True)

    if "3q_left" in views:
        look_at(target, (hips_w.x + dist * 0.72, dist * 0.72, z_c + 0.14))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_3q_left.png")
        bpy.ops.render.render(write_still=True)

    if "right" in views:
        look_at(target, (hips_w.x + 0.10, -dist, z_c + 0.06))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_right.png")
        bpy.ops.render.render(write_still=True)

    if "back" in views:
        look_at(target, (hips_w.x - dist, 0.0, z_c + 0.12))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_back.png")
        bpy.ops.render.render(write_still=True)

    for tr in arm.animation_data.nla_tracks:
        tr.mute = False

def export_glb(arm):
    arm.animation_data.action = None
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects:
        if o.type in ('ARMATURE', 'MESH'):
            o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_lights=False,
        export_cameras=False,
    )
    with open(OUT_GLB, "rb") as f:
        magic, version, length = struct.unpack("<III", f.read(12))
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        gltf_json = json.loads(f.read(chunk_len).decode("utf-8"))
    anim_names = [a.get("name") for a in gltf_json.get("animations", [])]
    log(f"Exported GLB animations ({len(anim_names)}): {anim_names}")

def main():
    import traceback
    try:
        arm, hulk_mesh = setup_scene()
        build_all_animations(arm, hulk_mesh)
        issues = audit_all_clips(arm, hulk_mesh)
        if issues:
            log(f"AUDIT WARNINGS: {issues}")

        render_pose_views(arm, hulk_mesh, "Idle_Stance", 1, "stance", views=("front", "3q_left", "right", "back"))
        render_pose_views(arm, hulk_mesh, "Boulder_Cross", 6, "boulder_cross_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Rising_Uppercut", 4, "uppercut_load", views=("3q_left",))
        render_pose_views(arm, hulk_mesh, "Rising_Uppercut", 8, "uppercut_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Earthquake_Stomp", 6, "stomp_raise", views=("3q_left",))
        render_pose_views(arm, hulk_mesh, "Earthquake_Stomp", 9, "stomp_impact", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Brute_Shoulder_Tackle", 9, "tackle_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Double_Fist_Ground_Slam", 9, "slam_apex", views=("front", "3q_left"))
        render_pose_views(arm, hulk_mesh, "Double_Fist_Ground_Slam", 14, "slam_impact", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Iconic_Thunderclap", 8, "clap_windup", views=("front", "3q_left"))
        render_pose_views(arm, hulk_mesh, "Iconic_Thunderclap", 13, "clap_impact", views=("front", "3q_left", "right"))
        render_pose_views(arm, hulk_mesh, "Victory_Stance", 18, "victory", views=("front", "3q_left"))

        # Render tight 512px face close-ups across key poses to inspect facial symmetry/jawline cleanly
        scene, cam_obj = setup_render_studio()
        scene.render.resolution_x = 512
        scene.render.resolution_y = 512
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        for aname, afr, tag in [
            ("Idle_Stance", 1, "face_stance"),
            ("Boulder_Cross", 6, "face_boulder"),
            ("Brute_Shoulder_Tackle", 9, "face_tackle"),
            ("Iconic_Thunderclap", 13, "face_clap"),
        ]:
            arm.animation_data.action = bpy.data.actions[aname]
            scene.frame_set(afr)
            bpy.context.view_layer.update()
            depsgraph = bpy.context.evaluated_depsgraph_get()
            arm_eval = arm.evaluated_get(depsgraph)
            head_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Head"].head
            cam_obj.location = Vector((head_w.x + 0.34, head_w.y + 0.01, head_w.z + 0.03))
            cam_obj.rotation_euler = (Vector((head_w.x + 0.04, head_w.y + 0.01, head_w.z + 0.02)) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = os.path.join(RENDER_DIR, f"{tag}.png")
            bpy.ops.render.render(write_still=True)
        for tr in arm.animation_data.nla_tracks:
            tr.mute = False

        export_glb(arm)
        arm.animation_data.action = bpy.data.actions["Idle_Stance"]
        bpy.context.scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
        log(f"Saved {OUT_BLEND}")
    except Exception:
        log(traceback.format_exc())
        raise
    finally:
        with open(DONE_MARKER, "w") as f:
            f.write("OK\n")

if __name__ == "__main__":
    main()
