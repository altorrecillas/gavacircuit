"""Renders of a cockpit from the driver's seat: builds the body (lod 0) and the interior of one car and looks around.

  blender -b --factory-startup -P preview_interior.py -- --only urbano [--views driver,dash,door,back] [--res 960x540]
          [--samples 48] [--out cache/it] [--color 0a0a0c] [--trim 8a8f96] [--steer 0]
"""
import sys, os, math, importlib
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda n, d=None: argv[argv.index(n) + 1] if n in argv else d
CID = arg('--only', 'urbano')
VIEWS = arg('--views', 'driver,dash,door,back').split(',')
W, H = [int(v) for v in arg('--res', '960x540').split('x')]
SAMPLES = int(arg('--samples', '48'))
OUT = arg('--out', os.path.join(HERE, 'cache', 'it'))
hexc = lambda s: tuple(((int(s[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4))

bpy.ops.wm.read_factory_settings(use_empty=True)
import time
import rc_lib as L
LOD = int(arg('--lod', '1'))                   # 1 = quick to build while iterating; 0 = what the game gets
mod = importlib.import_module('rc_' + CID)
t0 = time.time()
OPEN = '--open' in argv                        # no body and no lining, everything in clay: to judge the shapes
import rc_interior as I
if not OPEN:
    I.body_of(CID, mod, LOD, '--rebuild' in argv)
t1 = time.time()
it = mod.interior(LOD, lining=not OPEN)
print('built: body %.0f s, interior %.0f s' % (t1 - t0, time.time() - t1))
for k, o in it.items():
    if hasattr(o, 'data'):
        print('%s: %d tris' % (o.name, L.tris_of(o)))
print('extras:', it['extras'])
sc = bpy.context.scene


def setm(name, col=None, rough=None, metal=None, emit=None):
    m = bpy.data.materials.get(name)
    if not m or not m.node_tree:
        return
    b = m.node_tree.nodes.get('Principled BSDF')
    if col is not None:
        b.inputs['Base Color'].default_value = (*col, 1)
    if rough is not None:
        b.inputs['Roughness'].default_value = rough
    if metal is not None:
        b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = (*emit[0], 1)
        b.inputs['Emission Strength'].default_value = emit[1]


if arg('--color'):
    setm('paint', hexc(arg('--color')))
if arg('--trim'):
    setm('leather2', hexc(arg('--trim')))
setm('needle', emit=((1.0, 0.25, 0.04), 3.0))
setm('lit', emit=((1.0, 0.6, 0.2), 3.0))
setm('dial_speed', col=(0.75, 0.74, 0.70))
setm('dial_rpm', col=(0.75, 0.74, 0.70))
setm('display', emit=((1.0, 0.45, 0.1), 1.2))
setm('display2', emit=((1.0, 0.45, 0.1), 0.8))
g = bpy.data.materials.get('glass')
if g and g.node_tree:
    g.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.12
if OPEN:
    for m in bpy.data.materials:
        if m.name in ('chrome', 'alu', 'needle', 'mirror') or not m.node_tree:
            continue
        b = m.node_tree.nodes.get('Principled BSDF')
        dark = m.name in ('trim', 'rubber', 'grille')
        light = m.name in ('leather2', 'lining')
        b.inputs['Base Color'].default_value = (0.12, 0.12, 0.13, 1) if dark else (0.62, 0.55, 0.45, 1) if light else (0.42, 0.43, 0.45, 1)
        b.inputs['Roughness'].default_value = 0.55
steer = float(arg('--steer', '0'))
if steer:
    from mathutils import Matrix
    w = it['int_wheel']
    e = it['extras']['wheel']
    M = Matrix.Translation(Vector(e['pivot'])) @ Matrix.Rotation(math.radians(steer), 4, Vector(e['axis'])) @ Matrix.Translation(-Vector(e['pivot']))
    w.data.transform(M)
# ground, world and sun
bpy.ops.mesh.primitive_plane_add(size=60)
gm = bpy.data.materials.new('ground'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.22, 0.22, 0.23, 1)
bpy.context.object.data.materials.append(gm)
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
nt = wd.node_tree
sky = nt.nodes.new('ShaderNodeTexSky')
try:
    sky.sky_type = 'HOSEK_WILKIE'
except Exception:
    pass
sky.sun_direction = Vector((0.6, -0.5, 0.62)).normalized()
bg = nt.nodes['Background']; bg.inputs['Strength'].default_value = 0.9
nt.links.new(sky.outputs[0], bg.inputs['Color'])
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(2)
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
so.rotation_euler = Vector((0.6, -0.5, 0.62)).to_track_quat('Z', 'Y').to_euler()
sc.render.engine = 'CYCLES'
sc.cycles.samples = SAMPLES
try:
    sc.cycles.use_denoising = True
except Exception:
    pass
sc.cycles.max_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = 'Filmic' if 'Filmic' in [v.name for v in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else sc.view_settings.view_transform
sc.view_settings.exposure = float(arg('--exposure', '0.0' if OPEN else '3.2'))
E = Vector(it['extras']['eye'])
SHOTS = {
    'driver': (E, E + Vector((1, 0.0, -0.16)), 15),
    'ahead': (E, E + Vector((1, -0.25, -0.10)), 12),
    'dash': (Vector((-0.50, 0.0, 1.02)), Vector((0.5, 0.06, 0.80)), 20),
    'door': (Vector((-0.12, -0.36, 1.06)), Vector((0.42, 0.42, 0.80)), 18),
    'back': (E, E + Vector((-1, -0.35, -0.12)), 16),
    'left': (E, E + Vector((0.45, 1, -0.22)), 16),
    'cluster': (E + Vector((0.12, 0, -0.03)), Vector((0.47, 0.25, 0.90)), 30),
    'stack': (Vector((-0.2, 0.0, 0.95)), Vector((0.55, 0.0, 0.70)), 32),
    # for --open
    'o_front': (Vector((-1.9, 1.5, 2.1)), Vector((0.15, 0.0, 0.62)), 45),
    'o_dash': (Vector((-0.9, 0.0, 1.45)), Vector((0.5, 0.0, 0.72)), 30),
    'o_side': (Vector((-0.2, 2.6, 1.25)), Vector((-0.2, 0.0, 0.62)), 38),
    'o_rear': (Vector((1.9, -1.4, 1.9)), Vector((-0.4, 0.0, 0.6)), 40),
    'o_door': (Vector((0.0, -1.1, 1.0)), Vector((0.0, 0.74, 0.62)), 30),
    'o_wheel': (Vector((-0.25, 0.36, 1.12)), Vector((0.45, 0.30, 0.86)), 50),
    'o_seat': (Vector((1.0, 1.5, 1.3)), Vector((-0.1, 0.36, 0.62)), 50),
}
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
cam.clip_start = 0.02
os.makedirs(OUT, exist_ok=True)
files = []
for v in VIEWS:
    p, t, lens = SHOTS[v]
    co.location = p
    co.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
    cam.lens = lens
    f = os.path.join(OUT, 'int_%s_%s.png' % (CID, v))
    sc.render.filepath = f
    bpy.ops.render.render(write_still=True)
    files.append(f)
if arg('--sheet'):
    import numpy as np
    cols = 2 if len(files) > 1 else 1
    rows = (len(files) + cols - 1) // cols
    sheet = np.zeros((rows * H, cols * W, 4), np.float32)
    for i, f in enumerate(files):
        im = bpy.data.images.load(f)
        px = np.array(im.pixels[:], np.float32).reshape(H, W, 4)
        r0 = rows - 1 - i // cols
        sheet[r0 * H:(r0 + 1) * H, (i % cols) * W:(i % cols + 1) * W] = px
    out = bpy.data.images.new('sheet', cols * W, rows * H)
    out.pixels = sheet.ravel()
    out.filepath_raw = os.path.join(OUT, arg('--sheet') + '.jpg')
    out.file_format = 'JPEG'
    sc.render.image_settings.quality = 90
    out.save()
    print('sheet', out.filepath_raw)
print('rendered', ' '.join(files))
