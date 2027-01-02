"""Cockpits of the player cars of Gavá Circuit (first-person view): one file apart from the cars, loaded only for the
car that is driven.

  blender -b --factory-startup -P tools/blender/build_interiors.py -- [--only urbano,rambla] [--lod 0] [--out file.glb]

The game loads it compressed:  node tools/modelos/comprime.mjs file.glb assets/models/racecars_int.min.glb --ordena

Per car (rc_<id>.interior(), built with rc_interior.py), in the frame of the body (origin on the ground, +X forward):
  rc_<id>_int                   everything that does not move: lining of roof and pillars (the body skin turned inside
                                out, so the windows are those of the body), doors, dashboard, seats, console
  rc_<id>_int_wheel             the steering wheel (turns about extras.wheel)
  rc_<id>_int_needle_<name>     the pointers of the instruments (turn about extras.needles.<name>)
and in the extras of rc_<id>_int: eye (where the driver's eyes are), wheel {pivot, axis, turns}, needles {name:
{pivot, axis, a0, a1, max, src}}, mirror {c, n, w, h}, style. Lengths in metres as [forward, left, up].
The faces of the materials dial_* and display* have UV 0..1: the game draws them. COLOR_0 = how much sky each corner
sees (the body is in the way): the game multiplies the ambient light by it.
"""
import sys, os, time, json, importlib
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda n, d=None: argv[argv.index(n) + 1] if n in argv else d
IDS = ['urbano', 'rambla', 'garraf', 'marina']
ONLY = (arg('--only') or ','.join(IDS)).split(',')
LOD = int(arg('--lod', '0'))
OUT = arg('--out', os.path.join(HERE, 'cache', 'wip_int.glb'))


def main():
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import rc_lib as L
    import rc_interior as I
    extras = {}
    for cid in ONLY:
        mod = importlib.import_module('rc_' + cid)
        if not hasattr(mod, 'interior'):
            print('%s: no interior()' % cid)
            continue
        body = I.body_of(cid, mod, 1)
        it = mod.interior(LOD)
        obs = [o for k, o in it.items() if hasattr(o, 'data')]
        t1 = time.time()
        I.bake_sky(obs, [body] + [it['int'], it['int_wheel']])
        for o in obs:
            print('%s: %d tris' % (o.name, L.tris_of(o)))
        extras[it['int'].name] = it['extras']
        print('   extras:', json.dumps(it['extras']))
        print('  sky %.1f s (%.1f s)' % (time.time() - t1, time.time() - t0))
        bpy.data.objects.remove(body, do_unlink=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.name.startswith('rc_'):
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_normals=True, export_texcoords=True, export_materials='EXPORT', export_extras=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                              export_morph=False, export_draco_mesh_compression_enable=False)
    L.patch_extras(OUT, extras)
    print('written %s (%.2f MB) in %.1f s' % (OUT, os.path.getsize(OUT) / 1e6, time.time() - t0))


main()
