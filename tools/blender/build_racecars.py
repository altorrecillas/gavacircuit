"""Player cars of Gavá Circuit: four invented, unbranded cars built procedurally in Blender (subdivision cages).

  blender -b --factory-startup -P tools/blender/build_racecars.py -- [--only marina,rambla] [--lods 0,1] [--out file.glb]

The game loads it compressed:  node tools/modelos/comprime.mjs file.glb assets/models/racecars.min.glb

(work in progress header: see the final docstring at the end of the job)
"""
import sys, os, time, json, importlib
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


IDS = ['urbano', 'rambla', 'garraf', 'marina']
ONLY = (arg('--only') or ','.join(IDS)).split(',')
LODS = [int(v) for v in arg('--lods', '0,1').split(',')]
OUT = arg('--out', os.path.join(HERE, 'cache', 'wip.glb'))


def main():
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import rc_lib as L
    extras = {}
    for cid in ONLY:
        mod = importlib.import_module('rc_' + cid)
        for lod in LODS:
            r = mod.build(lod)
            for k, o in r.items():
                if hasattr(o, 'data') and hasattr(o.data, 'polygons'):
                    print('%s: %d tris' % (o.name, L.tris_of(o)))
            if 'extras' in r:
                extras[r['body'].name] = r['extras']
                for k, v in r['extras'].items():
                    if not isinstance(v, (list, dict)):
                        r['body'][k] = v
                print('   extras:', json.dumps(r['extras']))
            print('  (%.1f s)' % (time.time() - t0))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.name.startswith('rc_'):
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_normals=True, export_texcoords=True, export_materials='EXPORT', export_extras=True,
                              export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                              export_morph=False, export_draco_mesh_compression_enable=False)
    L.patch_extras(OUT, extras)
    print('written %s (%.2f MB) in %.1f s' % (OUT, os.path.getsize(OUT) / 1e6, time.time() - t0))


main()
