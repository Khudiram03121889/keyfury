import bpy
import bmesh
import math
import os
import json
import struct
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

RAW_GLB = r"D:\Keyboard stickman warrior\scratch\ironman_raw_backup.glb"
OUT_BLEND = r"D:\Keyboard stickman warrior\test_3d\IronMan_Rigged.blend"
OUT_GLB = r"D:\Keyboard stickman warrior\apps\web\public\assets\3d\characters\ironman.glb"
RENDER_DIR = r"D:\Keyboard stickman warrior\scratch\ironman_blender_renders"
DONE_MARKER = r"D:\Keyboard stickman warrior\test_3d\build_ironman_master.py.done"
LOG_PATH = r"D:\Keyboard stickman warrior\scratch\ironman_master_build.log"

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

if os.path.exists(LOG_PATH):
    os.remove(LOG_PATH)
if os.path.exists(DONE_MARKER):
    os.remove(DONE_MARKER)

def log(msg):
    s = str(msg)
    print(s)
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(s + "\n")

def make_pbr_mat(name, base_color, metallic=0.88, roughness=0.24, emission_color=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = 'BLEND'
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

def set_hips(arm, pos_offset_w=(0, 0, 0), euler_deg=(0, 0, 0), world_quat=None):
    pb = arm.pose.bones["mixamorig:Hips"]
    pb.rotation_mode = 'QUATERNION'
    R_rest = arm.data.bones["mixamorig:Hips"].matrix_local.to_quaternion().normalized()
    q_world = world_quat.normalized() if world_quat is not None else Euler(tuple(math.radians(a) for a in euler_deg), 'YXZ').to_quaternion()
    pb.rotation_quaternion = R_rest.inverted() @ q_world @ R_rest
    R3 = arm.data.bones["mixamorig:Hips"].matrix_local.to_3x3().normalized()
    pb.location = R3.inverted() @ Vector(pos_offset_w)
    bpy.context.view_layer.update()

def set_bone_world_abs(arm, bname, abs_euler_deg, world_quat=None):
    pb = arm.pose.bones[bname]
    b = arm.data.bones[bname]
    pb.rotation_mode = 'QUATERNION'
    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    R_rest = b.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    q_abs = world_quat.normalized() if world_quat is not None else Euler(tuple(math.radians(a) for a in abs_euler_deg), 'YXZ').to_quaternion()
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

def get_hand_frame_world(arm, side):
    pb_h = arm.pose.bones[f"mixamorig:{side}Hand"]
    b_mid1 = arm.pose.bones[f"mixamorig:{side}HandMiddle1"]
    b_idx1 = arm.pose.bones[f"mixamorig:{side}HandIndex1"]
    b_pnk1 = arm.pose.bones[f"mixamorig:{side}HandPinky1"]
    distal = (b_mid1.head - pb_h.head).normalized()
    across = (b_pnk1.head - b_idx1.head)
    across = (across - distal * across.dot(distal)).normalized()
    palm_in = (across.cross(distal) if side == "Left" else distal.cross(across)).normalized()
    return pb_h, distal, across, palm_in

def orient_hand_palm(arm, side, palm_target_dir_w, max_forearm_roll_deg=44.0, max_wrist_roll_deg=32.0):
    bpy.context.view_layer.update()
    pb_f = arm.pose.bones[f"mixamorig:{side}ForeArm"]
    pb_h = arm.pose.bones[f"mixamorig:{side}Hand"]
    pb_h.rotation_mode = 'QUATERNION'
    pb_h.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    _, _, _, palm_cur = get_hand_frame_world(arm, side)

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
    bpy.context.view_layer.update()
    pb_h, distal_cur, _, palm_cur = get_hand_frame_world(arm, side)

    t_dist = Vector(target_distal_w).normalized()
    q_d = distal_cur.rotation_difference(t_dist)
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
            if q_twist.angle > math.radians(42.0):
                q_twist = Quaternion(q_twist.axis, math.radians(42.0))
            R_new = q_twist.to_matrix() @ R_new

    P_curr = pb_h.parent.matrix.to_3x3().normalized()
    P_rest = pb_h.bone.parent.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ pb_h.bone.matrix_local.to_3x3().normalized()
    R_zero = (P_curr @ L_rest).normalized()
    pb_h.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
    bpy.context.view_layer.update()

def rotate_bone_world_axis(arm, bname, axis_w, deg):
    """Applies a clean rotation around an arbitrary world-space axis on top of a bone's current pose."""
    if abs(deg) < 1e-3:
        return
    bpy.context.view_layer.update()
    pb = arm.pose.bones[bname]
    pb.rotation_mode = 'QUATERNION'
    q_rot = Quaternion(Vector(axis_w).normalized(), math.radians(deg))
    R_cur = pb.matrix.to_3x3().normalized()
    R_new = q_rot.to_matrix() @ R_cur
    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = pb.bone.parent.matrix_local.to_3x3().normalized() if pb.bone.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ pb.bone.matrix_local.to_3x3().normalized()
    R_zero = (P_curr @ L_rest).normalized()
    pb.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
    bpy.context.view_layer.update()

def set_arm_forearm_twist(arm, side, forearm_roll_deg=0.0):
    """Rolls forearm around its own bone axis without crimping/twisting the wrist cuff."""
    if abs(forearm_roll_deg) < 1e-2:
        return
    pb_f = arm.pose.bones[f"mixamorig:{side}ForeArm"]
    lf_dir = (pb_f.tail - pb_f.head).normalized()
    rotate_bone_world_axis(arm, f"mixamorig:{side}ForeArm", lf_dir, forearm_roll_deg)

def curl_hand(arm, side, mode="fist"):
    """
    Iron Man's raw Tripo mesh starts in a clenched fist rest pose!
    - mode == 'fist': uses exact sculpted armored fist rest curl (zero wrist/knuckle pinching).
    - mode == 'guard': clean tactical closed combat fist with relaxed thumb alignment.
    - mode == 'open': uncurls all 4 fingers & thumb cleanly flat & fanned open to expose the glowing palm repulsor!
    """
    bpy.context.view_layer.update()
    for fname in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
        for j in (1, 2, 3):
            pb = arm.pose.bones.get(f"mixamorig:{side}Hand{fname}{j}")
            if pb:
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()
    if mode in ("fist", "guard"):
        return

    _, distal, across, palm_in = get_hand_frame_world(arm, side)

    if mode == "open":
        # Aim each phalanx directly onto exact flat-open splayed targets so ALL 5 fingers open cleanly wide!
        splay = {"Index": -0.22, "Middle": -0.05, "Ring": 0.10, "Pinky": 0.25}
        for fname in ("Index", "Middle", "Ring", "Pinky"):
            sp = splay[fname]
            tgt = (distal * math.cos(sp) + across * math.sin(sp) - palm_in * 0.12).normalized()
            for j in (1, 2, 3):
                pb_f = arm.pose.bones.get(f"mixamorig:{side}Hand{fname}{j}")
                if not pb_f:
                    continue
                bpy.context.view_layer.update()
                cur = (pb_f.tail - pb_f.head).normalized()
                q_align = cur.rotation_difference(tgt)
                R_cur = pb_f.matrix.to_3x3().normalized()
                R_new = q_align.to_matrix() @ R_cur
                P_curr = pb_f.parent.matrix.to_3x3().normalized()
                P_rest = pb_f.bone.parent.matrix_local.to_3x3().normalized()
                L_rest = P_rest.inverted() @ pb_f.bone.matrix_local.to_3x3().normalized()
                R_zero = (P_curr @ L_rest).normalized()
                pb_f.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
                bpy.context.view_layer.update()
        # Abduct thumb cleanly wide out away from open palm repulsor!
        t_dirs = (
            (distal * 0.42 - across * 0.86 - palm_in * 0.18).normalized(),
            (distal * 0.62 - across * 0.74 - palm_in * 0.14).normalized(),
            (distal * 0.78 - across * 0.56 - palm_in * 0.10).normalized(),
        )
        for j, t_dir in enumerate(t_dirs, start=1):
            pb_t = arm.pose.bones.get(f"mixamorig:{side}HandThumb{j}")
            if not pb_t:
                continue
            bpy.context.view_layer.update()
            cur = (pb_t.tail - pb_t.head).normalized()
            q_align = cur.rotation_difference(t_dir)
            R_cur = pb_t.matrix.to_3x3().normalized()
            R_new = q_align.to_matrix() @ R_cur
            P_curr = pb_t.parent.matrix.to_3x3().normalized()
            P_rest = pb_t.bone.parent.matrix_local.to_3x3().normalized()
            L_rest = P_rest.inverted() @ pb_t.bone.matrix_local.to_3x3().normalized()
            R_zero = (P_curr @ L_rest).normalized()
            pb_t.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
            bpy.context.view_layer.update()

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

def set_sidekick_boot_aligned(arm, leg_name, foot_name, toe_name, sole_target_w=(1.0, 0.0, 0.04)):
    """
    Orients Iron Man's kicking boot for Thruster Side-Kick so the armored sole & heel drive straight
    toward the opponent (+X) with toes aligned horizontally (+Y) in the same plane as the kneecap!
    """
    bpy.context.view_layer.update()
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    R_rest = b.matrix_local.to_3x3().normalized()
    toe_dir_rest = (b_toe.tail_local - b_toe.head_local)
    rest_fwd = Vector((toe_dir_rest.x, toe_dir_rest.y, 0.0)).normalized()
    rest_up = Vector((0.0, 0.0, 1.0))
    rest_side = rest_up.cross(rest_fwd).normalized()
    rest_up = rest_fwd.cross(rest_side).normalized()

    des_sole_out = Vector(sole_target_w).normalized()
    des_up = -des_sole_out  # dorsum/top of foot faces back toward Iron Man (-X)
    raw_fwd = Vector((0.0, 0.99, -0.10)).normalized()
    des_fwd = (raw_fwd - des_up * raw_fwd.dot(des_up)).normalized()
    des_side = des_up.cross(des_fwd).normalized()

    M_rest_basis = Matrix((rest_fwd, rest_side, rest_up)).transposed()
    M_des_basis = Matrix((des_fwd, des_side, des_up)).transposed()
    R_des = (M_des_basis @ M_rest_basis.inverted()) @ R_rest

    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    rot_local(arm, toe_name, rx_deg=0, ry_deg=0, rz_deg=0)
    bpy.context.view_layer.update()

def auto_ground_hips(arm, body_mesh, extra_z=0.0):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = body_mesh.evaluated_get(depsgraph)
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
# MESH WEIGHT CLEANING & MARK 85 TEXTURE CALIBRATION
# ==============================================================================
def clean_ironman_weights_and_textures(arm, body_mesh):
    mmw = body_mesh.matrix_world
    all_vgs = list(body_mesh.vertex_groups)

    pos_groups = {}
    for v in body_mesh.data.vertices:
        w = mmw @ v.co
        key = (round(w.x, 5), round(w.y, 5), round(w.z, 5))
        pos_groups.setdefault(key, []).append(v.index)

    vg_by_name = {vg.name: vg for vg in all_vgs}
    vg_head = vg_by_name.get("mixamorig:Head")
    vg_neck = vg_by_name.get("mixamorig:Neck")
    vg_hips = vg_by_name.get("mixamorig:Hips")
    upleg_l = vg_by_name.get("mixamorig:LeftUpLeg"); upleg_r = vg_by_name.get("mixamorig:RightUpLeg")
    leg_l = vg_by_name.get("mixamorig:LeftLeg"); leg_r = vg_by_name.get("mixamorig:RightLeg")
    foot_l = vg_by_name.get("mixamorig:LeftFoot"); foot_r = vg_by_name.get("mixamorig:RightFoot")
    toe_l = vg_by_name.get("mixamorig:LeftToeBase"); toe_r = vg_by_name.get("mixamorig:RightToeBase")
    vg_rfa = vg_by_name.get("mixamorig:RightForeArm"); vg_rh = vg_by_name.get("mixamorig:RightHand")
    vg_lfa = vg_by_name.get("mixamorig:LeftForeArm"); vg_lh = vg_by_name.get("mixamorig:LeftHand")

    head_rigid = 0
    for key, v_indices in pos_groups.items():
        wx, wy, wz = key
        # 1. Rigid helmet/chin/jaw lock above z=0.860 with C0 collar blend 0.836..0.860
        if abs(wy) <= 0.072 and wx >= -0.058 and wz >= 0.836 and vg_head and vg_neck:
            if wz >= 0.860:
                for vi in v_indices:
                    for vg in all_vgs:
                        vg.remove([vi])
                    vg_head.add([vi], 1.0, 'REPLACE')
                head_rigid += len(v_indices)
                continue
            else:
                alpha = (wz - 0.836) / (0.860 - 0.836)
                for vi in v_indices:
                    for vg in all_vgs:
                        vg.remove([vi])
                    vg_head.add([vi], alpha, 'REPLACE')
                    vg_neck.add([vi], 1.0 - alpha, 'REPLACE')
                continue

        # 2. Clean hip/thigh/knee/wrist isolation for high kicks and spins
        for vi in v_indices:
            v = body_mesh.data.vertices[vi]
            wmap = {vg_by_name[all_vgs[g.group].name]: g.weight for g in v.groups if g.group < len(all_vgs) and all_vgs[g.group].name in vg_by_name}
            changed = False

            # Left/Right leg smooth lateral transition below hip crease (avoid sharp creases across groin!)
            if wz < 0.485 and abs(wy) > 0.042:
                bad = (upleg_r, leg_r, foot_r, toe_r) if wy > 0.042 else (upleg_l, leg_l, foot_l, toe_l)
                for bvg in bad:
                    if bvg and bvg in wmap:
                        wmap.pop(bvg); changed = True

            # Smooth C1 smoothstep hip crease blend 0.455..0.560 into Hips (eliminates side-kick glute/hip pinch!)
            if wz > 0.455 and vg_hips:
                t_raw = max(0.0, min(1.0, (wz - 0.455) / (0.560 - 0.455)))
                t_hip = t_raw * t_raw * (3.0 - 2.0 * t_raw)
                for lg in (upleg_l, upleg_r, leg_l, leg_r, foot_l, foot_r, toe_l, toe_r):
                    if lg and lg in wmap:
                        rem = wmap.pop(lg)
                        keep = rem * (1.0 - t_hip)
                        if keep > 1e-4:
                            wmap[lg] = keep
                        wmap[vg_hips] = wmap.get(vg_hips, 0.0) + (rem - keep)
                        changed = True

            # Clean knee blend 0.255..0.305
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

            if changed:
                tot = sum(wmap.values())
                if tot < 1e-5 and vg_hips:
                    wmap = {vg_hips: 1.0}; tot = 1.0
                for vg in all_vgs:
                    vg.remove([vi])
                for vg, wt in wmap.items():
                    if wt > 1e-4:
                        vg.add([vi], wt / tot, 'REPLACE')

    # 3. Calibrate Mark 85 BaseColor texture: lift overly dark back shadows so back armor reads crimson/gunmetal cleanly
    mat = body_mesh.data.materials[0] if body_mesh.data.materials else None
    if mat and mat.use_nodes:
        img_bc = next((n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'BaseColor' in n.image.name), None)
        if img_bc:
            import numpy as np
            w_px, h_px = img_bc.size[0], img_bc.size[1]
            px = np.empty(w_px * h_px * 4, dtype=np.float32)
            img_bc.pixels.foreach_get(px)
            rgba = px.reshape((-1, 4))
            # Subtle shadow lift for dark back armor baked too black in Tripo (preserve crisp panel lines!)
            lum = rgba[:, 0] * 0.30 + rgba[:, 1] * 0.59 + rgba[:, 2] * 0.11
            mask = lum < 0.22
            lift = np.where(mask, 1.0 + (0.22 - lum) * 1.45, 1.0)
            rgba[mask, 0] = np.clip(rgba[mask, 0] * lift[mask] + 0.015, 0.0, 1.0)
            rgba[mask, 1] = np.clip(rgba[mask, 1] * lift[mask] + 0.008, 0.0, 1.0)
            rgba[mask, 2] = np.clip(rgba[mask, 2] * lift[mask] + 0.010, 0.0, 1.0)
            if img_bc.packed_file:
                img_bc.unpack(method='REMOVE')
            img_bc.pixels.foreach_set(px)
            img_bc.update()
            img_bc.scale(2048, 2048)
            tmp_jpg = os.path.join(os.path.dirname(OUT_GLB), "_ironman_basecolor_tmp.jpg")
            img_bc.filepath_raw = tmp_jpg
            img_bc.file_format = 'JPEG'
            img_bc.save()
            img_bc.reload()
            img_bc.pack()
            if os.path.exists(tmp_jpg):
                os.remove(tmp_jpg)

        # Calibrate metallic/roughness inputs cleanly
        bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            mat.name = "IronMan_Mark85_Armor"

    log(f"Cleaned Iron Man weights (rigid_head={head_rigid}) and calibrated Mark 85 PBR textures.")

# ==============================================================================
# BUILD IRON MAN WEAPON & FLIGHT DEVICES IN BLENDER
# ==============================================================================
def build_bmesh_helpers():
    def add_box(bm, center, size, mat_idx, rot_euler=(0, 0, 0)):
        m = Matrix.Translation(center) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx
                f.smooth = False

    def add_cyl(bm, p0, p1, r0, r1, segs, mat_idx, smooth=True, cap=True):
        axis = Vector(p1) - Vector(p0)
        length = axis.length
        if length < 1e-6:
            return
        mid = (Vector(p0) + Vector(p1)) * 0.5
        q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
        m = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
        ret = bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx
                f.smooth = smooth

    def add_ring(bm, center, normal, r_major, r_minor, segs_major, segs_minor, mat_idx):
        n = Vector(normal).normalized()
        up = Vector((1, 0, 0)) if abs(n.x) < 0.85 else Vector((0, 0, 1))
        u = n.cross(up).normalized()
        v = n.cross(u).normalized()
        c = Vector(center)
        rings = []
        for i in range(segs_major):
            ang = 2 * math.pi * i / segs_major
            rc = c + (u * math.cos(ang) + v * math.sin(ang)) * r_major
            rad_dir = (u * math.cos(ang) + v * math.sin(ang))
            ring = []
            for k in range(segs_minor):
                ka = 2 * math.pi * k / segs_minor
                pt = rc + (rad_dir * math.cos(ka) + n * math.sin(ka)) * r_minor
                ring.append(bm.verts.new(pt))
            rings.append(ring)
        for i in range(segs_major):
            j = (i + 1) % segs_major
            for k in range(segs_minor):
                kn = (k + 1) % segs_minor
                f = bm.faces.new((rings[i][k], rings[j][k], rings[j][kn], rings[i][kn]))
                f.material_index = mat_idx
                f.smooth = True

    return add_box, add_cyl, add_ring

def attach_mesh_to_bone(arm, obj, bone_name, world_matrix):
    obj.matrix_world = world_matrix
    bpy.context.view_layer.update()
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
    mod = obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm

def create_device_obj(name, mats):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    return obj, mesh

def build_and_rig_ironman_devices(arm, body_mesh):
    amw = arm.matrix_world
    mmw = body_mesh.matrix_world
    verts = [mmw @ v.co for v in body_mesh.data.vertices]
    polys = [list(p.vertices) for p in body_mesh.data.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)

    add_box, add_cyl, add_ring = build_bmesh_helpers()

    # Shared Mark 85 Weapon & VFX PBR Materials
    mat_titanium = make_pbr_mat("IronMan_Titanium_Trim", (0.72, 0.76, 0.82), metallic=0.95, roughness=0.18)
    mat_gunmetal = make_pbr_mat("IronMan_Gunmetal_Housing", (0.14, 0.16, 0.20), metallic=0.88, roughness=0.28)
    mat_crimson  = make_pbr_mat("IronMan_Armor_Crimson", (0.34, 0.016, 0.024), metallic=0.88, roughness=0.20)
    mat_gold     = make_pbr_mat("IronMan_Armor_Gold", (0.76, 0.54, 0.18), metallic=0.92, roughness=0.20)
    mat_bronze   = make_pbr_mat("IronMan_Nano_Bronze", (0.68, 0.39, 0.16), metallic=0.94, roughness=0.18)
    mat_seam_white = make_pbr_mat("IronMan_Seam_WhiteGlow", (0.68, 0.94, 1.0), metallic=0.05, roughness=0.10,
                                  emission_color=(0.35, 0.88, 1.0), emission_strength=4.5)
    mat_reactor  = make_pbr_mat("IronMan_Reactor_Core", (0.28, 0.94, 1.0), metallic=0.05, roughness=0.12,
                                emission_color=(0.20, 0.92, 1.0), emission_strength=4.2)
    mat_repulsor = make_pbr_mat("IronMan_Repulsor_Glow", (0.20, 0.90, 1.0), metallic=0.05, roughness=0.12,
                                emission_color=(0.15, 0.88, 1.0), emission_strength=3.8)
    mat_thruster = make_pbr_mat("IronMan_Thruster_Glow", (0.12, 0.82, 1.0), metallic=0.0, roughness=0.14,
                                emission_color=(0.12, 0.82, 1.0), emission_strength=4.8)
    mat_flame_core = make_pbr_mat("IronMan_Flame_Core", (0.68, 0.96, 1.0), metallic=0.0, roughness=0.10,
                                  emission_color=(0.35, 0.90, 1.0), emission_strength=3.2, alpha=0.52)
    mat_flame_outer = make_pbr_mat("IronMan_Flame_Outer", (0.04, 0.56, 1.0), metallic=0.0, roughness=0.22,
                                   emission_color=(0.04, 0.62, 1.0), emission_strength=1.8, alpha=0.18)
    mat_missile_tip = make_pbr_mat("IronMan_Missile_Tip", (0.72, 0.08, 0.06), metallic=0.82, roughness=0.20,
                                   emission_color=(0.9, 0.20, 0.04), emission_strength=0.35)
    mat_missile_flame = make_pbr_mat("IronMan_Missile_Exhaust", (1.0, 0.58, 0.14), metallic=0.0, roughness=0.15,
                                     emission_color=(1.0, 0.52, 0.10), emission_strength=3.6, alpha=0.48)

    # 1. Measure exact surface mounts on rest mesh
    # Chest Arc Reactor center & normal (exact symmetry center y=0.000)
    hit_ch, _, _, _ = bvh.ray_cast(Vector((0.50, 0.000, 0.740)), Vector((-1.0, 0.0, 0.0)), 1.0)
    reactor_pos = Vector((hit_ch.x + 0.0010, 0.000, 0.740))
    reactor_norm = Vector((0.945, 0.0, 0.327)).normalized()

    # Back Jet pods (V-mounted flush into upper dorsal shoulder blades)
    hit_bj_l, _, _, _ = bvh.ray_cast(Vector((-0.50, 0.046, 0.758)), Vector((1.0, 0.0, 0.0)), 1.0)
    hit_bj_r, _, _, _ = bvh.ray_cast(Vector((-0.50, -0.046, 0.758)), Vector((1.0, 0.0, 0.0)), 1.0)
    backjet_pos_l = Vector((hit_bj_l.x + 0.001, 0.046, 0.758))
    backjet_pos_r = Vector((hit_bj_r.x + 0.001, -0.046, 0.758))

    # Shoulder Micro-Missile Pods (flush-recessed inside upper shoulder seam at rest; elevates cleanly when firing)
    hit_pod_l, _, _, _ = bvh.ray_cast(Vector((-0.008, 0.102, 1.2)), Vector((0.0, 0.0, -1.0)), 1.0)
    hit_pod_r, _, _, _ = bvh.ray_cast(Vector((-0.008, -0.102, 1.2)), Vector((0.0, 0.0, -1.0)), 1.0)
    pod_pos_l = Vector((-0.008, 0.102, hit_pod_l.z - 0.0095))
    pod_pos_r = Vector((-0.008, -0.102, hit_pod_r.z - 0.0095))

    # Boot Thrusters (flush on heel/midfoot sole plane at z=+0.0005m so full ring reads without half-clip!)
    boot_pos_l = Vector((0.008, 0.098, 0.0005))
    boot_pos_r = Vector((0.008, -0.098, 0.0005))

    # Palm Repulsors: compute hand centers directly inside metacarpal palm plane (flush when hand opens!)
    palm_centers = {}
    palm_norms = {}
    palm_distals = {}
    palm_across = {}
    for side in ("Left", "Right"):
        b_h = arm.data.bones[f"mixamorig:{side}Hand"]
        b_m1 = arm.data.bones[f"mixamorig:{side}HandMiddle1"]
        b_i1 = arm.data.bones[f"mixamorig:{side}HandIndex1"]
        b_p1 = arm.data.bones[f"mixamorig:{side}HandPinky1"]
        wh = amw @ b_h.head_local
        wm1 = amw @ b_m1.head_local
        wi1 = amw @ b_i1.head_local
        wp1 = amw @ b_p1.head_local
        distal = (wm1 - wh).normalized()
        across = (wp1 - wi1)
        across = (across - distal * across.dot(distal)).normalized()
        pin = (across.cross(distal) if side == "Left" else distal.cross(across)).normalized()
        approx_p = wh.lerp(wm1, 0.54)
        palm_centers[side] = approx_p + pin * 0.0075
        palm_norms[side] = pin
        palm_distals[side] = distal
        palm_across[side] = across

    # Right knuckle flash anchor (centered in front of clenched Index2/Middle2 knuckles along distal/front punch line)
    b_ri2 = arm.data.bones["mixamorig:RightHandIndex2"]
    b_rm2 = arm.data.bones["mixamorig:RightHandMiddle2"]
    knuckle_r_pos = (amw @ b_ri2.head_local).lerp(amw @ b_rm2.head_local, 0.50) + palm_distals["Right"] * 0.010

    # 2. Create all Device Bones in Armature Edit Mode
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')

    def make_bone(name, parent_name, pos_w, dir_w, roll_ref_w, length=0.035):
        eb = arm.data.edit_bones.new(name)
        eb.parent = arm.data.edit_bones[parent_name]
        eb.use_connect = False
        eb.head = amw.inverted() @ Vector(pos_w)
        eb.tail = amw.inverted() @ (Vector(pos_w) + Vector(dir_w).normalized() * length)
        eb.align_roll(amw.inverted().to_3x3() @ Vector(roll_ref_w).normalized())
        return eb

    # Chest Arc Reactor + Unibeam (Unibeam_Beam_Root roll_ref = +X matching M_ub beam axis!)
    make_bone("ArcReactor_Root", "mixamorig:Spine2", reactor_pos, Vector((0, 1, 0)), reactor_norm)
    make_bone("Unibeam_Beam_Root", "ArcReactor_Root", reactor_pos + reactor_norm * 0.004, Vector((0, 1, 0)), Vector((1, 0, 0)))

    # Palm Repulsors + Sculpted 5-Finger Open Palm + Fist Swap Shell + Palm Blast + Knuckle Flash + Endgame Nanotech Ram
    b_rh_d = arm.data.bones["mixamorig:RightHand"]
    rh_w = amw @ b_rh_d.head_local
    b_rfa_d = arm.data.bones["mixamorig:RightForeArm"]
    rfa_head_w = amw @ b_rfa_d.head_local
    rfa_tail_w = amw @ b_rfa_d.tail_local
    rfa_dir_w = (rfa_tail_w - rfa_head_w).normalized()

    make_bone("Repulsor_L_Root", "mixamorig:LeftHand", palm_centers["Left"], palm_distals["Left"], palm_norms["Left"], 0.025)
    make_bone("Repulsor_R_Root", "mixamorig:RightHand", palm_centers["Right"], palm_distals["Right"], palm_norms["Right"], 0.025)
    make_bone("Fist_R_Shell", "mixamorig:RightHand", rh_w, palm_distals["Right"], palm_norms["Right"], 0.030)
    make_bone("OpenPalm_R_Root", "mixamorig:RightHand", rh_w, palm_distals["Right"], palm_norms["Right"], 0.030)
    make_bone("PalmBlast_R_Root", "OpenPalm_R_Root", rh_w + palm_distals["Right"] * 0.028 + palm_norms["Right"] * 0.009, palm_distals["Right"], palm_norms["Right"], 0.025)
    make_bone("KnuckleFlash_R_Root", "mixamorig:RightHand", knuckle_r_pos, Vector((0, 1, 0)), Vector((1, 0, 0)), 0.025)
    make_bone("PalmJet_L_Root", "mixamorig:LeftHand",  palm_centers["Left"],  Vector((0, 1, 0)), palm_norms["Left"],  0.025)
    make_bone("PalmJet_R_Root", "mixamorig:RightHand", palm_centers["Right"], Vector((0, 1, 0)), palm_norms["Right"], 0.025)
    ram_root_w = rfa_head_w.lerp(rfa_tail_w, 0.36)
    make_bone("NanoRam_R_Root", "mixamorig:RightForeArm", ram_root_w, Vector((0, 1, 0)), rfa_dir_w, 0.04)
    eb_lc = arm.data.edit_bones.new("LegClamp_Root")
    eb_lc.use_connect = False
    eb_lc.head = amw.inverted() @ Vector((0.0, 0.0, 0.25))
    eb_lc.tail = amw.inverted() @ Vector((0.0, 0.04, 0.25))
    eb_lc.align_roll(amw.inverted().to_3x3() @ Vector((1, 0, 0)))

    # Back Jet Pods + Flaps + Flames
    make_bone("BackJet_L_Root", "mixamorig:Spine2", backjet_pos_l, Vector((0, 1, 0)), Vector((-1, 0, 0)), 0.03)
    make_bone("BackJet_R_Root", "mixamorig:Spine2", backjet_pos_r, Vector((0, 1, 0)), Vector((-1, 0, 0)), 0.03)
    make_bone("BackJet_Flame_L_Root", "BackJet_L_Root", backjet_pos_l + Vector((-0.012, 0, -0.014)), Vector((0, 1, 0)), Vector((-0.90, 0, -0.44)), 0.03)
    make_bone("BackJet_Flame_R_Root", "BackJet_R_Root", backjet_pos_r + Vector((-0.012, 0, -0.014)), Vector((0, 1, 0)), Vector((-0.90, 0, -0.44)), 0.03)

    # Boot Thrusters + Flames
    make_bone("BootThruster_L_Root", "mixamorig:LeftFoot", boot_pos_l, Vector((0, 1, 0)), Vector((0, 0, -1)), 0.025)
    make_bone("BootThruster_R_Root", "mixamorig:RightFoot", boot_pos_r, Vector((0, 1, 0)), Vector((0, 0, -1)), 0.025)
    make_bone("BootFlame_L_Root", "BootThruster_L_Root", boot_pos_l + Vector((0, 0, -0.002)), Vector((0, 1, 0)), Vector((0, 0, -1)), 0.025)
    make_bone("BootFlame_R_Root", "BootThruster_R_Root", boot_pos_r + Vector((0, 0, -0.002)), Vector((0, 1, 0)), Vector((0, 0, -1)), 0.025)

    # Shoulder Micro-Missile Pods + Hinged Lids + 2 World-Space Homing Rockets
    make_bone("MissilePod_L_Root", "mixamorig:Spine2", pod_pos_l, Vector((0, 1, 0)), Vector((0, 0, 1)), 0.028)
    make_bone("MissilePod_R_Root", "mixamorig:Spine2", pod_pos_r, Vector((0, 1, 0)), Vector((0, 0, 1)), 0.028)
    make_bone("PodLid_L_Root", "MissilePod_L_Root", pod_pos_l + Vector((-0.018, 0, 0.008)), Vector((0, 1, 0)), Vector((0, 0, 1)), 0.020)
    make_bone("PodLid_R_Root", "MissilePod_R_Root", pod_pos_r + Vector((-0.018, 0, 0.008)), Vector((0, 1, 0)), Vector((0, 0, 1)), 0.020)

    eb_ml = arm.data.edit_bones.new("Missile_L_Root")
    eb_ml.use_connect = False
    eb_ml.head = amw.inverted() @ (pod_pos_l + Vector((0.0, 0.0, 0.005)))
    eb_ml.tail = amw.inverted() @ (pod_pos_l + Vector((0.0, 0.04, 0.005)))
    eb_ml.align_roll(amw.inverted().to_3x3() @ Vector((0, 0, 1)))

    eb_mr = arm.data.edit_bones.new("Missile_R_Root")
    eb_mr.use_connect = False
    eb_mr.head = amw.inverted() @ (pod_pos_r + Vector((0.0, 0.0, 0.005)))
    eb_mr.tail = amw.inverted() @ (pod_pos_r + Vector((0.0, 0.04, 0.005)))
    eb_mr.align_roll(amw.inverted().to_3x3() @ Vector((0, 0, 1)))

    # Kinetic Impact Shockwave Ring (upright at chest/punch level facing +X!)
    eb_sw = arm.data.edit_bones.new("Shockwave_Root")
    eb_sw.use_connect = False
    eb_sw.head = amw.inverted() @ Vector((0.68, -0.02, 0.66))
    eb_sw.tail = amw.inverted() @ Vector((0.68, 0.03, 0.66))
    eb_sw.align_roll(amw.inverted().to_3x3() @ Vector((1, 0, 0)))

    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    # Re-assign distal right fist vertices ONLY (must already carry RightHand* weight!) onto Fist_R_Shell so thigh vertices in A-pose are NEVER grabbed!
    vg_fist_r = body_mesh.vertex_groups.get("Fist_R_Shell") or body_mesh.vertex_groups.new(name="Fist_R_Shell")
    r_wrist_cuff = rfa_tail_w - rfa_dir_w * 0.010
    r_wrist_vgs = {
        vg.index: vg for vg in body_mesh.vertex_groups
        if vg.name == "mixamorig:RightHand" or vg.name.startswith("mixamorig:RightHand")
    }
    swapped_fist_v = 0
    for v in body_mesh.data.vertices:
        wpos = mmw @ v.co
        r_hand_w = sum(g.weight for g in v.groups if g.group in r_wrist_vgs)
        if r_hand_w > 0.35 and (wpos - rh_w).length < 0.095 and (wpos - r_wrist_cuff).dot(rfa_dir_w) > -0.004:
            tot_w = sum(g.weight for g in v.groups)
            for g in list(v.groups):
                if g.group in r_wrist_vgs or body_mesh.vertex_groups[g.group].name == "mixamorig:RightForeArm":
                    body_mesh.vertex_groups[g.group].remove([v.index])
            vg_fist_r.add([v.index], 1.0 if tot_w < 0.1 else tot_w, 'REPLACE')
            swapped_fist_v += 1
    log(f"Bound {swapped_fist_v} right fist vertices to Fist_R_Shell for seamless OpenPalm swap.")

    # Helper to construct clean orthonormal world frame (X, Y, Z) with +Z = normal
    def frame_from_zx(z_dir, x_hint):
        z = Vector(z_dir).normalized()
        xh = Vector(x_hint)
        x = (xh - z * xh.dot(z))
        if x.length < 1e-4:
            x = Vector((0, 1, 0)).cross(z)
        x.normalize()
        y = z.cross(x).normalized()
        return Matrix((x, y, z)).transposed().to_4x4()

    # 3A. Build Mark 85 Inverted-Triangular Shield Arc Reactor (matching ironman_mark85_reference.png!)
    arc_obj, arc_mesh = create_device_obj("IronMan_Arc_Reactor", [mat_titanium, mat_gunmetal, mat_reactor])
    bm = bmesh.new()
    # Mark 85 Reference silhouette: sleek broad-top beveled inverted triangle with inner glow ring + radial core struts
    tri_outer = [
        ( 0.000, -0.020, 0.0018), # bottom apex
        ( 0.016,  0.005, 0.0018), # upper right wing
        ( 0.013,  0.014, 0.0018), # top right chamfer
        (-0.013,  0.014, 0.0018), # top left chamfer
        (-0.016,  0.005, 0.0018), # upper left wing
    ]
    tri_inner = [(x * 0.70, (y - 0.001) * 0.70, 0.0024) for x, y, _ in tri_outer]
    tri_mid   = [(x * 0.38, (y - 0.001) * 0.38, 0.0028) for x, y, _ in tri_outer]
    tri_base  = [(x * 1.06, y * 1.06, -0.0020) for x, y, _ in tri_outer]
    vo = [bm.verts.new(p) for p in tri_outer]
    vi = [bm.verts.new(p) for p in tri_inner]
    vm = [bm.verts.new(p) for p in tri_mid]
    vb = [bm.verts.new(p) for p in tri_base]
    for i in range(5):
        j = (i + 1) % 5
        f_bezel = bm.faces.new((vo[i], vo[j], vi[j], vi[i]))
        f_bezel.material_index = 0
        f_side = bm.faces.new((vb[i], vb[j], vo[j], vo[i]))
        f_side.material_index = 1
        f_glow = bm.faces.new((vi[i], vi[j], vm[j], vm[i]))
        f_glow.material_index = 2
    vc = bm.verts.new((0.0, 0.002, 0.0030))
    for i in range(5):
        j = (i + 1) % 5
        f_core = bm.faces.new((vc, vm[i], vm[j]))
        f_core.material_index = 2
    # Add 3 delicate titanium core strut bridges matching Mark 85 reference!
    for strut_end in ((0.0, 0.013, 0.0029), (0.011, -0.004, 0.0029), (-0.011, -0.004, 0.0029)):
        add_cyl(bm, (0.0, 0.002, 0.0029), strut_end, 0.0010, 0.0008, 6, 0, smooth=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(arc_mesh); bm.free()
    M_arc = frame_from_zx(reactor_norm, Vector((0, 1, 0)))
    M_arc.translation = reactor_pos
    attach_mesh_to_bone(arm, arc_obj, "ArcReactor_Root", M_arc)

    # 3B. Build Unibeam Overdrive Feathered Translucent 32-Seg Volumetric Laser (smooth tapered core + soft plasma glow, zero plastic pipe!)
    ub_obj, ub_mesh = create_device_obj("IronMan_Unibeam_Laser", [mat_flame_core, mat_flame_outer])
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0.002), (0, 0, 0.72), 0.014, 0.020, 32, 0)
    add_cyl(bm, (0, 0, 0.001), (0, 0, 0.76), 0.026, 0.036, 32, 1)
    add_cyl(bm, (0, 0, 0.72),  (0, 0, 0.80), 0.020, 0.002, 32, 0)
    add_cyl(bm, (0, 0, 0.76),  (0, 0, 0.83), 0.036, 0.004, 32, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ub_mesh); bm.free()
    M_ub = frame_from_zx(Vector((1.0, 0.0, 0.0)), Vector((0, 1, 0)))
    M_ub.translation = reactor_pos + reactor_norm * 0.004
    attach_mesh_to_bone(arm, ub_obj, "Unibeam_Beam_Root", M_ub)

    # 3C. Build Flush Palm Repulsors + Articulated 5-Finger Mark 85 Open Hand + Tapered Open-Palm Light Beam + Radial Knuckle Flash
    for side, bname in (("Left", "Repulsor_L_Root"), ("Right", "Repulsor_R_Root")):
        rp_obj, rp_mesh = create_device_obj(f"IronMan_Repulsor_{side}", [mat_titanium, mat_repulsor])
        bm = bmesh.new()
        add_ring(bm, (0, 0, 0.0005), (0, 0, 1), 0.0080, 0.0013, 24, 6, 0)
        add_cyl(bm, (0, 0, -0.0005), (0, 0, 0.0010), 0.0072, 0.0072, 24, 1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(rp_mesh); bm.free()
        M_rp = frame_from_zx(palm_norms[side], palm_distals[side])
        M_rp.translation = palm_centers[side]
        attach_mesh_to_bone(arm, rp_obj, bname, M_rp)

    # Articulated Mark 85 5-Finger Open Right Hand (X = distal, Y = index->pinky across, Z = palm normal!)
    # Solid Mark 85 Armored Open-Palm Repulsor Hand (continuous crimson/gold armor plating, full-bodied fingers, ZERO skeletal metal rings or wrist gap!)
    oh_obj, oh_mesh = create_device_obj("IronMan_OpenPalm_R", [mat_crimson, mat_gold, mat_titanium, mat_gunmetal, mat_repulsor])
    bm = bmesh.new()
    # 1. Seamless crimson forearm-to-wrist gauntlet sleeve (-0.016 -> +0.008m) so wrist seal is 100% solid
    cuff_idx = len(bm.verts)
    add_cyl(bm, (-0.016, 0.0, 0.0), (0.004, 0.0, 0.0), 0.0170, 0.0185, 24, 0, smooth=True)
    add_cyl(bm, ( 0.000, 0.0, 0.0), (0.007, 0.0, 0.0), 0.0188, 0.0192, 24, 1, smooth=True)
    for v_c in bm.verts[cuff_idx:]:
        v_c.co.z *= 0.62
    # 2. Full-bodied contoured crimson armored metacarpal palm & dorsum (thick sculpted armor, zero hollow gaps!)
    palm_base_idx = len(bm.verts)
    add_cyl(bm, (0.004, 0.0, 0.0), (0.027, 0.0, 0.0), 0.0215, 0.0255, 24, 0, smooth=True)
    add_cyl(bm, (0.027, 0.0, 0.0), (0.045, 0.0, 0.0), 0.0255, 0.0235, 24, 0, smooth=True)
    for v_p in bm.verts[palm_base_idx:]:
        v_p.co.z *= 0.44
    # Sleek flush metallic gold dorsal knuckle bar on back (-Z) and subtle recessed dark-crimson palm trim (+Z)
    add_cyl(bm, (0.036, -0.019, -0.0075), (0.038, 0.019, -0.0075), 0.0044, 0.0044, 16, 1, smooth=True)
    # Flush glowing cyan Palm Repulsor emitter dead-center on armored palm (+Z face) with thin flush gold bezel
    add_ring(bm, (0.027, 0.0, 0.0102), (0, 0, 1), 0.0092, 0.0012, 28, 8, 1)
    add_cyl(bm,  (0.027, 0.0, 0.0092), (0.027, 0.0, 0.0110), 0.0082, 0.0082, 28, 4, smooth=True)
    # 3. Four full-volume armored Mark 85 fingers cleanly aligned without skeletal metal gaps or thin wire rods
    finger_specs = [
        (-0.0148, -11.0, (0.018, 0.014, 0.011), 0.0066), # Index
        (-0.0048,  -3.0, (0.020, 0.015, 0.012), 0.0069), # Middle
        ( 0.0052,   4.5, (0.018, 0.014, 0.011), 0.0066), # Ring
        ( 0.0148,  12.5, (0.015, 0.012, 0.009), 0.0058), # Pinky
    ]
    for yk, sp_deg, lens, rad in finger_specs:
        ang = math.radians(sp_deg)
        dir_v = Vector((math.cos(ang), math.sin(ang), -0.06)).normalized()
        p_cur = Vector((0.042, yk, 0.001))
        for seg_idx, seg_l in enumerate(lens):
            p_nxt = p_cur + dir_v * seg_l
            r0 = rad * (1.0 - 0.12 * seg_idx)
            r1 = rad * (1.0 - 0.12 * (seg_idx + 1))
            add_cyl(bm, p_cur - dir_v * 0.001, p_nxt + dir_v * 0.001, r0, r1, 16, 0, smooth=True)
            if seg_idx == 1:
                add_cyl(bm, p_cur - dir_v * 0.001, p_cur + dir_v * 0.0022, r0 * 1.01, r0 * 1.01, 16, 1, smooth=True)
            p_cur = p_nxt
            dir_v = (dir_v + Vector((0.0, 0.0, -0.07))).normalized()
    # Contoured solid crimson/gold armored Thumb cleanly abducting without exposed joints
    th_dir = Vector((0.72, -0.68, 0.08)).normalized()
    tp0 = Vector((0.011, -0.018, 0.001))
    tp1 = tp0 + th_dir * 0.019
    tp2 = tp1 + Vector((0.80, -0.58, 0.10)).normalized() * 0.016
    tp3 = tp2 + Vector((0.88, -0.44, 0.06)).normalized() * 0.012
    add_cyl(bm, tp0 - th_dir * 0.002, tp1 + th_dir * 0.001, 0.0080, 0.0070, 16, 0, smooth=True)
    add_cyl(bm, tp1, tp2, 0.0068, 0.0058, 16, 0, smooth=True)
    add_cyl(bm, tp2, tp3, 0.0056, 0.0044, 16, 0, smooth=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(oh_mesh); bm.free()
    M_oh = frame_from_zx(palm_norms["Right"], palm_distals["Right"])
    M_oh.translation = rh_w
    attach_mesh_to_bone(arm, oh_obj, "OpenPalm_R_Root", M_oh)

    # Right Open-Palm Repulsor Light Beam (tapered translucent plasma beam with feathered tip — NO flat cylinder end-cap!)
    pb_obj, pb_mesh = create_device_obj("IronMan_Palm_Blast_R", [mat_flame_core, mat_flame_outer])
    bm = bmesh.new()
    add_cyl(bm, (0, 0, -0.001), (0, 0, 0.42), 0.0075, 0.012, 32, 0)
    add_cyl(bm, (0, 0, 0.42),   (0, 0, 0.50), 0.012,  0.0015, 32, 0)
    add_cyl(bm, (0, 0, -0.002), (0, 0, 0.44), 0.014,  0.022, 32, 1)
    add_cyl(bm, (0, 0, 0.44),   (0, 0, 0.52), 0.022,  0.0025, 32, 1)
    add_cyl(bm, (0, 0, 0.000),  (0, 0, 0.045), 0.018, 0.005, 24, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(pb_mesh); bm.free()
    M_pb = frame_from_zx(palm_norms["Right"], palm_distals["Right"])
    M_pb.translation = rh_w + palm_distals["Right"] * 0.028 + palm_norms["Right"] * 0.009
    attach_mesh_to_bone(arm, pb_obj, "PalmBlast_R_Root", M_pb)

    # Realistic Movie Mark 50 Nanotech Battering-Ram (32-seg Smooth-Beveled Metallic Bronze Octa-Anvil + Bold Cyan Conduits + Deep Sculpted X-Vents)
    def build_mark50_octa_ram(bm_t, z_len=0.278, r_shroud=0.038, r_head=0.086):
        oct_rot = math.radians(22.5)
        def add_oct_bevel(z0, z1, r0, r1, mat_idx, cap=True, smooth=True, segs=32):
            m = Matrix.Translation((0, 0, (z0 + z1) * 0.5)) @ Euler((0, 0, oct_rot * 0.5), 'XYZ').to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(bm_t, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=abs(z1 - z0), matrix=m)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = mat_idx
                    f.smooth = smooth

        z_a = z_len * 0.36
        z_b = z_len * 0.68
        z_face = z_len
        # 1. Extended dark-crimson forearm sheath (-0.045 -> z_a) so forearm armor never clips out sides
        add_oct_bevel(-0.045, z_a, r_shroud, r_head * 0.74, 0, cap=True, smooth=True)
        add_oct_bevel(z_a, z_b, r_head * 0.74, r_head * 0.88, 2, cap=True, smooth=True)
        add_oct_bevel(z_a + 0.008, z_b - 0.008, r_head * 0.78, r_head * 0.90, 0, cap=False, smooth=True)
        # 4 BOLD inlaid glowing cyan-white energy conduits along top/bottom/sides onto bronze collar
        for k_ang in (0, 90, 180, 270):
            ang = math.radians(k_ang + 45.0)
            ca, sa = math.cos(ang), math.sin(ang)
            add_cyl(bm_t, (ca * r_shroud * 0.96, sa * r_shroud * 0.96, -0.010),
                    (ca * r_head * 0.74, sa * r_head * 0.74, z_a + 0.003), 0.0040, 0.0045, 12, 3, smooth=True)
            add_cyl(bm_t, (ca * r_head * 0.75, sa * r_head * 0.75, z_a + 0.003),
                    (ca * r_head * 0.875, sa * r_head * 0.875, z_b + 0.008), 0.0045, 0.0048, 12, 3, smooth=True)
        # 2. Chunky Sculpted Burnished Bronze Hammerhead with double chamfered front bezel
        add_oct_bevel(z_b, z_b + 0.018, r_head * 0.89, r_head * 0.99, 1, cap=True, smooth=True)
        add_oct_bevel(z_b + 0.018, z_face - 0.014, r_head * 0.99, r_head, 1, cap=False, smooth=True)
        add_oct_bevel(z_face - 0.014, z_face, r_head, r_head * 0.92, 1, cap=True, smooth=False)
        # Outer raised bronze octagon bezel ring + recessed gunmetal interior dish for genuine depth
        add_ring(bm_t, (0, 0, z_face - 0.001), (0, 0, 1), r_head * 0.82, 0.0085, 32, 10, 1)
        add_cyl(bm_t, (0, 0, z_face - 0.010), (0, 0, z_face - 0.003), r_head * 0.77, r_head * 0.77, 32, 2, smooth=True)
        # 4 sculpted chamfered bronze quadrant anvil pads around recessed dark perimeter channels
        for q_ang in (0, 90, 180, 270):
            ang = math.radians(q_ang)
            ca, sa = math.cos(ang), math.sin(ang)
            add_box(bm_t, (ca * r_head * 0.52, sa * r_head * 0.52, z_face - 0.002),
                    (r_head * 0.28, r_head * 0.42, 0.008), 1, rot_euler=(0, 0, ang))
            add_box(bm_t, (ca * r_head * 0.52, sa * r_head * 0.52, z_face - 0.0005),
                    (r_head * 0.19, r_head * 0.26, 0.006), 2, rot_euler=(0, 0, ang))
        # 4 Bold Glowing White-Cyan X-Vent Energy Slots + sculpted metallic bronze center boss
        for x_ang in (45, 135, 225, 315):
            ang = math.radians(x_ang)
            add_box(bm_t, (math.cos(ang) * r_head * 0.46, math.sin(ang) * r_head * 0.46, z_face + 0.0005),
                    (r_head * 0.52, r_head * 0.145, 0.007), 3, rot_euler=(0, 0, ang))
        add_oct_bevel(z_face - 0.006, z_face + 0.003, r_head * 0.26, r_head * 0.22, 1, cap=True, smooth=False, segs=8)

    # Right Mark 50 Nanotech Battering-Ram Punch
    ram_obj, ram_mesh = create_device_obj(
        "IronMan_Nano_Ram_R",
        [mat_crimson, mat_bronze, mat_gunmetal, mat_seam_white, mat_flame_outer],
    )
    bm = bmesh.new()
    build_mark50_octa_ram(bm, z_len=0.278, r_shroud=0.038, r_head=0.086)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ram_mesh); bm.free()
    M_ram = frame_from_zx(rfa_dir_w, Vector((0, 0, 1)))
    M_ram.translation = ram_root_w
    attach_mesh_to_bone(arm, ram_obj, "NanoRam_R_Root", M_ram)

    # Sleek Form-Fitting Twin-Boot Nanotech Clamp (30% slimmer laterally, streamlined boot-hood encasing 100% of toes, symmetric 3-vane turbine core!)
    lc_obj, lc_mesh = create_device_obj(
        "IronMan_Leg_Clamp",
        [mat_crimson, mat_titanium, mat_gunmetal, mat_seam_white, mat_thruster],
    )
    bm = bmesh.new()
    # 1. Form-fitting tapered crimson twin-calf armor sleeve enclosing BOTH boots & toes (`0.00 -> 0.145m`)
    c_start = len(bm.verts)
    add_cyl(bm, (0, 0, 0.000), (0, 0, 0.075), 0.062, 0.082, 32, 0, smooth=True, cap=False)
    add_cyl(bm, (0, 0, 0.075), (0, 0, 0.145), 0.082, 0.089, 32, 0, smooth=True)
    for vc in bm.verts[c_start:]:
        vc.co.y *= 1.04
        vc.co.x = vc.co.x * 1.24 + 0.030 * min(1.0, vc.co.z / 0.11)
    # 2. Sleek beveled titanium clamp ring & recessed cyan vent collars centered cleanly at (0.030, 0) (`0.140 -> 0.232m`, +1.8cm boot clearance!)
    cx_lc = 0.030
    add_cyl(bm, (cx_lc, 0, 0.140), (cx_lc, 0, 0.184), 0.095, 0.099, 32, 1, smooth=True)
    add_cyl(bm, (cx_lc, 0, 0.184), (cx_lc, 0, 0.230), 0.099, 0.092, 32, 2, smooth=True)
    for seg_i in range(4):
        sa = math.radians(seg_i * 90.0 + 45.0)
        add_cyl(bm, (cx_lc + math.cos(sa) * 0.092, math.sin(sa) * 0.092, 0.144),
                (cx_lc + math.cos(sa) * 0.095, math.sin(sa) * 0.095, 0.214), 0.0032, 0.0032, 10, 3, smooth=True)
    # 3. Solid internal baffle + Exact 3-fold Symmetric Circular Turbine Bay + Exact-Aligned Triangle Core (`0, 120, 240 deg`)
    add_cyl(bm, (cx_lc, 0, 0.195), (cx_lc, 0, 0.220), 0.088, 0.088, 32, 2, smooth=True)
    add_ring(bm, (cx_lc, 0, 0.230), (0, 0, 1), 0.086, 0.0065, 32, 10, 1)
    add_cyl(bm, (cx_lc, 0, 0.221), (cx_lc, 0, 0.229), 0.080, 0.080, 32, 2, smooth=True)
    for rad_ang in (0, 120, 240):
        ra = math.radians(rad_ang)
        add_box(bm, (cx_lc + math.cos(ra) * 0.041, math.sin(ra) * 0.041, 0.231),
                (0.078, 0.013, 0.0055), 3, rot_euler=(0, 0, ra))
    # Explicit exact equilateral triangle prism whose 3 vertices align at EXACTLY 0, 120, 240 degrees!
    tri_bot = [bm.verts.new((cx_lc + 0.045 * math.cos(math.radians(a)), 0.045 * math.sin(math.radians(a)), 0.229)) for a in (0, 120, 240)]
    tri_top = [bm.verts.new((cx_lc + 0.042 * math.cos(math.radians(a)), 0.042 * math.sin(math.radians(a)), 0.235)) for a in (0, 120, 240)]
    tri_faces = [
        bm.faces.new(tri_bot[::-1]),
        bm.faces.new(tri_top),
        bm.faces.new((tri_bot[0], tri_bot[1], tri_top[1], tri_top[0])),
        bm.faces.new((tri_bot[1], tri_bot[2], tri_top[2], tri_top[1])),
        bm.faces.new((tri_bot[2], tri_bot[0], tri_top[0], tri_top[2])),
    ]
    for f_t in tri_faces:
        f_t.material_index = 3
        f_t.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(lc_mesh); bm.free()
    M_lc = frame_from_zx(Vector((1, 0, 0)), Vector((0, 0, 1)))
    M_lc.translation = Vector((0.0, 0.0, 0.25))
    attach_mesh_to_bone(arm, lc_obj, "LegClamp_Root", M_lc)

    # Warm Orange-Cyan Palm Stabilizer Thruster Plumes centered on Open Palms
    for side, p_b in (("Left", "PalmJet_L_Root"), ("Right", "PalmJet_R_Root")):
        pj_obj, pj_mesh = create_device_obj(f"IronMan_PalmJet_{side}", [mat_missile_flame, mat_flame_outer])
        bm = bmesh.new()
        add_cyl(bm, (0, 0, 0.0), (0, 0, 0.026), 0.008, 0.010, 20, 0, cap=False)
        add_cyl(bm, (0, 0, 0.026), (0, 0, 0.095), 0.010, 0.0006, 20, 0, cap=False)
        add_cyl(bm, (0, 0, 0.0), (0, 0, 0.036), 0.013, 0.016, 20, 1, cap=False)
        add_cyl(bm, (0, 0, 0.036), (0, 0, 0.130), 0.016, 0.001, 20, 1, cap=False)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(pj_mesh); bm.free()
        M_pj = frame_from_zx(palm_norms[side], palm_distals[side])
        M_pj.translation = palm_centers[side] + palm_distals[side] * 0.010 + palm_norms[side] * 0.008
        attach_mesh_to_bone(arm, pj_obj, p_b, M_pj)

    # Right Knuckle Blue Flash (sleek radial plasma burst hugging knuckles, NO opaque megaphone cone!)
    kf_obj, kf_mesh = create_device_obj("IronMan_Knuckle_Flash_R", [mat_flame_core, mat_flame_outer])
    bm = bmesh.new()
    add_ring(bm, (0, 0, 0.002), (0, 0, 1), 0.015, 0.0032, 24, 8, 0)
    add_cyl(bm, (0, 0, -0.004), (0, 0, 0.030), 0.013, 0.001, 24, 0)
    add_cyl(bm, (0, 0, -0.004), (0, 0, 0.042), 0.020, 0.0015, 24, 1)
    for r_ang in (0, 60, 120, 180, 240, 300):
        ra = math.radians(r_ang)
        add_cyl(bm, (0, 0, 0.004), (math.cos(ra) * 0.028, math.sin(ra) * 0.028, 0.012), 0.0035, 0.0005, 8, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(kf_mesh); bm.free()
    M_kf = frame_from_zx(Vector((1.0, 0.0, 0.0)), Vector((0, 0, 1)))
    M_kf.translation = knuckle_r_pos
    attach_mesh_to_bone(arm, kf_obj, "KnuckleFlash_R_Root", M_kf)

    # 3D. Build V-Mounted Dorsal Mark 85 Back Jet Thruster Flaps & Feathered Dual Plumes
    for side, pos_bj, root_b, flame_b, ys in (
        ("Left", backjet_pos_l, "BackJet_L_Root", "BackJet_Flame_L_Root", 1.0),
        ("Right", backjet_pos_r, "BackJet_R_Root", "BackJet_Flame_R_Root", -1.0),
    ):
        bj_obj, bj_mesh = create_device_obj(f"IronMan_BackJet_{side}", [mat_crimson, mat_titanium, mat_gunmetal, mat_thruster])
        bm = bmesh.new()
        add_box(bm, (0.0, 0.0, 0.005), (0.028, 0.017, 0.006), 0)
        add_box(bm, (0.0, 0.0, 0.008), (0.018, 0.010, 0.0025), 1)
        add_cyl(bm, (0.0, 0.0, 0.002), (0.0, 0.0, -0.009), 0.0082, 0.0068, 20, 2)
        add_cyl(bm, (0.0, 0.0, -0.007), (0.0, 0.0, -0.010), 0.0058, 0.0058, 20, 3)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(bj_mesh); bm.free()
        M_bj = frame_from_zx(Vector((-0.90, ys * 0.24, -0.22)), Vector((0.22, ys * 0.08, 0.96)))
        M_bj.translation = pos_bj
        attach_mesh_to_bone(arm, bj_obj, root_b, M_bj)

        # Dual-layer feathered translucent aerodynamic jet plume shooting backward-outward clearly!
        fl_obj, fl_mesh = create_device_obj(f"IronMan_BackJet_Flame_{side}", [mat_flame_core, mat_flame_outer])
        bm = bmesh.new()
        add_cyl(bm, (0, 0, -0.002), (0, 0, 0.032), 0.0050, 0.0065, 24, 0)
        add_cyl(bm, (0, 0, 0.032),  (0, 0, 0.095), 0.0065, 0.0004, 24, 0)
        add_cyl(bm, (0, 0, -0.002), (0, 0, 0.045), 0.0085, 0.0110, 24, 1)
        add_cyl(bm, (0, 0, 0.045),  (0, 0, 0.150), 0.0110, 0.0008, 24, 1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(fl_mesh); bm.free()
        M_fl = frame_from_zx(Vector((-0.90, ys * 0.24, -0.22)), Vector((0, 1, 0)))
        M_fl.translation = pos_bj + Vector((-0.010, ys * 0.004, -0.004))
        attach_mesh_to_bone(arm, fl_obj, flame_b, M_fl)

    # 3E. Build Boot Sole Thrusters & Feathered Dual-Layer Leg Plumes
    for side, pos_bt, root_b, flame_b in (
        ("Left", boot_pos_l, "BootThruster_L_Root", "BootFlame_L_Root"),
        ("Right", boot_pos_r, "BootThruster_R_Root", "BootFlame_R_Root"),
    ):
        bt_obj, bt_mesh = create_device_obj(f"IronMan_BootThruster_{side}", [mat_titanium, mat_thruster])
        bm = bmesh.new()
        add_ring(bm, (0, 0, 0.0), (0, 0, 1), 0.014, 0.0018, 24, 6, 0)
        add_cyl(bm, (0, 0, -0.0010), (0, 0, 0.0006), 0.0125, 0.0125, 24, 1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(bt_mesh); bm.free()
        M_bt = frame_from_zx(Vector((0, 0, -1)), Vector((1, 0, 0)))
        M_bt.translation = pos_bt
        attach_mesh_to_bone(arm, bt_obj, root_b, M_bt)

        bf_obj, bf_mesh = create_device_obj(f"IronMan_BootFlame_{side}", [mat_flame_core, mat_flame_outer])
        bm = bmesh.new()
        add_cyl(bm, (0, 0, 0.0),  (0, 0, 0.040), 0.0095, 0.0115, 20, 0)
        add_cyl(bm, (0, 0, 0.040),(0, 0, 0.125), 0.0115, 0.0008, 20, 0)
        add_cyl(bm, (0, 0, 0.0),  (0, 0, 0.055), 0.0140, 0.0165, 20, 1)
        add_cyl(bm, (0, 0, 0.055),(0, 0, 0.195), 0.0165, 0.0012, 20, 1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(bf_mesh); bm.free()
        M_bf = frame_from_zx(Vector((0, 0, -1)), Vector((1, 0, 0)))
        M_bf.translation = pos_bt + Vector((0, 0, -0.002))
        attach_mesh_to_bone(arm, bf_obj, flame_b, M_bf)

    # 3F. Build Integrated Mark 85 Multi-Tube Shoulder Micro-Missile Bays & Precision Micro-Munitions!
    for side, pos_pod, root_b, lid_b, ys in (
        ("Left", pod_pos_l, "MissilePod_L_Root", "PodLid_L_Root", 1.0),
        ("Right", pod_pos_r, "MissilePod_R_Root", "PodLid_R_Root", -1.0),
    ):
        pod_obj, pod_mesh = create_device_obj(f"IronMan_MissilePod_Base_{side}", [mat_gunmetal, mat_titanium, mat_thruster, mat_crimson])
        bm = bmesh.new()
        # Sleek chamfered titanium-trimmed armored launcher housing + 6 recessed honeycomb barrel muzzles (2x3 rack!)
        add_box(bm, (0.002, 0.0, 0.0055), (0.032, 0.025, 0.011), 0)
        add_cyl(bm, (-0.015, -0.012, 0.0055), (0.018, -0.012, 0.0065), 0.0024, 0.0024, 16, 1)
        add_cyl(bm, (-0.015,  0.012, 0.0055), (0.018,  0.012, 0.0065), 0.0024, 0.0024, 16, 1)
        for ty in (-0.0075, 0.0, 0.0075):
            for tz in (0.0032, 0.0082):
                add_cyl(bm, (-0.006, ty, tz), (0.0185, ty, tz + 0.0012), 0.0033, 0.0033, 16, 1)
                add_cyl(bm, (0.0170, ty, tz + 0.0010), (0.0192, ty, tz + 0.0012), 0.0022, 0.0022, 16, 2)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(pod_mesh); bm.free()
        M_pod = frame_from_zx(Vector((0.20, ys * 0.14, 0.96)), Vector((1, 0, 0)))
        M_pod.translation = pos_pod
        attach_mesh_to_bone(arm, pod_obj, root_b, M_pod)

        lid_obj, lid_mesh = create_device_obj(f"IronMan_MissilePod_Lid_{side}", [mat_crimson, mat_titanium])
        bm = bmesh.new()
        add_box(bm, (0.016, 0, 0.0012), (0.034, 0.026, 0.0034), 0)
        add_box(bm, (0.016, 0, 0.0030), (0.024, 0.016, 0.0014), 1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(lid_mesh); bm.free()
        M_lid = frame_from_zx(Vector((0.20, ys * 0.14, 0.96)), Vector((1, 0, 0)))
        M_lid.translation = pos_pod + Vector((-0.017, 0, 0.0105))
        attach_mesh_to_bone(arm, lid_obj, lid_b, M_lid)

    # Precision Mark 85 Fin-Stabilized Micro-Missiles (dark seeker dome + stepped metallic rings + 4 delta fins + dual-layer translucent rocket flame!)
    for side, pos_pod, m_b in (
        ("Left", pod_pos_l, "Missile_L_Root"),
        ("Right", pod_pos_r, "Missile_R_Root"),
    ):
        ms_obj, ms_mesh = create_device_obj(
            f"IronMan_MicroMissile_{side}",
            [mat_titanium, mat_missile_tip, mat_gunmetal, mat_missile_flame, mat_crimson, mat_flame_outer],
        )
        bm = bmesh.new()
        add_cyl(bm, (-0.030, 0, 0), (-0.018, 0, 0), 0.0052, 0.0058, 24, 2) # dark propulsion nozzle
        add_cyl(bm, (-0.018, 0, 0), (0.012, 0, 0),  0.0056, 0.0056, 24, 0) # brushed steel airframe
        add_cyl(bm, (0.012, 0, 0),  (0.020, 0, 0),  0.0058, 0.0058, 24, 4) # crimson warhead collar
        add_cyl(bm, (0.020, 0, 0),  (0.034, 0, 0),  0.0056, 0.0028, 24, 2) # gunmetal nose taper
        add_cyl(bm, (0.034, 0, 0),  (0.042, 0, 0),  0.0028, 0.0004, 24, 1) # emissive laser seeker tip
        for f_ang in (45, 135, 225, 315):
            add_box(bm, (-0.022, 0, 0), (0.011, 0.0010, 0.015), 2, rot_euler=(math.radians(f_ang), 0, 0))
        add_cyl(bm, (-0.030, 0, 0), (-0.072, 0, 0), 0.0036, 0.0005, 20, 3, cap=False)
        add_cyl(bm, (-0.030, 0, 0), (-0.115, 0, 0), 0.0064, 0.0008, 20, 5, cap=False)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ms_mesh); bm.free()
        M_ms = frame_from_zx(Vector((0, 0, 1)), Vector((1, 0, 0)))
        M_ms.translation = pos_pod + Vector((0.0, 0.0, 0.005))
        attach_mesh_to_bone(arm, ms_obj, m_b, M_ms)

    # 3G. Subtle Translucent Kinetic Impact Wave (tight translucent shock ripple strictly in front of striking dome!)
    sw_obj, sw_mesh = create_device_obj("IronMan_SkyDive_Shockwave", [mat_flame_outer])
    bm = bmesh.new()
    add_ring(bm, (0, 0, 0.002), (0, 0, 1), 0.072, 0.0020, 48, 8, 0)
    add_ring(bm, (0, 0, 0.000), (0, 0, 1), 0.112, 0.0032, 48, 8, 0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(sw_mesh); bm.free()
    M_sw = frame_from_zx(Vector((1, 0, 0)), Vector((0, 0, 1)))
    M_sw.translation = Vector((0.68, -0.02, 0.66))
    attach_mesh_to_bone(arm, sw_obj, "Shockwave_Root", M_sw)

    log("Built & rigged all Mark 85 devices cleanly.")

def set_device_states(
    arm,
    unibeam=0.0,
    palm_blast_r=0.0,
    knuckle_flash_r=0.0,
    nano_ram_r=0.0,
    leg_clamp=0.0,
    palm_jets=0.0,
    open_palm_r=False,
    back_jets=0.0,
    boot_jets=0.0,
    pod_open=0.0,
    missile_l_pos=None,
    missile_l_rot=(0, 0, 0),
    missile_l_scale=0.001,
    missile_r_pos=None,
    missile_r_rot=(0, 0, 0),
    missile_r_scale=0.001,
    shockwave_scale=0.001,
):
    """Configures all mechanical flaps, flames, open palm swap, beams, flashes, nanotech ram, pods, and homing missiles."""
    def set_pb(bname, scale=1.0, rot_deg=(0, 0, 0), loc=(0, 0, 0)):
        pb = arm.pose.bones.get(bname)
        if not pb:
            return
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Euler(tuple(math.radians(a) for a in rot_deg), 'XYZ').to_quaternion()
        pb.scale = Vector((scale, scale, scale)) if isinstance(scale, (int, float)) else Vector(scale)
        pb.location = Vector(loc)

    # Seamless clenched fist vs sculpted 5-finger Open Mark 85 Palm swap!
    set_pb("Fist_R_Shell",    scale=0.001 if open_palm_r else 1.0)
    set_pb("OpenPalm_R_Root", scale=1.0   if open_palm_r else 0.001)

    ub_s = max(0.001, unibeam)
    set_pb("Unibeam_Beam_Root", scale=(0.65 + 0.55 * unibeam if unibeam > 0.01 else 0.001,
                                       0.65 + 0.55 * unibeam if unibeam > 0.01 else 0.001,
                                       ub_s))

    pb_s = max(0.001, palm_blast_r)
    set_pb("PalmBlast_R_Root", scale=(0.90 * min(1.15, pb_s), 0.90 * min(1.15, pb_s), pb_s) if palm_blast_r > 0.01 else 0.001)
    kf_s = max(0.001, knuckle_flash_r)
    set_pb("KnuckleFlash_R_Root", scale=kf_s if knuckle_flash_r > 0.01 else 0.001)
    nr_s = max(0.001, nano_ram_r)
    set_pb("NanoRam_R_Root", scale=(nr_s * 0.96, nr_s * 0.96, nr_s) if nano_ram_r > 0.01 else 0.001)
    lc_s = max(0.001, leg_clamp)
    set_pb("LegClamp_Root", scale=lc_s if leg_clamp > 0.01 else 0.001)
    pj_s = max(0.001, palm_jets)
    set_pb("PalmJet_L_Root", scale=(0.85, 0.85, pj_s) if palm_jets > 0.01 else 0.001)
    set_pb("PalmJet_R_Root", scale=(0.85, 0.85, pj_s) if palm_jets > 0.01 else 0.001)

    bj_s = max(0.001, back_jets)
    set_pb("BackJet_L_Root", scale=1.0, rot_deg=(0, -52.0 * min(1.0, back_jets), 0))
    set_pb("BackJet_R_Root", scale=1.0, rot_deg=(0, -52.0 * min(1.0, back_jets), 0))
    set_pb("BackJet_Flame_L_Root", scale=(0.85 + 0.30 * bj_s, 0.85 + 0.30 * bj_s, bj_s) if back_jets > 0.01 else 0.001)
    set_pb("BackJet_Flame_R_Root", scale=(0.85 + 0.30 * bj_s, 0.85 + 0.30 * bj_s, bj_s) if back_jets > 0.01 else 0.001)

    if isinstance(boot_jets, (tuple, list)):
        bl_v, br_v = boot_jets
    else:
        bl_v = br_v = boot_jets
    set_pb("BootFlame_L_Root", scale=(0.85, 0.85, max(0.001, bl_v)) if bl_v > 0.01 else 0.001)
    set_pb("BootFlame_R_Root", scale=(0.85, 0.85, max(0.001, br_v)) if br_v > 0.01 else 0.001)

    # Shoulder missile pods collapse flush beneath closed hatch when idle, popping UP & OUT cleanly when firing!
    pod_sc = 0.25 + 0.75 * pod_open if pod_open > 0.02 else 0.001
    set_pb("MissilePod_L_Root", scale=pod_sc, loc=(0, 0, 0.022 * pod_open))
    set_pb("MissilePod_R_Root", scale=pod_sc, loc=(0, 0, 0.022 * pod_open))
    set_pb("PodLid_L_Root", scale=1.0, rot_deg=(0, -78.0 * pod_open, 0))
    set_pb("PodLid_R_Root", scale=1.0, rot_deg=(0, -78.0 * pod_open, 0))

    # Homing mini-rockets (in world/armature relative coordinates)
    for bname, mpos, mrot, msc in (
        ("Missile_L_Root", missile_l_pos, missile_l_rot, missile_l_scale),
        ("Missile_R_Root", missile_r_pos, missile_r_rot, missile_r_scale),
    ):
        pb = arm.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = 'QUATERNION'
            pb.scale = Vector((msc, msc, msc))
            if mpos is not None:
                R3 = arm.data.bones[bname].matrix_local.to_3x3().normalized()
                pb.location = R3.inverted() @ Vector(mpos)
                q_w = Euler(tuple(math.radians(a) for a in mrot), 'YXZ').to_quaternion()
                R_rest = arm.data.bones[bname].matrix_local.to_quaternion().normalized()
                pb.rotation_quaternion = R_rest.inverted() @ q_w @ R_rest
            else:
                pb.location = Vector((0, 0, 0))
                pb.rotation_quaternion = Quaternion((1, 0, 0, 0))

    # Sky Dive Shockwave ring
    sw_s = max(0.001, shockwave_scale)
    set_pb("Shockwave_Root", scale=(sw_s, sw_s, 0.85 if shockwave_scale > 0.01 else 0.001))

# ==============================================================================
# SETUP SCENE
# ==============================================================================
def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_GLB)
    bpy.context.view_layer.update()

    ico = bpy.data.objects.get("Icosphere")
    if ico:
        bpy.data.objects.remove(ico, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body_mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    body_mesh.name = "IronMan_Body"

    mw = body_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in body_mesh.data.vertices)
    if abs(min_z) > 1e-4:
        arm.location.z -= min_z
        bpy.context.view_layer.update()

    clean_ironman_weights_and_textures(arm, body_mesh)
    build_and_rig_ironman_devices(arm, body_mesh)
    reset_pose(arm)
    bpy.context.view_layer.update()

    log(f"Loaded Iron Man: Armature loc={tuple(round(x,4) for x in arm.location)}, Body verts={len(body_mesh.data.vertices)}, bones={len(arm.data.bones)}")
    return arm, body_mesh

# ==============================================================================
# NAMED POSE BUILDERS (WORLD SPACE: +X FORWARD, +Y LEFT, +Z UP, height ~0.977m)
# ==============================================================================
def pose_fighting_stance(arm, body_mesh, breath=0.0):
    """
    Iron Man Mark 85 Fighting Stance (matching ironman_mark85_reference.png & clean orthodox combat guard):
    - Crisp athletic martial combat stance: lead left armored boot planted forward, rear right boot pivoted,
      knees athletically flexed, chest proud at -14 deg yaw.
    - Clean natural forearms with locked elbow twist (zero gauntlet twist!) and solid clenched Mark 85 fists
      (no pinched wrists or awkward open-claw fingers).
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    set_hips(arm, pos_offset_w=(0.0, 0.0, -0.022 + breath * 0.0025), euler_deg=(0.0, 4.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + breath * 0.6, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + breath * 1.0, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085, 0.115, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.075, -0.125, az_r), pole_dir_w=(0.92, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))

    # Lead Left Arm: Natural high orthodox guard with locked forearm alignment & crisp clenched fist!
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.195, 0.095, 0.695 + breath * 0.004), pole_dir_w=(-0.34, 0.56, -0.75),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_palm(arm, "Left", Vector((0.30, -0.94, 0.0)), max_forearm_roll_deg=32.0, max_wrist_roll_deg=0.0)
    curl_hand(arm, "Left", "fist")

    # Rear Right Arm: Clean powerhouse jaw/pectoral guard with zero wrist twist & flush forearm-fist cuff!
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=(0.125, -0.135, 0.655 + breath * 0.004), pole_dir_w=(-0.36, -0.58, -0.72),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_palm(arm, "Right", Vector((0.24, 0.95, 0.0)), max_forearm_roll_deg=26.0, max_wrist_roll_deg=0.0)
    curl_hand(arm, "Right", "fist")

    set_device_states(arm)
    auto_ground_hips(arm, body_mesh, extra_z=0.0)


def pose_repulsor_straight(arm, body_mesh, f, load=0.0, flash=0.0):
    """
    Short Shot A: Repulsor Straight
    Sharp right punch with a blue flash on the knuckles!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    lunge_x = 0.12 * f - 0.02 * load
    hips_z = -0.022 - 0.016 * f - 0.008 * load
    hips_yaw = -14.0 - 12.0 * load + 34.0 * f
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, 4.0 + 7.0 * f, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 7.0 * f, hips_yaw + 4.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 8.0 * f, hips_yaw + 8.0 * f))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 9.0 * f, hips_yaw + 14.0 * f))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 + 2.0 * f, -6.0 + 14.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0 + 2.0 * f))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.095 * f, 0.115, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.15, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.075 + 0.04 * f, -0.125, az_r), pole_dir_w=(0.95, -0.25, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.92, -0.24, 0.0))

    # Right Arm: Crisp locked-twist straight punch +X
    rot_local(arm, "mixamorig:RightShoulder", ry_deg=8.0 * f, rz_deg=-18.0 * f)
    stance_rh = Vector((0.125, -0.135, 0.655))
    load_rh = Vector((0.045, -0.170, 0.640))
    peak_rh = Vector((0.525, -0.025, 0.720))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    pole_r = Vector((-0.36, -0.58, -0.72)).lerp(Vector((-0.18, -0.78, -0.58)), f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r, lock_twist_local_axis='X', lock_sign=-1.0, max_ext_ratio=0.992)
    palm_r = Vector((0.24, 0.95, 0.0)).lerp(Vector((0.0, 0.15, -0.98)), f)
    orient_hand_palm(arm, "Right", palm_r, max_forearm_roll_deg=65.0, max_wrist_roll_deg=0.0)
    curl_hand(arm, "Right", "fist")

    # Left Arm: Tight clean chin guard fist
    lh_target = Vector((0.195, 0.095, 0.695)).lerp(Vector((0.145, 0.135, 0.700)), max(load, f))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.34, 0.56, -0.75), lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_palm(arm, "Left", Vector((0.30, -0.94, 0.0)), max_forearm_roll_deg=32.0, max_wrist_roll_deg=0.0)
    curl_hand(arm, "Left", "fist")

    set_device_states(arm, knuckle_flash_r=flash)
    if flash > 0.05:
        pb_kf = arm.pose.bones.get("KnuckleFlash_R_Root")
        if pb_kf:
            bpy.context.view_layer.update()
            R_cur_k = pb_kf.matrix.to_3x3().normalized()
            z_cur = (R_cur_k @ Vector((0, 0, 1))).normalized()
            z_tgt = Vector((1.0, 0.0, 0.0))
            q_align = z_cur.rotation_difference(z_tgt)
            R_new_k = q_align.to_matrix() @ R_cur_k
            P_curr = pb_kf.parent.matrix.to_3x3().normalized()
            P_rest = pb_kf.bone.parent.matrix_local.to_3x3().normalized()
            L_rest = P_rest.inverted() @ pb_kf.bone.matrix_local.to_3x3().normalized()
            R_zero = (P_curr @ L_rest).normalized()
            pb_kf.rotation_quaternion = (R_zero.inverted() @ R_new_k).to_quaternion().normalized()
            bpy.context.view_layer.update()
    auto_ground_hips(arm, body_mesh, extra_z=0.0)


def pose_repulsor_palm_beam(arm, body_mesh, charge, arm_ext, palm_open, blast=0.0):
    """
    Short Shot B (Alternate): Open-Palm Repulsor Light Beam (NO Spin/Rotation!)
    Stays planted facing opponent +X, extends right arm forward, clearly fans open all 5 fingers
    with wrist extended upward so the open glowing palm repulsor aims straight +X firing a crisp beam!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    lunge_x = 0.09 * arm_ext - 0.02 * charge
    hips_yaw = -14.0 + 30.0 * arm_ext - 8.0 * charge
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, -0.022 - 0.012 * arm_ext), euler_deg=(0.0, 4.0 + 4.0 * arm_ext, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 4.0 * arm_ext, hips_yaw + 3.0 * arm_ext))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 5.0 * arm_ext, hips_yaw + 6.0 * arm_ext))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 6.0 * arm_ext, hips_yaw + 10.0 * arm_ext))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -4.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.075 * arm_ext, 0.115, az_l), pole_dir_w=(1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.16, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.075 + 0.03 * arm_ext, -0.125, az_r), pole_dir_w=(0.94, -0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.91, -0.28, 0.0))

    # Right Arm: Thrust forward along +X -> pronate forearm palm-down -> dorsiflex wrist cleanly 74 deg + OPEN ALL 5 FINGERS!
    rot_local(arm, "mixamorig:RightShoulder", ry_deg=6.0 * arm_ext, rz_deg=-14.0 * arm_ext)
    stance_rh = Vector((0.125, -0.135, 0.655))
    charge_rh = Vector((0.095, -0.165, 0.680))
    peak_rh   = Vector((0.465, -0.055, 0.725))
    rh_w = stance_rh.lerp(charge_rh, charge) if arm_ext < 0.001 else charge_rh.lerp(peak_rh, arm_ext)
    pole_r = Vector((-0.36, -0.58, -0.72)).lerp(Vector((-0.08, -0.35, -0.93)), arm_ext)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_w, pole_dir_w=pole_r, lock_twist_local_axis='X', lock_sign=-1.0, max_ext_ratio=0.988)

    # Pronate forearm smoothly so back of hand faces upward (+Z) & palm faces downward (-Z) before dorsiflexion
    palm_pronated = Vector((0.24, 0.95, 0.0)).lerp(Vector((0.08, 0.04, -0.995)), arm_ext)
    orient_hand_palm(arm, "Right", palm_pronated, max_forearm_roll_deg=85.0, max_wrist_roll_deg=0.0)

    # Pure anatomical wrist extension directly aiming open palm straight +X and fingers straight UP (+Z)!
    if palm_open > 0.05:
        aim_hand_frame(
            arm,
            "Right",
            Vector((0.25 * (1.0 - palm_open), 0.0, 0.95)).normalized(),
            Vector((1.0, 0.0, 0.06)),
            max_wrist_tilt_deg=84.0 * palm_open,
        )
    curl_hand(arm, "Right", "fist")

    # Left Arm: Crisp tucked defensive chin/chest guard fist
    lh_w = Vector((0.195, 0.095, 0.695)).lerp(Vector((0.145, 0.140, 0.700)), max(charge, arm_ext))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_w, pole_dir_w=(-0.34, 0.56, -0.75), lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_palm(arm, "Left", Vector((0.30, -0.94, 0.0)), max_forearm_roll_deg=32.0, max_wrist_roll_deg=0.0)
    curl_hand(arm, "Left", "fist")

    set_device_states(arm, palm_blast_r=blast, open_palm_r=(palm_open > 0.35))
    if blast > 0.05:
        pb_blast = arm.pose.bones.get("PalmBlast_R_Root")
        if pb_blast:
            bpy.context.view_layer.update()
            R_cur_b = pb_blast.matrix.to_3x3().normalized()
            z_cur = (R_cur_b @ Vector((0, 0, 1))).normalized()
            z_tgt = Vector((1.0, 0.0, 0.0))
            q_align = z_cur.rotation_difference(z_tgt)
            R_new_b = q_align.to_matrix() @ R_cur_b
            P_curr = pb_blast.parent.matrix.to_3x3().normalized()
            P_rest = pb_blast.bone.parent.matrix_local.to_3x3().normalized()
            L_rest = P_rest.inverted() @ pb_blast.bone.matrix_local.to_3x3().normalized()
            R_zero = (P_curr @ L_rest).normalized()
            pb_blast.rotation_quaternion = (R_zero.inverted() @ R_new_b).to_quaternion().normalized()
            bpy.context.view_layer.update()
    auto_ground_hips(arm, body_mesh, extra_z=0.0)


def set_leg_ram_boot_aligned(arm, foot_name, toe_name, sole_target_w=(1.0, 0.0, 0.02), toes_up_w=(0.0, 0.0, 1.0)):
    """Aligns Iron Man's armored boot so the flat bronze nanotech ram sole drives straight +X with toes up +Z."""
    bpy.context.view_layer.update()
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    R_rest = b.matrix_local.to_3x3().normalized()
    toe_dir_rest = (b_toe.tail_local - b_toe.head_local)
    rest_fwd = Vector((toe_dir_rest.x, toe_dir_rest.y, 0.0)).normalized()
    rest_up = Vector((0.0, 0.0, 1.0))
    rest_side = rest_up.cross(rest_fwd).normalized()
    rest_up = rest_fwd.cross(rest_side).normalized()

    des_sole_out = Vector(sole_target_w).normalized()
    des_up = -des_sole_out
    raw_fwd = Vector(toes_up_w).normalized()
    des_fwd = (raw_fwd - des_up * raw_fwd.dot(des_up)).normalized()
    des_side = des_up.cross(des_fwd).normalized()

    M_rest_basis = Matrix((rest_fwd, rest_side, rest_up)).transposed()
    M_des_basis = Matrix((des_fwd, des_side, des_up)).transposed()
    R_des = (M_des_basis @ M_rest_basis.inverted()) @ R_rest

    P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
    P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    rot_local(arm, toe_name, rx_deg=0, ry_deg=0, rz_deg=0)
    bpy.context.view_layer.update()


def pose_nanotech_leg_ram(arm, body_mesh, phase, t=1.0, flip_deg=0.0):
    """
    Medium Shot A: Mark 50 Nanotech Twin-Boot Chest Dropkick + 360 Backflip Recovery!
    Coils down as boots morph into interlocked bronze X-vent nanotech battering rams, launches airborne
    driving BOTH legs squarely into opponent's chest/shield, then executes a crisp 360-deg backflip
    and sticks a clean combat landing back into Fighting Stance.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'coil':
        # Explosive spring crouch as twin boot rams begin morphing and back jets warm up
        u = t
        hips_z = -0.022 - 0.055 * u
        q_hips = Quaternion(Vector((0, 1, 0)), math.radians(14.0 * u)) @ Quaternion(Vector((0, 0, 1)), math.radians(-10.0 * (1.0 - u)))
        set_hips(arm, pos_offset_w=(-0.03 * u, 0.0, hips_z), world_quat=q_hips)
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, 16.0 * u, 0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, 18.0 * u, 0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, 20.0 * u, 0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, -6.0 * u, 0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, -10.0 * u, 0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.06, 0.105, az_l), (1.0, 0.18, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.12, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.04, -0.105, az_r), (1.0, -0.18, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.12, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.04, 0.19, 0.56), (-0.40, 0.72, -0.56), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.04, -0.19, 0.56), (-0.40, -0.72, -0.56), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Right", "fist")
        set_device_states(arm, back_jets=0.65 * u)
        auto_ground_hips(arm, body_mesh, extra_z=0.0)

    elif phase in ('launch', 'impact'):
        # Recline torso while driving BOTH paired legs horizontally at chest/shield height inside sleek Nanotech Clamp!
        u = t
        is_imp = (phase == 'impact')
        hx = (0.04 + 0.16 * u) if not is_imp else (0.18 + 0.03 * u)
        hz = (0.12 + 0.10 * u) if not is_imp else 0.22
        lean = (-28.0 - 22.0 * u) if not is_imp else -52.0
        q_body = Quaternion(Vector((0, 1, 0)), math.radians(lean))
        set_hips(arm, pos_offset_w=(hx, 0.0, hz), world_quat=q_body)
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(lean + 4.0)))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(lean + 8.0)))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(lean + 12.0)))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(lean * 0.45)))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(6.0)))

        # Lock BOTH ankles tightly side-by-side (+Y = +-0.026m) horizontally into opponent chest/shield center!
        rf_ch = Vector((hx + 0.18, -0.045, hz + 0.40))
        lf_ch = Vector((hx + 0.18,  0.045, hz + 0.40))
        rf_im = Vector((hx + 0.45, -0.026, 0.69))
        lf_im = Vector((hx + 0.45,  0.026, 0.69))
        lf_tgt = lf_im if is_imp else lf_ch.lerp(lf_im, u)
        rf_tgt = rf_im if is_imp else rf_ch.lerp(rf_im, u)
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          lf_tgt, (0.05, 0.10, 0.98), lock_twist_local_axis='X', max_ext_ratio=0.985)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          rf_tgt, (0.05, -0.10, 0.98), lock_twist_local_axis='X', max_ext_ratio=0.985)
        set_leg_ram_boot_aligned(arm, "mixamorig:LeftFoot",  "mixamorig:LeftToeBase",  (0.76, 0.0, -0.65), (0.65, 0.0, 0.76))
        set_leg_ram_boot_aligned(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.76, 0.0, -0.65), (0.65, 0.0, 0.76))

        # Movie Infinity War Pose: BOTH arms sweep back/down with OPEN PALMS firing thruster stabilizers!
        bpy.context.view_layer.update()
        sp2_w = arm.matrix_world @ arm.pose.bones["mixamorig:Spine2"].head
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          sp2_w + Vector((-0.14, 0.24, -0.26)), Vector((-0.6, 0.6, 0.4)), lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_palm(arm, "Left", Vector((-0.78, 0.20, -0.58)), max_forearm_roll_deg=50.0, max_wrist_roll_deg=35.0)
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          sp2_w + Vector((-0.14, -0.24, -0.26)), Vector((-0.6, -0.6, 0.4)), lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_palm(arm, "Right", Vector((-0.78, -0.20, -0.58)), max_forearm_roll_deg=50.0, max_wrist_roll_deg=35.0)
        curl_hand(arm, "Right", "open")

        bj = 1.65 if is_imp else (1.1 + 0.50 * u)
        lclamp = 1.02 if is_imp else (0.70 + 0.32 * u)
        pjets = 1.25 if is_imp else (0.78 + 0.45 * u)
        set_device_states(arm, back_jets=bj, leg_clamp=lclamp, palm_jets=pjets, shockwave_scale=0.001)
        bpy.context.view_layer.update()

        # Snap unified IronMan_Leg_Clamp cleanly along both fused shins/ankles (encasing toes inside circular thruster!)
        lc_pb = arm.pose.bones.get("LegClamp_Root")
        if lc_pb and lclamp > 0.05:
            knee_mid = ((arm.matrix_world @ arm.pose.bones["mixamorig:LeftLeg"].head) + (arm.matrix_world @ arm.pose.bones["mixamorig:RightLeg"].head)) * 0.5
            ankle_mid = ((arm.matrix_world @ arm.pose.bones["mixamorig:LeftFoot"].head) + (arm.matrix_world @ arm.pose.bones["mixamorig:RightFoot"].head)) * 0.5
            leg_dir = (ankle_mid - knee_mid).normalized()
            clamp_origin = ankle_mid - leg_dir * 0.130
            R3_lc = lc_pb.bone.matrix_local.to_3x3().normalized()
            lc_pb.location = R3_lc.inverted() @ (clamp_origin - Vector((0.0, 0.0, 0.25)))
            q_al = Vector((1.0, 0.0, 0.0)).rotation_difference(leg_dir)
            R_rest_lc = lc_pb.bone.matrix_local.to_quaternion().normalized()
            lc_pb.rotation_quaternion = (R_rest_lc.inverted() @ q_al @ R_rest_lc).normalized()

        # Point back jets and twin palm stabilizer thrusters cleanly backward-downward!
        for fname_bj, bj_dir in (
            ("BackJet_Flame_L_Root", (q_body @ Vector((-0.88,  0.22, -0.08))).normalized()),
            ("BackJet_Flame_R_Root", (q_body @ Vector((-0.88, -0.22, -0.08))).normalized()),
            ("PalmJet_L_Root",       Vector((-0.78,  0.20, -0.58)).normalized()),
            ("PalmJet_R_Root",       Vector((-0.78, -0.20, -0.58)).normalized()),
        ):
            pbf = arm.pose.bones.get(fname_bj)
            if pbf and pbf.scale.z > 0.05:
                R_cur_b = pbf.matrix.to_3x3().normalized()
                z_cur = (R_cur_b @ Vector((0, 0, 1))).normalized()
                q_align = z_cur.rotation_difference(bj_dir)
                R_new_b = q_align.to_matrix() @ R_cur_b
                P_curr = pbf.parent.matrix.to_3x3().normalized()
                P_rest = pbf.bone.parent.matrix_local.to_3x3().normalized()
                L_rest = P_rest.inverted() @ pbf.bone.matrix_local.to_3x3().normalized()
                R_zero = (P_curr @ L_rest).normalized()
                pbf.rotation_quaternion = (R_zero.inverted() @ R_new_b).to_quaternion().normalized()
        bpy.context.view_layer.update()

    elif phase == 'backflip':
        # Clean backward 360-degree tucked somersault rebounding off opponent's chest!
        # flip_deg smoothly progresses -80 -> -140 -> -200 -> -260 -> -320 around world +Y
        p_t = t  # 0..1 across backflip arc
        hx = 0.16 * (1.0 - p_t) - 0.02 * math.sin(math.pi * p_t)
        hz = 0.24 + 0.22 * math.sin(math.pi * p_t)
        tuck = math.sin(math.pi * min(1.0, p_t * 1.1))
        q_flip = Quaternion(Vector((0, 1, 0)), math.radians(flip_deg))
        set_hips(arm, pos_offset_w=(hx, 0.0, hz), world_quat=q_flip)
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(flip_deg + 10.0 * tuck)))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(flip_deg + 16.0 * tuck)))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(flip_deg + 22.0 * tuck)))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(flip_deg + 26.0 * tuck)))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(flip_deg + 30.0 * tuck)))

        bpy.context.view_layer.update()
        hip_w = arm.matrix_world @ arm.pose.bones["mixamorig:Hips"].head
        sp2_w = arm.matrix_world @ arm.pose.bones["mixamorig:Spine2"].head
        def flip_pt(anchor_w, local_off):
            return anchor_w + (q_flip @ Vector(local_off))

        # Tight compact knee tuck while spinning backward, opening legs cleanly toward ground as flip finishes
        k_tuck_off = Vector((0.20 * tuck + 0.06, 0.095, -0.22 - 0.20 * (1.0 - tuck)))
        k_tuck_r   = Vector((0.20 * tuck + 0.06, -0.095, -0.22 - 0.20 * (1.0 - tuck)))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          flip_pt(hip_w, k_tuck_off), (q_flip @ Vector((0.8, 0.2, 0.5))), lock_twist_local_axis='X')
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          flip_pt(hip_w, k_tuck_r), (q_flip @ Vector((0.8, -0.2, 0.5))), lock_twist_local_axis='X')

        # Tightly wrapped arms holding flip momentum cleanly inside body envelope
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          flip_pt(sp2_w, (0.16, 0.14, -0.08)), (q_flip @ Vector((-0.3, 0.6, -0.7))), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          flip_pt(sp2_w, (0.16, -0.14, -0.08)), (q_flip @ Vector((-0.3, -0.6, -0.7))), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Right", "fist")

        bj = 0.65 * (1.0 - p_t)
        bt_j = 0.75 * max(0.0, (p_t - 0.55) / 0.45)
        set_device_states(arm, back_jets=bj, boot_jets=bt_j, leg_clamp=0.0)

    elif phase == 'land':
        # Forward-balanced athletic two-foot cushion landing with fists raised in boxing guard (no backward lumbar arch!)
        q_land = Quaternion(Vector((0, 1, 0)), math.radians(-342.0 - 18.0 * t)) @ Quaternion(Vector((0, 0, 1)), math.radians(-14.0 * t))
        hips_z = -0.042 * (1.0 - 0.45 * t)
        set_hips(arm, pos_offset_w=(0.0, 0.0, hips_z), world_quat=q_land)
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(10.0 * (1.0 - t) + 5.0)))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(12.0 * (1.0 - t) + 6.0)))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, 0, 0), world_quat=Quaternion(Vector((0, 1, 0)), math.radians(14.0 * (1.0 - t) + 7.0)))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, 3.0, -4.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, -1.0, 2.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.085, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.075, -0.125, az_r), (0.92, -0.30, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.205, 0.100, 0.720), (-0.34, 0.56, -0.75), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.145, -0.130, 0.680), (-0.36, -0.58, -0.72), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Right", "fist")
        set_device_states(arm, boot_jets=0.0)
        auto_ground_hips(arm, body_mesh, extra_z=0.0)


def pose_shoulder_micro_missiles(arm, body_mesh, brace, pod_open, flight_t=0.0, show_missiles=False):
    """
    Medium Shot B (Alternate): Shoulder Micro-Missiles
    Shoulder pods pop open, firing two homing mini-rockets that curve smoothly toward the opponent's chest!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    set_hips(arm, pos_offset_w=(-0.02 * brace, 0.0, -0.022 - 0.026 * brace), euler_deg=(0.0, 4.0 + 6.0 * brace, -14.0 * (1.0 - 0.5 * brace)))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 7.0 * brace, -14.0 * (1.0 - 0.5 * brace)))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 8.0 * brace, -15.0 * (1.0 - 0.5 * brace)))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 8.0 * brace, -16.0 * (1.0 - 0.5 * brace)))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 - 2.0 * brace, -4.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0 - 4.0 * brace, 2.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085, 0.125, az_l), pole_dir_w=(1.0, 0.24, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.20, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.075, -0.130, az_r), pole_dir_w=(0.92, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))

    # Arms braced back-outward in tactical target-lock posture (leaving shoulder pods 100% clear & visible!)
    lh_t = Vector((0.185, 0.125, 0.690)).lerp(Vector((0.095, 0.215, 0.605)), brace)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_t, pole_dir_w=(-0.35, 0.92, -0.45))
    orient_hand_palm(arm, "Left", Vector((0.30, -0.94, 0.0)))
    curl_hand(arm, "Left", "fist")

    rh_t = Vector((0.125, -0.155, 0.645)).lerp(Vector((0.085, -0.215, 0.600)), brace)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_t, pole_dir_w=(-0.35, -0.92, -0.45))
    orient_hand_palm(arm, "Right", Vector((0.30, 0.94, 0.0)))
    curl_hand(arm, "Right", "fist")

    # Two staggered Homing Mini-Rockets (distinct high/low corkscrew arcs across full arena to enemy chest!)
    if show_missiles:
        u = flight_t
        arc_z_l = math.sin(math.pi * u) * 0.13
        arc_z_r = math.sin(math.pi * u) * 0.03 - 0.04 * math.sin(math.pi * min(1.0, u * 1.3))
        arc_y = math.sin(math.pi * u) * 0.14
        # Relative offset from pod launch mount (-0.010, ±0.098, ~0.82) -> clears helmet/shoulders cleanly before arcing to opponent
        dx_l = 0.14 + 0.96 * u
        dx_r = 0.12 + 0.92 * max(0.0, u - 0.03)
        dy_l = arc_y - 0.080 * (u ** 1.2)
        dz_l = 0.04 + arc_z_l - 0.16 * (u ** 1.1)
        dz_r = 0.01 + arc_z_r - 0.15 * (u ** 1.1)
        pitch_l = -14.0 * (1.0 - u) + 14.0 * u
        pitch_r = -6.0 * (1.0 - u) + 12.0 * u
        yaw_l = 16.0 * (1.0 - u) - 10.0 * u
        yaw_r = -yaw_l
        m_sc = 1.28
        set_device_states(
            arm,
            pod_open=pod_open,
            missile_l_pos=(dx_l, dy_l, dz_l),
            missile_l_rot=(0.0, pitch_l, yaw_l),
            missile_l_scale=m_sc,
            missile_r_pos=(dx_r, -dy_l, dz_r),
            missile_r_rot=(0.0, pitch_r, yaw_r),
            missile_r_scale=m_sc,
        )
    else:
        set_device_states(arm, pod_open=pod_open)

    auto_ground_hips(arm, body_mesh, extra_z=0.0)


def pose_unibeam_overdrive(arm, body_mesh, charge, blast):
    """
    Long Shot A: Unibeam Overdrive
    Charges chest reactor, blasting a continuous wide laser beam!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    b = blast
    c = charge * (1.0 - b)

    # Windup crouches low gathering energy; firing locks chest dead-upright (+0 deg -> beam blasts 100% level horizontal!)
    hips_z = -0.022 - 0.055 * c - 0.032 * b
    hips_pitch = 8.0 * c + 0.0 * b
    spine_b = max(0.0, 1.0 - b)
    set_hips(arm, pos_offset_w=(-0.03 * c + 0.02 * b, 0.0, hips_z), euler_deg=(0.0, hips_pitch, -14.0 * (1.0 - max(c, b))))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 * spine_b + 7.0 * c, -14.0 * (1.0 - max(c, b))))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 * spine_b + 9.0 * c, -15.0 * (1.0 - max(c, b))))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 * spine_b + 10.0 * c, -16.0 * (1.0 - max(c, b))))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 * spine_b - 4.0 * c, 0.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0 * spine_b - 6.0 * c, 0.0))

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.085 + 0.03 * b, 0.130, az_l), pole_dir_w=(1.0, 0.28, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.22, 0.0))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.085 - 0.02 * b, -0.135, az_r), pole_dir_w=(0.92, -0.32, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))

    # Charge: hands frame reactor tightly; Blast: athletic flared open-palm repulsor brace (NO awkward Naruto behind-back!)
    lh_charge = Vector((0.20, 0.145, 0.715))
    lh_blast  = Vector((0.12, 0.285, 0.650))
    rh_charge = Vector((0.20, -0.145, 0.715))
    rh_blast  = Vector((0.12, -0.285, 0.650))

    lh_t = Vector((0.205, 0.085, 0.680)).lerp(lh_charge, c) if b < 0.001 else lh_charge.lerp(lh_blast, b)
    rh_t = Vector((0.115, -0.135, 0.640)).lerp(rh_charge, c) if b < 0.001 else rh_charge.lerp(rh_blast, b)

    l_pole = Vector((-0.38, 0.48, -0.78)).lerp(Vector((-0.55, 0.58, -0.60)), max(c, b))
    r_pole = Vector((-0.42, -0.55, -0.72)).lerp(Vector((-0.55, -0.58, -0.60)), max(c, b))

    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_t, pole_dir_w=l_pole)
    orient_hand_palm(arm, "Left", Vector((0.35, -0.92, 0.0)).lerp(Vector((0.92, -0.35, -0.10)), max(c, b)))
    curl_hand(arm, "Left", "open")

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_t, pole_dir_w=r_pole)
    orient_hand_palm(arm, "Right", Vector((0.20, 0.96, 0.0)).lerp(Vector((0.92, 0.35, -0.10)), max(c, b)))
    curl_hand(arm, "Right", "open")

    set_device_states(arm, unibeam=b, back_jets=0.0)
    auto_ground_hips(arm, body_mesh, extra_z=0.0)


def pose_nanotech_ram_punch(arm, body_mesh, phase, t=1.0):
    """
    Long Shot B (Alternate): One-Shot Heavy Coil-From-Back Mark 50 Nanotech Battering-Ram Smash!
    Coils weight back with right nanotech bronze X-vent ram cocked far behind the hip, then drives
    forward in ONE explosive linear haymaker smash straight into the opponent's chest/shield!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z_world(arm)

    if phase == 'coil':
        # Deep athletic rear weight shift + twisted torso + right ram arm cocked far back behind right hip!
        u = t
        hips_x = -0.065 * u
        hips_z = -0.022 - 0.032 * u
        hips_yaw = -14.0 - 28.0 * u  # -42 deg deep right-hand chamber twist
        set_hips(arm, pos_offset_w=(hips_x, 0.0, hips_z), euler_deg=(0.0, 4.0 + 10.0 * u, hips_yaw))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 5.0 + 10.0 * u, hips_yaw - 3.0 * u))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 6.0 + 11.0 * u, hips_yaw - 6.0 * u))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 7.0 + 12.0 * u, hips_yaw - 9.0 * u))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -8.0 * u))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -1.0, 4.0 * u))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.085 - 0.02 * u, 0.120, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.095 - 0.05 * u, -0.130, az_r), (0.90, -0.32, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.85, -0.40, 0.0))

        # Left arm reaches forward as guard; Right ram chambers HORIZONTALLY at shoulder height pointing toward target!
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.26 * u + 0.16 * (1.0 - u), 0.095, 0.695), (-0.34, 0.56, -0.75), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Left", "fist")

        rh_c = Vector((0.125, -0.135, 0.655)).lerp(Vector((0.02, -0.275, 0.725)), u)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          rh_c, (-0.52, -0.84, 0.10), lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_palm(arm, "Right", Vector((0.0, 0.22, -0.97)), max_forearm_roll_deg=45.0, max_wrist_roll_deg=0.0)
        curl_hand(arm, "Right", "fist")

        set_device_states(arm, back_jets=0.95 * u, boot_jets=0.0, nano_ram_r=0.40 + 0.65 * u)
        auto_ground_hips(arm, body_mesh, extra_z=0.0)

    elif phase in ('drive', 'smash'):
        # Explosive one-shot forward drive from shoulder-level chamber -> solid straight smash (+X) into chest/shield!
        is_sm = (phase == 'smash')
        u = 1.0 if is_sm else t
        hx = -0.065 + 0.225 * u + (0.02 * math.sin(math.pi * t) if is_sm else 0.0)
        hz = -0.054 + 0.028 * u
        yaw = -42.0 + 72.0 * u
        pitch = 14.0 + 8.0 * u
        set_hips(arm, pos_offset_w=(hx, 0.0, hz), euler_deg=(0.0, pitch, yaw))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, pitch + 2.0, yaw + 4.0 * u))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, pitch + 3.0, yaw + 8.0 * u))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, pitch + 4.0, yaw + 12.0 * u))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 8.0, 10.0 * u))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -2.0, 2.0))

        # Power planted stance transfer: lead left boot stomps forward, rear right boot plants solidly (zero ankle hyperextension!)
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (hx + 0.14 * u + 0.04, 0.125, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.16, 0.0))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (hx - 0.14 * u - 0.04, -0.130, az_r + 0.008 * u), (0.94, -0.24, 0.1), lock_twist_local_axis='X', max_ext_ratio=0.975)
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.94, -0.20, 0.0), pitch_deg=0.0)

        # Left fist snaps strongly behind ribs for violent shoulder counter-torque
        lh_t = Vector((0.26, 0.095, 0.695)).lerp(Vector((hx - 0.06, 0.230, 0.625)), u)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          lh_t, (-0.50, 0.68, -0.52), lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Left", "fist")

        # Right shoulder & forearm punch dead-straight +X into target from shoulder-level chamber!
        rot_local(arm, "mixamorig:RightShoulder", ry_deg=12.0 * u, rz_deg=-22.0 * u)
        rh_t = Vector((0.02, -0.275, 0.725)).lerp(Vector((hx + 0.49, -0.025, 0.700)), u)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          rh_t, (-0.18, -0.78, -0.60), lock_twist_local_axis='X', lock_sign=-1.0, max_ext_ratio=0.994)
        orient_hand_palm(arm, "Right", Vector((0.0, 0.20, -0.98)), max_forearm_roll_deg=55.0, max_wrist_roll_deg=0.0)
        curl_hand(arm, "Right", "fist")

        set_device_states(arm, back_jets=1.25 + 0.55 * u, boot_jets=0.0, nano_ram_r=1.08 + 0.08 * u, shockwave_scale=0.001)
        auto_ground_hips(arm, body_mesh, extra_z=0.0)

    # Align BackJet thrusters cleanly backward (-X) driving punch momentum (angled subtly downward in coil so shoulder silhouette is crisp)!
    bpy.context.view_layer.update()
    bj_coil_offset = -0.36 if phase == 'coil' else 0.04
    for fname_bj, tgt_v in (
        ("BackJet_Flame_L_Root", Vector((-0.90, 0.14, bj_coil_offset))),
        ("BackJet_Flame_R_Root", Vector((-0.90, -0.14, bj_coil_offset))),
    ):
        pbf = arm.pose.bones.get(fname_bj)
        if pbf and pbf.scale.z > 0.05:
            R_cur_b = pbf.matrix.to_3x3().normalized()
            z_cur = (R_cur_b @ Vector((0, 0, 1))).normalized()
            q_align = z_cur.rotation_difference(tgt_v.normalized())
            R_new_b = q_align.to_matrix() @ R_cur_b
            P_curr = pbf.parent.matrix.to_3x3().normalized()
            P_rest = pbf.bone.parent.matrix_local.to_3x3().normalized()
            L_rest = P_rest.inverted() @ pbf.bone.matrix_local.to_3x3().normalized()
            R_zero = (P_curr @ L_rest).normalized()
            pbf.rotation_quaternion = (R_zero.inverted() @ R_new_b).to_quaternion().normalized()
    bpy.context.view_layer.update()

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
    loc_bones = {"mixamorig:Hips", "Missile_L_Root", "Missile_R_Root", "MissilePod_L_Root", "MissilePod_R_Root", "Shockwave_Root", "LegClamp_Root"}
    scale_bones = {
        "Fist_R_Shell", "OpenPalm_R_Root",
        "Unibeam_Beam_Root", "PalmBlast_R_Root", "KnuckleFlash_R_Root", "NanoRam_R_Root",
        "LegClamp_Root", "PalmJet_L_Root", "PalmJet_R_Root",
        "BackJet_Flame_L_Root", "BackJet_Flame_R_Root",
        "BootFlame_L_Root", "BootFlame_R_Root",
        "MissilePod_L_Root", "MissilePod_R_Root",
        "Missile_L_Root", "Missile_R_Root", "Shockwave_Root",
    }
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if pb.name in loc_bones:
            pb.keyframe_insert(data_path="location", frame=frame)
        if pb.name in scale_bones:
            pb.keyframe_insert(data_path="scale", frame=frame)

def push_action_nla(arm, act, start_f, end_f):
    set_action_auto_clamped(act)
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, start_f, act)
    strip.action_frame_start = start_f
    strip.action_frame_end = end_f
    arm.animation_data.action = None

def build_all_animations(arm, body_mesh):
    bpy.context.scene.render.fps = 30
    if not arm.animation_data:
        arm.animation_data_create()
    az_l, az_r = get_rest_ankle_z_world(arm)

    # 0. Idle_Stance (1..48 loop)
    act_idle = bpy.data.actions.new("Idle_Stance")
    arm.animation_data.action = act_idle
    prev_q = {}
    for fr, br in [(1, 0.0), (13, 1.0), (25, 0.0), (37, -1.0), (48, 0.0)]:
        pose_fighting_stance(arm, body_mesh, breath=br)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_idle, 1, 48)

    # 1. Repulsor_Straight (1..16, peak @ f=6 = 38%)
    act_rs = bpy.data.actions.new("Repulsor_Straight")
    arm.animation_data.action = act_rs
    prev_q = {}
    for fr, fv, lv, fl in [
        (1, 0.0, 0.0, 0.0), (2, 0.0, 0.5, 0.0), (3, 0.0, 1.0, 0.0),
        (4, 0.45, 0.0, 0.35), (5, 0.85, 0.0, 1.1), (6, 1.0, 0.0, 1.65),
        (7, 0.94, 0.0, 1.35), (10, 0.45, 0.0, 0.25), (13, 0.14, 0.0, 0.0), (16, 0.0, 0.0, 0.0),
    ]:
        if fr in (1, 16):
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_repulsor_straight(arm, body_mesh, fv, load=lv, flash=fl)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_rs, 1, 16)

    # 2. Repulsor_Palm_Beam (1..18, NO body spin — crisp open-palm repulsor light beam straight +X!)
    act_rpb = bpy.data.actions.new("Repulsor_Palm_Beam")
    arm.animation_data.action = act_rpb
    prev_q = {}
    for fr, chv, aext, popen, bl in [
        (1,  0.0, 0.00, 0.0, 0.0),
        (3,  1.0, 0.00, 0.3, 0.0),
        (6,  0.0, 0.68, 1.0, 0.25),
        (9,  0.0, 1.00, 1.0, 1.15),
        (11, 0.0, 1.00, 1.0, 1.25),
        (14, 0.0, 0.55, 0.7, 0.20),
        (18, 0.0, 0.00, 0.0, 0.0),
    ]:
        if fr in (1, 18):
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_repulsor_palm_beam(arm, body_mesh, chv, aext, popen, blast=bl)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_rpb, 1, 18)

    # 3. Nanotech_Leg_Ram (1..30: coil f=3, launch f=6..9, twin-boot bronze ram chest slam @ f=12 = 40%, 360 backflip f=14..22, land f=25..30)
    act_nlr = bpy.data.actions.new("Nanotech_Leg_Ram")
    arm.animation_data.action = act_nlr
    prev_q = {}
    for fr, ph, tv, flp in [
        (1,  'stance',   0.00, 0.0),
        (2,  'coil',     0.45, 0.0),
        (3,  'coil',     1.00, 0.0),
        (6,  'launch',   0.25, 0.0),
        (9,  'launch',   0.78, 0.0),
        (12, 'impact',   1.00, 0.0),
        (14, 'impact',   0.85, 0.0),
        (16, 'backflip', 0.18, -110.0),
        (18, 'backflip', 0.42, -175.0),
        (20, 'backflip', 0.68, -240.0),
        (22, 'backflip', 0.90, -305.0),
        (25, 'land',     0.30, 0.0),
        (28, 'land',     0.78, 0.0),
        (30, 'stance',   0.00, 0.0),
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_nanotech_leg_ram(arm, body_mesh, ph, tv, flip_deg=flp)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_nlr, 1, 30)

    # 4. Shoulder_Micro_Missiles (1..24, pods pop open f=4..18, 2 homing rockets launch f=7..15)
    act_smm = bpy.data.actions.new("Shoulder_Micro_Missiles")
    arm.animation_data.action = act_smm
    prev_q = {}
    for fr, br, po, ft, sm in [
        (1,  0.0, 0.0, 0.00, False),
        (3,  0.7, 0.4, 0.00, False),
        (5,  1.0, 1.0, 0.00, False),
        (7,  1.0, 1.0, 0.05, True),
        (9,  1.0, 1.0, 0.32, True),
        (11, 1.0, 1.0, 0.62, True),
        (13, 1.0, 1.0, 0.88, True),
        (14, 1.0, 1.0, 1.00, True),
        (16, 0.8, 0.8, 1.00, False),
        (19, 0.4, 0.2, 0.00, False),
        (24, 0.0, 0.0, 0.00, False),
    ]:
        if fr in (1, 24):
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_shoulder_micro_missiles(arm, body_mesh, br, po, flight_t=ft, show_missiles=sm)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_smm, 1, 24)

    # 5. Unibeam_Overdrive (1..28, charge @ f=4..7, blast laser @ f=10..19, recover @ f=22..28)
    act_ubo = bpy.data.actions.new("Unibeam_Overdrive")
    arm.animation_data.action = act_ubo
    prev_q = {}
    for fr, ch, bl in [
        (1,  0.0, 0.0),
        (3,  0.6, 0.0),
        (6,  1.0, 0.0),
        (8,  0.6, 0.45),
        (10, 0.0, 1.0),
        (14, 0.0, 1.15),
        (18, 0.0, 1.05),
        (21, 0.0, 0.45),
        (24, 0.0, 0.15),
        (28, 0.0, 0.0),
    ]:
        if fr in (1, 28):
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_unibeam_overdrive(arm, body_mesh, ch, bl)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_ubo, 1, 28)

    # 6. Nanotech_Ram_Punch (1..26: deep coil behind hip f=2..5, 1-shot explosive snap drive f=7..9 -> solid smash @ f=10 = 40%, crush hold f=12..14, retract f=18..26)
    act_nrp = bpy.data.actions.new("Nanotech_Ram_Punch")
    arm.animation_data.action = act_nrp
    prev_q = {}
    for fr, ph, tv in [
        (1,  'stance', 0.0),
        (3,  'coil',   0.65),
        (5,  'coil',   1.00),
        (7,  'drive',  0.35),
        (9,  'drive',  0.82),
        (10, 'smash',  0.55),
        (12, 'smash',  0.90),
        (14, 'smash',  1.00),
        (18, 'coil',   0.45),
        (22, 'coil',   0.15),
        (26, 'stance', 0.0),
    ]:
        if ph == 'stance':
            pose_fighting_stance(arm, body_mesh, 0.0)
        else:
            pose_nanotech_ram_punch(arm, body_mesh, ph, tv)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_nrp, 1, 26)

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
                          (0.11 - 0.05 * stride, 0.165, 0.56), (-0.25, 0.95, -0.45))
        orient_hand_palm(arm, "Left", Vector((0.20, -0.96, 0.0))); curl_hand(arm, "Left", "fist")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.11 + 0.05 * stride, -0.165, 0.56), (-0.25, -0.95, -0.45))
        orient_hand_palm(arm, "Right", Vector((0.20, 0.96, 0.0))); curl_hand(arm, "Right", "fist")
        set_device_states(arm)
        auto_ground_hips(arm, body_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_walk, 1, 20)

    # 8. Hit_Light (1..10)
    act_hl = bpy.data.actions.new("Hit_Light")
    arm.animation_data.action = act_hl
    prev_q = {}
    pose_fighting_stance(arm, body_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.025, 0.0, -0.024), euler_deg=(0.0, -5.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -6.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -8.0, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -10.0, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -8.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -10.0, 2.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.080, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.075, -0.125, az_r), (0.92, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.15, 0.145, 0.70), (-0.25, 0.92, -0.45))
    curl_hand(arm, "Left", "guard")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.09, -0.175, 0.63), (-0.32, -0.92, -0.45))
    curl_hand(arm, "Right", "fist")
    set_device_states(arm)
    auto_ground_hips(arm, body_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 4)
    pose_fighting_stance(arm, body_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 10)
    push_action_nla(arm, act_hl, 1, 10)

    # 9. Hit_Heavy (1..16)
    act_hh = bpy.data.actions.new("Hit_Heavy")
    arm.animation_data.action = act_hh
    prev_q = {}
    pose_fighting_stance(arm, body_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.06, 0.0, -0.040), euler_deg=(0.0, -14.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -16.0, -14.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -19.0, -15.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -22.0, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -16.0, -6.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -18.0, 2.0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.070, 0.115, az_l), (1.0, 0.22, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.98, 0.18, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.085, -0.125, az_r), (0.92, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.90, -0.34, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.08, 0.185, 0.72), (-0.30, 0.92, -0.40))
    curl_hand(arm, "Left", "guard")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.03, -0.195, 0.65), (-0.35, -0.95, -0.40))
    curl_hand(arm, "Right", "fist")
    set_device_states(arm)
    auto_ground_hips(arm, body_mesh, 0.0)
    enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 6)
    pose_fighting_stance(arm, body_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 16)
    push_action_nla(arm, act_hh, 1, 16)

    # 10. Knockout (1..24)
    act_ko = bpy.data.actions.new("Knockout")
    arm.animation_data.action = act_ko
    prev_q = {}
    pose_fighting_stance(arm, body_mesh, 0.0); enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, 1)
    for fr, t in [(4, 0.20), (8, 0.45), (12, 0.72), (16, 0.90), (24, 1.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(-0.10 * t, 0.0, -0.02 - 0.45 * t), euler_deg=(0.0, -86.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -88.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -89.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -89.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -80.0 * t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -68.0 * t, 0.0))
        lf_t = Vector((0.085, 0.115, az_l)).lerp(Vector((0.37, 0.145, 0.050)), t)
        rf_t = Vector((-0.075, -0.125, az_r)).lerp(Vector((0.34, -0.150, 0.050)), t)
        l_pole = Vector((1.0, 0.22, 0.1)).lerp(Vector((0.18, 0.35, 0.90)), t)
        r_pole = Vector((0.92, -0.30, 0.1)).lerp(Vector((0.18, -0.35, 0.90)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", lf_t, l_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (1.0, 0.22, 0.0), pitch_deg=-58.0 * t)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", rf_t, r_pole, lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (1.0, -0.22, 0.0), pitch_deg=-58.0 * t)
        lh_t = Vector((0.185, 0.125, 0.690)).lerp(Vector((-0.04, 0.285, 0.055)), t)
        rh_t = Vector((0.125, -0.155, 0.645)).lerp(Vector((-0.01, -0.365, 0.055)), t)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", lh_t, (-0.15, 0.95, 0.55))
        curl_hand(arm, "Left", "open")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", rh_t, (-0.15, -0.95, 0.55))
        curl_hand(arm, "Right", "open")
        set_device_states(arm)
        auto_ground_hips(arm, body_mesh, 0.0)
        enforce_quat_continuity(arm, prev_q); keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_ko, 1, 24)

    # 11. Victory_Stance (1..36 loop): Straight Upright Heroic Hover & Real Armored Open-Palm Repulsor Salute!
    act_vic = bpy.data.actions.new("Victory_Stance")
    arm.animation_data.action = act_vic
    prev_q = {}
    for fr, br in [(1, 0.0), (18, 1.0), (36, 0.0)]:
        reset_pose(arm)
        hz = 0.06 + 0.020 * br
        # Arrow-straight upright torso (positive/neutral vertical pitch, zero backward lean!)
        set_hips(arm, pos_offset_w=(0.0, 0.0, hz), euler_deg=(0.0, 1.5, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 2.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 2.5, -9.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 3.0, -10.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 1.0, -3.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 0.0, 3.0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          (0.030, 0.115, az_l + hz + 0.01), (1.0, 0.16, 0.05), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", (0.99, 0.14, 0.0), pitch_deg=10.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          (-0.020, -0.115, az_r + hz + 0.02), (1.0, -0.16, 0.05), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", (0.96, -0.16, 0.0), pitch_deg=12.0)
        # Right arm raised forward in clean armored open-palm repulsor salute (zero skeletal wrist twist/gap!)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          (0.25, -0.19, 0.77 + 0.015 * br), (-0.20, -0.88, -0.35), lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_palm(arm, "Right", Vector((0.20, 0.10, -0.97)), max_forearm_roll_deg=80.0, max_wrist_roll_deg=0.0)
        aim_hand_frame(arm, "Right", Vector((0.18, -0.05, 0.98)), Vector((0.94, 0.24, 0.22)), max_wrist_tilt_deg=80.0)
        curl_hand(arm, "Right", "fist")
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          (0.05, 0.21, 0.56), (-0.25, 0.92, -0.45), lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_palm(arm, "Left", Vector((0.40, -0.90, 0.0)))
        curl_hand(arm, "Left", "fist")
        set_device_states(arm, open_palm_r=True, back_jets=0.45 + 0.15 * br, boot_jets=0.65 + 0.2 * br)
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
        bg.inputs[0].default_value = (0.09, 0.12, 0.18, 1.0)
        bg.inputs[1].default_value = 1.8

    if "KeyLight" not in bpy.data.objects:
        for nm, energy, rot_deg in [
            ("KeyLight", 3.6, (45, 0, -45)),
            ("FillLight", 2.4, (30, 0, 120)),
            ("RimLight", 2.8, (-35, 0, 180)),
            ("BackFillLight", 2.2, (35, 0, 180)),
        ]:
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

def check_ground_and_joints(arm, body_mesh):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = body_mesh.evaluated_get(depsgraph)
    mw = eval_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in eval_mesh.data.vertices)
    max_z = max((mw @ v.co).z for v in eval_mesh.data.vertices)
    elb_l = get_joint_angle_deg(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm")
    elb_r = get_joint_angle_deg(arm, "mixamorig:RightArm", "mixamorig:RightForeArm")
    knee_l = get_joint_angle_deg(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg")
    knee_r = get_joint_angle_deg(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg")
    return min_z, max_z, elb_l, elb_r, knee_l, knee_r

def audit_all_clips(arm, body_mesh):
    scene = bpy.context.scene
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    clips = [
        ("Idle_Stance", 1, 48),
        ("Repulsor_Straight", 1, 16),
        ("Repulsor_Palm_Beam", 1, 18),
        ("Nanotech_Leg_Ram", 1, 30),
        ("Shoulder_Micro_Missiles", 1, 24),
        ("Unibeam_Overdrive", 1, 28),
        ("Nanotech_Ram_Punch", 1, 26),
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
        max_z_all = -999.0
        for fr in range(sf, ef + 1):
            scene.frame_set(fr)
            min_z, max_z, el, er, kl, kr = check_ground_and_joints(arm, body_mesh)
            min_z_all = min(min_z_all, min_z)
            max_z_all = max(max_z_all, max_z)
            if min_z < -0.015:
                issues.append(f"{name} f={fr}: min_z={min_z:.4f}")
        log(f"Audit {name} ({sf}..{ef}): min_z={min_z_all:.4f}m, max_z={max_z_all:.4f}m")
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    return issues

def render_pose_views(arm, body_mesh, action_name, frame, prefix, views=("front", "3q_left", "right")):
    scene, cam_obj = setup_render_studio()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = bpy.data.actions[action_name]
    scene.frame_set(frame)

    min_z, max_z, el, er, kl, kr = check_ground_and_joints(arm, body_mesh)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    hips_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Hips"].head
    log(f"[{prefix}] {action_name} f={frame}: min_z={min_z:.4f}m, max_z={max_z:.4f}m, elb=({el:.1f},{er:.1f}), knee=({kl:.1f},{kr:.1f})")

    def look_at(target, pos):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    is_ram = "nanotech_ram" in prefix
    is_missiles = "missiles" in prefix
    is_unibeam = "unibeam" in prefix
    is_palm = "palm_beam" in prefix
    is_flip = "backflip" in prefix
    z_c = 0.88 if is_flip else (0.54 if is_ram else 0.50)
    dist = 2.65 if (is_ram or is_missiles or is_unibeam or is_palm or is_flip) else 1.85
    x_off = 0.24 if (is_ram or is_missiles or is_unibeam or is_palm) else 0.05
    target = (hips_w.x + x_off, 0.0, z_c)

    if "front" in views:
        look_at(target, (hips_w.x + x_off + dist, 0.0, z_c + 0.04))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_front.png")
        bpy.ops.render.render(write_still=True)

    if "3q_left" in views:
        look_at(target, (hips_w.x + x_off + dist * 0.72, dist * 0.72, z_c + 0.14))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_3q_left.png")
        bpy.ops.render.render(write_still=True)

    if "right" in views:
        look_at(target, (hips_w.x + x_off + 0.06, -dist, z_c + 0.06))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_right.png")
        bpy.ops.render.render(write_still=True)

    if "back" in views:
        look_at(target, (hips_w.x - dist, 0.0, z_c + 0.12))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_back.png")
        bpy.ops.render.render(write_still=True)

    for tr in arm.animation_data.nla_tracks:
        tr.mute = False

def render_device_closeups(arm, body_mesh):
    scene, cam_obj = setup_render_studio()
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True

    def look_at(target, pos):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    # 1. Chest Arc Reactor + Visor Eyes closeup + BOTH HANDS closeups in Idle_Stance
    arm.animation_data.action = bpy.data.actions["Idle_Stance"]
    scene.frame_set(1)
    bpy.context.view_layer.update()
    look_at((0.06, 0.0, 0.80), (0.48, 0.14, 0.84))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_chest_head.png")
    bpy.ops.render.render(write_still=True)

    look_at((0.16, -0.02, 0.67), (0.56, -0.04, 0.72))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_stance_hands.png")
    bpy.ops.render.render(write_still=True)

    # 2. Back Jets + Twin Leg-Ram Boot Hammers closeup in Nanotech_Leg_Ram
    arm.animation_data.action = bpy.data.actions["Nanotech_Leg_Ram"]
    scene.frame_set(12)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    sp2 = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Spine2"].head
    look_at(sp2, (sp2.x - 0.50, -0.35, sp2.z + 0.10))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_back_jets.png")
    bpy.ops.render.render(write_still=True)

    lc = arm.matrix_world @ arm_eval.pose.bones["LegClamp_Root"].head
    look_at(lc + Vector((0.12, 0.0, 0.0)), (lc.x + 0.46, -0.26, lc.z + 0.12))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_leg_ram.png")
    bpy.ops.render.render(write_still=True)

    # 3. Open Palm Repulsor + Sculpted 5 Fingers + Emitter + Beam closeup in Repulsor_Palm_Beam
    arm.animation_data.action = bpy.data.actions["Repulsor_Palm_Beam"]
    scene.frame_set(10)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    rh = arm.matrix_world @ arm_eval.pose.bones["OpenPalm_R_Root"].head
    look_at(rh + Vector((0.08, 0.0, 0.02)), (rh.x + 0.28, rh.y - 0.16, rh.z + 0.05))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_palm_blast.png")
    bpy.ops.render.render(write_still=True)

    # 4. Shoulder Micro-Missile Pods Open closeup
    arm.animation_data.action = bpy.data.actions["Shoulder_Micro_Missiles"]
    scene.frame_set(8)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    pod = arm.matrix_world @ arm_eval.pose.bones["MissilePod_L_Root"].head
    look_at(pod + Vector((0.02, -0.02, 0.02)), (pod.x + 0.36, pod.y + 0.28, pod.z + 0.22))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_shoulder_pods.png")
    bpy.ops.render.render(write_still=True)

    # 5. Movie Mark 50 Octagonal Bronze Nanotech Ram Punch closeup (3/4 front face!)
    arm.animation_data.action = bpy.data.actions["Nanotech_Ram_Punch"]
    scene.frame_set(11)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    ram = arm.matrix_world @ arm_eval.pose.bones["NanoRam_R_Root"].head
    look_at(ram + Vector((0.16, 0.0, 0.0)), (ram.x + 0.44, ram.y - 0.28, ram.z + 0.10))
    scene.render.filepath = os.path.join(RENDER_DIR, "closeup_nano_ram.png")
    bpy.ops.render.render(write_still=True)

    for tr in arm.animation_data.nla_tracks:
        tr.mute = False

def export_glb(arm):
    arm.animation_data.action = None
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    reset_pose(arm)
    # Collapse transient weapon/exhaust VFX bones in rest pose so rest bounding box matches body armor!
    set_device_states(arm)
    bpy.context.view_layer.update()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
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
        arm, body_mesh = setup_scene()
        build_all_animations(arm, body_mesh)
        issues = audit_all_clips(arm, body_mesh)
        if issues:
            log(f"AUDIT WARNINGS: {issues}")

        export_glb(arm)
        arm.animation_data.action = bpy.data.actions["Idle_Stance"]
        bpy.context.scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
        log(f"Saved {OUT_BLEND}")

        render_pose_views(arm, body_mesh, "Idle_Stance", 1, "stance", views=("front", "3q_left", "right", "back"))
        render_pose_views(arm, body_mesh, "Repulsor_Straight", 6, "repulsor_straight", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Repulsor_Palm_Beam", 10, "repulsor_palm_beam", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Nanotech_Leg_Ram", 12, "nanotech_leg_ram_impact", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Nanotech_Leg_Ram", 18, "nanotech_leg_ram_backflip", views=("3q_left", "right"))
        render_pose_views(arm, body_mesh, "Nanotech_Leg_Ram", 27, "nanotech_leg_ram_land", views=("3q_left", "right"))
        render_pose_views(arm, body_mesh, "Shoulder_Micro_Missiles", 11, "shoulder_missiles", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Unibeam_Overdrive", 14, "unibeam_overdrive", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Nanotech_Ram_Punch", 5,  "nanotech_ram_coil",  views=("3q_left", "right"))
        render_pose_views(arm, body_mesh, "Nanotech_Ram_Punch", 11, "nanotech_ram_smash", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Victory_Stance", 18, "victory", views=("front", "3q_left", "right"))
        render_pose_views(arm, body_mesh, "Knockout", 24, "ko", views=("3q_left", "right"))
        render_device_closeups(arm, body_mesh)
    except Exception:
        log(traceback.format_exc())
        raise
    finally:
        with open(DONE_MARKER, "w") as f:
            f.write("OK\n")

if __name__ == "__main__":
    main()
