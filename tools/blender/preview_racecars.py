"""Car-studio renders of the player cars, from the exported .glb (so they test the real file: node names, extras,
normals, UVs and material slots), with wheels, calipers and wing placed as the game does.

  blender -b --factory-startup -P tools/blender/preview_racecars.py -- [options]
    --glb <file>        model (default assets/models/racecars.min.glb, the one the game loads)
    --out <dir>         where the PNGs go (default tools/blender/previews); files are <id>_<view>.png
    --only a,b          car ids
    --views a,b         rear34 chase front34 side top faro piloto rueda front rear low34 rearlow rearhigh hood
                        (default: rear34,chase,front34,side,top,faro,piloto,rueda)
    --mode studio|zebra|clay   zebra = mirror body in a world of black and white stripes (files <id>_cebra_<view>.png)
                               clay  = one grey glossy material (files <id>_clay_<view>.png)
    --lod 1             LOD1 body and wheels (files <id>_lod1_<view>.png)
    --res 1600x900  --samples 96  --steer 30  --bump 0.05  --wing 12 (degrees up)  --brake (brake lights on)
    --color d21f2b      paint colour (default: the first one the game offers for each car)
    --sheet <name>      also tile the views of each car into <out>/<name>_<id>.png (two columns)
    --cpu               render on the CPU

Cycles, no HDRI, nothing downloaded: a dark glossy floor and long softboxes that draw the highlights on the body.
"""
import sys, os, math
import bpy, addon_utils
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


GLB = arg('--glb', os.path.join(ROOT, 'assets', 'models', 'racecars.min.glb'))
OUTDIR = arg('--out', os.path.join(HERE, 'previews'))
ONLY = arg('--only')
ONLY = ONLY.split(',') if ONLY else None
VIEWS = arg('--views', 'rear34,chase,front34,side,top,faro,piloto,rueda').split(',')
RES = [int(v) for v in arg('--res', '1600x900').split('x')]
SAMPLES = int(arg('--samples', '96'))
LOD = int(arg('--lod', '0'))
MODE = arg('--mode', 'studio')
STEER = math.radians(float(arg('--steer', '0')))
BUMP = float(arg('--bump', '0'))
WING = math.radians(float(arg('--wing', '0')))
BRAKE = '--brake' in argv
SHEET = arg('--sheet')
COLOR = arg('--color')

PAINT = {'urbano': 0xd21f2b, 'rambla': 0x1d4e89, 'garraf': 0xf4f4f1, 'marina': 0xf2b33d}
STUDIO_MATS = ('ground', 'top', 'left', 'right', 'back', 'fore', 'lowl')


def srgb(hexv):
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f((hexv >> 16) & 255), f((hexv >> 8) & 255), f(hexv & 255), 1.0)


def nodes_of(m):
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    return nt, nt.nodes.new('ShaderNodeOutputMaterial')


def cull(nt, shader, out):
    """Back faces are invisible, as in the game (front faces only): a flipped face shows as a hole."""
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(geo.outputs['Backfacing'], mix.inputs[0])
    nt.links.new(shader, mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])


def principled(m, col, metal=0.0, rough=0.5, coat=0.0, emit=None, estr=0.0, culled=True, coat_rough=0.03):
    nt, out = nodes_of(m)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = col
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = coat_rough
    if emit:
        b.inputs['Emission Color'].default_value = emit
        b.inputs['Emission Strength'].default_value = estr
    if culled:
        cull(nt, b.outputs[0], out)
    else:
        nt.links.new(b.outputs[0], out.inputs[0])
    return b


def glass(m, tint, ior=1.6, culled=True):
    """Window: see-through without refraction, mirror-like at grazing angles."""
    nt, out = nodes_of(m)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    tr.inputs[0].default_value = tint
    gl = nt.nodes.new('ShaderNodeBsdfGlossy')
    gl.inputs['Roughness'].default_value = 0.02
    fr = nt.nodes.new('ShaderNodeFresnel')
    fr.inputs['IOR'].default_value = ior
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(fr.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(gl.outputs[0], mix.inputs[2])
    if culled:
        cull(nt, mix.outputs[0], out)
    else:
        nt.links.new(mix.outputs[0], out.inputs[0])


def mirror(m):
    nt, out = nodes_of(m)
    gl = nt.nodes.new('ShaderNodeBsdfGlossy')
    gl.inputs['Roughness'].default_value = 0.0
    gl.inputs['Color'].default_value = (1, 1, 1, 1)
    cull(nt, gl.outputs[0], out)


def carbon(m):
    """Clear-coated twill, from the UVs (1 unit = 1 m): what the game will draw with its own texture."""
    nt, out = nodes_of(m)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    uv = nt.nodes.new('ShaderNodeUVMap')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (160, 160, 160)
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(45))
    ch = nt.nodes.new('ShaderNodeTexChecker')
    ch.inputs['Color1'].default_value = (0.012, 0.012, 0.014, 1)
    ch.inputs['Color2'].default_value = (0.045, 0.046, 0.05, 1)
    ch.inputs['Scale'].default_value = 1.0
    nt.links.new(uv.outputs[0], mp.inputs[0])
    nt.links.new(mp.outputs[0], ch.inputs[0])
    nt.links.new(ch.outputs[0], b.inputs['Base Color'])
    b.inputs['Metallic'].default_value = 0.4
    b.inputs['Roughness'].default_value = 0.38
    b.inputs['Coat Weight'].default_value = 1.0
    b.inputs['Coat Roughness'].default_value = 0.06
    cull(nt, b.outputs[0], out)


def hexcol(h):
    v = int(h, 16)
    return tuple(((v >> k) & 255) / 255 for k in (16, 8, 0)) + (1.0,)


def tune(m, paint):
    """Preview look per material name (close to what src/game/carModel.js does with them)."""
    n = m.name.split('.')[0]
    base = tuple(m.diffuse_color)
    try:
        b = m.node_tree.nodes.get('Principled BSDF')
        base = tuple(b.inputs['Base Color'].default_value)
        metal, rough = b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value
    except Exception:
        metal, rough = 0.0, 0.5
    base = (base[0], base[1], base[2], 1.0)
    if MODE == 'zebra':
        if n in ('paint', 'paint2', 'glass', 'carbon', 'lightglass'):
            return mirror(m)
        return principled(m, (0.0, 0.0, 0.0, 1), 0.0, 0.9)
    if n == 'glass':
        t = float(os.environ.get('TINT', 1.0))                 # TINT=0.2: tinted windows
        return glass(m, (0.10 * t, 0.115 * t, 0.125 * t, 1))
    if n == 'lightglass':
        return glass(m, (0.93, 0.95, 0.97, 1), ior=1.45)
    if MODE == 'clay':
        if n in ('paint', 'paint2'):
            return principled(m, (0.16, 0.17, 0.18, 1), 0.0, 0.25, coat=1.0)
        if n in ('headlight', 'led', 'taillight', 'brakelight', 'indicator', 'reverselight'):
            return principled(m, (0.8, 0.8, 0.8, 1), 0.0, 0.3)
        return principled(m, (0.05, 0.05, 0.055, 1), 0.0, 0.5)
    if n == 'paint':
        principled(m, paint, 0.85, 0.34, coat=1.0)
    elif n == 'paint2':
        principled(m, base, 0.85, 0.3, coat=1.0)
    elif n == 'carbon':
        carbon(m)
    elif n == 'trim':
        principled(m, (0.012, 0.012, 0.014, 1), 0.0, 0.55)
    elif n == 'grille':
        principled(m, (0.01, 0.01, 0.011, 1), 0.3, 0.5, culled=False)
    elif n == 'tyre':
        principled(m, (0.013, 0.013, 0.014, 1), 0.0, 0.8)
    elif n == 'chrome':
        principled(m, (0.8, 0.82, 0.85, 1), 1.0, 0.1)
    elif n == 'rim':
        if os.environ.get('RIM'):                              # painted alloy: less of a mirror than bare metal
            principled(m, hexcol(os.environ['RIM']), 0.55, 0.36, coat=0.6)
        else:
            principled(m, base, 1.0, 0.28)
    elif n == 'disc':
        principled(m, (0.32, 0.32, 0.33, 1), 1.0, 0.38)
    elif n == 'caliper':
        principled(m, hexcol(os.environ['PINZA']) if os.environ.get('PINZA') else base, 0.2, 0.3, coat=1.0)
    elif n == 'exhaust':
        principled(m, (0.42, 0.40, 0.38, 1), 1.0, 0.3)
    elif n == 'headlight':
        principled(m, (0.9, 0.92, 0.93, 1), 0.0, 0.1, emit=(1, 0.96, 0.88, 1), estr=4.0)
    elif n == 'led':
        principled(m, (0.9, 0.95, 1.0, 1), 0.0, 0.2, emit=(0.85, 0.93, 1, 1), estr=9.0)
    elif n == 'taillight':
        principled(m, (0.25, 0.004, 0.004, 1), 0.0, 0.25, emit=(1, 0.05, 0.03, 1), estr=4.0)
    elif n == 'brakelight':
        principled(m, (0.3, 0.006, 0.004, 1), 0.0, 0.25, emit=(1, 0.05, 0.03, 1), estr=18.0 if BRAKE else 1.6)
    elif n == 'indicator':
        principled(m, (0.58, 0.14, 0.005, 1), 0.0, 0.25, emit=(1, 0.5, 0.05, 1), estr=0.4)
    elif n == 'reverselight':
        principled(m, (0.75, 0.76, 0.77, 1), 0.0, 0.2)
    elif n == 'interior':
        principled(m, (0.022, 0.022, 0.025, 1), 0.0, 0.7)
    elif n == 'plate':
        principled(m, (0.8, 0.8, 0.78, 1), 0.0, 0.5)
    else:
        principled(m, base, metal, rough)


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def softbox(name, loc, target, size, strength, col=(1, 1, 1), cam=False):
    """An emissive rectangle: it lights the car and, above all, it is what the paint reflects."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (size[0], size[1], 1)
    ob.location = loc
    look_at(ob, target)
    m = bpy.data.materials.new(name)
    nt, out = nodes_of(m)
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = (*col, 1)
    em.inputs[1].default_value = strength
    nt.links.new(em.outputs[0], out.inputs[0])
    ob.data.materials.append(m)
    ob.visible_camera = cam
    return ob


def world_plain(strength=1.0):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('studio')
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.012, 0.013, 0.016, 1)
    ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[1].color = (0.10, 0.11, 0.125, 1)
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs[0])


def world_zebra(nstripes=44):
    """Black and white bands that run along the car (great circles through the +X/-X poles), like the light tunnel
    of a design studio: their reflections must flow over the bodywork without kinks."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new('zebra')
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    at = nt.nodes.new('ShaderNodeMath')
    at.operation = 'ARCTAN2'
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = nstripes
    sn = nt.nodes.new('ShaderNodeMath')
    sn.operation = 'SINE'
    gt = nt.nodes.new('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.0
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], at.inputs[0])
    nt.links.new(sep.outputs['Y'], at.inputs[1])
    nt.links.new(at.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], sn.inputs[0])
    nt.links.new(sn.outputs[0], gt.inputs[0])
    nt.links.new(gt.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    nt.links.new(bg.outputs[0], out.inputs[0])


def studio():
    if MODE == 'zebra':
        world_zebra()
        bpy.ops.mesh.primitive_plane_add(size=120)
        g = bpy.context.active_object
        gm = bpy.data.materials.new('ground')
        principled(gm, (0.25, 0.25, 0.25, 1), 0.0, 0.9, culled=False)
        g.data.materials.append(gm)
        return
    world_plain(0.6 if MODE == 'studio' else 1.0)
    bpy.ops.mesh.primitive_plane_add(size=160)
    g = bpy.context.active_object
    gm = bpy.data.materials.new('ground')
    b = principled(gm, (0.016, 0.017, 0.019, 1), 0.0, 0.5, culled=False)
    b.inputs['Coat Weight'].default_value = 0.35
    b.inputs['Coat Roughness'].default_value = 0.07
    g.data.materials.append(gm)
    # softboxes: a big one overhead, two long strips at the sides, one behind and one in front
    softbox('top', (0.2, 0.0, 4.2), (0.2, 0, 0), (7.5, 2.6), 9.0)
    softbox('left', (0.0, 5.2, 2.3), (0, 0, 0.6), (9.0, 1.1), 11.0)
    softbox('right', (0.0, -5.2, 2.3), (0, 0, 0.6), (9.0, 1.1), 8.0)
    softbox('back', (-6.5, 0.0, 2.6), (0, 0, 0.7), (1.2, 6.0), 7.0, (0.92, 0.96, 1.0))
    softbox('fore', (6.5, 0.0, 2.6), (0, 0, 0.7), (1.2, 6.0), 7.0, (1.0, 0.97, 0.93))
    softbox('lowl', (0.0, 6.5, 0.7), (0, 0, 0.5), (10.0, 0.5), 5.0)


def setup_render():
    sc = bpy.context.scene
    addon_utils.enable('cycles')
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.glossy_bounces = 6
    if '--cpu' not in argv:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            prefs.compute_device_type = 'CUDA'
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type != 'CPU'
            if any(d.use for d in prefs.devices):
                sc.cycles.device = 'GPU'
        except Exception as e:
            print('GPU not available, CPU render:', e)
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6                      # gentle with the machine
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    for vt in ('AgX', 'Filmic', 'Standard'):
        try:
            sc.view_settings.view_transform = vt
            break
        except Exception:
            pass
    if MODE == 'zebra':
        sc.view_settings.view_transform = 'Standard'
    else:
        for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
            try:
                sc.view_settings.look = look
                break
            except Exception:
                pass


# view: (camera position, target, focal length mm) -- the car looks toward +X, its left side is +Y
CAMS = {
    'rear34': ((-4.55, 3.25, 1.55), (-0.25, 0.0, 0.5), 50),
    'chase': ((-5.6, 0.0, 1.75), (0.8, 0.0, 0.75), 30),          # the game's chase camera
    'front34': ((4.7, 3.3, 1.3), (0.2, 0.0, 0.48), 50),
    'side': ((0.0, 12.0, 0.9), (0.0, 0.0, 0.56), 72),
    'top': ((0.0, 0.0, 14.5), (0.0, 0.0, 0.0), 85),
    'front': ((8.0, 0.0, 0.8), (0.0, 0.0, 0.55), 80),
    'rear': ((-8.0, 0.0, 0.95), (0.0, 0.0, 0.55), 80),
    'low34': ((3.9, 2.9, 0.5), (0.3, 0.0, 0.5), 45),
    'rearlow': ((-4.2, 1.7, 0.7), (0.0, 0.0, 0.5), 45),
    'rearhigh': ((-4.0, 1.6, 2.6), (-0.6, 0.0, 0.5), 45),
    'hood': ((0.35, 0.0, 1.02), (5.0, 0.0, 0.95), 15),
    'nose': ((3.3, 1.5, 1.9), (1.7, 0.45, 0.5), 50),
    'tail': ((-3.6, 1.3, 1.5), (-1.9, 0.2, 0.6), 50),
    'door': ((0.3, 3.4, 1.25), (-0.1, 0.0, 0.6), 50),
    'faro': None, 'piloto': None, 'rueda': None,
}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render()
    bpy.ops.import_scene.gltf(filepath=GLB)
    sc = bpy.context.scene
    objs = {o.name: o for o in sc.objects}
    ids = sorted({n.split('_')[1] for n in objs if n.startswith('rc_')})
    studio()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.sensor_width = 36
    os.makedirs(OUTDIR, exist_ok=True)
    for o in objs.values():
        o.hide_render = True
    for cid in ids:
        if ONLY and cid not in ONLY:
            continue
        body = objs.get(f'rc_{cid}_body_lod{LOD}')
        body0 = objs.get(f'rc_{cid}_body_lod0')
        wheel = objs.get(f'rc_{cid}_wheel_lod{LOD}')
        caliper = objs.get(f'rc_{cid}_caliper_lod0') if LOD == 0 else None
        wing = objs.get(f'rc_{cid}_wing_lod0') if LOD == 0 else None
        if body is None:
            print('missing body for', cid)
            continue
        ex = {k: body0[k] for k in body0.keys()} if body0 else {}
        col = srgb(int(COLOR, 16) if COLOR else PAINT.get(cid, 0x888888))
        for m in bpy.data.materials:
            if m.name not in STUDIO_MATS:
                tune(m, col)
        shown = []
        body.hide_render = False
        body.location = (0, 0, 0)
        if wheel is not None and 'wheels' in ex:
            for i, hub in enumerate(ex['wheels']):
                right = hub[1] < 0
                rz = (math.pi if right else 0) + (STEER if i < 2 else 0)
                w = wheel.copy()
                sc.collection.objects.link(w)
                w.hide_render = False
                w.location = (hub[0], hub[1], hub[2] + BUMP)
                w.rotation_euler = (0, 0, rz)
                shown.append(w)
                if caliper is not None:
                    c = caliper.copy()
                    sc.collection.objects.link(c)
                    c.hide_render = False
                    c.location = w.location
                    # the right-hand caliper is the mirror image of the left one
                    c.rotation_euler = (0, 0, STEER if i < 2 else 0)
                    if right:
                        c.scale = (1, -1, 1)
                    shown.append(c)
        if wing is not None and 'wing_hinge' in ex:
            w = wing.copy()
            sc.collection.objects.link(w)
            w.hide_render = False
            w.location = tuple(ex['wing_hinge'])
            w.rotation_euler = (0, -WING, 0)
            shown.append(w)
        made = []
        for view in VIEWS:
            if view == 'faro':
                h = list(ex['headlights'][0]) if 'headlights' in ex else [2.0, 0.7, 0.6]
                pos, tgt, focal = (h[0] + 1.25, abs(h[1]) + 0.75, h[2] + 0.42), (h[0] - 0.05, abs(h[1]) - 0.1, h[2]), 60
            elif view == 'piloto':
                h = list(ex['taillights'][0]) if 'taillights' in ex else [-2.2, 0.6, 0.8]
                pos, tgt, focal = (h[0] - 1.35, abs(h[1]) + 0.55, h[2] + 0.38), (h[0] + 0.05, abs(h[1]) - 0.2, h[2] - 0.08), 55
            elif view == 'rueda':
                h = list(ex['wheels'][0]) if 'wheels' in ex else [1.3, 0.8, 0.34]
                pos, tgt, focal = (h[0] + 0.55, h[1] + 1.55, h[2] + 0.22), (h[0] - 0.02, h[1], h[2] + 0.02), 55
            else:
                pos, tgt, focal = CAMS[view]
            cam.location = pos
            cam.data.lens = focal
            cam.data.clip_start = 0.25 if view.startswith('hood') else 0.05
            look_at(cam, tgt)
            if view == 'top':
                cam.rotation_euler = (0, 0, 0)                   # nose to the right
            tag = {'studio': '', 'zebra': 'cebra_', 'clay': 'clay_'}[MODE] + ('lod1_' if LOD else '')
            sc.render.filepath = os.path.join(OUTDIR, f'{cid}_{tag}{view}.png')
            bpy.ops.render.render(write_still=True)
            made.append(sc.render.filepath)
            print('rendered', sc.render.filepath)
        if SHEET and made:
            sheet(made, os.path.join(OUTDIR, f'{SHEET}_{cid}.png'))
        body.hide_render = True
        for w in shown:
            bpy.data.objects.remove(w, do_unlink=True)


def sheet(files, out):
    """Tile images into two columns."""
    import numpy as np
    ims = []
    for f in files:
        im = bpy.data.images.load(f)
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        ims.append(a)
        bpy.data.images.remove(im)
    h, w = ims[0].shape[:2]
    cols = 2 if len(ims) > 1 else 1
    rows = (len(ims) + cols - 1) // cols
    canvas = np.zeros((rows * h, cols * w, 4), dtype=np.float32)
    canvas[..., 3] = 1
    for i, a in enumerate(ims):
        r, c = divmod(i, cols)
        canvas[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = a
    im = bpy.data.images.new('sheet', cols * w, rows * h)
    im.pixels = canvas.ravel()
    im.filepath_raw = out
    im.file_format = 'PNG'
    im.save()
    print('sheet', out)


main()
