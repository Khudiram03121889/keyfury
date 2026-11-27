import bpy
import bmesh
import math
import os
import json
import struct
from mathutils import Vector, Matrix, Quaternion, Euler

RAW_GLB = r"D:\Keyboard stickman warrior\scratch\thor_raw_backup.glb"
OUT_BLEND = r"D:\Keyboard stickman warrior\test_3d\Thor_Rigged.blend"
OUT_GLB = r"D:\Keyboard stickman warrior\apps\web\public\assets\3d\characters\thor.glb"
RENDER_DIR = r"D:\Keyboard stickman warrior\scratch\thor_blender_renders"
DONE_MARKER = r"D:\Keyboard stickman warrior\test_3d\build_thor_master.py.done"
LOG_PATH = r"D:\Keyboard stickman warrior\scratch\thor_master_build.log"

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

if os.path.exists(LOG_PATH):
    os.remove(LOG_PATH)

def log(msg):
    s = str(msg)
    print(s)
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(s + "\n")

def make_pbr_mat(name, base_color, metallic=0.85, roughness=0.25, emission_color=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission_color is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = (*emission_color, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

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
    min_reach = abs(L1 - L2) + 0.015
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
        set_bone_aim_world(arm, upper_name, u_dir)
        set_bone_aim_world(arm, lower_name, l_dir)
    bpy.context.view_layer.update()

def orient_hand_palm(arm, side, palm_target_dir_w, max_forearm_roll_deg=44.0, max_wrist_roll_deg=28.0):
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

        fa_deg = max(-max_forearm_roll_deg, min(max_forearm_roll_deg, signed_deg * 0.62))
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

def aim_hand_frame(arm, side, target_distal_w, target_palm_w, max_wrist_tilt_deg=55.0):
    """Smoothly tilts wrist so distal/palm orient toward desired attack vector without forearm twist."""
    bpy.context.view_layer.update()
    pb_h = arm.pose.bones[f"mixamorig:{side}Hand"]
    b_mid1 = arm.pose.bones[f"mixamorig:{side}HandMiddle1"]
    b_idx1 = arm.pose.bones[f"mixamorig:{side}HandIndex1"]
    b_pnk1 = arm.pose.bones[f"mixamorig:{side}HandPinky1"]

    distal_cur = (b_mid1.head - pb_h.head).normalized()
    across_cur = (b_pnk1.head - b_idx1.head).normalized()
    palm_cur = (across_cur.cross(distal_cur) if side == "Left" else distal_cur.cross(across_cur)).normalized()

    t_dist = Vector(target_distal_w).normalized()
    q_d = distal_cur.rotation_difference(t_dist)
    # Clamp wrist angle so skin never pinches
    if q_d.angle > math.radians(max_wrist_tilt_deg):
        q_d = Quaternion(q_d.axis, math.radians(max_wrist_tilt_deg))

    R_cur = pb_h.matrix.to_3x3().normalized()
    R_new = q_d.to_matrix() @ R_cur

    if target_palm_w is not None:
        palm_after = (q_d @ palm_cur).normalized()
        t_palm = Vector(target_palm_w).normalized()
        d_ax = (q_d @ distal_cur).normalized()
        p_perp = palm_after - d_ax * palm_after.dot(d_ax)
        t_perp = t_palm - d_ax * t_palm.dot(d_ax)
        if p_perp.length > 1e-4 and t_perp.length > 1e-4:
            p_perp.normalize(); t_perp.normalize()
            q_twist = p_perp.rotation_difference(t_perp)
            if q_twist.angle > math.radians(38.0):
                q_twist = Quaternion(q_twist.axis, math.radians(38.0))
            R_new = q_twist.to_matrix() @ R_new

    P_curr = pb_h.parent.matrix.to_3x3().normalized()
    P_rest = pb_h.bone.parent.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ pb_h.bone.matrix_local.to_3x3().normalized()
    R_zero = (P_curr @ L_rest).normalized()
    pb_h.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
    bpy.context.view_layer.update()

def orient_hand_to_mjolnir(arm, target_shaft_z_w, target_head_y_w, max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0, max_wrist_tilt_deg=44.0):
    """Orient forearm+wrist smoothly so Mjolnir (+Z_mj=Pinky->Index, +Y_mj=distal) aligns with world axes while keeping Mjolnir_Root=identity."""
    sz = Vector(target_shaft_z_w).normalized()
    hy = Vector(target_head_y_w)
    hy = (hy - sz * hy.dot(sz))
    if hy.length < 1e-4:
        hy = Vector((1.0, 0.0, 0.0)) if abs(sz.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        hy = (hy - sz * hy.dot(sz))
    hy.normalize()
    palm_dir = sz.cross(hy).normalized()
    orient_hand_palm(arm, "Right", palm_dir, max_forearm_roll_deg=max_forearm_roll_deg, max_wrist_roll_deg=max_wrist_roll_deg)
    aim_hand_frame(arm, "Right", hy, palm_dir, max_wrist_tilt_deg=max_wrist_tilt_deg)

def curl_hand(arm, side, mode="grip"):
    bpy.context.view_layer.update()
    b_hand = arm.pose.bones[f"mixamorig:{side}Hand"]
    b_mid1 = arm.pose.bones[f"mixamorig:{side}HandMiddle1"]
    b_idx1 = arm.pose.bones[f"mixamorig:{side}HandIndex1"]
    b_pnk1 = arm.pose.bones[f"mixamorig:{side}HandPinky1"]

    distal = (b_mid1.head - b_hand.head).normalized()
    across_raw = (b_pnk1.head - b_idx1.head)
    across = (across_raw - distal * across_raw.dot(distal)).normalized()
    palm_in = (across.cross(distal) if side == "Left" else distal.cross(across)).normalized()

    if mode == "fist":
        # Tight warrior fist with curled fingertips tucked deeply into heel of palm (zero splayed fingers)
        angles = (94.0, 182.0, 260.0)
        t_dirs = (
            (distal * 0.64 - across * 0.26 + palm_in * 0.72).normalized(),
            (distal * 0.18 + across * 0.68 + palm_in * 0.71).normalized(),
            (-distal * 0.22 + across * 0.88 + palm_in * 0.42).normalized(),
        )
    elif mode == "grip":
        # Snug natural wrap around Mjolnir shaft (r=8mm) with rounded knuckles & thumb locked across Index2/Middle2
        angles = (62.0, 138.0, 204.0)
        t_dirs = (
            (distal * 0.80 - across * 0.34 + palm_in * 0.49).normalized(),
            (distal * 0.62 + across * 0.36 + palm_in * 0.69).normalized(),
            (distal * 0.12 + across * 0.78 + palm_in * 0.61).normalized(),
        )
    elif mode == "strap_spin":
        # Closed fist hooked snugly around Mjolnir's braided leather loop during Vortex Spin
        angles = (72.0, 158.0, 232.0)
        t_dirs = (
            (distal * 0.76 - across * 0.36 + palm_in * 0.54).normalized(),
            (distal * 0.48 + across * 0.50 + palm_in * 0.72).normalized(),
            (distal * 0.05 + across * 0.82 + palm_in * 0.57).normalized(),
        )
    elif mode == "open":
        angles = (10.0, 16.0, 12.0)
        t_dirs = (
            (distal * 0.75 - across * 0.55 + palm_in * 0.30).normalized(),
            (distal * 0.80 - across * 0.45 + palm_in * 0.38).normalized(),
            (distal * 0.80 - across * 0.35 + palm_in * 0.48).normalized(),
        )
    else:
        angles = (52.0, 108.0, 148.0)
        t_dirs = (
            (distal * 0.76 - across * 0.40 + palm_in * 0.50).normalized(),
            (distal * 0.45 + across * 0.50 + palm_in * 0.74).normalized(),
            (distal * 0.10 + across * 0.78 + palm_in * 0.62).normalized(),
        )

    for fname in ("Index", "Middle", "Ring", "Pinky"):
        for j, deg in enumerate(angles, start=1):
            bname = f"mixamorig:{side}Hand{fname}{j}"
            rad = math.radians(deg)
            target_dir = (distal * math.cos(rad) + palm_in * math.sin(rad)).normalized()
            set_bone_aim_world(arm, bname, target_dir, ref_axis_w=across, ref_local_axis='Z')

    for j, t_dir in enumerate(t_dirs, start=1):
        bname = f"mixamorig:{side}HandThumb{j}"
        set_bone_aim_world(arm, bname, t_dir)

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

def set_kicking_foot_aligned(arm, leg_name, foot_name, toe_name, instep_up_w=(0.35, 0.25, 0.90), plantarflex_deg=24.0):
    """Orients kicking foot cleanly in line with the posed shin (martial-arts pointed instep) so the ankle never folds 90 deg downward."""
    bpy.context.view_layer.update()
    pb_leg = arm.pose.bones[leg_name]
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    R_rest = b.matrix_local.to_3x3().normalized()
    # Measure boot toe & sole axes in rest space
    toe_dir_rest = (b_toe.tail_local - b_toe.head_local)
    rest_fwd = Vector((toe_dir_rest.x, toe_dir_rest.y, toe_dir_rest.z))
    if rest_fwd.length < 1e-4:
        rest_fwd = Vector((R_rest.col[1].x, R_rest.col[1].y, 0.0))
    rest_fwd.normalize()
    rest_up = Vector((0.0, 0.0, 1.0))
    rest_side = rest_up.cross(rest_fwd).normalized()
    rest_up = rest_fwd.cross(rest_side).normalized()

    # Target forward points along shin extended forward, flexed downward toward sole by plantarflex_deg
    shin_dir = (pb.head - pb_leg.head).normalized()
    des_up = Vector(instep_up_w).normalized()
    des_side = des_up.cross(shin_dir)
    if des_side.length < 1e-4:
        des_side = Vector((0.0, 1.0, 0.0)).cross(shin_dir)
    des_side.normalize()
    des_up = shin_dir.cross(des_side).normalized()

    pf = math.radians(plantarflex_deg)
    des_fwd = (shin_dir * math.cos(pf) - des_up * math.sin(pf)).normalized()
    des_up = des_fwd.cross(des_side).normalized()

    M_rest_basis = Matrix((rest_fwd, rest_side, rest_up)).transposed()
    M_des_basis = Matrix((des_fwd, des_side, des_up)).transposed()
    R_des = (M_des_basis @ M_rest_basis.inverted()) @ R_rest

    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    rot_local(arm, toe_name, rx_deg=-10.0, ry_deg=0, rz_deg=0)
    bpy.context.view_layer.update()

def auto_ground_hips(arm, thor_mesh, extra_z=0.0):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = thor_mesh.evaluated_get(depsgraph)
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
# MESH WEIGHT CLEANING: HEAD/BEARD RIGIDITY + CAPE RE-WEIGHTING
# ==============================================================================
def clean_head_and_cape_weights(arm, thor_mesh):
    """
    1. Lock Thor's head/beard/jaw (z >= 0.852, |y| < 0.068, x > -0.038) to mixamorig:Head
       with a C0-continuous collar blend into Neck so raising Mjolnir never stretches chin/beard.
    2. Re-weight Thor's red cape (detected via BaseColor texture + back spatial region)
       onto Spine2 -> Cape_Upper -> Cape_Lower with ZERO weight on Legs or Arms,
       preserving identical weights on UV-seam duplicate vertices so zero seams tear!
    """
    mmw = thor_mesh.matrix_world
    all_vgs = list(thor_mesh.vertex_groups)

    # Group split UV-seam vertices by rounded world coordinate so identical positions share weights
    pos_groups = {}
    for v in thor_mesh.data.vertices:
        w = mmw @ v.co
        key = (round(w.x, 5), round(w.y, 5), round(w.z, 5))
        pos_groups.setdefault(key, []).append(v.index)

    # 1. Head & Beard weight cleaning
    vg_head = thor_mesh.vertex_groups.get("mixamorig:Head")
    vg_neck = thor_mesh.vertex_groups.get("mixamorig:Neck")
    head_idx = vg_head.index if vg_head else -1
    head_rigid = 0
    head_collar = 0
    if vg_head and vg_neck:
        for key, v_indices in pos_groups.items():
            wx, wy, wz = key
            if abs(wy) > 0.068 or wx < -0.042 or wz < 0.832:
                continue
            if wz >= 0.854:
                for vi in v_indices:
                    for vg in all_vgs:
                        vg.remove([vi])
                    vg_head.add([vi], 1.0, 'REPLACE')
                head_rigid += len(v_indices)
            else:
                alpha = (wz - 0.832) / (0.854 - 0.832)
                for vi in v_indices:
                    for vg in all_vgs:
                        vg.remove([vi])
                    vg_head.add([vi], alpha, 'REPLACE')
                    vg_neck.add([vi], 1.0 - alpha, 'REPLACE')
                head_collar += len(v_indices)

    # 2. Cape detection via BaseColor image + welded-seam morphological flood-fill (captures dark folds & inner lining!)
    mat = thor_mesh.data.materials[0] if thor_mesh.data.materials else None
    img = None
    if mat and mat.use_nodes and mat.node_tree:
        for link in mat.node_tree.links:
            if link.to_socket.name == "Base Color" and link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                img = link.from_node.image
                break

    # Build welded adjacency across identical-position UV seams
    adj_keys = {k: set() for k in pos_groups}
    v_to_key = {}
    for key, vis in pos_groups.items():
        for vi in vis:
            v_to_key[vi] = key
    for e in thor_mesh.data.edges:
        ka = v_to_key[e.vertices[0]]
        kb = v_to_key[e.vertices[1]]
        if ka != kb:
            adj_keys[ka].add(kb)
            adj_keys[kb].add(ka)

    def dist_point_to_seg(p, a, b):
        ab = b - a
        denom = ab.dot(ab)
        if denom < 1e-8:
            return (p - a).length
        u = max(0.0, min(1.0, (p - a).dot(ab) / denom))
        return (p - (a + ab * u)).length

    leg_segs = []
    for un, ln, fn in [("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot"),
                       ("mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot")]:
        bu = arm.data.bones.get(un)
        bl = arm.data.bones.get(ln)
        bf = arm.data.bones.get(fn)
        if bu and bl:
            leg_segs.append((arm.matrix_world @ bu.head_local, arm.matrix_world @ bl.head_local))
            leg_segs.append((arm.matrix_world @ bl.head_local, arm.matrix_world @ bl.tail_local))
        if bf:
            leg_segs.append((arm.matrix_world @ bf.head_local, arm.matrix_world @ bf.tail_local))

    arm_segs = []
    arm_shoulders = []
    for an, fn in [("mixamorig:LeftArm", "mixamorig:LeftForeArm"),
                   ("mixamorig:RightArm", "mixamorig:RightForeArm")]:
        ba = arm.data.bones.get(an)
        bf = arm.data.bones.get(fn)
        if ba:
            arm_shoulders.append(arm.matrix_world @ ba.head_local)
        if ba and bf:
            arm_segs.append((arm.matrix_world @ ba.head_local, arm.matrix_world @ bf.head_local))
            arm_segs.append((arm.matrix_world @ bf.head_local, arm.matrix_world @ bf.tail_local))

    def near_leg_cylinder(key, pad_r=0.078):
        wx, wy, wz = key
        # Shins (<0.36m) extend back to -0.0793m; above 0.36m (behind thighs/glutes) cape pleats begin at -0.056m!
        x_back_cut = -0.082 if wz < 0.36 else -0.056
        if wz > 0.52 or wx < x_back_cut:
            return False
        p = Vector(key)
        return any(dist_point_to_seg(p, a, b) < pad_r for a, b in leg_segs)

    def dist_to_leg(key):
        p = Vector(key)
        return min(dist_point_to_seg(p, a, b) for a, b in leg_segs) if leg_segs else 9.9

    def near_arm_capsule(key):
        wx, wy, wz = key
        if wz < 0.50:
            return False
        p = Vector(key)
        # Never swallow rear deltoid / armpit / bicep vertices into Spine2/Cape_Upper
        if any((p - s).length < 0.086 for s in arm_shoulders) and wx > -0.052:
            return True
        if any(dist_point_to_seg(p, a, b) < 0.070 for a, b in arm_segs) and wx > -0.056:
            return True
        return False

    def in_cape_envelope(key):
        wx, wy, wz = key
        if wz < 0.055 or wz >= 0.845 or wx >= 0.015:
            return False
        if near_arm_capsule(key):
            return False
        if wz < 0.50:
            if abs(wy) >= 0.300:
                return False
            return wx <= -0.054 or (abs(wy) > 0.145 and wx < -0.020)
        if abs(wy) >= 0.248 and not (abs(wy) < 0.295 and wx < -0.052):
            return False
        if wz < 0.67:
            # Keep dark armored back torso/waist (x > -0.050) strictly on Thor_Body!
            return wx < (-0.050 if abs(wy) <= 0.155 else -0.025)
        return wx < -0.054 or (wz >= 0.745 and wx < 0.010)

    cape_keys = set()
    vert_is_red = {}
    if img and thor_mesh.data.uv_layers.active:
        uv_data = thor_mesh.data.uv_layers.active.data
        w_px, h_px = img.size[0], img.size[1]
        pixels = list(img.pixels)
        vert_uv = {}
        for poly in thor_mesh.data.polygons:
            for li in poly.loop_indices:
                vi = thor_mesh.data.loops[li].vertex_index
                if vi not in vert_uv:
                    vert_uv[vi] = uv_data[li].uv
        for vi, uv in vert_uv.items():
            key = v_to_key[vi]
            px = int((uv.x % 1.0) * w_px) % w_px
            py = int((uv.y % 1.0) * h_px) % h_px
            base = (py * w_px + px) * 4
            r, g, b = pixels[base], pixels[base + 1], pixels[base + 2]
            is_red_cloth = (r > 0.055 and r > g * 1.45 and r > b * 1.45)
            is_bright_red = (r > 0.085 and r > g * 1.65 and r > b * 1.65)
            if is_red_cloth:
                vert_is_red[key] = True
            if not in_cape_envelope(key):
                continue
            if key[2] < 0.52:
                # Pure crimson red cloth hanging well behind legs/boots is cape; never engulf boot calves inside near_leg_cylinder!
                is_pure_cape_red = (r > 0.110 and r > g * 2.35 and r > b * 2.35)
                if is_pure_cape_red and key[0] < -0.050 and (abs(key[1]) > 0.132 or key[0] < -0.062) and not near_leg_cylinder(key, pad_r=0.072):
                    cape_keys.add(key)
                    continue
                if key[2] >= 0.39 and key[0] > -0.072 and abs(key[1]) < 0.185:
                    continue
                if near_leg_cylinder(key, pad_r=0.094 if key[2] < 0.38 else 0.088):
                    continue
                if key[0] < (-0.088 if key[2] < 0.38 else -0.078) and abs(key[1]) < 0.22:
                    cape_keys.add(key)
            else:
                if (r > 0.045 and r > g * 1.40 and r > b * 1.40 and key[0] < -0.048) or (key[0] < -0.068 and abs(key[1]) < 0.21 and key[2] < 0.74):
                    cape_keys.add(key)

    # Full topological flood-fill across welded internal dark cape folds while guarding non-red torso back armor, legs & arms!
    frontier = set(k for k in cape_keys if k[2] < 0.74 and k[0] < -0.048)
    while frontier:
        next_f = set()
        for k in frontier:
            for nb in adj_keys.get(k, ()):
                x_lim = -0.072 if nb[2] < 0.52 else (-0.066 if nb[2] < 0.67 else -0.064)
                y_lim = 0.295 if nb[2] < 0.52 else (0.245 if nb[0] >= -0.055 else 0.285)
                if nb not in cape_keys and nb[2] < 0.74 and abs(nb[1]) < y_lim and nb[2] >= 0.055:
                    is_nb_pure_red = (nb in vert_is_red and nb[0] < -0.046 and (nb[2] >= 0.52 or abs(nb[1]) > 0.132 or nb[0] < -0.054))
                    if (is_nb_pure_red or (nb[0] < x_lim and not near_leg_cylinder(nb, pad_r=0.090))) and not near_arm_capsule(nb):
                        cape_keys.add(nb)
                        next_f.add(nb)
        frontier = next_f

    # Fix Tripo outer hip-skirt red-bleed patch AND RightHand grey putty smudge via exact 2D UV-triangle rasterization!
    if img and thor_mesh.data.uv_layers.active:
        mutated_tex = False
        uv_layer = thor_mesh.data.uv_layers.active.data
        rh_vg_idxs = {vg.index for vg in thor_mesh.vertex_groups if "RightHand" in vg.name}
        # Measure clean warm skin tone from LeftHand finger vertices
        lh_vg_idxs = {vg.index for vg in thor_mesh.vertex_groups if "LeftHandIndex" in vg.name or "LeftHandMiddle" in vg.name}
        lh_cols = []
        for vi_l, uv_l in vert_uv.items():
            if any(gr.group in lh_vg_idxs and gr.weight > 0.4 for gr in thor_mesh.data.vertices[vi_l].groups):
                px_l = int((uv_l.x % 1.0) * w_px) % w_px
                py_l = int((uv_l.y % 1.0) * h_px) % h_px
                bl_ = (py_l * w_px + px_l) * 4
                lh_cols.append((pixels[bl_], pixels[bl_ + 1], pixels[bl_ + 2]))
        if lh_cols:
            n_lh = len(lh_cols)
            skin_r = sorted(c[0] for c in lh_cols)[n_lh // 2]
            skin_g = sorted(c[1] for c in lh_cols)[n_lh // 2]
            skin_b = sorted(c[2] for c in lh_cols)[n_lh // 2]
        else:
            skin_r, skin_g, skin_b = 0.584, 0.365, 0.337
        skin_lum = max(0.05, skin_r * 0.30 + skin_g * 0.59 + skin_b * 0.11)

        max_uv_span = max(w_px, h_px) // 6
        for poly in thor_mesh.data.polygons:
            if len(poly.loop_indices) < 3:
                continue
            pts_w = [mmw @ thor_mesh.data.vertices[thor_mesh.data.loops[li].vertex_index].co for li in poly.loop_indices]
            vkeys = [v_to_key[thor_mesh.data.loops[li].vertex_index] for li in poly.loop_indices]
            avg_x = sum(p.x for p in pts_w) / len(pts_w)
            avg_y = sum(p.y for p in pts_w) / len(pts_w)
            avg_z = sum(p.z for p in pts_w) / len(pts_w)

            is_hip_patch = (not all(k in cape_keys for k in vkeys) and
                            ((0.380 <= avg_z <= 0.590 and abs(avg_y) <= 0.220 and -0.095 <= avg_x <= 0.145) or
                             (0.060 <= avg_z < 0.380 and abs(avg_y) <= 0.195 and -0.045 <= avg_x <= 0.145)))
            is_rhand_smudge = False
            if not is_hip_patch and avg_y < -0.350:
                rh_w_sum = sum(gr.weight for li in poly.loop_indices
                               for gr in thor_mesh.data.vertices[thor_mesh.data.loops[li].vertex_index].groups
                               if gr.group in rh_vg_idxs) / len(poly.loop_indices)
                is_rhand_smudge = (rh_w_sum >= 0.45)

            if not (is_hip_patch or is_rhand_smudge):
                continue

            uvs_p = [(uv_layer[li].uv.x % 1.0, uv_layer[li].uv.y % 1.0) for li in poly.loop_indices]
            for ti in range(1, len(uvs_p) - 1):
                a, b, c = uvs_p[0], uvs_p[ti], uvs_p[ti + 1]
                ax, ay = a[0] * w_px, a[1] * h_px
                bx, by = b[0] * w_px, b[1] * h_px
                cx_, cy_ = c[0] * w_px, c[1] * h_px
                area = (bx - ax) * (cy_ - ay) - (cx_ - ax) * (by - ay)
                if abs(area) < 0.05:
                    continue
                x0 = max(0, int(math.floor(min(ax, bx, cx_))) - 1)
                x1 = min(w_px - 1, int(math.ceil(max(ax, bx, cx_))) + 1)
                y0 = max(0, int(math.floor(min(ay, by, cy_))) - 1)
                y1 = min(h_px - 1, int(math.ceil(max(ay, by, cy_))) + 1)
                if (x1 - x0) > max_uv_span or (y1 - y0) > max_uv_span:
                    continue
                for py_n in range(y0, y1 + 1):
                    for px_n in range(x0, x1 + 1):
                        pxf, pyf = px_n + 0.5, py_n + 0.5
                        w0 = ((bx - pxf) * (cy_ - pyf) - (cx_ - pxf) * (by - pyf)) / area
                        w1 = ((cx_ - pxf) * (ay - pyf) - (ax - pxf) * (cy_ - pyf)) / area
                        w2 = 1.0 - w0 - w1
                        if w0 >= -0.05 and w1 >= -0.05 and w2 >= -0.05:
                            bn = (py_n * w_px + px_n) * 4
                            rn, gn, bln = pixels[bn], pixels[bn + 1], pixels[bn + 2]
                            if is_hip_patch:
                                # Clean red cape bleed on hip skirt & outer leg/boot leather (preserve warm gold belt where rn/gn < 1.48)
                                if (rn > gn * 1.45 and rn > bln * 1.45 and rn > 0.045) or (rn > gn * 1.15 and bln >= gn * 0.88 and rn < bln * 2.50 and gn > 0.018 and rn > 0.045 and rn < 0.85):
                                    pixels[bn] = 0.058
                                    pixels[bn + 1] = 0.062
                                    pixels[bn + 2] = 0.072
                                    mutated_tex = True
                            elif is_rhand_smudge:
                                if bln >= gn * 0.78 and rn < gn * 1.35 and gn > 0.12 and rn > 0.13:
                                    lum = rn * 0.30 + gn * 0.59 + bln * 0.11
                                    sc_l = max(0.72, min(1.05, lum / skin_lum))
                                    pixels[bn] = min(1.0, skin_r * sc_l)
                                    pixels[bn + 1] = min(1.0, skin_g * sc_l)
                                    pixels[bn + 2] = min(1.0, skin_b * sc_l)
                                    mutated_tex = True
        if mutated_tex:
            if img.packed_file:
                img.unpack(method='REMOVE')
            img.pixels[:] = pixels
            img.update()
            # Re-encode modified BaseColor as 2048x2048 JPEG (matching Hulk/Cap) instead of a 16.6MB 4096 PNG so all browsers/WebGL decode immediately!
            img.scale(2048, 2048)
            tmp_jpg = os.path.join(os.path.dirname(OUT_GLB), "_thor_basecolor_tmp.jpg")
            img.filepath_raw = tmp_jpg
            img.file_format = 'JPEG'
            img.save()
            img.reload()
            img.pack()
            if os.path.exists(tmp_jpg):
                os.remove(tmp_jpg)

    vg_sp2 = thor_mesh.vertex_groups.get("mixamorig:Spine2")
    vg_cu = thor_mesh.vertex_groups.get("Cape_Upper") or thor_mesh.vertex_groups.new(name="Cape_Upper")
    vg_cl = thor_mesh.vertex_groups.get("Cape_Lower") or thor_mesh.vertex_groups.new(name="Cape_Lower")

    cape_reweighted = 0
    for key in cape_keys:
        wx, wy, wz = key
        v_indices = pos_groups.get(key, [])
        # Smooth height blend: Spine2 shoulder drape (>=0.75) -> Cape_Upper (0.56..0.75 wide smooth blend) -> Cape_Lower (hem)
        if wz >= 0.75:
            w_sp2 = 1.0
            w_cu = 0.0
            w_cl = 0.0
        elif wz >= 0.56:
            t_sp2 = (wz - 0.56) / (0.75 - 0.56)
            w_sp2 = t_sp2
            w_cu = 1.0 - t_sp2
            w_cl = 0.0
        elif wz >= 0.34:
            t_cu = (wz - 0.34) / (0.66 - 0.34)
            w_sp2 = 0.0
            w_cu = t_cu
            w_cl = 1.0 - t_cu
        else:
            w_sp2 = 0.0
            w_cu = 0.0
            w_cl = 1.0

        for vi in v_indices:
            for vg in all_vgs:
                vg.remove([vi])
            if w_sp2 > 1e-4 and vg_sp2:
                vg_sp2.add([vi], w_sp2, 'REPLACE')
            if w_cu > 1e-4:
                vg_cu.add([vi], w_cu, 'REPLACE')
            if w_cl > 1e-4:
                vg_cl.add([vi], w_cl, 'REPLACE')
        cape_reweighted += len(v_indices)

    # 2b. Clamp stray thigh/shin/arm/wrist skinning weights on non-cape body so kicks never slice/pull waist & wrists twist smoothly
    vg_by_name = {vg.name: vg for vg in all_vgs}
    arm_vg_set = {vg_by_name[n] for n in ("mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", "mixamorig:LeftShoulder",
                                           "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", "mixamorig:RightShoulder")
                  if n in vg_by_name}
    upleg_l = vg_by_name.get("mixamorig:LeftUpLeg"); upleg_r = vg_by_name.get("mixamorig:RightUpLeg")
    leg_l = vg_by_name.get("mixamorig:LeftLeg"); leg_r = vg_by_name.get("mixamorig:RightLeg")
    foot_l = vg_by_name.get("mixamorig:LeftFoot"); foot_r = vg_by_name.get("mixamorig:RightFoot")
    toe_l = vg_by_name.get("mixamorig:LeftToeBase"); toe_r = vg_by_name.get("mixamorig:RightToeBase")
    vg_hips = vg_by_name.get("mixamorig:Hips")
    vg_rfa = vg_by_name.get("mixamorig:RightForeArm"); vg_rh = vg_by_name.get("mixamorig:RightHand")
    vg_lfa = vg_by_name.get("mixamorig:LeftForeArm"); vg_lh = vg_by_name.get("mixamorig:LeftHand")

    for key, v_indices in pos_groups.items():
        if key in cape_keys:
            continue
        wx, wy, wz = key
        for vi in v_indices:
            v = thor_mesh.data.vertices[vi]
            wmap = {vg_by_name[all_vgs[g.group].name]: g.weight for g in v.groups if g.group < len(all_vgs) and all_vgs[g.group].name in vg_by_name}
            changed = False

            # Never let Arm/Shoulder/Hand leak into lower torso ribs/hip skirt
            if wz < 0.66 and abs(wy) < 0.195:
                for avg in arm_vg_set:
                    if avg in wmap:
                        wmap.pop(avg); changed = True

            # Clamp UpLeg out above hip crease smoothly (0.495..0.555) into Hips so high kicks deform pelvis cleanly without skirt spikes
            if wz > 0.495 and vg_hips:
                t_hip = min(1.0, (wz - 0.495) / 0.060)
                for ulg in (upleg_l, upleg_r, leg_l, leg_r, foot_l, foot_r, toe_l, toe_r):
                    if ulg and ulg in wmap:
                        rem = wmap.pop(ulg)
                        keep = rem * (1.0 - t_hip)
                        if keep > 1e-4:
                            wmap[ulg] = keep
                        wmap[vg_hips] = wmap.get(vg_hips, 0.0) + (rem - keep)
                        changed = True

            # Clamp Leg (knee/shin) & Foot strictly below upper thigh/hip skirt (z < 0.355), and smooth boot-cuff knee bend (0.245..0.305)
            if wz > 0.325:
                t_kn = min(1.0, (wz - 0.325) / 0.030)
                for src, dst in ((leg_l, upleg_l), (foot_l, upleg_l), (toe_l, upleg_l),
                                 (leg_r, upleg_r), (foot_r, upleg_r), (toe_r, upleg_r)):
                    if src and dst and src in wmap:
                        rem = wmap.pop(src)
                        keep = rem * (1.0 - t_kn)
                        if keep > 1e-4:
                            wmap[src] = keep
                        wmap[dst] = wmap.get(dst, 0.0) + (rem - keep)
                        changed = True
            elif 0.245 <= wz <= 0.305:
                t_knee = (wz - 0.245) / 0.060
                if wy < 0.0 and upleg_r and leg_r and (upleg_r in wmap or leg_r in wmap):
                    s_w = wmap.get(upleg_r, 0.0) + wmap.get(leg_r, 0.0)
                    if s_w > 1e-4:
                        wmap[upleg_r] = s_w * t_knee
                        wmap[leg_r] = s_w * (1.0 - t_knee)
                        changed = True
                elif wy > 0.0 and upleg_l and leg_l and (upleg_l in wmap or leg_l in wmap):
                    s_w = wmap.get(upleg_l, 0.0) + wmap.get(leg_l, 0.0)
                    if s_w > 1e-4:
                        wmap[upleg_l] = s_w * t_knee
                        wmap[leg_l] = s_w * (1.0 - t_knee)
                        changed = True

            # Left/Right leg lateral isolation: preserve natural ±3cm Tripo groin/glute cross-fade so high kicks never tear crotch triangles
            lat_tol = 0.030
            if wz < 0.50 and abs(wy) > lat_tol:
                bad = (upleg_r, leg_r, foot_r, toe_r) if wy > lat_tol else (upleg_l, leg_l, foot_l, toe_l)
                for bvg in bad:
                    if bvg and bvg in wmap:
                        wmap.pop(bvg); changed = True

            # Crisp ForeArm <-> Hand transition BEFORE Thumb1 so wrist twist never caves thumb saddle
            if wy < -0.340 and vg_rfa and vg_rh and (vg_rfa in wmap or vg_rh in wmap):
                t_h = max(0.0, min(1.0, (-wy - 0.352) / 0.014))
                arm_hand_sum = wmap.get(vg_rfa, 0.0) + wmap.get(vg_rh, 0.0)
                if arm_hand_sum > 1e-4:
                    wmap[vg_rfa] = arm_hand_sum * (1.0 - t_h)
                    wmap[vg_rh] = arm_hand_sum * t_h
                    changed = True
            elif wy > 0.340 and vg_lfa and vg_lh and (vg_lfa in wmap or vg_lh in wmap):
                t_h = max(0.0, min(1.0, (wy - 0.348) / 0.014))
                arm_hand_sum = wmap.get(vg_lfa, 0.0) + wmap.get(vg_lh, 0.0)
                if arm_hand_sum > 1e-4:
                    wmap[vg_lfa] = arm_hand_sum * (1.0 - t_h)
                    wmap[vg_lh] = arm_hand_sum * t_h
                    changed = True

            if changed:
                tot = sum(wmap.values())
                if tot < 1e-5 and vg_hips:
                    wmap = {vg_hips: 1.0}; tot = 1.0
                for vg in all_vgs:
                    vg.remove([vi])
                for vg, wt in wmap.items():
                    if wt > 1e-4:
                        vg.add([vi], wt / tot, 'REPLACE')

    # 3. Sever Tripo's fused cape-to-body bridge faces cleanly in bmesh so the cape flows 100% independently
    # without ever stretching triangles onto kicking legs or swinging arms!
    cape_vi_set = set()
    for key in cape_keys:
        cape_vi_set.update(pos_groups.get(key, []))

    bm_sep = bmesh.new()
    bm_sep.from_mesh(thor_mesh.data)
    bm_sep.verts.ensure_lookup_table()
    bm_sep.faces.ensure_lookup_table()

    bridge_faces = []
    for f in bm_sep.faces:
        in_c = [v.index in cape_vi_set for v in f.verts]
        if any(in_c) and not all(in_c):
            zs = [(mmw @ v.co).z for v in f.verts]
            # Sever all cape-to-body bridge faces below shoulder clasp (z < 0.70)
            if max(zs) < 0.70:
                bridge_faces.append(f)
        elif all(in_c):
            # Remove narrow forward side-cape hip/calf strips (z < 0.56, x > -0.052, |y| > 0.118) that would dangle beside thighs/knees
            pts_f = [mmw @ v.co for v in f.verts]
            cz = sum(p.z for p in pts_f) / len(pts_f)
            cx = sum(p.x for p in pts_f) / len(pts_f)
            cy = sum(abs(p.y) for p in pts_f) / len(pts_f)
            if cz < 0.56 and cx > -0.052 and cy > 0.118:
                bridge_faces.append(f)

    if bridge_faces:
        bridge_vert_indices = {v.index for f in bridge_faces for v in f.verts}
        bmesh.ops.delete(bm_sep, geom=bridge_faces, context='FACES')
        bm_sep.faces.ensure_lookup_table()
        # Clean ALL tiny disconnected seam/cape fragments (<80 faces) without touching main body or main cape!
        visited_f = set()
        orphan_faces = []
        for f in bm_sep.faces:
            if f in visited_f or not f.is_valid:
                continue
            comp = []
            stack = [f]
            visited_f.add(f)
            touches_seam = False
            while stack:
                cf = stack.pop()
                comp.append(cf)
                for cv in cf.verts:
                    if cv.index in bridge_vert_indices:
                        touches_seam = True
                    for lf in cv.link_faces:
                        if lf not in visited_f and lf.is_valid:
                            visited_f.add(lf)
                            stack.append(lf)
            if len(comp) < 160 and (touches_seam or max((mmw @ cv.co).z for cf in comp for cv in cf.verts) < 0.70):
                orphan_faces.extend(comp)
        if orphan_faces:
            bmesh.ops.delete(bm_sep, geom=orphan_faces, context='FACES')

        # Seal EVERY open boundary hole on legs/boots AND back torso using triangle_fill (no N-gon side limit!)
        # so Thor's back torso & boots are 100% solid watertight with ZERO holes from any side view!
        bm_sep.edges.ensure_lookup_table()
        bm_sep.faces.ensure_lookup_table()
        uv_layer_bm = bm_sep.loops.layers.uv.active
        bnd_edges = [e for e in bm_sep.edges if e.is_boundary]
        adj_bnd = {}
        for e in bnd_edges:
            for v in e.verts:
                adj_bnd.setdefault(v.index, []).append(e)
        vis_be = set()
        sealed_legs = 0
        sealed_torso = 0
        for e in bnd_edges:
            if e.index in vis_be:
                continue
            loop_e = []
            st = [e]
            vis_be.add(e.index)
            while st:
                ce = st.pop()
                loop_e.append(ce)
                for v in ce.verts:
                    for ne in adj_bnd.get(v.index, ()):
                        if ne.index not in vis_be:
                            vis_be.add(ne.index)
                            st.append(ne)
            if len(loop_e) < 3 or len(loop_e) > 220:
                continue
            lverts = {v for ce in loop_e for v in ce.verts}
            pts_l = [mmw @ v.co for v in lverts]
            max_z_l = max(p.z for p in pts_l)
            min_z_l = min(p.z for p in pts_l)
            max_x_l = max(p.x for p in pts_l)
            min_ay_l = min(abs(p.y) for p in pts_l)
            non_cape_cnt = sum(1 for v in lverts if v.index not in cape_vi_set)
            is_leg_hole = (max_z_l < 0.44 and min_ay_l > 0.06 and max_x_l > -0.055 and non_cape_cnt >= max(3, int(len(lverts) * 0.4)))
            # Back/side torso hole: non-cape body vertices framing torso back/sides (z in 0.34..0.78, max_x > -0.050)
            is_torso_hole = (not is_leg_hole and max_z_l < 0.78 and min_z_l > 0.34 and max_x_l > -0.050 and non_cape_cnt >= max(3, int(len(lverts) * 0.4)))
            if not (is_leg_hole or is_torso_hole):
                continue

            old_faces_here = set(bm_sep.faces)
            res_fill = bmesh.ops.triangle_fill(bm_sep, edges=loop_e, use_beauty=True)
            bm_sep.faces.ensure_lookup_table()
            new_faces_here = [nf for nf in res_fill.get("geom", []) if isinstance(nf, bmesh.types.BMFace) and nf.is_valid]
            if not new_faces_here:
                new_faces_here = [nf for nf in bm_sep.faces if nf not in old_faces_here and nf.is_valid]
            if not new_faces_here and len(loop_e) <= 8:
                res_ctx = bmesh.ops.contextual_create(bm_sep, geom=loop_e)
                bm_sep.faces.ensure_lookup_table()
                new_faces_here = [nf for nf in res_ctx.get("faces", []) if isinstance(nf, bmesh.types.BMFace) and nf.is_valid]
                if not new_faces_here:
                    new_faces_here = [nf for nf in bm_sep.faces if nf not in old_faces_here and nf.is_valid]
            if new_faces_here:
                # Re-ensure back-torso vertices along filled loop aren't left in Cape_* so back armor moves with Spine/Hips!
                if is_torso_hole:
                    vg_sp = thor_mesh.vertex_groups.get("mixamorig:Spine")
                    vg_sp1 = thor_mesh.vertex_groups.get("mixamorig:Spine1")
                    for v in lverts:
                        if v.index in cape_vi_set:
                            cape_vi_set.discard(v.index)
                            for vg_c in (vg_cu, vg_cl):
                                if vg_c:
                                    vg_c.remove([v.index])
                            vz = (mmw @ v.co).z
                            if vz < 0.54 and vg_hips:
                                vg_hips.add([v.index], 1.0, 'REPLACE')
                            elif vz < 0.61 and vg_sp:
                                vg_sp.add([v.index], 1.0, 'REPLACE')
                            elif vz < 0.67 and vg_sp1:
                                vg_sp1.add([v.index], 1.0, 'REPLACE')
                            elif vg_sp2:
                                vg_sp2.add([v.index], 1.0, 'REPLACE')
                for nf in new_faces_here:
                    nf.material_index = 0
                    nf.smooth = True
                    if uv_layer_bm:
                        for nl in nf.loops:
                            if is_torso_hole:
                                nl[uv_layer_bm].uv = (0.9751, 0.1323)
                            else:
                                copied = False
                                for ol in nl.vert.link_loops:
                                    if ol.face in old_faces_here:
                                        nl[uv_layer_bm].uv = ol[uv_layer_bm].uv.copy()
                                        copied = True
                                        break
                                if not copied:
                                    nl[uv_layer_bm].uv = (0.585, 0.03)
                if is_leg_hole:
                    sealed_legs += len(loop_e)
                else:
                    sealed_torso += len(loop_e)

        log(f"Sealed holes via triangle_fill: boot_edges={sealed_legs}, torso_back_edges={sealed_torso}")

        # Keep lower cape tucked closely down back (only 1.5mm hem offset below calves z < 0.36) so side profile has zero gap!
        for v in bm_sep.verts:
            if v.is_valid and v.index in cape_vi_set:
                w = mmw @ v.co
                if w.z < 0.36:
                    t_back = min(1.0, (0.36 - w.z) / 0.24)
                    v.co = mmw.inverted() @ (w + Vector((-0.002 * t_back, 0.0, 0.0)))
        bm_sep.normal_update()
        bm_sep.to_mesh(thor_mesh.data)
        thor_mesh.data.update()
    bm_sep.free()

    log(f"Cleaned weights: head_rigid={head_rigid}, head_collar={head_collar}, cape_verts={cape_reweighted}, severed_bridge_faces={len(bridge_faces)}")

# ==============================================================================
# BUILD MJOLNIR + ELECTRIC CURRENT ARCS IN BLENDER
# ==============================================================================
def build_mjolnir_and_arcs(arm, grip_p0, grip_p1, head_dir, long_axis, rune_normal):
    """
    Constructs high-detail Uru metal Mjolnir with glowing Nordic runes, leather handle wrap,
    steel pommel + eyelet + braided strap, plus 3D jagged electric current tendrils around the head.
    Local space of Mjolnir_Root:
      +Z = along handle shaft toward head
      -Z = along handle shaft toward steel pommel & leather strap loop
      +Y = hammer head long striking face axis (distal)
      +X = rune side face normal (palm normal)
    """
    mat_uru = make_pbr_mat("Mjolnir_Uru_Metal", (0.13, 0.15, 0.20), metallic=0.88, roughness=0.32)
    mat_steel = make_pbr_mat("Mjolnir_Steel_Polished", (0.38, 0.42, 0.50), metallic=0.92, roughness=0.22)
    mat_leather = make_pbr_mat("Mjolnir_Leather_Grip", (0.14, 0.065, 0.028), metallic=0.05, roughness=0.68)
    mat_strap = make_pbr_mat("Mjolnir_Leather_Strap", (0.11, 0.050, 0.022), metallic=0.04, roughness=0.72)
    mat_runes = make_pbr_mat("Mjolnir_Runes_Glow", (0.05, 0.48, 0.92), metallic=0.12, roughness=0.24,
                             emission_color=(0.10, 0.64, 0.98), emission_strength=2.5)
    mat_arc = make_pbr_mat("Mjolnir_Electric_Arcs_Glow", (0.22, 0.78, 1.0), metallic=0.0, roughness=0.15,
                           emission_color=(0.18, 0.75, 1.0), emission_strength=4.2)

    # 1. Mjolnir_Hammer mesh
    mesh = bpy.data.meshes.new("Mjolnir_Hammer_Mesh")
    obj = bpy.data.objects.new("Mjolnir_Hammer", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in (mat_uru, mat_steel, mat_leather, mat_strap, mat_runes):
        obj.data.materials.append(m)

    bm = bmesh.new()

    def add_box_part(center, size, mat_idx, rot_euler=(0, 0, 0)):
        m = Matrix.Translation(center) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx
                f.smooth = False

    def add_cyl_part(p_start, p_end, r0, r1, segs, mat_idx):
        axis = Vector(p_end) - Vector(p_start)
        length = axis.length
        if length < 1e-6:
            return
        mid = (Vector(p_start) + Vector(p_end)) * 0.5
        q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
        m = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx
                f.smooth = True

    def add_torus_tube(pts, tube_r, segs_ring, mat_idx, closed=True):
        n = len(pts)
        rings = []
        for i in range(n):
            p = Vector(pts[i])
            p_prev = Vector(pts[(i - 1) % n]) if closed else Vector(pts[max(0, i - 1)])
            p_next = Vector(pts[(i + 1) % n]) if closed else Vector(pts[min(n - 1, i + 1)])
            t = (p_next - p_prev).normalized()
            up = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
            u = t.cross(up).normalized()
            v = t.cross(u).normalized()
            ring = [bm.verts.new(p + u * (tube_r * math.cos(2 * math.pi * k / segs_ring)) + v * (tube_r * math.sin(2 * math.pi * k / segs_ring)))
                    for k in range(segs_ring)]
            rings.append(ring)
        lim = n if closed else n - 1
        for i in range(lim):
            j = (i + 1) % n
            for k in range(segs_ring):
                kn = (k + 1) % segs_ring
                f = bm.faces.new((rings[i][k], rings[j][k], rings[j][kn], rings[i][kn]))
                f.material_index = mat_idx
                f.smooth = True

    # Handle shaft centered at Z=0 inside curled right hand pocket; extended down to -0.072 for clean two-handed Ground-Breaker grip
    add_cyl_part((0, 0, -0.072), (0, 0, 0.046), 0.0080, 0.0076, 16, mat_idx=2)

    # Spiral leather grip rings along shaft
    for k in range(8):
        zk = -0.058 + k * 0.013
        ring_pts = [(0.0082 * math.cos(2 * math.pi * i / 14), 0.0082 * math.sin(2 * math.pi * i / 14), zk + 0.0012 * math.sin(2 * math.pi * i / 14))
                    for i in range(14)]
        add_torus_tube(ring_pts, 0.0014, 6, mat_idx=3, closed=True)

    # Stepped polished steel collar below hammer head
    add_cyl_part((0, 0, 0.044), (0, 0, 0.056), 0.0098, 0.0128, 16, mat_idx=1)
    add_cyl_part((0, 0, 0.056), (0, 0, 0.062), 0.0138, 0.0145, 16, mat_idx=1)

    # Heavy steel pommel at hilt bottom (-Z) + eyelet + braided strap loop (used in Pommel Thrust & Vortex Spin!)
    add_cyl_part((0, 0, -0.072), (0, 0, -0.083), 0.0102, 0.0124, 16, mat_idx=1)
    add_cyl_part((0, 0, -0.083), (0, 0, -0.088), 0.0124, 0.0085, 16, mat_idx=1)
    eyelet_pts = [(0.0055 * math.cos(2 * math.pi * i / 12), 0.0, -0.091 + 0.0055 * math.sin(2 * math.pi * i / 12)) for i in range(12)]
    add_torus_tube(eyelet_pts, 0.0016, 6, mat_idx=1, closed=True)

    # Braided leather wrist/spin strap loop extending from Z=-0.091 to Z=-0.125
    strap_pts = []
    for i in range(20):
        ang = 2 * math.pi * i / 20
        sx = 0.004 * math.sin(ang)
        sy = 0.0105 * math.sin(ang)
        sz = -0.108 + 0.017 * math.cos(ang)
        strap_pts.append((sx, sy, sz))
    add_torus_tube(strap_pts, 0.0030, 8, mat_idx=3, closed=True)

    # Chamfered octagonal Uru hammer head centered at Z = +0.092
    # Main Uru core block (0.060 X x 0.112 Y x 0.060 Z)
    cz = 0.092
    add_box_part((0, 0, cz), (0.058, 0.106, 0.058), mat_idx=0)
    # 4 diagonal chamfer bevel plates along Y
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_box_part((sx * 0.023, 0, cz + sz * 0.023), (0.017, 0.108, 0.017), mat_idx=1, rot_euler=(0, math.pi / 4, 0))
    # Front & Back striking end caps (+Y and -Y) with beveled rim
    for sy in (-1, 1):
        add_box_part((0, sy * 0.056, cz), (0.052, 0.010, 0.052), mat_idx=1)
        add_box_part((0, sy * 0.062, cz), (0.044, 0.006, 0.044), mat_idx=0)
    # Top crown cap (+Z)
    add_box_part((0, 0, cz + 0.0305), (0.036, 0.088, 0.005), mat_idx=1)

    # Sleek Glowing Engraved Nordic Rune Panels (deep dark steel bezel + slim glowing cyan Nordic rune glyphs)
    for sx in (-1, 1):
        rx = sx * 0.0295
        # Dark beveled steel inset frame
        add_box_part((rx, 0, cz), (0.0008, 0.082, 0.036), mat_idx=1)
        for ry_off, tilt in [(-0.024, 0.42), (-0.008, -0.42), (0.008, 0.0), (0.024, 0.48)]:
            add_box_part((rx + sx * 0.0007, ry_off, cz), (0.0012, 0.0014, 0.017), mat_idx=4, rot_euler=(tilt, 0, 0))
            add_box_part((rx + sx * 0.0007, ry_off + 0.004, cz + 0.002), (0.0012, 0.007, 0.0012), mat_idx=4, rot_euler=(-0.5, 0, 0))
    # Glowing rune ring around collar
    collar_rune_pts = [(0.0146 * math.cos(2 * math.pi * i / 16), 0.0146 * math.sin(2 * math.pi * i / 16), 0.059) for i in range(16)]
    add_torus_tube(collar_rune_pts, 0.0009, 6, mat_idx=4, closed=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    # 2. Mjolnir_Electric_Arcs mesh (fine, sharp jagged lightning tendrils hugging Mjolnir head)
    def build_arc_cluster(name, seed_offset, bone_name):
        m_arc = bpy.data.meshes.new(name + "_Mesh")
        o_arc = bpy.data.objects.new(name, m_arc)
        bpy.context.scene.collection.objects.link(o_arc)
        o_arc.data.materials.append(mat_arc)

        bm_a = bmesh.new()
        arc_paths = []
        if seed_offset == 0:
            arc_paths.append([
                (0.031, -0.052, cz + 0.008),
                (0.036, -0.036, cz + 0.020),
                (0.033, -0.020, cz + 0.006),
                (0.038, -0.004, cz + 0.022),
                (0.032, 0.012, cz + 0.008),
                (0.037, 0.030, cz + 0.024),
                (0.031, 0.048, cz + 0.010),
            ])
            arc_paths.append([
                (-0.031, -0.048, cz - 0.006),
                (-0.037, -0.030, cz - 0.020),
                (-0.032, -0.012, cz - 0.004),
                (-0.038, 0.008, cz - 0.018),
                (-0.033, 0.026, cz + 0.004),
                (-0.036, 0.044, cz - 0.014),
                (-0.030, 0.056, cz - 0.002),
            ])
            arc_paths.append([
                (0.008, -0.062, cz + 0.006),
                (0.020, -0.045, cz + 0.033),
                (0.002, -0.022, cz + 0.036),
                (-0.016, 0.004, cz + 0.032),
                (0.006, 0.028, cz + 0.035),
                (-0.010, 0.050, cz + 0.028),
            ])
        else:
            arc_paths.append([
                (0.031, -0.050, cz - 0.010),
                (0.037, -0.032, cz - 0.022),
                (0.032, -0.012, cz - 0.005),
                (0.038, 0.008, cz - 0.020),
                (0.032, 0.028, cz - 0.004),
                (0.037, 0.044, cz - 0.018),
                (0.030, 0.056, cz + 0.004),
            ])
            arc_paths.append([
                (-0.031, -0.048, cz + 0.012),
                (-0.036, -0.028, cz + 0.024),
                (-0.032, -0.008, cz + 0.008),
                (-0.038, 0.012, cz + 0.022),
                (-0.032, 0.032, cz + 0.006),
                (-0.037, 0.048, cz + 0.018),
                (-0.030, 0.056, cz + 0.004),
            ])
            arc_paths.append([
                (0.010, 0.014, 0.058),
                (0.020, 0.028, 0.066),
                (0.028, 0.044, cz - 0.012),
                (0.012, 0.060, cz + 0.006),
            ])

        for path in arc_paths:
            rings = []
            tube_r = 0.00075
            for i, pt in enumerate(path):
                p = Vector(pt)
                p_prev = Vector(path[max(0, i - 1)])
                p_next = Vector(path[min(len(path) - 1, i + 1)])
                t = (p_next - p_prev).normalized()
                up = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
                u = t.cross(up).normalized()
                v = t.cross(u).normalized()
                r_here = tube_r * (0.45 if i in (0, len(path) - 1) else 1.0)
                ring = [bm_a.verts.new(p + u * (r_here * math.cos(2 * math.pi * k / 5)) + v * (r_here * math.sin(2 * math.pi * k / 5)))
                        for k in range(5)]
                rings.append(ring)
            for i in range(len(path) - 1):
                for k in range(5):
                    kn = (k + 1) % 5
                    f = bm_a.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
                    f.material_index = 0
                    f.smooth = True

        bmesh.ops.recalc_face_normals(bm_a, faces=bm_a.faces)
        bm_a.to_mesh(m_arc)
        bm_a.free()
        return o_arc, bone_name

    arc_a, _ = build_arc_cluster("Mjolnir_Arcs_A", 0, "Mjolnir_Arc_A")
    arc_b, _ = build_arc_cluster("Mjolnir_Arcs_B", 1, "Mjolnir_Arc_B")
    return obj, arc_a, arc_b

def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_GLB)
    bpy.context.view_layer.update()

    ico = bpy.data.objects.get("Icosphere")
    if ico:
        bpy.data.objects.remove(ico, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    thor_mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    thor_mesh.name = "Thor_Body"

    mw = thor_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in thor_mesh.data.vertices)
    if abs(min_z) > 1e-4:
        arm.location.z -= min_z
        bpy.context.view_layer.update()

    # Curl right hand into grip to empirically measure pocket center & shaft axis
    amw = arm.matrix_world
    b_rh = arm.data.bones["mixamorig:RightHand"]
    b_mid1 = arm.data.bones["mixamorig:RightHandMiddle1"]
    b_idx1 = arm.data.bones["mixamorig:RightHandIndex1"]
    b_pnk1 = arm.data.bones["mixamorig:RightHandPinky1"]
    distal_rest = ((amw @ b_mid1.head_local) - (amw @ b_rh.head_local)).normalized()
    across_rest = ((amw @ b_pnk1.head_local) - (amw @ b_idx1.head_local)).normalized()
    palm_in_rest = distal_rest.cross(across_rest).normalized()

    curl_hand(arm, "Right", "grip")
    bpy.context.view_layer.update()

    pocket_pts = []
    for fname in ("Index", "Middle", "Ring", "Pinky"):
        pb1 = arm.pose.bones[f"mixamorig:RightHand{fname}1"]
        pb2 = arm.pose.bones[f"mixamorig:RightHand{fname}2"]
        pb3 = arm.pose.bones[f"mixamorig:RightHand{fname}3"]
        p = (amw @ pb1.head + amw @ pb2.head + amw @ pb2.tail + amw @ pb3.tail) * 0.25
        pocket_pts.append(p)
    grip_center = (pocket_pts[0] + pocket_pts[1] + pocket_pts[2] + pocket_pts[3]) * 0.25
    # +Z_mjolnir = Pinky -> Index (so hammer head sits on Thumb/Index side, pommel & strap on Pinky side!)
    handle_z = (pocket_pts[0] - pocket_pts[-1]).normalized()
    head_y = (distal_rest - handle_z * distal_rest.dot(handle_z)).normalized()
    rune_x = head_y.cross(handle_z).normalized()
    if rune_x.dot(palm_in_rest) < 0:
        rune_x = -rune_x
        head_y = handle_z.cross(rune_x).normalized()

    log(f"Measured Mjolnir grip_center={tuple(round(x,4) for x in grip_center)}, handle_z={tuple(round(x,4) for x in handle_z)}")

    # Add Cape_Upper, Cape_Lower, Mjolnir_Strap_Pivot, Mjolnir_Root, Mjolnir_Arc_A, Mjolnir_Arc_B in Edit Mode
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')

    eb_sp2 = arm.data.edit_bones["mixamorig:Spine2"]
    eb_cu = arm.data.edit_bones.new("Cape_Upper")
    eb_cu.parent = eb_sp2
    eb_cu.use_connect = False
    eb_cu.head = amw.inverted() @ Vector((-0.048, 0.002, 0.740))
    eb_cu.tail = amw.inverted() @ Vector((-0.072, 0.002, 0.430))

    eb_cl = arm.data.edit_bones.new("Cape_Lower")
    eb_cl.parent = eb_cu
    eb_cl.use_connect = True
    eb_cl.head = eb_cu.tail.copy()
    eb_cl.tail = amw.inverted() @ Vector((-0.088, 0.002, 0.080))

    eb_rh = arm.data.edit_bones["mixamorig:RightHand"]
    eb_piv = arm.data.edit_bones.new("Mjolnir_Strap_Pivot")
    eb_piv.parent = eb_rh
    eb_piv.use_connect = False
    eb_piv.head = amw.inverted() @ grip_center
    eb_piv.tail = amw.inverted() @ (grip_center + head_y * 0.04)
    eb_piv.align_roll(amw.inverted().to_3x3() @ handle_z)

    eb_mj = arm.data.edit_bones.new("Mjolnir_Root")
    eb_mj.parent = eb_piv
    eb_mj.use_connect = False
    eb_mj.head = amw.inverted() @ grip_center
    eb_mj.tail = amw.inverted() @ (grip_center + head_y * 0.04)
    eb_mj.align_roll(amw.inverted().to_3x3() @ handle_z)

    for arc_name in ("Mjolnir_Arc_A", "Mjolnir_Arc_B"):
        eb_a = arm.data.edit_bones.new(arc_name)
        eb_a.parent = eb_mj
        eb_a.use_connect = False
        eb_a.head = amw.inverted() @ (grip_center + handle_z * 0.092)
        eb_a.tail = amw.inverted() @ (grip_center + handle_z * 0.092 + head_y * 0.03)
        eb_a.align_roll(amw.inverted().to_3x3() @ handle_z)

    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    # Weld Tripo's unwelded UV-chart seam vertices (0.5mm) BEFORE cape/leg cleaning so cape & boot cuffs stay 100% solid!
    bm_weld = bmesh.new()
    bm_weld.from_mesh(thor_mesh.data)
    bmesh.ops.remove_doubles(bm_weld, verts=bm_weld.verts, dist=0.0005)
    bm_weld.normal_update()
    bm_weld.to_mesh(thor_mesh.data)
    thor_mesh.data.update()
    bm_weld.free()

    clean_head_and_cape_weights(arm, thor_mesh)
    reset_pose(arm)
    bpy.context.view_layer.update()

    # Build Mjolnir + Electric Arcs in Mjolnir_Root world space
    mj_bone = arm.data.bones["Mjolnir_Root"]
    mj_world = amw @ mj_bone.matrix_local
    # Ensure local Z of Mjolnir_Root aligns cleanly with handle_z (since Blender bone Y is head->tail, build matrix from (rune_x, head_y, handle_z))
    R_mj = Matrix((rune_x, head_y, handle_z)).transposed().to_4x4()
    R_mj.translation = grip_center

    mj_obj, arc_a, arc_b = build_mjolnir_and_arcs(arm, pocket_pts[0], pocket_pts[-1], handle_z, head_y, rune_x)
    for obj_p, bname in ((mj_obj, "Mjolnir_Root"), (arc_a, "Mjolnir_Arc_A"), (arc_b, "Mjolnir_Arc_B")):
        obj_p.matrix_world = R_mj
        bpy.context.view_layer.update()
        obj_p.parent = arm
        obj_p.matrix_parent_inverse = arm.matrix_world.inverted()
        vg = obj_p.vertex_groups.new(name=bname)
        vg.add([v.index for v in obj_p.data.vertices], 1.0, 'REPLACE')
        mod = obj_p.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = arm

    log(f"Loaded Thor: Armature loc={tuple(round(x,4) for x in arm.location)}, Mesh verts={len(thor_mesh.data.vertices)}, bones={len(arm.data.bones)}")
    return arm, thor_mesh, mj_obj

def set_mjolnir_strap_spin(arm, spin_deg=0.0, radial_offset=0.0):
    """
    Controls Mjolnir_Strap_Pivot & Mjolnir_Root for Mjolnir Vortex Spin:
    - radial_offset=0.092 shifts the hammer outward so Thor's fingers grip the braided leather strap loop!
    - spin_deg whirls Mjolnir around the palm/strap spin axis (Mjolnir_Strap_Pivot local X = palm normal).
    """
    pb_piv = arm.pose.bones.get("Mjolnir_Strap_Pivot")
    pb_mj = arm.pose.bones.get("Mjolnir_Root")
    if pb_piv:
        pb_piv.rotation_mode = 'QUATERNION'
        pb_piv.rotation_quaternion = Euler((math.radians(spin_deg), 0.0, 0.0), 'XYZ').to_quaternion()
    if pb_mj:
        pb_mj.location = Vector((0.0, 0.0, radial_offset))
        pb_mj.rotation_mode = 'QUATERNION'
        pb_mj.rotation_quaternion = Quaternion((1, 0, 0, 0))

def animate_electric_arcs(arm, phase_rad=0.0, scale_a=1.0, scale_b=1.0):
    for bname, ph, sc in (("Mjolnir_Arc_A", phase_rad, scale_a), ("Mjolnir_Arc_B", -phase_rad * 1.3 + 1.1, scale_b)):
        pb = arm.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Euler((0.0, ph, ph * 0.4), 'XYZ').to_quaternion()
            pb.scale = Vector((sc, sc, sc))

def set_cape_flow(arm, pitch_u=0.0, yaw_u=0.0, pitch_l=0.0, yaw_l=0.0):
    rot_local(arm, "Cape_Upper", rx_deg=pitch_u, ry_deg=0.0, rz_deg=yaw_u)
    rot_local(arm, "Cape_Lower", rx_deg=pitch_l, ry_deg=0.0, rz_deg=yaw_l)

# ==============================================================================
# NAMED POSE BUILDERS (WORLD SPACE: +X FORWARD, +Y LEFT, +Z UP, height ~0.977m)
# ==============================================================================
def pose_fighting_stance(arm, thor_mesh, breath=0.0):
    """
    Thor Fighting Stance (referencing thor.jpg):
    - Grounded Asgardian combat stance, left armored boot forward, right boot back planted flat on Z=0.
    - Proud chest slightly angled, bearded chin tucked glaring straight +X.
    - Right hand grips Mjolnir handle tightly, holding hammer poised forward-ready at chest/rib height.
    - Left arm raised in disciplined warrior guard protecting left flank/jaw.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    set_hips(arm, pos_offset_w=(0.0, 0.0, -0.022 + breath * 0.003), euler_deg=(0.0, 4.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + breath * 0.8, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + breath * 1.2, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085, 0.115, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.070, -0.125, az_r), pole_dir_w=(0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.35, 0.0))

    # Right Arm: Mjolnir poised forward-upward clear of torso/cape, rune side visible to 3/4 & side cams
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=(0.130, -0.155, 0.625 + breath * 0.005), pole_dir_w=(-0.30, -0.95, -0.45))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.92, 0.25)), max_forearm_roll_deg=36.0)
    aim_hand_frame(arm, "Right", Vector((0.88, 0.22, 0.42)), Vector((-0.25, 0.92, 0.25)))
    curl_hand(arm, "Right", "grip")

    # Left Arm: Athletic warrior guard forward-clear of chest armor
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.175, 0.125, 0.695 + breath * 0.005), pole_dir_w=(-0.25, 0.95, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0)), max_forearm_roll_deg=32.0)
    curl_hand(arm, "Left", "fist")

    set_cape_flow(arm, pitch_u=1.5 + breath * 1.0, yaw_u=6.0, pitch_l=-3.5 + breath * 1.5, yaw_l=10.0)
    animate_electric_arcs(arm, phase_rad=breath * 0.8, scale_a=0.88 + 0.10 * breath, scale_b=0.82 - 0.10 * breath)
    auto_ground_hips(arm, thor_mesh, extra_z=0.0)

def pose_mjolnir_pommel_thrust(arm, thor_mesh, f, load=0.0):
    """
    Short Shot A: Mjolnir Pommel Thrust
    Fast steel hilt thrust to the opponent's jaw!
    Thor coils back slightly, then snaps forward pitching Mjolnir so the steel pommel & eyelet jut straight into opponent's jaw!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    lunge_x = 0.11 * f - 0.02 * load
    hips_z = -0.022 - 0.015 * f - 0.008 * load
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, 4.0 + 7.0 * f, -14.0 + 26.0 * f - 10.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 6.0 * f, -14.0 + 30.0 * f - 12.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 7.0 * f, -15.0 + 34.0 * f - 14.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 8.0 * f, -16.0 + 38.0 * f - 16.0 * load))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 + 2.0 * f, -6.0 + 18.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0 + 4.0 * f))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.085 * f, 0.115, az_l), pole_dir_w=(1.0, 0.20, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.14, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.055 + 0.03 * f, -0.135, az_r), pole_dir_w=(0.95, -0.25, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.95, -0.22, 0.0))

    # Right Arm: Crisp horizontal hilt-thrust punch — steel pommel (-Z_mj) drives straight +X toward opponent's jaw clear of face!
    rot_local(arm, "mixamorig:RightShoulder", ry_deg=6.0 * f, rz_deg=-12.0 * f)
    stance_rh = Vector((0.130, -0.155, 0.625))
    load_rh = Vector((0.055, -0.175, 0.635))
    peak_rh = Vector((0.400, -0.100, 0.705))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    pole_r = Vector((-0.30, -0.95, -0.45)).lerp(Vector((0.05, -0.88, 0.25)), f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r, max_ext_ratio=0.985)
    shaft_z = Vector((-0.05, -0.25, 0.97)).lerp(Vector((-0.94, -0.12, -0.28)), f)
    head_y = Vector((0.88, 0.22, 0.42)).lerp(Vector((-0.26, 0.20, 0.94)), f)
    orient_hand_to_mjolnir(arm, shaft_z, head_y, max_forearm_roll_deg=72.0, max_wrist_roll_deg=34.0, max_wrist_tilt_deg=92.0)
    curl_hand(arm, "Right", "grip")

    # Left Arm: Counter-guard
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.155, 0.155, 0.700), pole_dir_w=(-0.30, 0.92, -0.48))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0)))
    curl_hand(arm, "Left", "fist")

    set_cape_flow(arm, pitch_u=-9.0 * f - 4.0, yaw_u=14.0 * f + 6.0, pitch_l=-14.0 * f - 5.0, yaw_l=18.0 * f + 8.0)
    animate_electric_arcs(arm, phase_rad=f * 2.5, scale_a=1.15 if f > 0.5 else 0.95, scale_b=1.12 if f > 0.5 else 0.90)
    auto_ground_hips(arm, thor_mesh, extra_z=0.0)

def pose_hammer_backhand(arm, thor_mesh, windup, strike):
    """
    Short Shot B (Alternate): Hammer Backhand
    Heavy horizontal sweep of Mjolnir across the ribs with full shoulder/torso follow-through and cape swept clear!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    s = strike
    w = windup * (1.0 - s)

    lunge_x = 0.09 * s - 0.02 * w
    hips_yaw = -14.0 - 30.0 * w + 54.0 * s
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, -0.024 - 0.014 * s), euler_deg=(0.0, 4.0 + 7.0 * s, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 7.0 * s, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 8.0 * s, hips_yaw + 10.0 * s - 8.0 * w))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 9.0 * s, hips_yaw + 22.0 * s - 14.0 * w))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 + 3.0 * s, -4.0 + 12.0 * s))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.07 * s, 0.120, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.035 + 0.02 * s, -0.145, az_r), pole_dir_w=(0.9, -0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.32, 0.0))

    stance_rh = Vector((0.130, -0.155, 0.625))
    wind_rh = Vector((0.230, 0.075, 0.640))
    mid_rh = Vector((0.410, -0.040, 0.680))
    end_rh = Vector((0.210, -0.350, 0.660))

    if s <= 0.001:
        rh_target = stance_rh.lerp(wind_rh, w)
        pole_r = Vector((-0.30, -0.95, -0.45)).lerp(Vector((-0.20, -0.60, -0.80)), w)
        palm_r = Vector((-0.25, 0.92, 0.25)).lerp(Vector((0.20, 0.25, -0.92)), w)
        dist_r = Vector((0.88, 0.22, 0.42)).lerp(Vector((0.72, 0.68, 0.15)), w)
    else:
        if s < 0.65:
            u = s / 0.65
            rh_target = wind_rh.lerp(mid_rh, u) + Vector((0.045 * math.sin(math.pi * u), -0.035 * math.sin(math.pi * u), 0.0))
        else:
            u = (s - 0.65) / 0.35
            rh_target = mid_rh.lerp(end_rh, u)
        pole_r = Vector((-0.20, -0.60, -0.80)).lerp(Vector((-0.25, -0.95, -0.35)), s)
        palm_r = Vector((0.20, 0.25, -0.92)).lerp(Vector((-0.15, 0.25, -0.95)), s)
        dist_r = Vector((0.72, 0.68, 0.15)).lerp(Vector((0.38, -0.91, 0.12)), s)

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r, max_ext_ratio=0.985)
    orient_hand_palm(arm, "Right", palm_r, max_forearm_roll_deg=44.0)
    aim_hand_frame(arm, "Right", dist_r, palm_r, max_wrist_tilt_deg=42.0)
    curl_hand(arm, "Right", "grip")

    # Left Arm: Counter-swings athletically back-left for torque balance
    lh_target = Vector((0.175, 0.125, 0.695)).lerp(Vector((0.00, 0.265, 0.650)), max(w, s))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.35, 0.90, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.25, -0.95, 0.0)))
    curl_hand(arm, "Left", "fist")

    # Sweep cape backward-left (+Y) so back right leg stays 100% clear and visible!
    set_cape_flow(arm, pitch_u=-15.0 * s - 5.0, yaw_u=22.0 * s + 8.0, pitch_l=-22.0 * s - 6.0, yaw_l=28.0 * s + 10.0)
    animate_electric_arcs(arm, phase_rad=s * 3.8, scale_a=1.18 if s > 0.3 else 0.95, scale_b=1.15 if s > 0.3 else 0.90)
    auto_ground_hips(arm, thor_mesh, extra_z=0.0)

def set_mjolnir_world_pose(arm, pos_w, dir_shaft_z_w, dir_head_y_w):
    """Places Mjolnir_Root in exact world position & orientation relative to Mjolnir_Strap_Pivot (for hammer throw & return)."""
    bpy.context.view_layer.update()
    pb = arm.pose.bones.get("Mjolnir_Root")
    if not pb or not pb.parent:
        return
    amw = arm.matrix_world
    sz = Vector(dir_shaft_z_w).normalized()
    hy = Vector(dir_head_y_w)
    hy = (hy - sz * hy.dot(sz))
    if hy.length < 1e-4:
        hy = Vector((1.0, 0.0, 0.0)) if abs(sz.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        hy = (hy - sz * hy.dot(sz))
    hy.normalize()
    rx = hy.cross(sz).normalized()
    R_des_w = Matrix((rx, hy, sz)).transposed().to_4x4()
    R_des_w.translation = Vector(pos_w)

    M_parent_curr = amw @ pb.parent.matrix
    L_rest = pb.bone.parent.matrix_local.inverted() @ pb.bone.matrix_local
    M_zero_w = M_parent_curr @ L_rest
    M_rel = M_zero_w.inverted() @ R_des_w
    pb.location = M_rel.to_translation()
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = M_rel.to_3x3().normalized().to_quaternion()
    bpy.context.view_layer.update()

def pose_mjolnir_throw(arm, thor_mesh, phase, flight_t=0.0, spin_turns=0.0, held=True):
    """
    Medium Shot A: Mjolnir Throw & Return
    Thor winds back, hurls Mjolnir end-over-end (+0.82m forward in Blender = ~1.71m in WebGL) straight into the
    opponent's chest, holds an Asgardian summon palm, and catches the spinning hammer cleanly back in his right hand!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'windup':
        w = flight_t
        hips_yaw = -14.0 - 28.0 * w
        sp2_yaw = -16.0 - 42.0 * w
        lunge_x = -0.03 * w
        lean_y = 4.0 - 6.0 * w
        set_hips(arm, pos_offset_w=(lunge_x, 0.0, -0.024), euler_deg=(0.0, lean_y, hips_yaw))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, lean_y, hips_yaw - 4.0 * w))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, lean_y + 1.0, hips_yaw - 8.0 * w))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, lean_y + 2.0, sp2_yaw))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 2.0, -6.0 + 6.0 * w))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.105, 0.120, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.085, -0.145, az_r), (0.9, -0.30, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.35, 0.0))

        rh_t = Vector((0.130, -0.155, 0.625)).lerp(Vector((-0.205, -0.320, 0.775)), w)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          rh_t, pole_dir_w=(-0.55, -0.82, -0.20), max_ext_ratio=0.985)
        orient_hand_to_mjolnir(arm,
                               target_shaft_z_w=Vector((-0.25, -0.25, 0.93)),
                               target_head_y_w=Vector((0.88, -0.35, 0.30)))
        curl_hand(arm, "Right", "grip")

        lh_t = Vector((0.175, 0.125, 0.695)).lerp(Vector((0.235, 0.145, 0.705)), w)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          lh_t, (-0.30, 0.92, -0.45))
        orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
        set_cape_flow(arm, pitch_u=-4.0 - 8.0 * w, yaw_u=8.0 - 12.0 * w, pitch_l=-8.0 - 12.0 * w, yaw_l=10.0 - 16.0 * w)
        animate_electric_arcs(arm, phase_rad=w * 1.6, scale_a=1.05 + 0.25 * w, scale_b=1.00 + 0.25 * w)
        auto_ground_hips(arm, thor_mesh, 0.0)
        return

    # Throw whip / outbound / return / catch pose
    k_fwd = 1.0 if phase in ('fly', 'hit', 'return') else flight_t
    hips_yaw = -14.0 + 36.0 * k_fwd
    sp2_yaw = -16.0 + 48.0 * k_fwd
    lunge_x = 0.075 * k_fwd
    lean_y = 4.0 + 8.0 * k_fwd
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, -0.028), euler_deg=(0.0, lean_y, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, lean_y + 2.0 * k_fwd, hips_yaw + 4.0 * k_fwd))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, lean_y + 3.0 * k_fwd, hips_yaw + 8.0 * k_fwd))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, lean_y + 4.0 * k_fwd, sp2_yaw))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 2.0, -4.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      (0.115 + 0.03 * k_fwd, 0.120, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      (-0.075 - 0.02 * k_fwd, -0.135, az_r), (0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.35, 0.0))

    if phase == 'release_snap':
        rh_t = Vector((-0.145, -0.315, 0.785)).lerp(Vector((0.265, -0.140, 0.710)), k_fwd)
        g_mode = "grip"
    elif phase in ('fly', 'hit'):
        rh_t = Vector((0.295, -0.135, 0.705))
        g_mode = "open"
    elif phase == 'return':
        rh_t = Vector((0.295, -0.135, 0.705)).lerp(Vector((0.235, -0.155, 0.700)), 1.0 - flight_t)
        g_mode = "open"
    elif phase == 'catch':
        # Absorbs caught Mjolnir smoothly back into combat guard
        rh_t = Vector((0.235, -0.155, 0.700)).lerp(Vector((0.130, -0.155, 0.625)), 1.0 - flight_t)
        g_mode = "grip"
    else:
        rh_t = Vector((0.130, -0.155, 0.625))
        g_mode = "grip"

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      rh_t, pole_dir_w=(-0.35, -0.90, -0.40), max_ext_ratio=0.988)
    orient_hand_to_mjolnir(arm,
                           target_shaft_z_w=Vector((0.40, 0.10, 0.90)) if g_mode == "grip" else Vector((0.0, 0.0, 1.0)),
                           target_head_y_w=Vector((0.90, 0.08, -0.25)) if g_mode == "grip" else Vector((0.95, 0.0, 0.25)))
    curl_hand(arm, "Right", g_mode)

    lh_t = Vector((0.145, 0.165, 0.680)).lerp(Vector((0.02, 0.245, 0.660)), 0.7 * k_fwd)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      lh_t, (-0.35, 0.90, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")

    set_cape_flow(arm, pitch_u=-8.0 * k_fwd - 2.0, yaw_u=14.0 * k_fwd, pitch_l=-12.0 * k_fwd - 4.0, yaw_l=18.0 * k_fwd)
    arc_sc = 1.55 if phase == 'hit' else (1.30 if not held else 1.10)
    animate_electric_arcs(arm, phase_rad=spin_turns * 6.28 + 1.2, scale_a=arc_sc, scale_b=arc_sc * 0.95)
    auto_ground_hips(arm, thor_mesh, 0.0)

    if not held:
        # Compute world trajectory of spinning Mjolnir: leaves outstretched palm -> rockets +0.84m into opponent chest -> boomerangs back!
        bpy.context.view_layer.update()
        amw = arm.matrix_world
        hand_release_w = Vector((0.305, -0.130, 0.705))
        hand_catch_w = Vector((0.250, -0.145, 0.700))
        opp_target_w = Vector((0.840, 0.000, 0.685))
        u = max(0.0, min(1.0, flight_t))
        if phase == 'return':
            pos_w = hand_catch_w.lerp(opp_target_w, u) + Vector((0.0, -0.055 * math.sin(math.pi * u), 0.055 * math.sin(math.pi * u)))
        else:
            pos_w = hand_release_w.lerp(opp_target_w, u) + Vector((0.0, 0.035 * math.sin(math.pi * u), 0.030 * math.sin(math.pi * u)))
        ang_rad = spin_turns * 2.0 * math.pi
        # End-over-end hammer spin around lateral Y-axis so hammer faces smash forward & spin cleanly in side camera!
        dir_head_y = Vector((math.cos(ang_rad), 0.06, -math.sin(ang_rad))).normalized()
        dir_shaft_z = Vector((math.sin(ang_rad), 0.12, math.cos(ang_rad))).normalized()
        set_mjolnir_world_pose(arm, pos_w, dir_shaft_z, dir_head_y)

def pose_mjolnir_vortex_spin(arm, thor_mesh, f, spin_turns=0.0, strap_pull=0.0):
    """
    Medium Shot B (Alternate): Mjolnir Vortex Spin
    Spins hammer rapidly by the braided leather strap (radial_offset=0.118) with cape swept cleanly away from back right leg!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    set_hips(arm, pos_offset_w=(0.06 * f, 0.0, -0.024 - 0.010 * f), euler_deg=(0.0, 5.0 + 4.0 * f, -14.0 + 18.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 4.0 * f, -14.0 + 20.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 4.0 * f, -15.0 + 22.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 4.0 * f, -16.0 + 24.0 * f))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -4.0 + 8.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.05 * f, 0.120, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.16, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.035 + 0.02 * f, -0.145, az_r), pole_dir_w=(0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.32, 0.0))

    crank = spin_turns * 2.0 * math.pi
    crank_amp = 0.022 * strap_pull
    stance_rh = Vector((0.130, -0.155, 0.625))
    spin_rh = Vector((0.285 + crank_amp * math.cos(crank), -0.255 + crank_amp * math.sin(crank), 0.775 + crank_amp * math.sin(crank)))
    rh_target = stance_rh.lerp(spin_rh, f)

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=(-0.25, -0.95, -0.45), max_ext_ratio=0.980)
    shaft_spin = Vector((-0.05, -0.25, 0.97)).lerp(Vector((0.36, -0.34, 0.87)), f)
    head_spin = Vector((0.88, 0.22, 0.42)).lerp(Vector((0.88, 0.28, -0.38)), f)
    orient_hand_to_mjolnir(arm, shaft_spin, head_spin, max_forearm_roll_deg=32.0, max_wrist_roll_deg=18.0, max_wrist_tilt_deg=26.0)
    curl_hand(arm, "Right", "strap_spin" if strap_pull > 0.3 else "grip")

    # Spin Mjolnir rapidly forward/outward by the braided leather strap (10.8cm puts strap loop Z=-0.125..-0.091 right in curled fingers!)
    set_mjolnir_strap_spin(arm, spin_deg=-spin_turns * 360.0, radial_offset=0.108 * strap_pull)

    # Left Arm: Athletic forward brace clear of chest
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.175, 0.165, 0.680), pole_dir_w=(-0.30, 0.92, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0)))
    curl_hand(arm, "Left", "fist")

    set_cape_flow(arm, pitch_u=-15.0 * f - 5.0, yaw_u=20.0 * f + 6.0, pitch_l=-22.0 * f - 6.0, yaw_l=26.0 * f + 8.0)
    animate_electric_arcs(arm, phase_rad=crank * 1.5, scale_a=1.35 * f + 0.88 * (1.0 - f), scale_b=1.30 * f + 0.82 * (1.0 - f))
    auto_ground_hips(arm, thor_mesh, extra_z=0.0)

def pose_lightning_ground_breaker(arm, thor_mesh, phase):
    """
    Long Shot A: Lightning Ground-Breaker
    Two-handed leap slamming Mjolnir into the arena floor!
    Left hand reaches directly onto Mjolnir's lower handle via 2-bone IK so both hands grip Mjolnir!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'crouch':
        set_hips(arm, pos_offset_w=(-0.02, 0.0, -0.075), euler_deg=(0.0, 14.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 16.0, -6.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 18.0, -4.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 20.0, -2.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 0.0, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.09, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.07, -0.125, az_r), (0.9, -0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.28, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.16, -0.05, 0.56), (-0.20, -0.90, -0.55))
        orient_hand_palm(arm, "Right", Vector((-0.15, 0.95, 0.20)))
        curl_hand(arm, "Right", "grip")
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.16, 0.03, 0.54), (-0.20, 0.90, -0.55))
        orient_hand_palm(arm, "Left", Vector((-0.15, -0.95, 0.20)))
        curl_hand(arm, "Left", "grip")
        set_cape_flow(arm, pitch_u=-8.0, pitch_l=-12.0)
        animate_electric_arcs(arm, phase_rad=0.6, scale_a=1.05, scale_b=1.05)
        auto_ground_hips(arm, thor_mesh, extra_z=0.0)

    elif phase in ('rise_mid', 'apex'):
        t = 0.55 if phase == 'rise_mid' else 1.0
        extra_air = 0.09 if phase == 'rise_mid' else 0.18
        set_hips(arm, pos_offset_w=(0.07 * t, 0.0, 0.02 * t), euler_deg=(0.0, -14.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -16.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -20.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -24.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -10.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 12.0 * t, 0.0))

        # Tuck knees athletically during airborne leap
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.11 * t, 0.115, 0.21 * t + az_l * (1.0 - t)), (1.0, 0.20, 0.35), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.12, 0.0), pitch_deg=24.0 * t)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.02 * t, -0.115, 0.19 * t + az_r * (1.0 - t)), (1.0, -0.20, 0.35), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.12, 0.0), pitch_deg=28.0 * t)

        # Two-handed overhead raise — Mjolnir_Root locked identity!
        rh_pos = Vector((0.08, -0.020, 0.955)) if phase == 'apex' else Vector((0.12, -0.030, 0.87))
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          rh_pos, (0.55, -0.80, 0.25), max_ext_ratio=0.985)
        orient_hand_to_mjolnir(arm, Vector((-0.10, 0.0, 0.995)), Vector((0.98, 0.0, 0.10)), max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0, max_wrist_tilt_deg=40.0)
        curl_hand(arm, "Right", "grip")

        # Clamp LeftHand cleanly onto lower extended leather shaft (-0.048m) well below RightHand
        bpy.context.view_layer.update()
        amw = arm.matrix_world
        mj_m = amw @ arm.pose.bones["Mjolnir_Root"].matrix
        shaft_low_w = mj_m @ Vector((0.0, 0.0, -0.048))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          shaft_low_w, (0.55, 0.80, 0.25), max_ext_ratio=0.985)
        orient_hand_palm(arm, "Left", Vector((0.0, -0.98, 0.15)), max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0)
        aim_hand_frame(arm, "Left", Vector((0.98, 0.0, 0.10)), Vector((0.0, -0.98, 0.15)), max_wrist_tilt_deg=40.0)
        curl_hand(arm, "Left", "grip")

        set_cape_flow(arm, pitch_u=-24.0 * t, pitch_l=-30.0 * t)
        animate_electric_arcs(arm, phase_rad=2.0 * t, scale_a=1.25, scale_b=1.25)
        auto_ground_hips(arm, thor_mesh, extra_z=extra_air)

    elif phase in ('swing_down', 'smash', 'smash_hold'):
        is_mid = phase == 'swing_down'
        t = 0.45 if is_mid else 1.0
        extra_z = 0.08 if is_mid else 0.0
        # Deep grounded superhero lunge so shoulders drop low enough for Mjolnir to slam flush onto Z=0 AND trailing toe rests cleanly!
        set_hips(arm, pos_offset_w=(0.10 * t, 0.0, -0.255 * t), euler_deg=(0.0, 38.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 46.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 54.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 62.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 26.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 10.0 * t, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.18 * t + 0.08 * (1.0 - t), 0.145, az_l), (1.0, 0.25, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.16, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.20 * t - 0.06 * (1.0 - t), -0.155, az_r + 0.004 * t), (1.0, -0.25, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.16, 0.0), pitch_deg=-44.0 * t)

        # Two-handed heroic slam straight onto Z=0 arena floor with Mjolnir_Root locked identity!
        rh_pos = Vector((0.29, -0.020, 0.34)) if is_mid else Vector((0.30, -0.015, 0.095))
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          rh_pos, (0.25, -0.80, -0.55), max_ext_ratio=0.988)
        shaft_sm = Vector((0.35, 0.0, -0.937))
        head_sm = Vector((-0.937, 0.0, -0.35))
        orient_hand_to_mjolnir(arm, shaft_sm, head_sm, max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0, max_wrist_tilt_deg=46.0)
        curl_hand(arm, "Right", "grip")

        # LeftHand stays cleanly locked onto lower leather shaft (-0.048) below RightHand!
        bpy.context.view_layer.update()
        amw = arm.matrix_world
        mj_m = amw @ arm.pose.bones["Mjolnir_Root"].matrix
        shaft_low_w = mj_m @ Vector((0.0, 0.0, -0.048))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          shaft_low_w, (0.25, 0.80, -0.55), max_ext_ratio=0.988)
        orient_hand_palm(arm, "Left", Vector((0.0, -0.98, -0.15)), max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0)
        aim_hand_frame(arm, "Left", head_sm, Vector((0.0, -0.98, -0.15)), max_wrist_tilt_deg=44.0)
        curl_hand(arm, "Left", "grip")

        # Billow cape cleanly high upward/backward so it clears Z=0!
        set_cape_flow(arm, pitch_u=-38.0 * t, pitch_l=-46.0 * t)
        animate_electric_arcs(arm, phase_rad=4.5, scale_a=1.45, scale_b=1.45)
        auto_ground_hips(arm, thor_mesh, extra_z=extra_z)

    elif phase == 'recover':
        set_hips(arm, pos_offset_w=(0.06, 0.0, -0.065), euler_deg=(0.0, 12.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 14.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 16.0, -10.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 18.0, -12.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 8.0, -4.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.11, 0.120, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.16, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.06, -0.125, az_r), (0.9, -0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.28, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.18, -0.13, 0.56), (-0.25, -0.95, -0.45))
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.92, 0.25)))
        curl_hand(arm, "Right", "grip")
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.16, 0.11, 0.64), (-0.25, 0.95, -0.45))
        orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0)))
        curl_hand(arm, "Left", "fist")
        set_cape_flow(arm, pitch_u=-10.0, pitch_l=-14.0)
        animate_electric_arcs(arm, phase_rad=5.5, scale_a=1.10, scale_b=1.05)
        auto_ground_hips(arm, thor_mesh, extra_z=0.0)

def pose_skyward_thunderstrike(arm, thor_mesh, f, coil=0.0):
    """
    Long Shot B (Alternate): Skyward Thunderstrike
    Raises hammer to the heavens, calling down a direct lightning bolt!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    c = coil * (1.0 - f)
    hips_z = -0.024 - 0.022 * c - 0.012 * f
    set_hips(arm, pos_offset_w=(0.03 * f, 0.0, hips_z), euler_deg=(0.0, 4.0 + 10.0 * c - 14.0 * f, -14.0 + 10.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 10.0 * c - 16.0 * f, -14.0 + 12.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 10.0 * c - 18.0 * f, -15.0 + 14.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 12.0 * c - 22.0 * f, -16.0 + 16.0 * f))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 - 16.0 * f, -4.0 + 8.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0 - 22.0 * f, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.04 * f, 0.125, az_l), pole_dir_w=(1.0, 0.24, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.20, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.070 - 0.02 * f, -0.135, az_r), pole_dir_w=(0.9, -0.32, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))

    # Right Arm: coils low-right -> thrusts Mjolnir STRAIGHT UP vertically toward the heavens!
    stance_rh = Vector((0.130, -0.155, 0.625))
    coil_rh = Vector((0.04, -0.195, 0.50))
    sky_rh = Vector((0.125, -0.135, 1.005))
    if c > 0.001:
        rh_target = stance_rh.lerp(coil_rh, c)
        pole_r = Vector((-0.30, -0.95, -0.45))
        palm_r = Vector((-0.25, 0.92, 0.25))
    else:
        rh_target = stance_rh.lerp(sky_rh, f)
        pole_r = Vector((-0.30, -0.95, -0.45)).lerp(Vector((0.30, -0.88, 0.35)), f)
        palm_r = Vector((-0.25, 0.92, 0.25)).lerp(Vector((0.0, 0.98, 0.12)), f)

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r, max_ext_ratio=0.988)
    if c > 0.001:
        orient_hand_palm(arm, "Right", palm_r, max_forearm_roll_deg=34.0, max_wrist_roll_deg=18.0)
    else:
        shaft_sky = Vector((-0.05, -0.25, 0.97)).lerp(Vector((0.02, -0.02, 0.999)), f)
        head_sky = Vector((0.88, 0.22, 0.42)).lerp(Vector((0.92, 0.34, 0.0)), f)
        orient_hand_to_mjolnir(arm, shaft_sky, head_sky, max_forearm_roll_deg=36.0, max_wrist_roll_deg=22.0, max_wrist_tilt_deg=70.0)
    curl_hand(arm, "Right", "grip")

    # Left Arm: Braced outward-forward lightning conduit pose (clear of chest!)
    lh_target = Vector((0.175, 0.125, 0.695)).lerp(Vector((0.205, 0.185, 0.625)), max(c, f))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.35, 0.90, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0)), max_forearm_roll_deg=44.0, max_wrist_roll_deg=30.0)
    curl_hand(arm, "Left", "fist")

    set_cape_flow(arm, pitch_u=-16.0 * f - 4.0, yaw_u=18.0 * f + 6.0, pitch_l=-22.0 * f - 5.0, yaw_l=24.0 * f + 8.0)
    animate_electric_arcs(arm, phase_rad=f * 4.5, scale_a=0.88 + 0.62 * f, scale_b=0.82 + 0.65 * f)
    auto_ground_hips(arm, thor_mesh, extra_z=0.0)

# ==============================================================================
# BUILD ALL 12 NLA CLIPS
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
        if pb.name in ("mixamorig:Hips", "Mjolnir_Root"):
            pb.keyframe_insert(data_path="location", frame=frame)
        if pb.name in ("Mjolnir_Arc_A", "Mjolnir_Arc_B"):
            pb.keyframe_insert(data_path="scale", frame=frame)

def push_action_nla(arm, act, start_f, end_f):
    set_action_auto_clamped(act)
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, start_f, act)
    strip.action_frame_start = start_f
    strip.action_frame_end = end_f
    arm.animation_data.action = None

def build_all_animations(arm, thor_mesh):
    bpy.context.scene.render.fps = 30
    if not arm.animation_data:
        arm.animation_data_create()
    az_l, az_r = get_rest_ankle_z_world(arm)

    # 0. Idle_Stance (1..48 loop)
    act_idle = bpy.data.actions.new("Idle_Stance")
    arm.animation_data.action = act_idle
    prev_q = {}
    for fr, br in [(1, 0.0), (13, 1.0), (25, 0.0), (37, -1.0), (48, 0.0)]:
        pose_fighting_stance(arm, thor_mesh, breath=br)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_idle, 1, 48)

    # 1. Mjolnir_Pommel_Thrust (1..16, peak @ f=6 = 38%)
    act_pt = bpy.data.actions.new("Mjolnir_Pommel_Thrust")
    arm.animation_data.action = act_pt
    prev_q = {}
    for fr, fv, lv in [(1, 0.0, 0.0), (2, 0.0, 0.5), (3, 0.0, 1.0), (4, 0.45, 0.0), (5, 0.85, 0.0), (6, 1.0, 0.0), (7, 0.92, 0.0), (10, 0.45, 0.0), (13, 0.14, 0.0), (16, 0.0, 0.0)]:
        pose_mjolnir_pommel_thrust(arm, thor_mesh, fv, load=lv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_pt, 1, 16)

    # 2. Hammer_Backhand (1..18, windup @ f=4, sweep impact @ f=8 = 44%)
    act_hb = bpy.data.actions.new("Hammer_Backhand")
    arm.animation_data.action = act_hb
    prev_q = {}
    for fr, wv, sv in [(1, 0.0, 0.0), (2, 0.55, 0.0), (4, 1.0, 0.0), (6, 0.0, 0.35), (8, 0.0, 0.68), (10, 0.0, 1.0), (13, 0.0, 0.55), (16, 0.0, 0.16), (18, 0.0, 0.0)]:
        if fr in (1, 18):
            pose_fighting_stance(arm, thor_mesh, 0.0)
        else:
            pose_hammer_backhand(arm, thor_mesh, wv, sv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_hb, 1, 18)

    # 3. Mjolnir_Throw (1..22, windup @ f=4, release @ f=6, HIT opponent @ f=10 (45%), boomerang return @ f=11..15, catch @ f=16 -> stance @ f=22)
    act_mt = bpy.data.actions.new("Mjolnir_Throw")
    arm.animation_data.action = act_mt
    prev_q = {}
    for fr, ph, ft, turns, held in [
        (1,  'stance',       0.00, 0.00, True),
        (2,  'windup',       0.55, 0.00, True),
        (4,  'windup',       1.00, 0.00, True),
        (5,  'release_snap', 0.68, 0.05, True),
        (6,  'fly',          0.12, 0.25, False),
        (7,  'fly',          0.38, 0.50, False),
        (8,  'fly',          0.66, 0.75, False),
        (9,  'fly',          0.90, 1.00, False),
        (10, 'hit',          1.00, 1.25, False),
        (11, 'return',       0.92, 1.50, False),
        (12, 'return',       0.68, 1.75, False),
        (13, 'return',       0.45, 2.00, False),
        (14, 'return',       0.22, 2.25, False),
        (15, 'return',       0.06, 2.50, False),
        (16, 'catch',        0.85, 2.50, True),
        (18, 'catch',        0.35, 2.50, True),
        (22, 'stance',       0.00, 2.50, True),
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, thor_mesh, 0.0)
        else:
            pose_mjolnir_throw(arm, thor_mesh, ph, flight_t=ft, spin_turns=turns, held=held)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_mt, 1, 22)

    # 4. Mjolnir_Vortex_Spin (1..24, smooth 90-deg keyframe steps across f=5..18 so GLTF never hits 180-deg flip)
    act_vs = bpy.data.actions.new("Mjolnir_Vortex_Spin")
    arm.animation_data.action = act_vs
    prev_q = {}
    for fr, fv, turns, pull in [
        (1, 0.0, 0.0, 0.0),
        (3, 0.65, 0.0, 0.55),
        (5, 1.0, 0.00, 1.0),
        (6, 1.0, 0.25, 1.0),
        (7, 1.0, 0.50, 1.0),
        (8, 1.0, 0.75, 1.0),
        (9, 1.0, 1.00, 1.0),
        (10, 1.0, 1.25, 1.0),
        (11, 1.0, 1.50, 1.0),
        (12, 1.0, 1.75, 1.0),
        (13, 1.0, 2.00, 1.0),
        (14, 1.0, 2.25, 1.0),
        (15, 1.0, 2.50, 1.0),
        (16, 1.0, 2.75, 1.0),
        (17, 1.0, 3.00, 1.0),
        (18, 1.0, 3.25, 1.0),
        (20, 0.55, 3.25, 0.45),
        (24, 0.0, 3.25, 0.0),
    ]:
        if fr in (1, 24):
            pose_fighting_stance(arm, thor_mesh, 0.0)
        else:
            pose_mjolnir_vortex_spin(arm, thor_mesh, fv, spin_turns=turns, strap_pull=pull)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_vs, 1, 24)

    # 5. Lightning_Ground_Breaker (1..26, apex @ f=9, floor slam @ f=14 = 54%)
    act_lgb = bpy.data.actions.new("Lightning_Ground_Breaker")
    arm.animation_data.action = act_lgb
    prev_q = {}
    for fr, ph in [
        (1, 'stance'), (4, 'crouch'), (6, 'rise_mid'), (9, 'apex'), (11, 'apex'),
        (12, 'swing_down'), (14, 'smash'), (17, 'smash_hold'), (20, 'recover'), (26, 'stance')
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, thor_mesh, 0.0)
        else:
            pose_lightning_ground_breaker(arm, thor_mesh, ph)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_lgb, 1, 26)

    # 6. Skyward_Thunderstrike (1..26, coil @ f=4, skyward lightning peak @ f=12..15)
    act_st = bpy.data.actions.new("Skyward_Thunderstrike")
    arm.animation_data.action = act_st
    prev_q = {}
    for fr, fv, cv in [
        (1, 0.0, 0.0), (4, 0.0, 1.0), (8, 0.62, 0.0), (11, 0.96, 0.0), (13, 1.0, 0.0),
        (16, 0.98, 0.0), (20, 0.50, 0.0), (23, 0.18, 0.0), (26, 0.0, 0.0)
    ]:
        if fr in (1, 26):
            pose_fighting_stance(arm, thor_mesh, 0.0)
        else:
            pose_skyward_thunderstrike(arm, thor_mesh, fv, coil=cv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_st, 1, 26)

    # 7. Walk_Stride (1..20 loop)
    act_walk = bpy.data.actions.new("Walk_Stride")
    arm.animation_data.action = act_walk
    prev_q = {}
    for fr, stride in [(1, 1.0), (6, 0.0), (11, -1.0), (16, 0.0), (20, 1.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0.0, 0.0, -0.020 + abs(stride) * 0.008), euler_deg=(0.0, 5.0, -4.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 6.0, -5.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 7.0, -6.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 8.0, -7.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -3.0 * stride))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.08 * stride, 0.105, az_l + max(0.0, -stride) * 0.025), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.14, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.08 * stride, -0.105, az_r + max(0.0, stride) * 0.025), (1.0, -0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.14, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.08 - 0.05 * stride, 0.165, 0.56), (-0.25, 0.95, -0.45))
        orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.08 + 0.04 * stride, -0.165, 0.57), (-0.25, -0.95, -0.45))
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.94, 0.20))); curl_hand(arm, "Right", "grip")
        set_cape_flow(arm, pitch_u=-8.0 - 3.0 * abs(stride), yaw_u=4.0 * stride, pitch_l=-12.0 - 4.0 * abs(stride), yaw_l=6.0 * stride)
        animate_electric_arcs(arm, phase_rad=fr * 0.4, scale_a=0.88, scale_b=0.84)
        auto_ground_hips(arm, thor_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_walk, 1, 20)

    # 8. Hit_Light (1..10)
    act_hl = bpy.data.actions.new("Hit_Light")
    arm.animation_data.action = act_hl
    prev_q = {}
    pose_fighting_stance(arm, thor_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.025, 0.0, -0.025), euler_deg=(0.0, -4.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -5.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -7.0, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -9.0, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -8.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -10.0, 2.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.080, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.075, -0.125, az_r), (0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.35, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.14, 0.135, 0.71), (-0.25, 0.92, -0.45))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.09, -0.175, 0.62), (-0.30, -0.95, -0.45))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.92, 0.25))); curl_hand(arm, "Right", "grip")
    set_cape_flow(arm, pitch_u=-10.0, pitch_l=-14.0)
    auto_ground_hips(arm, thor_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 4)
    pose_fighting_stance(arm, thor_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 10)
    push_action_nla(arm, act_hl, 1, 10)

    # 9. Hit_Heavy (1..16)
    act_hh = bpy.data.actions.new("Hit_Heavy")
    arm.animation_data.action = act_hh
    prev_q = {}
    pose_fighting_stance(arm, thor_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.06, 0.0, -0.042), euler_deg=(0.0, -14.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -16.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -19.0, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -22.0, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -16.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -18.0, 2.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.070, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.085, -0.125, az_r), (0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.35, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.08, 0.175, 0.72), (-0.30, 0.92, -0.40))
    orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.03, -0.195, 0.65), (-0.35, -0.95, -0.40))
    orient_hand_palm(arm, "Right", Vector((-0.25, 0.92, 0.25))); curl_hand(arm, "Right", "grip")
    set_cape_flow(arm, pitch_u=-16.0, pitch_l=-20.0)
    auto_ground_hips(arm, thor_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 6)
    pose_fighting_stance(arm, thor_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 16)
    push_action_nla(arm, act_hh, 1, 16)

    # 10. Knockout (1..24): Ground collapse flush on Z=0
    act_ko = bpy.data.actions.new("Knockout")
    arm.animation_data.action = act_ko
    prev_q = {}
    pose_fighting_stance(arm, thor_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    for fr, t in [(4, 0.20), (8, 0.45), (12, 0.72), (16, 0.90), (24, 1.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(-0.10 * t, 0.0, -0.02 - 0.45 * t), euler_deg=(0.0, -86.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -88.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -89.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -89.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -80.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -68.0 * t, 0.0))
        lf_t = Vector((0.085, 0.115, az_l)).lerp(Vector((0.37, 0.145, 0.050)), t)
        rf_t = Vector((-0.070, -0.125, az_r)).lerp(Vector((0.34, -0.150, 0.050)), t)
        l_pole = Vector((1.0, 0.22, 0.1)).lerp(Vector((0.18, 0.35, 0.90)), t)
        r_pole = Vector((0.9, -0.30, 0.1)).lerp(Vector((0.18, -0.35, 0.90)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", lf_t, l_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0), pitch_deg=-58.0 * t)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", rf_t, r_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.22, 0.0), pitch_deg=-58.0 * t)
        lh_t = Vector((0.175, 0.125, 0.695)).lerp(Vector((-0.04, 0.285, 0.055)), t)
        rh_t = Vector((0.130, -0.155, 0.625)).lerp(Vector((-0.01, -0.385, 0.055)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", lh_t, (-0.15, 0.95, 0.55))
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", rh_t, (-0.15, -0.95, 0.55))
        orient_hand_palm(arm, "Right", Vector((-0.25, 0.92, 0.25)).lerp(Vector((0.25, 0.35, 0.88)), t))
        pb_mj_ko = arm.pose.bones.get("Mjolnir_Root")
        if pb_mj_ko:
            pb_mj_ko.rotation_mode = 'QUATERNION'
            pb_mj_ko.rotation_quaternion = Euler((math.radians(-24.0 * t), math.radians(16.0 * t), math.radians(-22.0 * t)), 'XYZ').to_quaternion()
        curl_hand(arm, "Right", "grip")
        # Keep cape flat underneath reclined shoulders so Thor settles horizontally onto Z=0 instead of tilting like a ramp!
        set_cape_flow(arm, pitch_u=-6.0 * t, pitch_l=-2.0 * t)
        animate_electric_arcs(arm, phase_rad=0.0, scale_a=max(0.01, 0.85 * (1.0 - t)), scale_b=max(0.01, 0.85 * (1.0 - t)))
        auto_ground_hips(arm, thor_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_ko, 1, 24)

    # 11. Victory_Stance (1..36 loop): Heroic 45-deg outward diagonal triumph salute with belt-brace left fist (distinct from Skyward!)
    act_vic = bpy.data.actions.new("Victory_Stance")
    arm.animation_data.action = act_vic
    prev_q = {}
    for fr, br in [(1, 0.0), (18, 1.0), (36, 0.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0.02, 0.0, -0.020), euler_deg=(0.0, -3.0 - 2.0 * br, -18.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -4.0 - 2.0 * br, -18.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -5.0 - 2.0 * br, -18.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -6.0 - 3.0 * br, -18.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -4.0 - 2.0 * br, -6.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0 - 2.0 * br, 6.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.095, 0.130, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.065, -0.140, az_r), (1.0, -0.25, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.28, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.32, -0.315, 0.785 + 0.015 * br), (0.30, -0.88, -0.15), max_ext_ratio=0.985)
        orient_hand_palm(arm, "Right", Vector((0.20, 0.94, -0.20)))
        aim_hand_frame(arm, "Right", Vector((0.62, -0.58, 0.52)), Vector((0.20, 0.94, -0.20)), max_wrist_tilt_deg=38.0)
        curl_hand(arm, "Right", "grip")
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.11, 0.155, 0.495), (-0.30, 0.95, -0.45))
        orient_hand_palm(arm, "Left", Vector((-0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
        set_cape_flow(arm, pitch_u=-12.0 - 4.0 * br, yaw_u=10.0, pitch_l=-16.0 - 5.0 * br, yaw_l=14.0)
        animate_electric_arcs(arm, phase_rad=br * 3.14, scale_a=1.18 + 0.15 * br, scale_b=1.18 - 0.10 * br)
        auto_ground_hips(arm, thor_mesh, 0.0)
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

def check_ground_and_joints(arm, thor_mesh):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = thor_mesh.evaluated_get(depsgraph)
    mw = eval_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in eval_mesh.data.vertices)
    elb_l = get_joint_angle_deg(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm")
    elb_r = get_joint_angle_deg(arm, "mixamorig:RightArm", "mixamorig:RightForeArm")
    knee_l = get_joint_angle_deg(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg")
    knee_r = get_joint_angle_deg(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg")
    return min_z, elb_l, elb_r, knee_l, knee_r

def audit_all_clips(arm, thor_mesh):
    scene = bpy.context.scene
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    clips = [
        ("Idle_Stance", 1, 48),
        ("Mjolnir_Pommel_Thrust", 1, 16),
        ("Hammer_Backhand", 1, 18),
        ("Mjolnir_Throw", 1, 22),
        ("Mjolnir_Vortex_Spin", 1, 24),
        ("Lightning_Ground_Breaker", 1, 26),
        ("Skyward_Thunderstrike", 1, 26),
        ("Walk_Stride", 1, 20),
        ("Hit_Light", 1, 10),
        ("Hit_Heavy", 1, 16),
        ("Knockout", 1, 24),
        ("Victory_Stance", 1, 36),
    ]
    issues = []
    # Check rest-mesh open boundary loops on torso back & boots (excluding open cape hem)
    bm_chk = bmesh.new()
    bm_chk.from_mesh(thor_mesh.data)
    bm_chk.edges.ensure_lookup_table()
    mw_chk = thor_mesh.matrix_world
    cape_vgs = {g.index for g in thor_mesh.vertex_groups if "Cape" in g.name}
    bnd_e = [e for e in bm_chk.edges if e.is_boundary]
    adj_chk = {}
    for e in bnd_e:
        for v in e.verts:
            adj_chk.setdefault(v.index, []).append(e)
    vis_c = set()
    open_body_loops = 0
    for e in bnd_e:
        if e.index in vis_c:
            continue
        lp = []; st = [e]; vis_c.add(e.index)
        while st:
            ce = st.pop(); lp.append(ce)
            for v in ce.verts:
                for ne in adj_chk.get(v.index, ()):
                    if ne.index not in vis_c:
                        vis_c.add(ne.index); st.append(ne)
        if len(lp) >= 4:
            pts = [mw_chk @ v.co for ce in lp for v in ce.verts]
            lverts = {v.index for ce in lp for v in ce.verts}
            non_cape = sum(1 for vi in lverts if not any(gr.group in cape_vgs and gr.weight > 0.4 for gr in thor_mesh.data.vertices[vi].groups))
            if max(p.z for p in pts) < 0.76 and max(p.x for p in pts) > -0.050 and non_cape >= max(3, int(len(lverts) * 0.55)):
                open_body_loops += 1
                issues.append(f"Open body/boot boundary loop edges={len(lp)} x=({min(p.x for p in pts):.3f},{max(p.x for p in pts):.3f}) z=({min(p.z for p in pts):.3f},{max(p.z for p in pts):.3f})")
    bm_chk.free()
    log(f"Mesh open body/boot boundary loops (>=4 edges): {open_body_loops}")

    for name, sf, ef in clips:
        arm.animation_data.action = bpy.data.actions[name]
        min_z_all = 999.0
        for fr in range(sf, ef + 1):
            scene.frame_set(fr)
            min_z, el, er, kl, kr = check_ground_and_joints(arm, thor_mesh)
            min_z_all = min(min_z_all, min_z)
            if min_z < -0.015:
                issues.append(f"{name} f={fr}: min_z={min_z:.4f}")
        log(f"Audit {name} ({sf}..{ef}): min_z={min_z_all:.4f}m")
        if name == "Mjolnir_Throw":
            max_mj_x = -9.9
            catch_dist = 9.9
            for chk_f in range(sf, ef + 1):
                scene.frame_set(chk_f)
                bpy.context.view_layer.update()
                dg = bpy.context.evaluated_depsgraph_get()
                earm = arm.evaluated_get(dg)
                amw = earm.matrix_world
                mjr = amw @ earm.pose.bones["Mjolnir_Root"].head
                rh = amw @ earm.pose.bones["mixamorig:RightHand"].head
                max_mj_x = max(max_mj_x, mjr.x)
                if chk_f == 16:
                    catch_dist = (mjr - rh).length
            log(f"Mjolnir_Throw audit: max_forward_x={max_mj_x:.4f}m, f16_catch_hand_dist={catch_dist:.4f}m")
            if max_mj_x < 0.78:
                issues.append(f"Mjolnir_Throw peak reach too short: max_x={max_mj_x:.4f}m")
            if catch_dist > 0.085:
                issues.append(f"Mjolnir_Throw did not return to hand at f=16: dist={catch_dist:.4f}m")
        if name == "Knockout":
            scene.frame_set(24)
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            em = thor_mesh.evaluated_get(dg)
            emw = em.matrix_world
            mw_rest = thor_mesh.matrix_world
            rest_pts = [mw_rest @ v.co for v in thor_mesh.data.vertices]
            max_stretch = max(((emw @ em.data.vertices[e.vertices[0]].co) - (emw @ em.data.vertices[e.vertices[1]].co)).length - (rest_pts[e.vertices[0]] - rest_pts[e.vertices[1]]).length for e in em.data.edges)
            log(f"Edge stretch check {name} f=24: max_delta={max_stretch:.4f}m")
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    return issues

def render_pose_views(arm, thor_mesh, action_name, frame, prefix, views=("front", "3q_left", "right")):
    scene, cam_obj = setup_render_studio()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = bpy.data.actions[action_name]
    scene.frame_set(frame)

    min_z, el, er, kl, kr = check_ground_and_joints(arm, thor_mesh)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    hips_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Hips"].head
    log(f"[{prefix}] {action_name} f={frame}: min_z={min_z:.4f}m, elb=({el:.1f},{er:.1f}), knee=({kl:.1f},{kr:.1f})")

    def look_at(target, pos):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    is_throw_flight = ("mjolnir_throw_peak" in prefix or "mjolnir_throw_return" in prefix)
    z_c = 0.62 if ("skyward" in prefix or "apex" in prefix or "victory" in prefix) else (0.52 if is_throw_flight else 0.48)
    dist = 2.45 if is_throw_flight else (2.25 if ("skyward" in prefix or "apex" in prefix or "victory" in prefix) else 1.78)
    target = (hips_w.x + (0.36 if is_throw_flight else 0.06), 0.0, z_c)

    if "front" in views:
        look_at(target, (hips_w.x + dist, 0.0, z_c + 0.04))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_front.png")
        bpy.ops.render.render(write_still=True)

    if "3q_left" in views:
        look_at(target, (hips_w.x + dist * 0.72, dist * 0.72, z_c + 0.14))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_3q_left.png")
        bpy.ops.render.render(write_still=True)

    if "right" in views:
        look_at(target, (hips_w.x + 0.08, -dist, z_c + 0.06))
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
        arm, thor_mesh, mj_obj = setup_scene()
        build_all_animations(arm, thor_mesh)
        issues = audit_all_clips(arm, thor_mesh)
        if issues:
            log(f"AUDIT WARNINGS: {issues}")

        render_pose_views(arm, thor_mesh, "Idle_Stance", 1, "stance", views=("front", "3q_left", "right", "back"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Pommel_Thrust", 6, "pommel_thrust_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Hammer_Backhand", 4, "backhand_windup", views=("3q_left",))
        render_pose_views(arm, thor_mesh, "Hammer_Backhand", 8, "backhand_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Throw", 4, "mjolnir_throw_windup", views=("3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Throw", 10, "mjolnir_throw_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Throw", 13, "mjolnir_throw_return", views=("3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Throw", 16, "mjolnir_throw_catch", views=("3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Mjolnir_Vortex_Spin", 12, "vortex_spin_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Lightning_Ground_Breaker", 9, "ground_breaker_apex", views=("front", "3q_left"))
        render_pose_views(arm, thor_mesh, "Lightning_Ground_Breaker", 14, "ground_breaker_impact", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Skyward_Thunderstrike", 13, "skyward_peak", views=("front", "3q_left", "right"))
        render_pose_views(arm, thor_mesh, "Victory_Stance", 18, "victory", views=("front", "3q_left"))
        render_pose_views(arm, thor_mesh, "Knockout", 24, "ko", views=("3q_left", "right"))

        # Closeup of Thor's side/back ribcage + belt + cape seam (checking media_1795698958420_50af93ba angle!)
        scene, cam_obj = setup_render_studio()
        scene.render.resolution_x = 512
        scene.render.resolution_y = 512
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        arm.animation_data.action = bpy.data.actions["Idle_Stance"]
        scene.frame_set(1)
        bpy.context.view_layer.update()
        back_tgt = Vector((-0.02, -0.02, 0.59))
        cam_obj.location = Vector((-0.24, -0.46, 0.62))
        cam_obj.rotation_euler = (back_tgt - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, "stance_back_side_closeup.png")
        bpy.ops.render.render(write_still=True)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        arm_eval = arm.evaluated_get(depsgraph)
        rh_w = arm.matrix_world @ arm_eval.pose.bones["Mjolnir_Root"].head
        cam_obj.location = Vector((rh_w.x + 0.24, rh_w.y - 0.16, rh_w.z + 0.10))
        cam_obj.rotation_euler = (rh_w - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, "mjolnir_grip_closeup.png")
        bpy.ops.render.render(write_still=True)

        # Face closeup in Skyward_Thunderstrike
        arm.animation_data.action = bpy.data.actions["Skyward_Thunderstrike"]
        scene.frame_set(13)
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        arm_eval = arm.evaluated_get(depsgraph)
        head_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Head"].head
        cam_obj.location = Vector((head_w.x + 0.28, head_w.y + 0.04, head_w.z + 0.04))
        cam_obj.rotation_euler = (Vector((head_w.x + 0.02, head_w.y, head_w.z + 0.02)) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, "face_skyward.png")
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
