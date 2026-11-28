"""Export a lighter browser GLB from the corresponding editable dancer .blend."""

from pathlib import Path
import sys

import bpy


def simplify(mesh, ratio):
    bpy.context.view_layer.objects.active = mesh
    modifier = mesh.modifiers.new('Web mesh simplification', 'DECIMATE')
    modifier.ratio = ratio
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


for object in bpy.context.scene.objects:
    if object.type != 'MESH':
        continue
    if len(object.data.polygons) > 20000:
        simplify(object, .16)
    elif object.name.startswith('Sculpted swept hair'):
        simplify(object, .30)
    elif object.name.startswith('Bias-cut slit skirt'):
        simplify(object, .55)

for image in bpy.data.images:
    if image.packed_file and max(image.size) > 1024:
        width, height = image.size
        scale = 1024 / max(width, height)
        image.scale(round(width * scale), round(height * scale))
        image.pack()

destination = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.export_scene.gltf(
    filepath=str(destination),
    export_format='GLB',
    export_animations=False,
    export_skins=True,
    export_extras=True,
    export_image_format='JPEG',
    export_jpeg_quality=88,
)
