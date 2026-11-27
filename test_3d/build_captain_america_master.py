import bpy
import bmesh
import math
import os
import json
import struct
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

RAW_GLB = r"D:\Keyboard stickman warrior\scratch\captain_america_raw_backup.glb"
OUT_BLEND = r"D:\Keyboard stickman warrior\test_3d\Captain_America_Rigged.blend"
OUT_GLB = r"D:\Keyboard stickman warrior\apps\web\public\assets\3d\characters\captain_america.glb"
RENDER_DIR = r"D:\Keyboard stickman warrior\scratch\cap_blender_renders"
DONE_MARKER = r"D:\Keyboard stickman warrior\test_3d\build_captain_america_master.py.done"
LOG_PATH = r"D:\Keyboard stickman warrior\scratch\cap_master_build.log"

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

logs = []
def log(msg):
    s = str(msg)
    print(s)
    logs.append(s)
    with open(LOG_PATH, "a") as f:
        f.write(s + "\n")

if os.path.exists(LOG_PATH):
    os.remove(LOG_PATH)

def make_pbr_mat(name, base_color, metallic=0.85, roughness=0.22):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_vibranium_shield(name="Vibranium_Shield", R=0.154, grip_p0=None, grip_p1=None, forearm_pts=None):
    """
    Authentic convex 3D MCU Vibranium Shield in local space:
      +Z = convex front face with raised beveled 5-pointed star
      -Z = concave titanium back plate + snug leather forearm strap + ergonomic palm grip bar
      +Y = distal direction (toward left hand/fingers)
      -Y = proximal direction (toward left elbow)
    """
    mesh = bpy.data.meshes.new(name + "_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)

    mat_red = make_pbr_mat("Shield_Red_Anodized", (0.60, 0.025, 0.025), metallic=0.88, roughness=0.19)
    mat_silver = make_pbr_mat("Shield_Silver_Vibranium", (0.87, 0.90, 0.95), metallic=0.96, roughness=0.13)
    mat_blue = make_pbr_mat("Shield_Blue_Cobalt", (0.035, 0.14, 0.50), metallic=0.84, roughness=0.21)
    mat_rim = make_pbr_mat("Shield_Rim_Reinforced", (0.76, 0.045, 0.045), metallic=0.94, roughness=0.14)
    mat_back = make_pbr_mat("Shield_Back_Titanium", (0.09, 0.11, 0.14), metallic=0.86, roughness=0.30)
    mat_leather = make_pbr_mat("Shield_Leather_Straps", (0.15, 0.070, 0.032), metallic=0.05, roughness=0.62)
    mat_steel = make_pbr_mat("Shield_Buckle_Steel", (0.52, 0.55, 0.60), metallic=0.94, roughness=0.20)

    for m in [mat_red, mat_silver, mat_blue, mat_rim, mat_back, mat_leather, mat_steel]:
        obj.data.materials.append(m)

    bm = bmesh.new()

    def dome_z(r):
        t = min(1.0, max(0.0, r / R))
        return 0.022 * (1.0 - t * t)

    thickness = 0.0046
    n_seg = 64

    bands = [
        (0.0,    0.052, 2),
        (0.052,  0.087, 0),
        (0.087,  0.120, 1),
        (0.120,  0.148, 0),
        (0.148,  R,     3),
    ]

    for r_in, r_out, midx in bands:
        r_steps = 4 if r_in == 0 else 3
        radii = [r_in + (r_out - r_in) * (k / r_steps) for k in range(r_steps + 1)]
        if r_in == 0.0:
            c_vert = bm.verts.new((0.0, 0.0, dome_z(0.0)))
            rings = []
            for r in radii[1:]:
                ring = [bm.verts.new((r * math.cos(2 * math.pi * i / n_seg),
                                      r * math.sin(2 * math.pi * i / n_seg),
                                      dome_z(r))) for i in range(n_seg)]
                rings.append(ring)
            for i in range(n_seg):
                j = (i + 1) % n_seg
                f = bm.faces.new((c_vert, rings[0][i], rings[0][j]))
                f.material_index = midx
                f.smooth = True
            for k in range(len(rings) - 1):
                for i in range(n_seg):
                    j = (i + 1) % n_seg
                    f = bm.faces.new((rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j]))
                    f.material_index = midx
                    f.smooth = True
        else:
            rings = []
            for r in radii:
                ring = [bm.verts.new((r * math.cos(2 * math.pi * i / n_seg),
                                      r * math.sin(2 * math.pi * i / n_seg),
                                      dome_z(r))) for i in range(n_seg)]
                rings.append(ring)
            for k in range(len(rings) - 1):
                for i in range(n_seg):
                    j = (i + 1) % n_seg
                    f = bm.faces.new((rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j]))
                    f.material_index = midx
                    f.smooth = True

    # Outer Reinforced Rounded Rim
    rim_top = [bm.verts.new((R * math.cos(2 * math.pi * i / n_seg),
                             R * math.sin(2 * math.pi * i / n_seg),
                             dome_z(R))) for i in range(n_seg)]
    rim_mid = [bm.verts.new(((R + 0.0030) * math.cos(2 * math.pi * i / n_seg),
                             (R + 0.0030) * math.sin(2 * math.pi * i / n_seg),
                             dome_z(R) - thickness * 0.5)) for i in range(n_seg)]
    rim_bot = [bm.verts.new((R * math.cos(2 * math.pi * i / n_seg),
                             R * math.sin(2 * math.pi * i / n_seg),
                             dome_z(R) - thickness)) for i in range(n_seg)]
    for i in range(n_seg):
        j = (i + 1) % n_seg
        fa = bm.faces.new((rim_top[i], rim_mid[i], rim_mid[j], rim_top[j]))
        fa.material_index = 3
        fa.smooth = True
        fb = bm.faces.new((rim_mid[i], rim_bot[i], rim_bot[j], rim_mid[j]))
        fb.material_index = 3
        fb.smooth = True

    # Concave Back Shell
    back_radii = [R, 0.118, 0.074, 0.034]
    back_rings = []
    for r in back_radii:
        ring = [bm.verts.new((r * math.cos(2 * math.pi * i / n_seg),
                              r * math.sin(2 * math.pi * i / n_seg),
                              dome_z(r) - thickness)) for i in range(n_seg)]
        back_rings.append(ring)
    back_center = bm.verts.new((0.0, 0.0, dome_z(0.0) - thickness))
    for k in range(len(back_rings) - 1):
        for i in range(n_seg):
            j = (i + 1) % n_seg
            f = bm.faces.new((back_rings[k][j], back_rings[k + 1][j], back_rings[k + 1][i], back_rings[k][i]))
            f.material_index = 4
            f.smooth = True
    for i in range(n_seg):
        j = (i + 1) % n_seg
        f = bm.faces.new((back_rings[-1][j], back_center, back_rings[-1][i]))
        f.material_index = 4
        f.smooth = True

    # Raised 3D Beveled 5-Pointed Star
    star_outer = 0.048
    star_inner = 0.019
    star_front_pts, star_base_pts = [], []
    for i in range(10):
        ang = math.pi / 2.0 + i * (math.pi / 5.0)
        r = star_outer if i % 2 == 0 else star_inner
        x = r * math.cos(ang)
        y = r * math.sin(ang)
        z_surf = dome_z(r)
        star_base_pts.append(bm.verts.new((x, y, z_surf - 0.0002)))
        star_front_pts.append(bm.verts.new((x * 0.93, y * 0.93, z_surf + 0.0028)))
    star_center_front = bm.verts.new((0.0, 0.0, dome_z(0.0) + 0.0040))
    for i in range(10):
        j = (i + 1) % 10
        f_top = bm.faces.new((star_center_front, star_front_pts[i], star_front_pts[j]))
        f_top.material_index = 1
        f_top.smooth = False
        f_side = bm.faces.new((star_base_pts[i], star_base_pts[j], star_front_pts[j], star_front_pts[i]))
        f_side.material_index = 1
        f_side.smooth = False

    def add_solid_ribbon_arc(arc_pts, half_w, thick, mat_idx):
        """Builds a solid closed-wall leather strap ribbon along an arbitrary 3D polyline `arc_pts` in XZ (at y +/- half_w)."""
        n = len(arc_pts) - 1
        outer_arc, inner_arc = [], []
        for k, pt in enumerate(arc_pts):
            if k == 0:
                t = (arc_pts[1] - arc_pts[0]).normalized()
            elif k == n:
                t = (arc_pts[n] - arc_pts[n - 1]).normalized()
            else:
                t = (arc_pts[k + 1] - arc_pts[k - 1]).normalized()
            # Outward normal in XZ plane (away from forearm center at z=-0.036)
            n_xz = Vector((t.z, 0.0, -t.x)).normalized()
            center_xz = Vector((0.0, pt.y, -0.036))
            if (pt - center_xz).dot(n_xz) < 0:
                n_xz = -n_xz
            p_in = pt
            p_out = pt + n_xz * thick
            outer_arc.append([
                bm.verts.new((p_out.x, p_out.y - half_w, p_out.z)),
                bm.verts.new((p_out.x, p_out.y + half_w, p_out.z)),
            ])
            inner_arc.append([
                bm.verts.new((p_in.x, p_in.y - half_w, p_in.z)),
                bm.verts.new((p_in.x, p_in.y + half_w, p_in.z)),
            ])
        strap_faces = []
        for k in range(n):
            strap_faces.append(bm.faces.new((outer_arc[k][0], outer_arc[k+1][0], outer_arc[k+1][1], outer_arc[k][1])))
            strap_faces.append(bm.faces.new((inner_arc[k][1], inner_arc[k+1][1], inner_arc[k+1][0], inner_arc[k][0])))
            strap_faces.append(bm.faces.new((outer_arc[k][0], inner_arc[k][0], inner_arc[k+1][0], outer_arc[k+1][0])))
            strap_faces.append(bm.faces.new((outer_arc[k+1][1], inner_arc[k+1][1], inner_arc[k][1], outer_arc[k][1])))
        strap_faces.append(bm.faces.new((outer_arc[0][0], outer_arc[0][1], inner_arc[0][1], inner_arc[0][0])))
        strap_faces.append(bm.faces.new((outer_arc[n][1], outer_arc[n][0], inner_arc[n][0], inner_arc[n][1])))
        for f in strap_faces:
            f.material_index = mat_idx
            f.smooth = True
        return strap_faces

    strap_all_faces = []
    # 1. Measured Forearm Leather Cuff Strap at y = -0.045 (distal bracer cuff, ~98% LeftForeArm weight -> zero LBS twist shrinkage!)
    y_cuff = -0.045
    if forearm_pts and len(forearm_pts) >= 8:
        c_center = Vector((sum(p[0] for p in forearm_pts)/len(forearm_pts), y_cuff, sum(p[2] for p in forearm_pts)/len(forearm_pts)))
        ring_pts = [Vector(p) for p in forearm_pts]
        ring_pts.sort(key=lambda p: math.atan2(p.z - c_center.z, p.x - c_center.x))
        padded_loop = []
        for p in ring_pts:
            # Snug contact fit (-0.5mm into bracer surface so leather cuff hugs sleeve with zero floating gap)
            radial = Vector((p.x - c_center.x, 0.0, p.z - c_center.z))
            radial = -radial.normalized() * 0.0005 if radial.length > 1e-4 else Vector((0, 0, 0))
            padded_loop.append(Vector((p.x, y_cuff, p.z)) + radial)
        half_w = 0.0080
        thick = 0.0028
        n_lp = len(padded_loop)
        o_lp, i_lp = [], []
        for p in padded_loop:
            out_n = Vector((p.x - c_center.x, 0.0, p.z - c_center.z)).normalized()
            p_out = p + out_n * thick
            o_lp.append([bm.verts.new((p_out.x, y_cuff - half_w, p_out.z)), bm.verts.new((p_out.x, y_cuff + half_w, p_out.z))])
            i_lp.append([bm.verts.new((p.x, y_cuff - half_w, p.z)), bm.verts.new((p.x, y_cuff + half_w, p.z))])
        for k in range(n_lp):
            kn = (k + 1) % n_lp
            for f in (
                bm.faces.new((o_lp[k][0], o_lp[kn][0], o_lp[kn][1], o_lp[k][1])),
                bm.faces.new((i_lp[kn][1], i_lp[k][1], i_lp[k][0], i_lp[kn][0])),
                bm.faces.new((o_lp[k][0], i_lp[k][0], i_lp[kn][0], o_lp[kn][0])),
                bm.faces.new((o_lp[kn][1], i_lp[kn][1], i_lp[k][1], o_lp[k][1])),
            ):
                f.material_index = 5
                f.smooth = True
                strap_all_faces.append(f)
        # Central leather anchor bridge connecting top of cuff directly to shield backplate
        top_pt = max(padded_loop, key=lambda p: p.z)
        z_back = dome_z(math.hypot(top_pt.x, y_cuff)) - thickness
        if z_back > top_pt.z + 0.001:
            for dx in (-0.009, 0.009):
                bridge_pts = [
                    Vector((top_pt.x + dx, y_cuff, z_back + 0.0005)),
                    Vector((top_pt.x + dx, y_cuff, top_pt.z + 0.001)),
                ]
                strap_all_faces.extend(add_solid_ribbon_arc(bridge_pts, half_w=0.0075, thick=0.0030, mat_idx=5))
    else:
        cuff_arc = [Vector((-0.032, y_cuff, dome_z(0.055) - thickness)), Vector((0.0, y_cuff, -0.072)), Vector((0.036, y_cuff, dome_z(0.058) - thickness))]
        strap_all_faces.extend(add_solid_ribbon_arc(cuff_arc, half_w=0.0080, thick=0.0030, mat_idx=5))

    # 2. Measured LeftHand Leather Handle Bar + Contoured Anchor Riser Straps inside curled palm pocket!
    p0 = Vector(grip_p0) if grip_p0 is not None else Vector((-0.008, 0.048, -0.031))
    p1 = Vector(grip_p1) if grip_p1 is not None else Vector((0.035, 0.038, -0.031))
    bar_axis = (p1 - p0).normalized()
    # Orthogonal frame around bar_axis
    up_tmp = Vector((0.0, 0.0, 1.0)) if abs(bar_axis.z) < 0.9 else Vector((0.0, 1.0, 0.0))
    u_ax = bar_axis.cross(up_tmp).normalized()
    v_ax = bar_axis.cross(u_ax).normalized()
    bar_r = 0.0052
    ring0, ring1 = [], []
    for i in range(14):
        ang = 2 * math.pi * i / 14
        off = u_ax * (bar_r * math.cos(ang)) + v_ax * (bar_r * math.sin(ang))
        ring0.append(bm.verts.new(p0 + off))
        ring1.append(bm.verts.new(p1 + off))
    cap0 = bm.verts.new(p0)
    cap1 = bm.verts.new(p1)
    for i in range(14):
        j = (i + 1) % 14
        f_cyl = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f_c0 = bm.faces.new((cap0, ring0[j], ring0[i]))
        f_c1 = bm.faces.new((cap1, ring1[i], ring1[j]))
        for f in (f_cyl, f_c0, f_c1):
            f.material_index = 5
            f.smooth = True
            strap_all_faces.append(f)

    # Connect bar ends cleanly to shield backplate with two sturdy leather riser straps + steel D-ring brackets
    for end_pt in (p0, p1):
        z_back = dome_z(math.hypot(end_pt.x, end_pt.y)) - thickness
        top_pt = Vector((end_pt.x, end_pt.y, z_back + 0.0005))
        mid_pt = end_pt.lerp(top_pt, 0.5)
        strap_all_faces.extend(add_solid_ribbon_arc([top_pt, mid_pt, end_pt], half_w=0.0055, thick=0.0030, mat_idx=5))

    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=strap_all_faces)
    # Explicitly orient normals by shell (open front/back domes would invert under blind recalc_face_normals)
    for f in bm.faces:
        if f.material_index in (0, 1, 2):
            if f.normal.z < 0:
                f.normal_flip()
        elif f.material_index == 4:
            if f.normal.z > 0:
                f.normal_flip()
        elif f.material_index == 3:
            c = f.calc_center_median()
            if (f.normal.x * c.x + f.normal.y * c.y) < 0:
                f.normal_flip()
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    return obj

def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_GLB)
    bpy.context.view_layer.update()

    ico = bpy.data.objects.get("Icosphere")
    if ico:
        bpy.data.objects.remove(ico, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    cap_mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    cap_mesh.name = "Captain_America_Body"

    mw = cap_mesh.matrix_world
    min_z = min((mw @ v.co).z for v in cap_mesh.data.vertices)
    if abs(min_z) > 1e-4:
        arm.location.z -= min_z
        bpy.context.view_layer.update()

    # Measure LeftForeArm & LeftHand in rest pose + curl LeftHand into grip pose to empirically place Shield_Root, handle bar, and forearm strap!
    amw = arm.matrix_world
    b_lf = arm.data.bones["mixamorig:LeftForeArm"]
    b_lh = arm.data.bones["mixamorig:LeftHand"]

    lf_head = amw @ b_lf.head_local
    lf_tail = amw @ b_lf.tail_local
    forearm_len = (lf_tail - lf_head).length
    lh_mat = (amw @ b_lh.matrix_local).to_3x3().normalized()
    lh_z = lh_mat.col[2].normalized()

    curl_hand(arm, "Left", "grip")
    bpy.context.view_layer.update()

    idx2_mid_w = amw @ arm.pose.bones["mixamorig:LeftHandIndex2"].head.lerp(arm.pose.bones["mixamorig:LeftHandIndex2"].tail, 0.5)
    pnk2_mid_w = amw @ arm.pose.bones["mixamorig:LeftHandPinky2"].head.lerp(arm.pose.bones["mixamorig:LeftHandPinky2"].tail, 0.5)

    shield_y = (lf_tail - lf_head).normalized()  # +Y = elbow -> wrist -> fingers
    v_bar = pnk2_mid_w - idx2_mid_w
    shield_x = (v_bar - shield_y * v_bar.dot(shield_y)).normalized()
    shield_z = shield_x.cross(shield_y).normalized()
    # Align shield Star face (+Z) with +lh_z (dorsal/outer forearm & hand side) so extending the left arm
    # forward keeps Thumb naturally UP (+Z) and Pinky DOWN (-Z) with zero forearm/elbow reversal!
    if shield_z.dot(lh_z) < 0:
        shield_x = -shield_x
        shield_z = -shield_z

    # Shift Shield_Root distally onto palm/wrist junction and give +53mm dorsal clearance above forearm armor!
    shield_center_w = lf_head + shield_y * (forearm_len + 0.020) + shield_z * 0.053

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb_parent = arm.data.edit_bones["mixamorig:LeftForeArm"]
    eb_shield = arm.data.edit_bones.new("Shield_Root")
    eb_shield.parent = eb_parent
    eb_shield.use_connect = False
    eb_shield.head = amw.inverted() @ shield_center_w
    eb_shield.tail = amw.inverted() @ (shield_center_w + shield_y * 0.05)
    eb_shield.align_roll(amw.inverted().to_3x3() @ shield_z)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    sb = arm.data.bones["Shield_Root"]
    sb_world = amw @ sb.matrix_local
    sb_inv = sb_world.inverted()
    log(f"Verify Shield_Root col2 vs shield_z dot: {sb_world.to_3x3().col[2].normalized().dot(shield_z):.4f}, forearm_len={forearm_len:.4f}m")

    # Measure curled finger pockets (Index2..Pinky2) in Shield_Root local space
    pocket_pts = []
    for fname in ("Index", "Middle", "Ring", "Pinky"):
        pb1 = arm.pose.bones[f"mixamorig:LeftHand{fname}1"]
        pb2 = arm.pose.bones[f"mixamorig:LeftHand{fname}2"]
        pb3 = arm.pose.bones[f"mixamorig:LeftHand{fname}3"]
        h1 = sb_inv @ (amw @ pb1.head)
        h2 = sb_inv @ (amw @ pb2.head)
        t2 = sb_inv @ (amw @ pb2.tail)
        t3 = sb_inv @ (amw @ pb3.tail)
        pocket = (h1 + h2 + t2 + t3) * 0.25
        pocket_pts.append(pocket)
        log(f"  LeftHand{fname}2.head local=({h2.x:.4f},{h2.y:.4f},{h2.z:.4f}), pocket=({pocket.x:.4f},{pocket.y:.4f},{pocket.z:.4f})")

    bar_dir = (pocket_pts[-1] - pocket_pts[0]).normalized()
    grip_p0 = pocket_pts[0] - bar_dir * 0.005
    grip_p1 = pocket_pts[-1] + bar_dir * 0.005
    bar_mid = (grip_p0 + grip_p1) * 0.5
    log(f"Measured LeftHand Grip Bar center local=({bar_mid.x:.4f},{bar_mid.y:.4f},{bar_mid.z:.4f}), span=({grip_p0.x:.4f}..{grip_p1.x:.4f})")

    # Measure exact forearm bracer radius at y = -0.045 via BVHTree
    depsgraph = bpy.context.evaluated_depsgraph_get()
    cap_eval = cap_mesh.evaluated_get(depsgraph)
    bvh_rest = BVHTree.FromObject(cap_eval, depsgraph)
    mw_cap = cap_eval.matrix_world
    mw_cap_inv = mw_cap.inverted()
    origin_w = sb_world @ Vector((0.0, -0.045, -0.042))
    origin_c = mw_cap_inv @ origin_w
    forearm_pts = []
    for k in range(24):
        ang = 2 * math.pi * k / 24
        dir_w = (sb_world.to_3x3() @ Vector((math.cos(ang), 0.0, math.sin(ang)))).normalized()
        dir_c = (mw_cap_inv.to_3x3() @ dir_w).normalized()
        loc, _, _, _ = bvh_rest.ray_cast(origin_c, dir_c, 0.12)
        if loc is not None:
            hl = sb_inv @ (mw_cap @ loc)
            forearm_pts.append((hl.x, hl.y, hl.z))
    if forearm_pts:
        log(f"Measured Forearm Bracer @ y=-0.045: x=[{min(p[0] for p in forearm_pts):.4f},{max(p[0] for p in forearm_pts):.4f}], z=[{min(p[2] for p in forearm_pts):.4f},{max(p[2] for p in forearm_pts):.4f}]")

    reset_pose(arm)
    bpy.context.view_layer.update()

    shield_obj = build_vibranium_shield("Vibranium_Shield", R=0.154, grip_p0=grip_p0, grip_p1=grip_p1, forearm_pts=forearm_pts)
    shield_obj.matrix_world = sb_world
    bpy.context.view_layer.update()

    shield_obj.parent = arm
    shield_obj.matrix_parent_inverse = arm.matrix_world.inverted()
    vg = shield_obj.vertex_groups.new(name="Shield_Root")
    vg.add([v.index for v in shield_obj.data.vertices], 1.0, 'REPLACE')
    mod = shield_obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm

    return arm, cap_mesh, shield_obj

# ==============================================================================
# ARMATURE-SPACE POSE & ANALYTICAL 2-BONE IK SOLVER
# ==============================================================================
def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))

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
    """
    Orient `bname` so its armature/world rotation equals `Euler(abs_euler_deg, 'YXZ') @ R_rest`.
    Prevents cumulative compounding along Hips -> Spine -> Spine1 -> Spine2 -> Neck -> Head.
    """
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

    y_des = target_dir_w.normalized()
    if ref_axis_w is not None:
        if ref_local_axis == 'Z':
            x_des = y_des.cross(ref_axis_w).normalized()
            if x_des.length < 1e-4:
                x_des = y_des.cross(Vector((1, 0, 0))).normalized()
            z_des = x_des.cross(y_des).normalized()
        else:
            z_des = ref_axis_w.cross(y_des).normalized()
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

def solve_two_bone_ik(arm, upper_name, lower_name, end_name, target_pos_w, pole_dir_w, lock_twist_local_axis=None, lock_sign=1.0):
    bpy.context.view_layer.update()
    pb_u = arm.pose.bones[upper_name]
    root_pos = pb_u.head.copy()
    L1 = (arm.data.bones[upper_name].tail_local - arm.data.bones[upper_name].head_local).length
    L2 = (arm.data.bones[lower_name].tail_local - arm.data.bones[lower_name].head_local).length

    to_target = Vector(target_pos_w) - root_pos
    dist = to_target.length
    max_reach = (L1 + L2) * 0.992
    min_reach = abs(L1 - L2) + 0.02
    if dist > max_reach:
        to_target = to_target.normalized() * max_reach
        dist = max_reach
    elif dist < min_reach:
        to_target = to_target.normalized() * min_reach
        dist = min_reach

    fwd = to_target.normalized()
    pole = Vector(pole_dir_w).normalized()
    bend_dir = (pole - fwd * pole.dot(fwd))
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

def orient_hand_and_shield_world(arm, target_shield_normal_w, roll_offset_deg=0.0):
    """
    Roll LeftForeArm around elbow->wrist axis so Shield_Root's +Z (star face) points
    as closely as possible toward target_shield_normal_w.
    """
    bpy.context.view_layer.update()
    pb_lf = arm.pose.bones["mixamorig:LeftForeArm"]
    pb_sb = arm.pose.bones["Shield_Root"]
    pb_sb.rotation_mode = 'QUATERNION'
    pb_sb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    lf_dir = (pb_lf.tail - pb_lf.head).normalized()
    cur_norm = pb_sb.matrix.to_3x3().col[2].normalized()
    c_perp = (cur_norm - lf_dir * cur_norm.dot(lf_dir))
    t_perp = (target_shield_normal_w.normalized() - lf_dir * target_shield_normal_w.normalized().dot(lf_dir))
    if c_perp.length > 1e-4 and t_perp.length > 1e-4:
        c_perp.normalize()
        t_perp.normalize()
        q_roll = c_perp.rotation_difference(t_perp)
        if abs(roll_offset_deg) > 1e-3:
            q_roll = Quaternion(lf_dir, math.radians(roll_offset_deg)) @ q_roll
        R_cur = pb_lf.matrix.to_3x3().normalized()
        R_new = q_roll.to_matrix() @ R_cur
        P_curr = pb_lf.parent.matrix.to_3x3().normalized()
        P_rest = pb_lf.bone.parent.matrix_local.to_3x3().normalized()
        L_rest = P_rest.inverted() @ pb_lf.bone.matrix_local.to_3x3().normalized()
        R_zero = (P_curr @ L_rest).normalized()
        pb_lf.rotation_quaternion = (R_zero.inverted() @ R_new).to_quaternion().normalized()
        bpy.context.view_layer.update()

def rot_local(arm, bname, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb = arm.pose.bones.get(bname)
    if not pb:
        return
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ').to_quaternion()

def curl_hand(arm, side, mode="grip"):
    sign = -1.0 if side == "Left" else 1.0
    if mode == "rim_clamp":
        # Tight closed overhand fist clamping crimson rim edge with thumb tucked snugly (zero hollow circle gap).
        a1, a2, a3 = 70.0, 92.0, 68.0
        t1_rx, t2_rx, t3_rx = -34.0, -22.0, -18.0
        t1_rz, t2_rz, t3_rz = 16.0, 26.0, 20.0
    elif mode == "grip":
        a1, a2, a3 = 84.0, 98.0, 78.0
        t1_rx, t2_rx, t3_rx = -32.0, -22.0, -18.0
        t1_rz, t2_rz, t3_rz = 24.0, 28.0, 22.0
    elif mode == "fist":
        a1, a2, a3 = 82.0, 94.0, 74.0
        t1_rx, t2_rx, t3_rx = -40.0, -22.0, -18.0
        t1_rz, t2_rz, t3_rz = 15.0, 32.0, 28.0
    else:
        a1, a2, a3 = 20.0, 25.0, 18.0
        t1_rx, t2_rx, t3_rx = -10.0, -8.0, -6.0
        t1_rz, t2_rz, t3_rz = 12.0, 14.0, 10.0

    for finger in ["Index", "Middle", "Ring", "Pinky"]:
        rot_local(arm, f"mixamorig:{side}Hand{finger}1", rx_deg=sign * a1)
        rot_local(arm, f"mixamorig:{side}Hand{finger}2", rx_deg=sign * a2)
        rot_local(arm, f"mixamorig:{side}Hand{finger}3", rx_deg=sign * a3)
    # Rest-axis verified thumb curl: +rz flexes thumb inward across palm into Index on BOTH Left & Right!
    if side == "Left":
        ry_t1 = 12.0
    elif mode in ("fist", "rim_clamp"):
        ry_t1 = -18.0
    else:
        ry_t1 = 6.0
    rot_local(arm, f"mixamorig:{side}HandThumb1", rx_deg=t1_rx, ry_deg=ry_t1, rz_deg=t1_rz)
    rot_local(arm, f"mixamorig:{side}HandThumb2", rx_deg=t2_rx, rz_deg=t2_rz)
    rot_local(arm, f"mixamorig:{side}HandThumb3", rx_deg=t3_rx, rz_deg=t3_rz)

def get_elbow_angle_deg(arm, side="Left"):
    bpy.context.view_layer.update()
    u = arm.pose.bones[f"mixamorig:{side}Arm"]
    l = arm.pose.bones[f"mixamorig:{side}ForeArm"]
    v1 = (u.head - l.head).normalized()
    v2 = (l.tail - l.head).normalized()
    return math.degrees(math.acos(max(-1.0, min(1.0, v1.dot(v2)))))

def attach_right_hand_to_shield_rim(arm, pole_dir_w, rim_radius=0.156):
    """
    Solves RightArm/RightForeArm IK directly onto the outer crimson shield rim (R=0.154..0.157m)
    using anatomical orientation matching shield tilt:
      - Overhead/upright shield (N_star.z >= -0.25): fingers clamp front rim (+N_star), thumb braces backplate.
      - Downward slam shield (N_star.z < -0.25): natural pronated OVERHAND fist (palm & thumb on top
        backplate/rim edge, closed knuckles facing outward/front, fingers curled tightly over crimson rim)
        so the wrist never twists supine upside-down and never leaves a hollow finger gap!
    """
    bpy.context.view_layer.update()
    sb_mat = arm.pose.bones["Shield_Root"].matrix
    C = sb_mat.translation.copy()
    N_star = sb_mat.to_3x3().col[2].normalized()
    r_sh = arm.pose.bones["mixamorig:RightArm"].head.copy()

    right_bias = Vector((0.10, -1.0, 0.04)).normalized()
    u_raw = (r_sh - C).normalized() * 0.18 + right_bias * 0.82
    u_proj = u_raw - N_star * u_raw.dot(N_star)
    if u_proj.length < 1e-4:
        u_proj = Vector((0.0, -1.0, 0.0))
    u_rim = u_proj.normalized()
    P_rim = C + u_rim * rim_radius

    L_palm = (arm.data.bones["mixamorig:RightHandMiddle1"].head_local - arm.data.bones["mixamorig:RightHand"].head_local).length
    if N_star.z < -0.25:
        # Pronated OVERHAND smash fist: knuckles clamp flush over the top/outer red bevel (no hollow hole!)
        y_hand = (-u_rim * 0.45 + N_star * 0.89).normalized()
        z_raw = (-u_rim * 0.89 - N_star * 0.45).normalized()
        knuckle_target = P_rim + u_rim * 0.014 - N_star * 0.011
    else:
        y_hand = (-u_rim * 0.72 + N_star * 0.69).normalized()
        z_raw = (-N_star * 0.72 - u_rim * 0.69).normalized()
        knuckle_target = P_rim + u_rim * 0.012 + N_star * 0.026

    x_hand = y_hand.cross(z_raw).normalized()
    z_hand = x_hand.cross(y_hand).normalized()
    R_des = Matrix((x_hand, y_hand, z_hand)).transposed()

    wrist_target = knuckle_target - y_hand * (L_palm * 0.92)

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=wrist_target, pole_dir_w=pole_dir_w, lock_twist_local_axis='X', lock_sign=-1.0)

    pb_rh = arm.pose.bones["mixamorig:RightHand"]
    b_rh = arm.data.bones["mixamorig:RightHand"]
    pb_rh.rotation_mode = 'QUATERNION'
    P_curr = pb_rh.parent.matrix.to_3x3().normalized()
    P_rest = b_rh.parent.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ b_rh.matrix_local.to_3x3().normalized()
    R_zero = (P_curr @ L_rest).normalized()
    pb_rh.rotation_quaternion = (R_zero.inverted() @ R_des).to_quaternion().normalized()
    curl_hand(arm, "Right", "rim_clamp")
    bpy.context.view_layer.update()
    return P_rim

def auto_ground_hips(arm, cap_mesh, extra_z=0.0):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    cap_eval = cap_mesh.evaluated_get(depsgraph)
    mw = cap_eval.matrix_world
    min_z = min((mw @ v.co).z for v in cap_eval.data.vertices)
    dz = extra_z - min_z
    pb = arm.pose.bones["mixamorig:Hips"]
    R_hips = arm.data.bones["mixamorig:Hips"].matrix_local.to_3x3().normalized()
    pb.location = pb.location + (R_hips.inverted() @ Vector((0.0, 0.0, dz)))
    bpy.context.view_layer.update()

def get_rest_ankle_z(arm):
    zl = arm.data.bones["mixamorig:LeftFoot"].head_local.z
    zr = arm.data.bones["mixamorig:RightFoot"].head_local.z
    return zl, zr

def set_foot_flat(arm, foot_name, toe_name, forward_dir_w, pitch_deg=0.0):
    bpy.context.view_layer.update()
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    # Rest world orientation of the foot (where boot sole sits flat on ground Z=0)
    R_rest = b.matrix_local.to_3x3().normalized()
    toe_dir_rest = b_toe.tail_local - b_toe.head_local
    rest_fwd = Vector((toe_dir_rest.x, toe_dir_rest.y, 0.0))
    if rest_fwd.length < 1e-4:
        rest_fwd = Vector((R_rest.col[1].x, R_rest.col[1].y, 0.0))
    rest_fwd.normalize()

    des_fwd = Vector((forward_dir_w.x, forward_dir_w.y, 0.0)).normalized()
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

# ==============================================================================
# NAMED POSE BUILDERS
# ==============================================================================
def pose_fighting_stance(arm, cap_mesh, breath=0.0):
    """
    Authentic Captain America Fighting Stance:
    - Athletic grounded stance facing opponent (+X) with natural 16-deg coiled torso yaw.
    - Head & Neck counter-rotate smoothly so Cap looks squarely forward (+X) at opponent.
    - Left forearm crosses in front of left chest/shoulder, holding the Vibranium Shield
      out front-left so the Red/Silver/Blue Star faces forward-left toward the opponent.
    - Right fist raised in tight orthodox guard beside right cheek/shoulder, clear of face!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)
    set_hips(arm, pos_offset_w=(0.0, 0.0, -0.025 + breath * 0.006), euler_deg=(0.0, 3.0, -5.0))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 4.0, -8.0))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 5.0 + breath * 1.0, -12.0))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 6.0 + breath * 1.5, -16.0))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -8.0))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0, 0.0))

    # Grounded athletic boxer stance (both feet flat on Z=0, zero knee/ankle twist!)
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.13, 0.095, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.15, 0.0)))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.11, -0.105, az_r), pole_dir_w=(0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.9, -0.30, 0.0)))

    # Left Arm: elbow out to left-down, wrist forward across left chest so shield faces forward-left!
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.25, 0.095, 0.71 + breath * 0.008), pole_dir_w=(-0.1, 1.0, -0.5),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_and_shield_world(arm, Vector((0.88, 0.45, 0.10)))
    curl_hand(arm, "Left", "grip")

    # Right Arm: compact orthodox rear boxer guard tucked tightly back beside right jaw/ribs (never sticking forward!)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=(0.115, -0.130, 0.785 + breath * 0.006), pole_dir_w=(-0.50, -0.45, -1.00),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)

def get_fighting_stance_right_arm_quats(arm, cap_mesh):
    """Captures exact RightShoulder..RightHand* local quaternions from Fighting Stance so jab keeps right guard calm."""
    pose_fighting_stance(arm, cap_mesh, breath=0.0)
    names = [
        "mixamorig:RightShoulder", "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    ] + [
        f"mixamorig:RightHand{f}{j}"
        for f in ("Index", "Middle", "Ring", "Pinky", "Thumb")
        for j in (1, 2, 3)
    ]
    return {n: arm.pose.bones[n].rotation_quaternion.copy() for n in names if n in arm.pose.bones}

RIGHT_GUARD_QUATS = None

def pose_shield_rim_jab(arm, cap_mesh, f, load=0.0):
    """
    Move 1: Shield Rim Jab (Frames 1..16 at 30fps)
    Explosive left-lead martial shield-rim jab toward the opponent's FACE:
    - Front left foot steps dynamically forward (+0.21m stride) while hips & chest drive weight behind strike.
    - LeftArm & LeftForeArm keep natural elbow alignment (lock_twist_local_axis='X', lock_sign=-1.0) and gentle
      +24 deg natural wrist/shield turn from Fighting Stance (ZERO elbow pinwheel / finger reversal!), extending
      the outer Vibranium rim fast forward-upward to opponent face height (Z=0.79m) clear of Cap's own face.
    - RightArm & RightHand stay 100% calm in Fighting Stance guard (identical local quaternions to Idle_Stance:
      zero forward hitting, zero flapping, zero shoulder dislocation!).
    """
    global RIGHT_GUARD_QUATS
    if RIGHT_GUARD_QUATS is None:
        RIGHT_GUARD_QUATS = get_fighting_stance_right_arm_quats(arm, cap_mesh)

    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)
    lunge_x = 0.21 * f - 0.030 * load
    hips_z = -0.025 - 0.020 * f - 0.008 * load
    hips_pitch = 3.0 + 6.5 * f - 2.0 * load
    # Left-lead jab coils LEFT shoulder forward (-YAW) and pulls RIGHT shoulder back (zero forward right-arm punch!)
    hips_yaw = -5.0 - 5.0 * f + 2.0 * load
    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 4.0 + 5.5 * f - 2.0 * load, -8.0 - 7.0 * f + 2.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 5.0 + 6.5 * f - 2.0 * load, -12.0 - 8.5 * f + 2.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 6.0 + 7.5 * f - 2.0 * load, -16.0 - 10.0 * f + 3.0 * load))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 + 2.0 * f - 1.0 * load, -8.0 - 4.0 * f + 1.0 * load))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0, 0.0))

    # Dynamic forward step-in with front Left Foot driving cleanly to hit behind the shield!
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.13 + 0.21 * f - 0.02 * load, 0.095, az_l), pole_dir_w=(1.0, 0.12, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.11 - 0.02 * f - 0.01 * load, -0.105, az_r), pole_dir_w=(0.9, -0.25, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.9, -0.28, 0.0)))

    # Left Arm: Fast high-velocity snap up-forward to opponent's FACE height (z=0.79m), tight closed grip around bar!
    stance_lh = Vector((0.25, 0.095, 0.71))
    load_lh = Vector((0.21, 0.135, 0.70))
    peak_lh = Vector((0.55, 0.145, 0.79))
    hand_target = stance_lh.lerp(load_lh, load) if load > 0.001 else (stance_lh.lerp(peak_lh, f) + Vector((0.0, 0.042 * math.sin(math.pi * f), 0.0)))
    # Slight outward elbow lift without hyper-extending
    pole_jab = Vector((-0.10, 1.0, -0.50)).lerp(Vector((-0.18, 1.0, -0.22)), f)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=hand_target, pole_dir_w=pole_jab, lock_twist_local_axis='X', lock_sign=-1.0)

    stance_norm = Vector((0.88, 0.45, 0.10))
    load_norm = Vector((0.82, 0.56, 0.10))
    peak_norm = Vector((0.52, 0.85, 0.06))
    norm_t = stance_norm.lerp(load_norm, load).normalized() if load > 0.001 else stance_norm.lerp(peak_norm, f).normalized()
    orient_hand_and_shield_world(arm, norm_t)
    curl_hand(arm, "Left", "grip")

    # Right Arm: Rock-steady Fighting Stance local guard (zero independent motion or dislocation!)
    for bname, q in RIGHT_GUARD_QUATS.items():
        pb = arm.pose.bones[bname]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = q.copy()
    bpy.context.view_layer.update()

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)

def pose_spartan_front_kick(arm, cap_mesh, chamber_f, thrust_f):
    """
    Move 2: Spartan Front Kick
    Military combat thrust kick aimed at opponent's midsection while holding shield guard!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)
    set_hips(arm, pos_offset_w=(0.04 * thrust_f, 0.0, -0.015), euler_deg=(0.0, 3.0 - 15.0 * thrust_f, -5.0 + 8.0 * thrust_f))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 4.0 - 14.0 * thrust_f, -8.0 + 4.0 * thrust_f))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 5.0 - 14.0 * thrust_f, -12.0 + 4.0 * thrust_f))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 6.0 - 14.0 * thrust_f, -16.0 + 4.0 * thrust_f))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 - 6.0 * thrust_f, -8.0 + 2.0 * thrust_f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0, 0.0))

    # Planted Left Leg
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.04, 0.085, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.12, 0.0)))

    # Kicking Right Leg (midsection height Z ≈ 0.54)
    stance_foot = Vector((-0.11, -0.105, az_r))
    chamber_foot = Vector((0.14, -0.075, 0.42))
    thrust_foot = Vector((0.46, -0.055, 0.54))
    r_target = chamber_foot.lerp(thrust_foot, thrust_f) if thrust_f > 0.01 else stance_foot.lerp(chamber_foot, chamber_f)

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=r_target, pole_dir_w=(0.8, 0.0, 0.8), lock_twist_local_axis='X')
    if max(chamber_f, thrust_f) > 0.2:
        foot_pitch = -30.0 * chamber_f * (1.0 - thrust_f) - 62.0 * thrust_f
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.05, 0.0)), pitch_deg=foot_pitch)
    else:
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.9, -0.30, 0.0)))

    # Left arm keeps protective front-left shield guard (clear of torso, elbow >= 108 deg!)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=(0.25, 0.115, 0.715), pole_dir_w=(-0.1, 1.0, -0.5),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_and_shield_world(arm, Vector((0.86, 0.48, 0.12)))
    curl_hand(arm, "Left", "grip")

    r_arm_pos = Vector((0.18, -0.140, 0.765)).lerp(Vector((-0.05, -0.22, 0.62)), max(chamber_f*0.5, thrust_f))
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=r_arm_pos, pole_dir_w=(-0.35, -0.95, -0.7),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)

def pose_shield_vault_smash(arm, cap_mesh, phase):
    """
    Move 3: Shield Vault Smash (Frames 1..28 at 30fps)
    - 'crouch':  athletic crouch & two-handed clasp clearly forward of chest
    - 'apex':    high vault leap & overhead raise (z ≈ 1.18-1.24, face clearly looking up-forward)
    - 'smash':   explosive forward lunge + two-handed downward smash onto opponent's head
                 (LeftHand at (0.52, +0.02, 0.78), Head upright & chin completely clear, elbows >= 115 deg)
    - 'recover': explicit intermediate keyframe smoothly arcing shield out-left clear of chest/face
                 while RightHand releases smoothly back to guard before Idle_Stance at frame 28!
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)
    if phase == 'crouch':
        set_hips(arm, pos_offset_w=(0.02, 0.0, -0.065), euler_deg=(0.0, 8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 10.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 12.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 14.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 5.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 0.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.11, 0.095, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.09, -0.105, az_r), pole_dir_w=(1.0, -0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.10, 0.0)))

        # Arms clearly forward of chest; elbow angled up-left so shield stays straight & level (N_star.y == 0)
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.26, 0.055, 0.680), pole_dir_w=(-0.25, 0.75, 0.65),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.86, 0.0, 0.50)))
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=(-0.25, -0.75, 0.65))
        auto_ground_hips(arm, cap_mesh, extra_z=0.0)

    elif phase in ('crouch_lift', 'raise', 'raise_high', 'apex_enter'):
        if phase == 'apex_enter':
            hips_x, hips_z, pitch_t, shrug = 0.070, 0.20, -3.5, 21.0
            foot_z_l, foot_z_r, foot_p = 0.345, 0.325, 16.5
            lh_w = (0.095, 0.015, 1.135)
            sh_n = Vector((0.56, 0.0, 0.83))
            lh_p = (0.55, 0.34, 0.98)
            rh_p = (0.55, -0.34, 0.98)
        elif phase == 'raise_high':
            hips_x, hips_z, pitch_t, shrug = 0.062, 0.145, -2.5, 16.0
            foot_z_l, foot_z_r, foot_p = 0.285, 0.265, 14.5
            lh_w = (0.155, 0.017, 1.015)
            sh_n = Vector((0.69, 0.0, 0.72))
            lh_p = (0.38, 0.48, 0.88)
            rh_p = (0.38, -0.48, 0.88)
        elif phase == 'crouch_lift':
            hips_x, hips_z, pitch_t, shrug = 0.040, -0.02, 5.0, 4.0
            foot_z_l, foot_z_r, foot_p = az_l + 0.04, az_r + 0.04, 4.0
            lh_w = (0.245, 0.022, 0.765)
            sh_n = Vector((0.84, 0.0, 0.54))
            lh_p = (-0.05, 0.70, 0.70)
            rh_p = (-0.05, -0.70, 0.70)
        else:
            hips_x, hips_z, pitch_t, shrug = 0.05, 0.08, 0.0, 10.0
            foot_z_l, foot_z_r, foot_p = 0.22, 0.20, 12.0
            lh_w = (0.22, 0.020, 0.88)
            sh_n = Vector((0.82, 0.0, 0.57))
            lh_p = (0.15, 0.65, 0.75)
            rh_p = (0.15, -0.65, 0.75)

        set_hips(arm, pos_offset_w=(hips_x, 0.0, hips_z), euler_deg=(0.0, pitch_t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, pitch_t, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, pitch_t * 1.25, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, pitch_t * 1.50, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -2.0 if phase in ('raise_high', 'apex_enter') else 0.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0 if phase in ('raise_high', 'apex_enter') else -3.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", rz_deg=-shrug)
        rot_local(arm, "mixamorig:RightShoulder", rz_deg=shrug)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.10, 0.095, foot_z_l), pole_dir_w=(1.0, 0.15, 0.35), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)), pitch_deg=foot_p)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.03 if phase in ('raise_high', 'apex_enter') else -0.05, -0.10, foot_z_r), pole_dir_w=(1.0, -0.15, 0.35), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.10, 0.0)), pitch_deg=foot_p)

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=lh_w, pole_dir_w=lh_p, lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, sh_n)
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=rh_p)
        if phase == 'crouch_lift':
            auto_ground_hips(arm, cap_mesh, extra_z=0.0)

    elif phase == 'apex':
        set_hips(arm, pos_offset_w=(0.08, 0.0, 0.24), euler_deg=(0.0, -3.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, -4.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, -5.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, -6.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -2.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", rz_deg=-24.0)
        rot_local(arm, "mixamorig:RightShoulder", rz_deg=24.0)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.09, 0.095, 0.39), pole_dir_w=(1.0, 0.15, 0.4), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)), pitch_deg=18.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.02, -0.095, 0.37), pole_dir_w=(1.0, -0.15, 0.4), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.10, 0.0)), pitch_deg=18.0)

        # Shoulders shrugged + forward elbow -> LeftForeArm horizontal across brow -> 100% STRAIGHT & FLAT OVERHEAD!
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.06, 0.015, 1.18), pole_dir_w=(0.60, 0.30, 1.00),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.45, 0.0, 0.89)))
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=(0.60, -0.30, 1.00))

    elif phase == 'swing_mid':
        set_hips(arm, pos_offset_w=(0.13, 0.0, 0.15), euler_deg=(0.0, 2.5, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 3.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 3.5, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 4.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -1.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -5.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", rz_deg=-16.0)
        rot_local(arm, "mixamorig:RightShoulder", rz_deg=16.0)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.15, 0.10, 0.27), pole_dir_w=(1.0, 0.15, 0.3), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)), pitch_deg=12.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.04, -0.10, 0.26), pole_dir_w=(0.95, -0.18, 0.3), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.11, 0.0)), pitch_deg=12.0)

        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.24, 0.015, 1.05), pole_dir_w=(0.40, 0.45, 0.0),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.96, 0.0, 0.22)))
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=(0.40, -0.45, 0.0), rim_radius=0.160)

    elif phase == 'swing_down':
        set_hips(arm, pos_offset_w=(0.17, 0.0, 0.07), euler_deg=(0.0, 7.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 8.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 9.5, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 11.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 0.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -6.0, 0.0))
        rot_local(arm, "mixamorig:LeftShoulder", rz_deg=-10.0)
        rot_local(arm, "mixamorig:RightShoulder", rz_deg=10.0)

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.22, 0.10, 0.16), pole_dir_w=(1.0, 0.15, 0.2), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)), pitch_deg=8.0)
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.07, -0.10, 0.16), pole_dir_w=(0.95, -0.20, 0.2), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.12, 0.0)), pitch_deg=8.0)

        # Wide overhead-to-head downward arc: shield Star faces forward-downward straight onto opponent's head!
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.38, 0.015, 0.90), pole_dir_w=(0.15, 0.50, -0.90),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.76, 0.0, -0.65)))
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=(0.15, -0.50, -0.90))

    elif phase in ('smash', 'smash_follow'):
        follow = (phase == 'smash_follow')
        hips_x = 0.23 if follow else 0.22
        z_hand = 0.65 if follow else 0.68
        pitch_torso = 16.0 if follow else 14.0

        set_hips(arm, pos_offset_w=(hips_x, 0.0, -0.055), euler_deg=(0.0, pitch_torso * 0.55, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, pitch_torso * 0.72, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, pitch_torso * 0.88, 0.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, pitch_torso * 1.00, 0.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, -2.0, 0.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, -8.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.24, 0.10, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.10, 0.0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.09, -0.105, az_r), pole_dir_w=(0.9, -0.25, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1.0, -0.15, 0.0)))

        # Downward pancake smash (N_star = (0.50, 0, -0.866)) at x=0.46..0.47, z=0.65..0.68:
        # Pole (0.10, 0.25, -1.00) is strongly transverse to shoulder->wrist, driving elbow cleanly below wrist
        # so lf_dir is orthogonal to (0.50, 0, -0.866) -> |N_star.y| ≈ 0 (dead level/straight in Front view)!
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.47 if follow else 0.46, 0.015, z_hand), pole_dir_w=(0.10, 0.25, -1.00),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.50, 0.0, -0.866)))
        curl_hand(arm, "Left", "grip")
        attach_right_hand_to_shield_rim(arm, pole_dir_w=(0.10, -0.25, -1.00))
        auto_ground_hips(arm, cap_mesh, extra_z=0.0)

    elif phase in ('recover_start', 'recover_mid'):
        mid = (phase == 'recover_mid')
        set_hips(arm, pos_offset_w=(0.09 if mid else 0.12, 0.0, -0.035 if mid else -0.038), euler_deg=(0.0, 6.5 if mid else 8.0, -2.5 if mid else -2.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 7.5 if mid else 9.0, -4.0 if mid else -3.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 8.5 if mid else 10.0, -6.5 if mid else -5.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 9.5 if mid else 11.0, -9.0 if mid else -7.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -4.0 if mid else -3.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 0.5 if mid else 0.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.185 if mid else 0.20, 0.096 if mid else 0.098, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.12, 0.0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.10, -0.105, az_r), pole_dir_w=(0.9, -0.26, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.95, -0.22, 0.0)))

        # Shield sweeps forward-left with explicit mid-frame clearance so LeftArm bicep never touches backplate!
        lh_pos = (0.41, 0.135, 0.685) if mid else (0.46, 0.120, 0.70)
        sh_n = Vector((0.85, 0.42, -0.30)) if mid else Vector((0.82, 0.35, -0.44))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=lh_pos, pole_dir_w=(-0.12, 0.98, -0.45),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, sh_n)
        curl_hand(arm, "Left", "grip")

        rh_pos = (0.27, -0.165, 0.695) if mid else (0.30, -0.190, 0.70)
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          target_pos_w=rh_pos, pole_dir_w=(-0.22, -0.88, -0.85),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, cap_mesh, extra_z=0.0)

    elif phase == 'recover':
        # Explicit intermediate recovery: arcs shield out left/forward clear of chest/face while RightHand returns smoothly to guard!
        set_hips(arm, pos_offset_w=(0.06, 0.0, -0.032), euler_deg=(0.0, 5.0, -3.0))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 6.0, -5.0))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 7.0, -8.0))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 8.0, -11.0))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0, -5.0))
        set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 1.0, 0.0))

        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.17, 0.095, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.12, 0.0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.10, -0.105, az_r), pole_dir_w=(0.9, -0.28, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.9, -0.28, 0.0)))

        # Sweep shield safely forward-left of chest/chin (y=+0.145) while opening toward stance normal
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.35, 0.145, 0.67), pole_dir_w=(-0.10, 1.0, -0.45),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        orient_hand_and_shield_world(arm, Vector((0.84, 0.48, -0.18)))
        curl_hand(arm, "Left", "grip")

        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          target_pos_w=(0.20, -0.140, 0.74), pole_dir_w=(-0.28, -0.80, -0.95),
                          lock_twist_local_axis='X', lock_sign=-1.0)
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, cap_mesh, extra_z=0.0)

def enforce_quat_continuity(arm, prev_quats):
    """Ensure every bone's quaternion stays in the same hemisphere as the previous keyframe (no 360-deg backward SLERP)."""
    for pb in arm.pose.bones:
        q = pb.rotation_quaternion.normalized()
        prev = prev_quats.get(pb.name)
        if prev is not None and q.dot(prev) < 0.0:
            q = -q
        pb.rotation_quaternion = q
        prev_quats[pb.name] = q.copy()

def pose_cross_body_punch(arm, cap_mesh, f, load=0.0):
    """
    Move 1B: Cross Body Punch (Frames 1..16 at 30fps, peak f=6 = 38%)
    Snappy straight right cross behind high left-arm shield guard:
    - LeftArm + Vibranium Shield held cleanly up in defensive guard beside left chest/shoulder
      (Shield_Root at identity; zero chest/face obstruction, zero elbow flip).
    - RightArm + closed RightHand fist snaps straight forward (+X) behind shield guard at
      solar-plexus/chest height (Z ≈ 0.68..0.72m) while torso rotates right-shoulder-forward
      (-16 -> +16 deg) and rear right heel pivots (+30 deg).
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)

    lunge_x = 0.13 * f - 0.025 * load
    hips_z = -0.025 - 0.015 * f - 0.005 * load
    hips_pitch = 3.0 + 7.0 * f - 2.0 * load
    hips_yaw = -5.0 + 13.0 * f - 3.0 * load

    set_hips(arm, pos_offset_w=(lunge_x, 0.0, hips_z), euler_deg=(0.0, hips_pitch, hips_yaw))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0.0, 4.0 + 6.0 * f - 2.0 * load, -8.0 + 17.0 * f - 3.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0.0, 5.0 + 7.0 * f - 2.0 * load, -12.0 + 25.0 * f - 4.0 * load))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0.0, 6.0 + 8.0 * f - 2.0 * load, -16.0 + 32.0 * f - 5.0 * load))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0.0, 3.0 + 2.0 * f, -8.0 + 12.0 * f))
    set_bone_world_abs(arm, "mixamorig:Head",   (0.0, 2.0, 0.0))

    # Planted lead Left Foot
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(0.13 + 0.04 * f, 0.095, az_l), pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.15, 0.0)))

    # Rear Right Foot pivots +30 deg inward onto ball of foot as right hip drives forward
    r_pole = Vector((0.9, -0.30, 0.1)).lerp(Vector((1.0, 0.05, 0.1)), f)
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(-0.11 + 0.02 * f, -0.105, az_r + 0.018 * f), pole_dir_w=r_pole, lock_twist_local_axis='X')
    q_piv = Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(30.0 * f))
    r_fwd = q_piv @ Vector((0.9, -0.30, 0.0))
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", r_fwd, pitch_deg=15.0 * f)

    # Left Arm + Shield: high protective guard beside left chest/shoulder, clear of chest/face & right cross
    stance_lh = Vector((0.25, 0.095, 0.71))
    load_lh = Vector((0.26, 0.125, 0.72))
    peak_lh = Vector((0.265, 0.175, 0.755))
    lh_target = stance_lh.lerp(load_lh, load) if load > 0.001 else stance_lh.lerp(peak_lh, f)
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_target, pole_dir_w=(-0.15, 1.0, -0.45),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    sh_norm = Vector((0.88, 0.45, 0.10)).lerp(Vector((0.74, 0.66, 0.12)), f).normalized()
    orient_hand_and_shield_world(arm, sh_norm)
    curl_hand(arm, "Left", "grip")

    # Right Arm + Fist: snappy straight cross behind shield guard at solar-plexus/chest height (Z ≈ 0.68..0.72m)
    stance_rh = Vector((0.115, -0.130, 0.785))
    load_rh = Vector((0.075, -0.155, 0.770))
    peak_rh = Vector((0.415, -0.015, 0.695))
    rh_target = stance_rh.lerp(load_rh, load) if load > 0.001 else stance_rh.lerp(peak_rh, f)
    pole_r = Vector((-0.50, -0.45, -1.00)).lerp(Vector((-0.25, -0.85, -0.45)), f)
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_target, pole_dir_w=pole_r,
                      lock_twist_local_axis='X', lock_sign=-1.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)


def set_foot_shin_aligned(arm, foot_name, toe_name, plantar_deg=20.0):
    """
    Keep foot/boot cleanly aligned with its parent shin (`mixamorig:RightLeg`) rest anatomy
    with pure anatomical plantarflexion (no horizontal sole forcing or sideways ankle twist).
    """
    bpy.context.view_layer.update()
    pb = arm.pose.bones[foot_name]
    b = arm.data.bones[foot_name]
    b_shin = b.parent
    b_toe = arm.data.bones[toe_name]
    pb.rotation_mode = 'QUATERNION'

    shin_rest = (b_shin.tail_local - b_shin.head_local).normalized()
    toe_rest = (b_toe.tail_local - b.head_local).normalized()
    # Cross toe x shin gives ankle plantarflexion axis (+20 deg tilts toes away from knee, opening ankle cleanly)
    plantar_axis = toe_rest.cross(shin_rest)
    if plantar_axis.length < 1e-4:
        plantar_axis = Vector((0.0, 1.0, 0.0))
    plantar_axis.normalize()

    P_curr = pb.parent.matrix.to_3x3().normalized()
    P_rest = b_shin.matrix_local.to_3x3().normalized()
    R_rest = b.matrix_local.to_3x3().normalized()
    L_rest = P_rest.inverted() @ R_rest
    R_curr_zero = (P_curr @ L_rest).normalized()
    q_plantar = Quaternion(plantar_axis, math.radians(plantar_deg))
    R_des = (P_curr @ P_rest.inverted() @ q_plantar.to_matrix() @ R_rest).normalized()
    pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
    rot_local(arm, toe_name, rx_deg=0, ry_deg=0, rz_deg=0)
    bpy.context.view_layer.update()
    return pb.rotation_quaternion.copy()


def pose_spinning_heel_hook(arm, cap_mesh, spin_deg, stance_blend, kick_f, r_foot_w, r_pole_w, head_yaw_w):
    """
    Move 2B: Spinning Heel Hook (Frames 1..20 at 30fps, peak f=10-11 = 50%)
    Continuous monotonic 360-deg clockwise spin around world Z while LeftBoot stays planted
    and RightLeg whips cleanly across opponent head/jaw height with shin-aligned boot and undistorted neck/face.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)

    q_spin = Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(spin_deg))
    R_spin = q_spin.to_matrix()

    # Smooth poise lean toward Cap's LEFT (+Y local) as kick extends so kicking hip lifts cleanly without cramping neck
    lean_deg = -16.0 * kick_f
    pitch_deg = 3.0 * stance_blend + 5.0 * (1.0 - stance_blend)

    piv_x = 0.08 * (1.0 - stance_blend)
    piv_y = 0.03 * (1.0 - stance_blend)
    hips_z = -0.025 + 0.015 * kick_f

    R_hips_w = (
        Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(-5.0 + spin_deg)).to_matrix()
        @ Euler((math.radians(lean_deg * 0.55), math.radians(pitch_deg), 0.0), 'YXZ').to_matrix()
    )
    pb_hips = arm.pose.bones["mixamorig:Hips"]
    pb_hips.rotation_mode = 'QUATERNION'
    R_hips_rest = arm.data.bones["mixamorig:Hips"].matrix_local.to_3x3().normalized()
    pb_hips.rotation_quaternion = (R_hips_rest.inverted() @ R_hips_w @ R_hips_rest).to_quaternion().normalized()
    pb_hips.location = R_hips_rest.inverted() @ Vector((piv_x, piv_y, hips_z))
    bpy.context.view_layer.update()

    def set_world_spun(bname, yaw_world, pitch_val, roll_val):
        pb = arm.pose.bones[bname]
        b = arm.data.bones[bname]
        pb.rotation_mode = 'QUATERNION'
        P_curr = pb.parent.matrix.to_3x3().normalized() if pb.parent else Matrix.Identity(3)
        P_rest = b.parent.matrix_local.to_3x3().normalized() if b.parent else Matrix.Identity(3)
        R_rest = b.matrix_local.to_3x3().normalized()
        R_curr_zero = (P_curr @ (P_rest.inverted() @ R_rest)).normalized()
        R_abs = (
            Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(yaw_world)).to_matrix()
            @ Euler((math.radians(roll_val), math.radians(pitch_val), 0.0), 'YXZ').to_matrix()
        )
        R_des = R_abs @ R_rest
        pb.rotation_quaternion = (R_curr_zero.inverted() @ R_des).to_quaternion().normalized()
        bpy.context.view_layer.update()

    set_world_spun("mixamorig:Spine",  -8.0 + spin_deg,  4.0 + 3.0 * kick_f, lean_deg * 0.70)
    set_world_spun("mixamorig:Spine1", -12.0 + spin_deg, 5.0 + 3.5 * kick_f, lean_deg * 0.85)
    set_world_spun("mixamorig:Spine2", -16.0 + spin_deg, 6.0 + 4.0 * kick_f, lean_deg * 1.00)

    # Monotonic head & neck spotting: max ~30 deg total twist from Spine2, smooth roll/pitch transition (zero neck pinch)
    chest_yaw = -16.0 + spin_deg
    neck_yaw = 0.5 * (chest_yaw + head_yaw_w)
    set_world_spun("mixamorig:Neck", neck_yaw,   3.0 + 2.5 * kick_f, lean_deg * 0.55)
    set_world_spun("mixamorig:Head", head_yaw_w, 2.0 + 1.5 * kick_f, lean_deg * 0.25)

    # Planted Left Leg pivots smoothly in place
    lf_pos = Vector((0.13, 0.095, az_l)).lerp(Vector((0.06, 0.04, az_l)), 1.0 - stance_blend)
    lf_pole = R_spin @ Vector((1.0, 0.15, 0.1))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=lf_pos, pole_dir_w=lf_pole, lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", R_spin @ Vector((1.0, 0.15, 0.0)))

    # Kicking Right Leg: align boot cleanly with shin cuff & natural plantarflexion during kick (blend smoothly off floor)
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=r_foot_w, pole_dir_w=r_pole_w, lock_twist_local_axis='X')
    if kick_f > 0.08:
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", R_spin @ Vector((0.9, -0.30, 0.0)))
        q_flat = arm.pose.bones["mixamorig:RightFoot"].rotation_quaternion.copy()
        q_shin = set_foot_shin_aligned(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", plantar_deg=22.0 * kick_f)
        blend_k = min(1.0, max(0.0, (kick_f - 0.08) / 0.28))
        arm.pose.bones["mixamorig:RightFoot"].rotation_quaternion = q_flat.slerp(q_shin, blend_k).normalized()
        bpy.context.view_layer.update()
    else:
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", R_spin @ Vector((0.9, -0.30, 0.0)))

    # Left Arm + Shield held tight and clear out-left of chest/head throughout entire 360 spin
    lh_local = Vector((0.25, 0.095, 0.71)).lerp(Vector((0.26, 0.21, 0.67)), 1.0 - stance_blend)
    lh_w = R_spin @ lh_local + Vector((piv_x, piv_y, 0.0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=lh_w, pole_dir_w=R_spin @ Vector((-0.15, 1.0, -0.45)),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    sh_n = R_spin @ Vector((0.88, 0.45, 0.10)).lerp(Vector((0.68, 0.72, 0.15)), 1.0 - stance_blend).normalized()
    orient_hand_and_shield_world(arm, sh_n)
    curl_hand(arm, "Left", "grip")

    # Right Arm counter-guard tucked tight
    rh_local = Vector((0.115, -0.130, 0.785)).lerp(Vector((0.06, -0.19, 0.74)), 1.0 - stance_blend)
    rh_w = R_spin @ rh_local + Vector((piv_x, piv_y, 0.0))
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=rh_w, pole_dir_w=R_spin @ Vector((-0.50, -0.45, -1.00)),
                      lock_twist_local_axis='X', lock_sign=-1.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)


def pose_shield_ricochet_throw_body(arm, cap_mesh, spec):
    """
    Move 3B: Shield Ricochet Throw body pose builder (Frames 1..28 at 30fps).
    Shield_Root remains at (0,0,0)/(1,0,0,0) on f=1..7 and f=22..28;
    during flight f=8..21, Shield_Root is positioned in world space in build_all_animations.
    """
    reset_pose(arm)
    az_l, az_r = get_rest_ankle_z(arm)

    set_hips(arm, pos_offset_w=spec["hips_pos"], euler_deg=spec["hips_eul"])
    set_bone_world_abs(arm, "mixamorig:Spine",  spec["spine"])
    set_bone_world_abs(arm, "mixamorig:Spine1", spec["spine1"])
    set_bone_world_abs(arm, "mixamorig:Spine2", spec["spine2"])
    set_bone_world_abs(arm, "mixamorig:Neck",   spec["neck"])
    set_bone_world_abs(arm, "mixamorig:Head",   spec["head"])

    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                      target_pos_w=(spec["lf_pos"][0], spec["lf_pos"][1], az_l),
                      pole_dir_w=(1.0, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1.0, 0.15, 0.0)))

    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                      target_pos_w=(spec["rf_pos"][0], spec["rf_pos"][1], az_r),
                      pole_dir_w=(0.9, -0.30, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.9, -0.30, 0.0)))

    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                      target_pos_w=spec["lh_pos"], pole_dir_w=spec["lh_pole"],
                      lock_twist_local_axis='X', lock_sign=-1.0)
    orient_hand_and_shield_world(arm, Vector(spec["sh_norm"]).normalized())
    curl_hand(arm, "Left", spec["lh_curl"])

    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                      target_pos_w=spec["rh_pos"], pole_dir_w=spec["rh_pole"],
                      lock_twist_local_axis='X', lock_sign=-1.0)
    curl_hand(arm, "Right", "fist")

    auto_ground_hips(arm, cap_mesh, extra_z=0.0)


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
        if pb.name in ("mixamorig:Hips", "Shield_Root"):
            pb.keyframe_insert(data_path="location", frame=frame)

def push_action_nla(arm, act, start_f, end_f):
    set_action_auto_clamped(act)
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, start_f, act)
    strip.action_frame_start = start_f
    strip.action_frame_end = end_f
    arm.animation_data.action = None

def build_all_animations(arm, cap_mesh):
    bpy.context.scene.render.fps = 30
    if not arm.animation_data:
        arm.animation_data_create()
    az_l, az_r = get_rest_ankle_z(arm)

    # 0. Idle_Stance (1..48 loop)
    act_idle = bpy.data.actions.new("Idle_Stance")
    arm.animation_data.action = act_idle
    for fr, br in [(1, 0.0), (13, 1.0), (25, 0.0), (37, -1.0), (48, 0.0)]:
        pose_fighting_stance(arm, cap_mesh, breath=br)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_idle, 1, 48)

    # 1. Shield_Rim_Jab (1..16 at 30fps) -> Stance -> Compact Load -> Rapid Snap -> Peak Strike -> Impact Cushion -> Fast Retract -> Settle
    act_jab = bpy.data.actions.new("Shield_Rim_Jab")
    arm.animation_data.action = act_jab
    for fr, fval, lval in [
        (1,  0.00, 0.0),
        (2,  0.00, 0.5),
        (3,  0.00, 1.0),
        (4,  0.30, 0.0),
        (5,  0.68, 0.0),
        (6,  1.00, 0.0),
        (7,  0.94, 0.0),
        (9,  0.48, 0.0),
        (10, 0.25, 0.0),
        (13, 0.08, 0.0),
        (16, 0.00, 0.0),
    ]:
        pose_shield_rim_jab(arm, cap_mesh, fval, load=lval)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_jab, 1, 16)

    # 2. Spartan_Front_Kick (1..16)
    act_kick = bpy.data.actions.new("Spartan_Front_Kick")
    arm.animation_data.action = act_kick
    for fr, ch, th in [(1, 0.0, 0.0), (2, 0.35, 0.0), (4, 1.0, 0.0), (5, 1.0, 0.35), (7, 1.0, 1.0), (10, 1.0, 1.0), (12, 1.0, 0.35), (13, 1.0, 0.0), (16, 0.0, 0.0)]:
        pose_spartan_front_kick(arm, cap_mesh, ch, th)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_kick, 1, 16)

    # 3. Shield_Vault_Smash (1..28 at 30fps) -> Crouch -> Raise -> High Overhead Vault -> Swing Down -> Downward Smash -> Recover -> Idle_Stance
    act_smash = bpy.data.actions.new("Shield_Vault_Smash")
    arm.animation_data.action = act_smash
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 1)
    pose_shield_vault_smash(arm, cap_mesh, 'crouch'); keyframe_all_bones(arm, 4)
    pose_shield_vault_smash(arm, cap_mesh, 'crouch_lift'); keyframe_all_bones(arm, 5)
    pose_shield_vault_smash(arm, cap_mesh, 'raise');  keyframe_all_bones(arm, 6)
    pose_shield_vault_smash(arm, cap_mesh, 'raise_high'); keyframe_all_bones(arm, 7)
    pose_shield_vault_smash(arm, cap_mesh, 'apex_enter'); keyframe_all_bones(arm, 8)
    pose_shield_vault_smash(arm, cap_mesh, 'apex');   keyframe_all_bones(arm, 9)
    pose_shield_vault_smash(arm, cap_mesh, 'apex');   keyframe_all_bones(arm, 11)
    pose_shield_vault_smash(arm, cap_mesh, 'swing_mid'); keyframe_all_bones(arm, 12)
    pose_shield_vault_smash(arm, cap_mesh, 'swing_down'); keyframe_all_bones(arm, 13)
    pose_shield_vault_smash(arm, cap_mesh, 'smash');  keyframe_all_bones(arm, 15)
    pose_shield_vault_smash(arm, cap_mesh, 'smash_follow'); keyframe_all_bones(arm, 17)
    pose_shield_vault_smash(arm, cap_mesh, 'recover_start'); keyframe_all_bones(arm, 19)
    pose_shield_vault_smash(arm, cap_mesh, 'recover_mid'); keyframe_all_bones(arm, 20)
    pose_shield_vault_smash(arm, cap_mesh, 'recover'); keyframe_all_bones(arm, 21)
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 28)
    push_action_nla(arm, act_smash, 1, 28)

    # 4. Walk_Stride (1..18)
    act_walk = bpy.data.actions.new("Walk_Stride")
    arm.animation_data.action = act_walk
    for fr, stride in [(1, 1.0), (9, -1.0), (18, 1.0)]:
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0, 0, -0.02), euler_deg=(0, 4, -5))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, 5, -8))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, 6, -10))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, 7, -12))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, 3, -6))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, 2, 0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
                          target_pos_w=(0.14*stride, 0.09, az_l + max(0, -stride)*0.03), pole_dir_w=(1, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1, 0.1, 0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
                          target_pos_w=(-0.14*stride, -0.09, az_r + max(0, stride)*0.03), pole_dir_w=(1, -0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1, -0.1, 0)))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
                          target_pos_w=(0.24, 0.085, 0.70), pole_dir_w=(-0.1, 1.0, -0.5))
        orient_hand_and_shield_world(arm, Vector((0.86, 0.48, 0.08)))
        curl_hand(arm, "Left", "grip")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
                          target_pos_w=(0.14, -0.15, 0.72), pole_dir_w=(0.15, -1.0, -0.65))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, cap_mesh, 0.0)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_walk, 1, 18)

    # 5. Hit_Light (1..8)
    act_hl = bpy.data.actions.new("Hit_Light")
    arm.animation_data.action = act_hl
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.03, 0, -0.02), euler_deg=(0, -6, -6))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0, -8, -9))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0, -10, -12))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0, -12, -14))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0, -10, -7))
    set_bone_world_abs(arm, "mixamorig:Head",   (0, -10, 0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.12, 0.095, az_l), (1, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1, 0.15, 0)))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.13, -0.105, az_r), (0.85, -0.35, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.85, -0.35, 0)))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.22, 0.09, 0.72), (-0.1, 1.0, -0.5))
    orient_hand_and_shield_world(arm, Vector((0.88, 0.45, 0.10)))
    curl_hand(arm, "Left", "grip")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.14, -0.155, 0.74), (0.2, -1, -0.7))
    curl_hand(arm, "Right", "fist")
    auto_ground_hips(arm, cap_mesh, 0.0)
    keyframe_all_bones(arm, 4)
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 8)
    push_action_nla(arm, act_hl, 1, 8)

    # 6. Hit_Heavy (1..14)
    act_hh = bpy.data.actions.new("Hit_Heavy")
    arm.animation_data.action = act_hh
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.08, 0, -0.03), euler_deg=(0, -14, -5))
    set_bone_world_abs(arm, "mixamorig:Spine",  (0, -17, -7))
    set_bone_world_abs(arm, "mixamorig:Spine1", (0, -20, -9))
    set_bone_world_abs(arm, "mixamorig:Spine2", (0, -22, -10))
    set_bone_world_abs(arm, "mixamorig:Neck",   (0, -18, -5))
    set_bone_world_abs(arm, "mixamorig:Head",   (0, -16, 0))
    solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.10, 0.095, az_l), (1, 0.15, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1, 0.15, 0)))
    solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.14, -0.105, az_r), (0.85, -0.35, 0.1), lock_twist_local_axis='X')
    set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((0.85, -0.35, 0)))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.18, 0.18, 0.68), (-0.2, 1.0, -0.5))
    orient_hand_and_shield_world(arm, Vector((0.80, 0.58, 0.10)))
    curl_hand(arm, "Left", "grip")
    solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.04, -0.18, 0.72), (-0.2, -1, -0.7))
    curl_hand(arm, "Right", "fist")
    auto_ground_hips(arm, cap_mesh, 0.0)
    keyframe_all_bones(arm, 6)
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 14)
    push_action_nla(arm, act_hh, 1, 14)

    # 7. Knockout (1..20)
    act_ko = bpy.data.actions.new("Knockout")
    arm.animation_data.action = act_ko
    pose_fighting_stance(arm, cap_mesh, 0.0); keyframe_all_bones(arm, 1)
    reset_pose(arm)
    set_hips(arm, pos_offset_w=(-0.22, 0, 0), euler_deg=(0, -82, 0))
    solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (-0.30, 0.22, 0.12), (-0.5, 1.0, 0.5))
    orient_hand_and_shield_world(arm, Vector((0.0, 0.0, 1.0)))
    curl_hand(arm, "Left", "grip")
    curl_hand(arm, "Right", "open")
    auto_ground_hips(arm, cap_mesh, 0.0)
    keyframe_all_bones(arm, 20)
    push_action_nla(arm, act_ko, 1, 20)

    # 8. Victory_Stance (1..30)
    act_vic = bpy.data.actions.new("Victory_Stance")
    arm.animation_data.action = act_vic
    for fr in (1, 15, 30):
        reset_pose(arm)
        set_hips(arm, pos_offset_w=(0, 0, -0.01), euler_deg=(0, -1, -4))
        set_bone_world_abs(arm, "mixamorig:Spine",  (0, -2, -6))
        set_bone_world_abs(arm, "mixamorig:Spine1", (0, -3, -8))
        set_bone_world_abs(arm, "mixamorig:Spine2", (0, -4, -10))
        set_bone_world_abs(arm, "mixamorig:Neck",   (0, -2, -5))
        set_bone_world_abs(arm, "mixamorig:Head",   (0, 0, 0))
        solve_two_bone_ik(arm, "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", (0.10, 0.09, az_l), (1, 0.15, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:LeftFoot", "mixamorig:LeftToeBase", Vector((1, 0.15, 0)))
        solve_two_bone_ik(arm, "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", (-0.08, -0.09, az_r), (0.9, -0.2, 0.1), lock_twist_local_axis='X')
        set_foot_flat(arm, "mixamorig:RightFoot", "mixamorig:RightToeBase", Vector((1, -0.15, 0)))
        solve_two_bone_ik(arm, "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", (0.24, 0.08, 0.70), (-0.1, 1, -0.5))
        orient_hand_and_shield_world(arm, Vector((0.88, 0.45, 0.08)))
        curl_hand(arm, "Left", "grip")
        solve_two_bone_ik(arm, "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", (0.04, -0.14, 1.06), (0.3, -1, 0.2))
        curl_hand(arm, "Right", "fist")
        auto_ground_hips(arm, cap_mesh, 0.0)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_vic, 1, 30)

    # 9. Cross_Body_Punch (1..16 at 30fps, peak f=6 = 38%)
    act_cross = bpy.data.actions.new("Cross_Body_Punch")
    arm.animation_data.action = act_cross
    prev_q = {}
    for fr, fval, lval in [
        (1,  0.00, 0.0),
        (2,  0.00, 0.5),
        (3,  0.00, 1.0),
        (4,  0.35, 0.0),
        (5,  0.75, 0.0),
        (6,  1.00, 0.0),
        (7,  0.94, 0.0),
        (9,  0.50, 0.0),
        (11, 0.22, 0.0),
        (13, 0.07, 0.0),
        (16, 0.00, 0.0),
    ]:
        pose_cross_body_punch(arm, cap_mesh, fval, load=lval)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_cross, 1, 16)

    # 10. Spinning_Heel_Hook (1..20 at 30fps, peak f=10-11 = 50%)
    act_spin = bpy.data.actions.new("Spinning_Heel_Hook")
    arm.animation_data.action = act_spin
    prev_q = {}
    spin_keyframes = [
        (1,    0.0, 1.00, 0.00, (-0.11, -0.105, az_r), (0.9, -0.30, 0.1),    0.0),
        (3,  -58.0, 0.45, 0.10, (-0.14, -0.120, 0.20), (0.8, -0.50, 0.3),  -48.0),
        (5, -130.0, 0.00, 0.30, ( 0.04, -0.220, 0.52), (0.3, -0.90, 0.6), -138.0),
        (7, -185.0, 0.00, 0.55, ( 0.20,  0.220, 0.72), (0.2,  0.75, 0.7), -212.0),
        (8, -215.0, 0.00, 0.75, ( 0.34,  0.220, 0.77), (0.2,  0.85, 0.75),-255.0),
        (10,-275.0, 0.00, 1.00, ( 0.48,  0.085, 0.80), (0.15, 0.80, 0.75),-320.0),
        (11,-295.0, 0.00, 1.00, ( 0.48, -0.075, 0.80), (0.25, 0.65, 0.80),-338.0),
        (13,-320.0, 0.00, 0.50, ( 0.28, -0.220, 0.58), (0.55,-0.55, 0.60),-352.0),
        (16,-345.0, 0.40, 0.12, (-0.02, -0.175, 0.24), (0.8, -0.40, 0.3), -358.0),
        (20,-360.0, 1.00, 0.00, (-0.11, -0.105, az_r), (0.9, -0.30, 0.1), -360.0),
    ]
    for fr, sdeg, sblend, k_f, r_fw, r_pw, hyaw in spin_keyframes:
        pose_spinning_heel_hook(arm, cap_mesh, sdeg, sblend, k_f, Vector(r_fw), Vector(r_pw), hyaw)
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_spin, 1, 20)

    # 11. Shield_Ricochet_Throw (1..28 at 30fps, impact f=13-14 = 48%, catch f=22 = 78%)
    act_rico = bpy.data.actions.new("Shield_Ricochet_Throw")
    arm.animation_data.action = act_rico
    rico_anchors = [
        (1,  {"hips_pos": (0.00, 0.0, -0.025), "hips_eul": (0.0, 3.0, -5.0),
              "spine": (0.0, 4.0, -8.0), "spine1": (0.0, 5.0, -12.0), "spine2": (0.0, 6.0, -16.0),
              "neck": (0.0, 3.0, -8.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.13, 0.095), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.25, 0.095, 0.71), "lh_pole": (-0.1, 1.0, -0.5),
              "sh_norm": (0.88, 0.45, 0.10), "lh_curl": "grip",
              "rh_pos": (0.115, -0.130, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
        (3,  {"hips_pos": (-0.01, 0.0, -0.030), "hips_eul": (0.0, 4.0, -10.0),
              "spine": (0.0, 5.0, -16.0), "spine1": (0.0, 6.0, -22.0), "spine2": (0.0, 7.0, -28.0),
              "neck": (0.0, 3.0, -12.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.12, 0.095), "rf_pos": (-0.12, -0.105),
              "lh_pos": (0.16, 0.210, 0.69), "lh_pole": (-0.25, 1.0, -0.4),
              "sh_norm": (0.45, 0.45, 0.77), "lh_curl": "grip",
              "rh_pos": (0.10, -0.145, 0.77), "rh_pole": (-0.50, -0.50, -1.00)}),
        (5,  {"hips_pos": (-0.02, 0.0, -0.036), "hips_eul": (0.0, 5.0, -14.0),
              "spine": (0.0, 6.0, -22.0), "spine1": (0.0, 7.0, -31.0), "spine2": (0.0, 8.0, -40.0),
              "neck": (0.0, 3.0, -14.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.11, 0.095), "rf_pos": (-0.13, -0.105),
              "lh_pos": (0.09, 0.285, 0.675), "lh_pole": (-0.45, 1.0, -0.35),
              "sh_norm": (0.22, 0.48, 0.85), "lh_curl": "grip",
              "rh_pos": (0.08, -0.160, 0.75), "rh_pole": (-0.60, -0.50, -0.90)}),
        (6,  {"hips_pos": (0.04, 0.0, -0.034), "hips_eul": (0.0, 6.0, -4.0),
              "spine": (0.0, 7.0, -6.0), "spine1": (0.0, 8.0, -10.0), "spine2": (0.0, 9.0, -14.0),
              "neck": (0.0, 3.0, -6.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.15, 0.100), "rf_pos": (-0.12, -0.105),
              "lh_pos": (0.28, 0.190, 0.665), "lh_pole": (-0.30, 1.0, -0.4),
              "sh_norm": (0.05, 0.10, 0.99), "lh_curl": "grip",
              "rh_pos": (0.08, -0.160, 0.755), "rh_pole": (-0.55, -0.50, -0.95)}),
        (7,  {"hips_pos": (0.09, 0.0, -0.032), "hips_eul": (0.0, 7.0, 6.0),
              "spine": (0.0, 8.0, 8.0), "spine1": (0.0, 9.0, 10.0), "spine2": (0.0, 10.0, 12.0),
              "neck": (0.0, 3.0, 4.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.18, 0.105), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.40, 0.120, 0.66), "lh_pole": (-0.20, 1.0, -0.4),
              "sh_norm": (0.00, 0.00, 1.00), "lh_curl": "open",
              "rh_pos": (0.08, -0.160, 0.76), "rh_pole": (-0.50, -0.50, -1.00)}),
        (9,  {"hips_pos": (0.10, 0.0, -0.030), "hips_eul": (0.0, 6.0, -14.0),
              "spine": (0.0, 7.0, -18.0), "spine1": (0.0, 8.0, -22.0), "spine2": (0.0, 9.0, -26.0),
              "neck": (0.0, 3.0, -10.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.18, 0.105), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.30, 0.220, 0.67), "lh_pole": (-0.3, 1.0, -0.4),
              "sh_norm": (0.00, 0.00, 1.00), "lh_curl": "open",
              "rh_pos": (0.09, -0.150, 0.77), "rh_pole": (-0.50, -0.50, -1.00)}),
        (13, {"hips_pos": (0.06, 0.0, -0.028), "hips_eul": (0.0, 4.0, -8.0),
              "spine": (0.0, 5.0, -10.0), "spine1": (0.0, 6.0, -13.0), "spine2": (0.0, 7.0, -16.0),
              "neck": (0.0, 3.0, -8.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.15, 0.100), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.27, 0.140, 0.68), "lh_pole": (-0.2, 1.0, -0.4),
              "sh_norm": (0.10, 0.00, 0.995), "lh_curl": "open",
              "rh_pos": (0.11, -0.140, 0.78), "rh_pole": (-0.50, -0.45, -1.00)}),
        (18, {"hips_pos": (0.04, 0.0, -0.026), "hips_eul": (0.0, 4.0, -6.0),
              "spine": (0.0, 5.0, -9.0), "spine1": (0.0, 6.0, -12.0), "spine2": (0.0, 7.0, -15.0),
              "neck": (0.0, 3.0, -7.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.14, 0.098), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.34, 0.100, 0.665), "lh_pole": (-0.15, 1.0, -0.45),
              "sh_norm": (0.00, 0.00, 1.00), "lh_curl": "open",
              "rh_pos": (0.115, -0.135, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
        (21, {"hips_pos": (0.04, 0.0, -0.026), "hips_eul": (0.0, 4.0, -6.0),
              "spine": (0.0, 5.0, -9.0), "spine1": (0.0, 6.0, -12.0), "spine2": (0.0, 7.0, -15.0),
              "neck": (0.0, 3.0, -7.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.14, 0.098), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.34, 0.100, 0.665), "lh_pole": (-0.15, 1.0, -0.45),
              "sh_norm": (0.00, 0.00, 1.00), "lh_curl": "open",
              "rh_pos": (0.115, -0.135, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
        (22, {"hips_pos": (0.04, 0.0, -0.026), "hips_eul": (0.0, 4.0, -6.0),
              "spine": (0.0, 5.0, -9.0), "spine1": (0.0, 6.0, -12.0), "spine2": (0.0, 7.0, -15.0),
              "neck": (0.0, 3.0, -7.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.14, 0.098), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.34, 0.100, 0.665), "lh_pole": (-0.15, 1.0, -0.45),
              "sh_norm": (0.00, 0.00, 1.00), "lh_curl": "grip",
              "rh_pos": (0.115, -0.135, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
        (24, {"hips_pos": (0.01, 0.0, -0.028), "hips_eul": (0.0, 3.0, -5.0),
              "spine": (0.0, 4.0, -8.0), "spine1": (0.0, 5.0, -12.0), "spine2": (0.0, 6.0, -16.0),
              "neck": (0.0, 3.0, -8.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.13, 0.095), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.24, 0.120, 0.69), "lh_pole": (-0.1, 1.0, -0.5),
              "sh_norm": (0.60, 0.40, 0.69), "lh_curl": "grip",
              "rh_pos": (0.115, -0.130, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
        (28, {"hips_pos": (0.00, 0.0, -0.025), "hips_eul": (0.0, 3.0, -5.0),
              "spine": (0.0, 4.0, -8.0), "spine1": (0.0, 5.0, -12.0), "spine2": (0.0, 6.0, -16.0),
              "neck": (0.0, 3.0, -8.0), "head": (0.0, 2.0, 0.0),
              "lf_pos": (0.13, 0.095), "rf_pos": (-0.11, -0.105),
              "lh_pos": (0.25, 0.095, 0.71), "lh_pole": (-0.1, 1.0, -0.5),
              "sh_norm": (0.88, 0.45, 0.10), "lh_curl": "grip",
              "rh_pos": (0.115, -0.130, 0.785), "rh_pole": (-0.50, -0.45, -1.00)}),
    ]

    def lerp_rico_spec(fr):
        for i in range(len(rico_anchors) - 1):
            f0, s0 = rico_anchors[i]
            f1, s1 = rico_anchors[i + 1]
            if f0 <= fr <= f1:
                t = 0.0 if f1 == f0 else (fr - f0) / float(f1 - f0)
                out = {}
                for k, v0 in s0.items():
                    if k == "lh_curl":
                        out[k] = s1[k] if t >= 0.99 else v0
                    else:
                        v1 = s1[k]
                        out[k] = tuple(v0[j] + (v1[j] - v0[j]) * t for j in range(len(v0)))
                return out
        return rico_anchors[-1][1]

    # Measure exact release (f=7) and catch (f=22) Shield_Root world transforms first
    pose_shield_ricochet_throw_body(arm, cap_mesh, lerp_rico_spec(7))
    pb_shield = arm.pose.bones["Shield_Root"]
    P_release = pb_shield.matrix.translation.copy()
    R_release = pb_shield.matrix.to_3x3().normalized()

    pose_shield_ricochet_throw_body(arm, cap_mesh, lerp_rico_spec(22))
    P_catch = pb_shield.matrix.translation.copy()
    R_catch = pb_shield.matrix.to_3x3().normalized()
    P_impact = Vector((1.01, 0.00, 0.66))

    prev_q = {}
    rico_sample_frames = [1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 28]
    for fr in rico_sample_frames:
        pose_shield_ricochet_throw_body(arm, cap_mesh, lerp_rico_spec(fr))
        if 8 <= fr <= 21:
            if fr <= 13:
                t_out = (fr - 7) / 6.0
                t_e = 1.0 - (1.0 - t_out) ** 1.35
                pos_w = P_release.lerp(P_impact, t_e) + Vector((0.0, 0.025 * math.sin(math.pi * t_out), 0.0))
            else:
                t_back = (fr - 13) / 9.0
                pos_w = P_impact.lerp(P_catch, t_back) + Vector((0.0, -0.10 * math.sin(math.pi * t_back), 0.02 * math.sin(math.pi * t_back)))
            # 48 deg per frame * 15 frames (f=7..22) = 720 deg -> lands smoothly back at identity at f=22!
            spin_deg = 48.0 * (fr - 7)
            t_rot = (fr - 7) / 15.0
            q_base = R_release.to_quaternion().slerp(R_catch.to_quaternion(), t_rot)
            R_w_des = (Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(spin_deg)).to_matrix() @ q_base.to_matrix()).normalized()
            M_world_des = Matrix.Translation(pos_w) @ R_w_des.to_4x4()
            M_zero = pb_shield.parent.matrix @ (pb_shield.bone.parent.matrix_local.inverted() @ pb_shield.bone.matrix_local)
            M_local = M_zero.inverted() @ M_world_des
            pb_shield.location = M_local.to_translation()
            pb_shield.rotation_quaternion = M_local.to_quaternion().normalized()
        else:
            pb_shield.location = Vector((0.0, 0.0, 0.0))
            pb_shield.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        enforce_quat_continuity(arm, prev_q)
        keyframe_all_bones(arm, fr)
    push_action_nla(arm, act_rico, 1, 28)

    arm.animation_data.action = act_idle
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

def check_boot_ground_contact(cap_mesh):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    cap_eval = cap_mesh.evaluated_get(depsgraph)
    mw = cap_eval.matrix_world
    vg_l = {cap_mesh.vertex_groups[n].index for n in ("mixamorig:LeftFoot", "mixamorig:LeftToeBase", "mixamorig:LeftToe_End") if n in cap_mesh.vertex_groups}
    vg_r = {cap_mesh.vertex_groups[n].index for n in ("mixamorig:RightFoot", "mixamorig:RightToeBase", "mixamorig:RightToe_End") if n in cap_mesh.vertex_groups}
    min_l, min_r = 999.0, 999.0
    for v in cap_eval.data.vertices:
        w_l = sum(g.weight for g in v.groups if g.group in vg_l)
        w_r = sum(g.weight for g in v.groups if g.group in vg_r)
        if w_l > 0.35:
            z = (mw @ v.co).z
            if z < min_l: min_l = z
        if w_r > 0.35:
            z = (mw @ v.co).z
            if z < min_r: min_r = z
    return min_l, min_r

def get_non_hand_vert_indices(cap_mesh):
    hand_vg = {
        cap_mesh.vertex_groups[n].index
        for n in cap_mesh.vertex_groups.keys()
        if "LeftHand" in n or "RightHand" in n
    }
    return [
        v.index for v in cap_mesh.data.vertices
        if sum(g.weight for g in v.groups if g.group in hand_vg) <= 0.25
    ]

def get_shield_plate_vert_indices(shield_obj):
    plate_verts = set()
    for poly in shield_obj.data.polygons:
        if poly.material_index != 5:
            plate_verts.update(poly.vertices)
    return sorted(plate_verts)

def is_point_inside_bvh(bvh, pt):
    odd_votes = 0
    for d in (Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))):
        hits = 0
        cur = pt.copy()
        for _ in range(16):
            loc, _, _, _ = bvh.ray_cast(cur, d, 2.0)
            if loc is None:
                break
            hits += 1
            cur = loc + d * 1e-4
        if hits % 2 == 1:
            odd_votes += 1
    return odd_votes >= 2

def check_penetration_pose(arm, cap_mesh, shield_obj, log_centroid=True, non_hand_indices=None, plate_vert_indices=None):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    cap_eval = cap_mesh.evaluated_get(depsgraph)
    sh_eval = shield_obj.evaluated_get(depsgraph)
    bvh_cap = BVHTree.FromObject(cap_eval, depsgraph)
    mw_cap = cap_eval.matrix_world
    mw_cap_inv = mw_cap.inverted()
    mw_sh = sh_eval.matrix_world

    if plate_vert_indices is None:
        plate_vert_indices = get_shield_plate_vert_indices(sh_eval)
    if non_hand_indices is None:
        non_hand_indices = get_non_hand_vert_indices(cap_mesh)

    inside_count = 0
    min_dist = 999.0
    inside_pts = []
    sh_verts = sh_eval.data.vertices
    for idx_v in plate_vert_indices:
        v = sh_verts[idx_v]
        pw = mw_sh @ v.co
        pl = mw_cap_inv @ pw
        loc, norm, idx, dist = bvh_cap.find_nearest(pl, 0.50)
        if loc is not None:
            hw = mw_cap @ loc
            d = (pw - hw).length
            if d < min_dist:
                min_dist = d
            nw = (mw_cap.to_3x3() @ norm).normalized()
            if (pw - hw).dot(nw) < -0.002 and d < 0.045 and is_point_inside_bvh(bvh_cap, pl):
                inside_count += 1
                inside_pts.append((v.co.x, v.co.y, pw.x, pw.y, pw.z))

    # Fast check: transform non-hand body vertices into Shield_Root local space via single 4x4 matrix!
    sb_world = arm.matrix_world @ arm.evaluated_get(depsgraph).pose.bones["Shield_Root"].matrix
    M_cap_to_sh = sb_world.inverted() @ mw_cap
    body_piercing = 0
    pierce_pts = []
    R = 0.154
    R_pad = R + 0.001
    cap_verts = cap_eval.data.vertices
    for idx_v in non_hand_indices:
        sl = M_cap_to_sh @ cap_verts[idx_v].co
        if abs(sl.z) > 0.030:
            continue
        r_xy = math.hypot(sl.x, sl.y)
        if r_xy <= R_pad:
            t = min(1.0, r_xy / R)
            z_front = 0.022 * (1.0 - t * t)
            z_back = z_front - 0.0046
            if z_back - 0.001 <= sl.z <= z_front + 0.002:
                body_piercing += 1
                if log_centroid:
                    pw = mw_cap @ cap_verts[idx_v].co
                    pierce_pts.append((sl.x, sl.y, sl.z, pw.x, pw.y, pw.z))

    if log_centroid and inside_pts:
        ax = sum(p[0] for p in inside_pts)/len(inside_pts)
        ay = sum(p[1] for p in inside_pts)/len(inside_pts)
        wx = sum(p[2] for p in inside_pts)/len(inside_pts)
        wy = sum(p[3] for p in inside_pts)/len(inside_pts)
        wz = sum(p[4] for p in inside_pts)/len(inside_pts)
        log(f"   penetration centroid local=({ax:.3f},{ay:.3f}) world=({wx:.3f},{wy:.3f},{wz:.3f})")
    if log_centroid and pierce_pts:
        ax = sum(p[0] for p in pierce_pts)/len(pierce_pts)
        ay = sum(p[1] for p in pierce_pts)/len(pierce_pts)
        az = sum(p[2] for p in pierce_pts)/len(pierce_pts)
        log(f"   body_piercing_shield centroid local=({ax:.3f},{ay:.3f},{az:.3f}) count={body_piercing}")
    return inside_count, body_piercing, min_dist

def audit_clip_every_frame(arm, cap_mesh, shield_obj, action_name, start_f, end_f, non_hand_indices=None, plate_vert_indices=None):
    scene = bpy.context.scene
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = bpy.data.actions[action_name]
    max_in = 0
    max_pierce = 0
    bad_frames = []
    log(f"=== Frame-by-Frame BVHTree Audit: {action_name} ({start_f}..{end_f}) ===")
    for fr in range(start_f, end_f + 1):
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        inside, pierce, min_d = check_penetration_pose(
            arm, cap_mesh, shield_obj, log_centroid=False,
            non_hand_indices=non_hand_indices, plate_vert_indices=plate_vert_indices,
        )
        elb_l = get_elbow_angle_deg(arm, "Left")
        max_in = max(max_in, inside)
        max_pierce = max(max_pierce, pierce)
        log(f"  {action_name} f={fr:02d}: shield_inside_verts={inside}, body_piercing={pierce}, min_dist={min_d:.4f}m, left_elbow={elb_l:.1f}deg")
        if inside > 0 or pierce > 0:
            bad_frames.append((fr, inside, pierce))
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    return max_in, max_pierce, bad_frames

def setup_render_studio(arm):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16

    if not scene.world:
        world = bpy.data.worlds.new("World")
        scene.world = world
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.05, 0.07, 0.12, 1.0)
        bg.inputs[1].default_value = 1.5

    if "KeyLight" not in bpy.data.objects:
        def add_sun(nm, energy, rot_deg):
            ld = bpy.data.lights.new(nm, 'SUN')
            ld.energy = energy
            lo = bpy.data.objects.new(nm, ld)
            lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
            scene.collection.objects.link(lo)
        add_sun("KeyLight", 3.5, (45, 0, -45))
        add_sun("FillLight", 1.9, (30, 0, 120))
        add_sun("RimLight", 2.5, (-35, 0, 180))

    cam_obj = bpy.data.objects.get("AuditCam")
    if not cam_obj:
        cd = bpy.data.cameras.new("AuditCam")
        cam_obj = bpy.data.objects.new("AuditCam", cd)
        scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj

def render_pose_views(arm, cap_mesh, shield_obj, action_name, frame, prefix, views=("front", "3q_left", "right")):
    scene, cam_obj = setup_render_studio(arm)
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = bpy.data.actions[action_name]
    scene.frame_set(frame)
    bpy.context.view_layer.update()

    inside, pierce, min_d = check_penetration_pose(arm, cap_mesh, shield_obj)
    min_l, min_r = check_boot_ground_contact(cap_mesh)

    depsgraph = bpy.context.evaluated_depsgraph_get()
    arm_eval = arm.evaluated_get(depsgraph)
    head_pb = arm_eval.pose.bones["mixamorig:Head"]
    sp2_pb = arm_eval.pose.bones["mixamorig:Spine2"]
    head_fwd = (arm.matrix_world.to_3x3() @ head_pb.matrix.to_3x3().col[0]).normalized()
    sp2_fwd = (arm.matrix_world.to_3x3() @ sp2_pb.matrix.to_3x3().col[0]).normalized()
    elb_l = get_elbow_angle_deg(arm, "Left")
    log(
        f"[{prefix}] action={action_name} frame={frame} -> shield_inside_verts={inside}, body_piercing={pierce}, "
        f"min_dist={min_d:.5f}m, left_elbow={elb_l:.1f}deg, boot_min_z=({min_l:.5f}, {min_r:.5f}), "
        f"head_fwd=({head_fwd.x:.3f},{head_fwd.y:.3f},{head_fwd.z:.3f}), "
        f"spine2_fwd=({sp2_fwd.x:.3f},{sp2_fwd.y:.3f},{sp2_fwd.z:.3f})"
    )

    def look_at(target, pos):
        cam_obj.location = Vector(pos)
        direction = Vector(target) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    hips_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:Hips"].head
    is_rico = prefix.startswith("ricochet_")
    z_center = 0.68 if prefix == "smash_apex" else (0.58 if is_rico else 0.52)
    dist_scale = 2.25 if is_rico else (2.15 if prefix == "smash_apex" else 1.85)
    target = (hips_w.x + (0.42 if is_rico else 0.0), hips_w.y, z_center)

    if "front" in views:
        look_at(target, (hips_w.x + (0.55 if is_rico else 0.0) + dist_scale, hips_w.y + 0.0, z_center + 0.04))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_front.png")
        bpy.ops.render.render(write_still=True)

    if "3q_left" in views:
        look_at(target, (hips_w.x + (0.42 if is_rico else 0.0) + dist_scale*0.75, hips_w.y + dist_scale*0.75, z_center + 0.14))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_3q_left.png")
        bpy.ops.render.render(write_still=True)

    if "right" in views:
        look_at(target, (hips_w.x + (0.42 if is_rico else 0.05), hips_w.y - dist_scale, z_center + 0.06))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_right.png")
        bpy.ops.render.render(write_still=True)

    # Face closeup for every combat key pose
    face_map = {
        "stance": "stance_face.png",
        "jab_peak": "jab_face.png",
        "cross_peak": "cross_face.png",
        "kick_peak": "kick_face.png",
        "smash_impact": "smash_face.png",
    }
    if prefix in face_map:
        h_head = arm.matrix_world @ head_pb.head
        h_tail = arm.matrix_world @ head_pb.tail
        face_target = h_head.lerp(h_tail, 0.42)
        look_at(face_target, (face_target.x + 0.50, face_target.y - 0.14, face_target.z + 0.02))
        scene.render.filepath = os.path.join(RENDER_DIR, face_map[prefix])
        bpy.ops.render.render(write_still=True)

    if prefix == "stance":
        look_at(target, (hips_w.x - dist_scale, hips_w.y + 0.0, z_center + 0.06))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_back.png")
        bpy.ops.render.render(write_still=True)

        # View looking straight into Shield back handle bar + LeftHand fingers gripping it!
        sb_w = arm.matrix_world @ arm_eval.pose.bones["Shield_Root"].matrix.translation
        lh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:LeftHandMiddle2"].head
        grip_mid = sb_w.lerp(lh_w, 0.55)
        sb_axes = arm.matrix_world.to_3x3() @ arm_eval.pose.bones["Shield_Root"].matrix.to_3x3()
        cam_grip = grip_mid - sb_axes.col[2].normalized() * 0.18 + sb_axes.col[1].normalized() * 0.04 - sb_axes.col[0].normalized() * 0.10
        look_at(lh_w, cam_grip)
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_grip_inside.png")
        bpy.ops.render.render(write_still=True)

        # Closeup of the clenched right boxer fist (dorsal/thumb + palm views)!
        rh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:RightHandMiddle1"].head
        look_at(rh_w, (rh_w.x + 0.20, rh_w.y - 0.14, rh_w.z + 0.05))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_right_fist.png")
        bpy.ops.render.render(write_still=True)
        look_at(rh_w, (rh_w.x + 0.16, rh_w.y + 0.16, rh_w.z - 0.08))
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_right_fist_palm.png")
        bpy.ops.render.render(write_still=True)

    if prefix in ("smash_apex", "smash_impact"):
        # Closeup proving RightHand + fingers visibly clamp the shield rim cleanly from palm+rim angle!
        rh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:RightHandMiddle1"].head
        sb_c = arm.matrix_world @ arm_eval.pose.bones["Shield_Root"].matrix.translation
        n_star = (arm.matrix_world.to_3x3() @ arm_eval.pose.bones["Shield_Root"].matrix.to_3x3().col[2]).normalized()
        mid_r = rh_w.lerp(sb_c, 0.30)
        look_at(rh_w, rh_w + Vector((0.18, -0.22, 0.08)) + n_star * 0.08)
        scene.render.filepath = os.path.join(RENDER_DIR, f"{prefix}_hands.png")
        bpy.ops.render.render(write_still=True)

        # Log RightHand Middle2 distance to shield rim (R=0.154m) and Shield star normal!
        rim_pt_dist = abs((rh_w - sb_c - n_star * (rh_w - sb_c).dot(n_star)).length - 0.154)
        log(f"[{prefix}] shield_norm=({n_star.x:.3f},{n_star.y:.3f},{n_star.z:.3f}), RightHand Middle1 radial rim delta={rim_pt_dist:.5f}m, axial_N={ (rh_w - sb_c).dot(n_star):.5f}m")

    if prefix == "jab_peak":
        lh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:LeftHand"].head
        look_at(lh_w, (lh_w.x + 0.45, lh_w.y - 0.22, lh_w.z + 0.10))
        scene.render.filepath = os.path.join(RENDER_DIR, "jab_peak_closeup.png")
        bpy.ops.render.render(write_still=True)

    if prefix == "cross_peak":
        rh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:RightHandMiddle1"].head
        look_at(rh_w, (rh_w.x + 0.34, rh_w.y - 0.28, rh_w.z + 0.08))
        scene.render.filepath = os.path.join(RENDER_DIR, "cross_peak_closeup.png")
        bpy.ops.render.render(write_still=True)
        log(f"[cross_peak] RightHandMiddle1=({rh_w.x:.3f},{rh_w.y:.3f},{rh_w.z:.3f})")

    if prefix == "spin_peak":
        rf_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:RightFoot"].head
        rt_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:RightToeBase"].tail
        h_head = arm.matrix_world @ head_pb.head
        h_tail = arm.matrix_world @ head_pb.tail
        face_t = h_head.lerp(h_tail, 0.45)
        look_at(face_t, (face_t.x + 0.42, face_t.y + 0.28, face_t.z + 0.04))
        scene.render.filepath = os.path.join(RENDER_DIR, "spin_peak_face_closeup.png")
        bpy.ops.render.render(write_still=True)
        look_at(rf_w, (rf_w.x + 0.36, rf_w.y + 0.36, rf_w.z + 0.08))
        scene.render.filepath = os.path.join(RENDER_DIR, "spin_peak_foot_closeup.png")
        bpy.ops.render.render(write_still=True)
        log(f"[spin_peak] RightFoot=({rf_w.x:.3f},{rf_w.y:.3f},{rf_w.z:.3f}), RightToeTail=({rt_w.x:.3f},{rt_w.y:.3f},{rt_w.z:.3f})")

    if is_rico:
        sb_c = arm.matrix_world @ arm_eval.pose.bones["Shield_Root"].matrix.translation
        lh_w = arm.matrix_world @ arm_eval.pose.bones["mixamorig:LeftHand"].head
        log(f"[{prefix}] Shield_Root=({sb_c.x:.3f},{sb_c.y:.3f},{sb_c.z:.3f}), LeftHand=({lh_w.x:.3f},{lh_w.y:.3f},{lh_w.z:.3f})")
        if prefix == "ricochet_catch":
            look_at(lh_w, (lh_w.x + 0.32, lh_w.y + 0.26, lh_w.z + 0.14))
            scene.render.filepath = os.path.join(RENDER_DIR, "ricochet_catch_closeup.png")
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
        arm, cap_mesh, shield_obj = setup_scene()
        build_all_animations(arm, cap_mesh)

        non_hand_indices = get_non_hand_vert_indices(cap_mesh)
        plate_vert_indices = get_shield_plate_vert_indices(shield_obj)
        log(f"Precomputed non_hand_indices={len(non_hand_indices)}, plate_vert_indices={len(plate_vert_indices)}")

        # Full per-frame BVHTree audit across EVERY frame of ALL 6 combat clips!
        bad_all = {}
        for act_name, sf, ef in [
            ("Shield_Rim_Jab", 1, 16),
            ("Cross_Body_Punch", 1, 16),
            ("Spartan_Front_Kick", 1, 16),
            ("Spinning_Heel_Hook", 1, 20),
            ("Shield_Vault_Smash", 1, 28),
            ("Shield_Ricochet_Throw", 1, 28),
        ]:
            _, _, bad = audit_clip_every_frame(
                arm, cap_mesh, shield_obj, act_name, sf, ef,
                non_hand_indices=non_hand_indices, plate_vert_indices=plate_vert_indices,
            )
            if bad:
                bad_all[act_name] = bad

        render_pose_views(arm, cap_mesh, shield_obj, "Idle_Stance", 1, "stance", views=("front", "3q_left"))
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Rim_Jab", 6, "jab_peak", views=("3q_left",))
        render_pose_views(arm, cap_mesh, shield_obj, "Cross_Body_Punch", 6, "cross_peak")
        render_pose_views(arm, cap_mesh, shield_obj, "Spartan_Front_Kick", 7, "kick_peak", views=("3q_left",))
        render_pose_views(arm, cap_mesh, shield_obj, "Spinning_Heel_Hook", 5, "spin_windup", views=("front", "3q_left", "right"))
        render_pose_views(arm, cap_mesh, shield_obj, "Spinning_Heel_Hook", 10, "spin_peak")
        render_pose_views(arm, cap_mesh, shield_obj, "Spinning_Heel_Hook", 14, "spin_follow", views=("front", "3q_left", "right"))
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Vault_Smash", 9, "smash_apex", views=("3q_left",))
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Vault_Smash", 15, "smash_impact", views=("3q_left",))
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Ricochet_Throw", 7, "ricochet_release")
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Ricochet_Throw", 13, "ricochet_impact")
        render_pose_views(arm, cap_mesh, shield_obj, "Shield_Ricochet_Throw", 22, "ricochet_catch")

        export_glb(arm)
        arm.animation_data.action = bpy.data.actions["Idle_Stance"]
        bpy.context.scene.frame_set(1)
        bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
        log(f"Saved {OUT_BLEND}")

        if bad_all:
            log(f"FAIL: BVHTree penetration detected on frames: {bad_all}")
            raise RuntimeError(f"BVHTree penetration detected on frames: {bad_all}")
    except Exception:
        log(traceback.format_exc())
        raise
    finally:
        with open(DONE_MARKER, "w") as f:
            f.write("OK\n")

if __name__ == "__main__":
    main()
