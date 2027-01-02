#!/usr/bin/env python3
"""Checks assets/models/racecars.glb against what the game expects (Gavá Circuit).

Plain Python, no Blender needed:

    python3 tools/blender/check_racecars.py [path/to/racecars.glb]

It only understands the uncompressed model, as Blender exports it, not the racecars.min.glb the game loads. It reads the .glb directly and verifies
  - the 16 node names  rc_<id>_{body,wheel}_lod{0,1}  for urbano, rambla, garraf, marina (and nothing else:
    no cameras, lights, skins or animations),
  - the triangle budgets (body 30000 / 5000, wheel 3000 / 400),
  - that every primitive has POSITION + NORMAL only (no UVs, no vertex colours) and is not compressed,
  - that every material name is one of the slots the game knows,
  - the extras of each rc_<id>_body_lod0 (keys, list shapes, wheels consistent with wheelbase and tracks),
  - the wheel meshes: centred on the hub, axle along Blender Y (glTF Z), radius and width equal to the extras,
  - the file size (aim: under 3 MB).
Exit code 0 when everything passes, 1 otherwise.
"""
import json
import os
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
IDS = ('urbano', 'rambla', 'garraf', 'marina')
BUDGET = {'body_lod0': 30000, 'body_lod1': 5000, 'wheel_lod0': 3000, 'wheel_lod1': 400}
SLOTS = {'paint', 'paint2', 'glass', 'trim', 'carbon', 'chrome', 'tyre', 'rim', 'disc', 'caliper', 'headlight',
         'taillight', 'brakelight', 'reverselight', 'indicator', 'plate', 'plateblue', 'platetext', 'interior',
         'grille', 'exhaust'}
SCALARS = ('L', 'W', 'H', 'wheelbase', 'track_f', 'track_r', 'wheel_r', 'wheel_w')
LISTS = ('wheels', 'headlights', 'taillights', 'exhausts')
MAX_MB = 3.0


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2, 'not a glTF 2 binary'
    off, js, blob = 12, None, b''
    while off < length:
        n, kind = struct.unpack_from('<I4s', data, off)
        chunk = data[off + 8:off + 8 + n]
        if kind == b'JSON':
            js = json.loads(chunk.decode('utf-8'))
        elif kind == b'BIN\x00':
            blob = chunk
        off += 8 + n
    return js, blob, len(data)


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'assets', 'models', 'racecars.glb')
    g, blob, size = read_glb(path)
    bad = []

    def check(ok, msg):
        if not ok:
            bad.append(msg)

    acc = g['accessors']
    nodes = {n.get('name', '?'): n for n in g['nodes']}
    want = ['rc_%s_%s' % (i, k) for i in IDS for k in BUDGET]
    check(sorted(nodes) == sorted(want), 'node names differ: missing %s, extra %s'
          % (sorted(set(want) - set(nodes)), sorted(set(nodes) - set(want))))
    for key in ('cameras', 'skins', 'animations', 'images', 'textures'):
        check(not g.get(key), 'file has %s' % key)
    check('KHR_lights_punctual' not in json.dumps(g.get('extensions', {})), 'file has lights')
    check(not g.get('extensionsRequired'), 'required extensions: %s' % g.get('extensionsRequired'))
    used = set()
    print('%-24s %7s %7s  %s' % ('object', 'tris', 'verts', 'materials'))
    total = 0
    for name in want:
        n = nodes.get(name)
        if n is None or 'mesh' not in n:
            continue
        tris = verts = 0
        mats = []
        lo, hi = [1e9] * 3, [-1e9] * 3
        for p in g['meshes'][n['mesh']]['primitives']:
            check(set(p['attributes']) == {'POSITION', 'NORMAL'}, '%s: attributes %s' % (name, sorted(p['attributes'])))
            check('extensions' not in p, '%s: compressed primitive' % name)
            check(p.get('mode', 4) == 4, '%s: primitive is not a triangle list' % name)
            tris += acc[p['indices']]['count'] // 3
            a = acc[p['attributes']['POSITION']]
            verts += a['count']
            lo = [min(u, v) for u, v in zip(lo, a['min'])]
            hi = [max(u, v) for u, v in zip(hi, a['max'])]
            m = g['materials'][p['material']]['name'] if 'material' in p else '(none)'
            mats.append(m)
            used.add(m)
        total += tris
        kind = name.split('_', 2)[2]
        check(tris <= BUDGET[kind], '%s: %d tris > %d' % (name, tris, BUDGET[kind]))
        check(all(abs(v) < 1e-6 for v in n.get('translation', [0, 0, 0])), '%s: node is translated' % name)
        check('rotation' not in n and 'scale' not in n and 'matrix' not in n, '%s: node has a transform' % name)
        print('%-24s %7d %7d  %s' % (name, tris, verts, ' '.join(sorted(mats))))
        nodes[name]['_box'] = (lo, hi)
    check(used <= SLOTS, 'unknown material names: %s' % sorted(used - SLOTS))
    check(not any(m.get('doubleSided') for m in g['materials']), 'some materials are double-sided')
    print('total %d tris; materials used: %s' % (total, ' '.join(sorted(used))))
    print('slots never used: %s' % (' '.join(sorted(SLOTS - used)) or '-'))

    for i in IDS:
        n = nodes.get('rc_%s_body_lod0' % i)
        if n is None:
            continue
        e = n.get('extras', {})
        miss = [k for k in SCALARS + LISTS if k not in e]
        check(not miss, '%s: extras missing %s' % (i, miss))
        if miss:
            continue
        check(all(isinstance(e[k], (int, float)) for k in SCALARS), '%s: scalar extras are not numbers' % i)
        for k in LISTS:
            check(isinstance(e[k], list) and all(isinstance(p, list) and len(p) == 3 for p in e[k]),
                  '%s: extras.%s is not a list of [x, y, z]' % (i, k))
        w = e['wheels']
        check(len(w) == 4, '%s: %d wheels' % (i, len(w)))
        if len(w) == 4:
            fl, fr, rl, rr = w
            check(fl[1] > 0 > fr[1] and rl[1] > 0 > rr[1] and fl[0] > 0 > rl[0], '%s: wheels are not FL, FR, RL, RR' % i)
            check(abs((fl[0] - rl[0]) - e['wheelbase']) < 1e-3, '%s: wheelbase does not match the hubs' % i)
            check(abs(fl[0] + rl[0]) < 1e-3, '%s: origin is not at the centre of the wheelbase' % i)
            check(abs((fl[1] - fr[1]) - e['track_f']) < 1e-3 and abs((rl[1] - rr[1]) - e['track_r']) < 1e-3,
                  '%s: tracks do not match the hubs' % i)
            check(all(abs(p[2] - e['wheel_r']) < 1e-3 for p in w), '%s: hubs are not at wheel_r above the ground' % i)
        check(len(e['headlights']) >= 2 and len(e['taillights']) >= 2 and len(e['exhausts']) >= 1,
              '%s: headlights/taillights/exhausts are empty' % i)
        # body box, glTF frame (x forward, y up, z = -Blender y)
        lo, hi = n['_box']
        check(0.03 < lo[1] < 0.30, '%s: ground clearance of the body is %.3f' % (i, lo[1]))
        check(abs((hi[0] - lo[0]) - e['L']) < 0.01, '%s: L %.3f but the mesh is %.3f long' % (i, e['L'], hi[0] - lo[0]))
        check(abs(hi[1] - e['H']) < 0.01, '%s: H %.3f but the mesh is %.3f high' % (i, e['H'], hi[1]))
        check(abs(hi[2] + lo[2]) < 2e-3, '%s: body is not symmetric' % i)
        for lod in (0, 1):
            wn = nodes.get('rc_%s_wheel_lod%d' % (i, lod))
            if wn is None or '_box' not in wn:
                continue
            wl, wh = wn['_box']
            rad = max(wh[0], -wl[0], wh[1], -wl[1])
            check(abs(rad - e['wheel_r']) < 2e-3, '%s wheel lod%d: radius %.3f, extras %.3f' % (i, lod, rad, e['wheel_r']))
            check(abs((wh[2] - wl[2]) - e['wheel_w']) < 4e-3, '%s wheel lod%d: width %.3f, extras %.3f' % (i, lod, wh[2] - wl[2], e['wheel_w']))
            check(abs(wh[0] + wl[0]) < 2e-3 and abs(wh[1] + wl[1]) < 2e-3 and abs(wh[2] + wl[2]) < 6e-3,
                  '%s wheel lod%d: not centred on the hub' % (i, lod))
        print('%-7s L %.3f  W %.3f  H %.3f  wheelbase %.3f  tracks %.3f/%.3f  wheel r %.3f w %.3f  lights %d/%d  exhausts %d'
              % (i, e['L'], e['W'], e['H'], e['wheelbase'], e['track_f'], e['track_r'], e['wheel_r'], e['wheel_w'],
                 len(e['headlights']), len(e['taillights']), len(e['exhausts'])))

    mb = size / 1e6
    print('%s: %.2f MB (%d bytes), binary chunk %.2f MB' % (os.path.relpath(path, ROOT), mb, size, len(blob) / 1e6))
    check(mb < MAX_MB, 'file is %.2f MB, over %.1f MB' % (mb, MAX_MB))
    if bad:
        print('\nFAILED')
        for b in bad:
            print('  - ' + b)
        return 1
    print('\nOK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
