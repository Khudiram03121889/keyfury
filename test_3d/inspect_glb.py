import bpy

log_path = r"d:\Keyboard stickman warrior\test_3d\inspect_glb.log"
with open(log_path, "w", encoding="utf-8") as f:
    def log(m):
        print(m)
        f.write(str(m) + "\n")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=r"d:\Keyboard stickman warrior\apps\web\public\assets\3d\Cyber_Valkyrie.glb")

    log("=== OBJECTS IN GLB ===")
    for obj in bpy.data.objects:
        p_name = obj.parent.name if obj.parent else None
        log(f"{obj.name}: type={obj.type}, parent={p_name}, parent_type={obj.parent_type}, parent_bone={obj.parent_bone}")
        log(f"   loc={obj.location}, rot={obj.rotation_euler}, scale={obj.scale}")
        if obj.type == 'MESH':
            log(f"   materials={[m.name for m in obj.data.materials if m]}")
            log(f"   vertices={len(obj.data.vertices)}")

    rig = bpy.data.objects.get("Cyber_Valkyrie_Rig")
    if rig:
        log("=== RIG BONES ===")
        for b in rig.data.bones:
            p_name = b.parent.name if b.parent else None
            log(f"{b.name}: head={b.head}, tail={b.tail}, parent={p_name}")
