import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Keyboard stickman warrior\test_3d\Cyber_Valkyrie_ORIGINAL.glb")

valk = bpy.data.objects.get("Cyber_Valkyrie")

with open(r"d:\Keyboard stickman warrior\test_3d\inspect_valk_materials.txt", "w", encoding="utf-8") as out:
    out.write(f"Valkyrie materials count: {len(valk.data.materials)}\n")
    for m in valk.data.materials:
        if not m:
            continue
        out.write(f"\nMaterial: {m.name}\n")
        out.write(f"  use_nodes: {m.use_nodes}\n")
        if m.use_nodes:
            for node in m.node_tree.nodes:
                out.write(f"    Node: {node.name} ({node.type})\n")
                if node.type == 'TEX_IMAGE':
                    img = node.image
                    out.write(f"      Image: {img.name if img else None}, filepath: {img.filepath if img else None}, size: {img.size[:] if img else None}\n")
                elif node.type == 'BSDF_PRINCIPLED':
                    out.write(f"      Base color input connected: {node.inputs['Base Color'].is_linked}\n")
                    if node.inputs['Base Color'].is_linked:
                        from_node = node.inputs['Base Color'].links[0].from_node
                        out.write(f"        linked from: {from_node.name} ({from_node.type})\n")

print("DONE MAT INSPECT")
