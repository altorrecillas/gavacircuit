"""Sanity of an exported .glb: NaN / zero normals / ranges per mesh.   python3 check_glb.py file.glb"""
import sys, json, struct
import numpy as np
path = sys.argv[1]
data = open(path, 'rb').read()
n0 = struct.unpack_from('<I', data, 12)[0]
js = json.loads(data[20:20 + n0])
bin0 = 20 + n0 + 8
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def acc(i):
    a = js['accessors'][i]
    bv = js['bufferViews'][a['bufferView']]
    off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count'] * NC[a['type']]
    return np.frombuffer(data, CT[a['componentType']], n, off).reshape(a['count'], NC[a['type']])


bad = 0
for node in js['nodes']:
    if 'mesh' not in node:
        continue
    m = js['meshes'][node['mesh']]
    tris = verts = 0
    notes = []
    for p in m['primitives']:
        at = p['attributes']
        P = acc(at['POSITION']); N = acc(at['NORMAL']) if 'NORMAL' in at else None
        I = acc(p['indices'])
        verts += len(P); tris += len(I) // 3
        mat = js['materials'][p['material']]['name']
        if not np.isfinite(P).all():
            notes.append('%s: posiciones no finitas' % mat)
        if N is not None:
            ln = np.linalg.norm(N, axis=1)
            if not np.isfinite(N).all() or (ln < 0.5).any():
                notes.append('%s: %d normales malas' % (mat, int((~np.isfinite(ln) | (ln < 0.5)).sum())))
        if 'TEXCOORD_0' in at and not np.isfinite(acc(at['TEXCOORD_0'])).all():
            notes.append('%s: UV no finitas' % mat)
        a, b, c = P[I[0::3, 0]], P[I[1::3, 0]], P[I[2::3, 0]]
        ar = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        if (ar < 1e-12).sum() > 0:
            notes.append('%s: %d triángulos sin área' % (mat, int((ar < 1e-12).sum())))
    bad += len([n for n in notes if 'sin área' not in n])
    print('%-26s %6d tri %6d vert  %s' % (node['name'], tris, verts, '; '.join(notes)))
print('ok' if not bad else '%d problemas' % bad)
