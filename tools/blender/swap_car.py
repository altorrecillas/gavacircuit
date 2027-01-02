#!/usr/bin/env python3
"""Puts a rebuilt car into a model that already has the four, without building the other three again (each takes a minute
or two in Blender, and this way they stay the same byte for byte).

    python3 tools/blender/swap_car.py <all.glb> <one.glb> <out.glb>

Every node of <one.glb> replaces the node of the same name in <all.glb>; nodes of that car that are no longer there are
dropped. Both files as Blender exports them, or a .min.glb undone with `node tools/modelos/comprime.mjs --abre`. Plain
Python.
"""
import json
import struct
import sys


def read(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def main(all_path, one_path, out_path):
    A, B = read(all_path), read(one_path)
    car = next(n['name'] for n in B[0]['nodes'] if n['name'].startswith('rc_')).split('_')[1]
    out = {'asset': A[0]['asset'], 'scene': 0, 'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': []}
    for k in ('extensionsUsed', 'extensionsRequired'):
        v = sorted(set(A[0].get(k, [])) | set(B[0].get(k, [])))
        if v:
            out[k] = v
    data = bytearray()
    mats = {}

    def material(J, i):
        m = J['materials'][i]
        if m['name'] not in mats:
            mats[m['name']] = len(out['materials'])
            out['materials'].append(m)
        return mats[m['name']]

    def accessor(J, D, i, seen):
        if i not in seen:
            a = dict(J['accessors'][i])
            v = dict(J['bufferViews'][a['bufferView']])
            size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[a['componentType']] * {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
            assert v.pop('byteStride', size) == size, 'interleaved buffers are not expected'
            while len(data) % 4:
                data.append(0)
            o = v.get('byteOffset', 0) + a.pop('byteOffset', 0)                 # (several accessors may share a view)
            v.update(buffer=0, byteOffset=len(data), byteLength=a['count'] * size)
            data.extend(D[o:o + v['byteLength']])
            a['bufferView'] = len(out['bufferViews'])
            out['bufferViews'].append(v)
            seen[i] = len(out['accessors'])
            out['accessors'].append(a)
        return seen[i]

    nodes = [(A, n) for n in A[0]['nodes'] if not n['name'].startswith('rc_%s_' % car)] + [(B, n) for n in B[0]['nodes']]
    seen = {id(A): {}, id(B): {}}
    for src, n in sorted(nodes, key=lambda q: q[1]['name']):
        J, D = src
        n = dict(n)
        assert 'children' not in n, 'nodes with children are not expected'
        if 'mesh' in n:
            m = dict(J['meshes'][n['mesh']])
            m['primitives'] = [dict(p, material=material(J, p['material']), indices=accessor(J, D, p['indices'], seen[id(src)]),
                                    attributes={k: accessor(J, D, i, seen[id(src)]) for k, i in p['attributes'].items()})
                               for p in m['primitives']]
            n['mesh'] = len(out['meshes'])
            out['meshes'].append(m)
        out['nodes'].append(n)
    out['scenes'] = [dict(A[0]['scenes'][0], nodes=list(range(len(out['nodes']))))]
    while len(data) % 4:
        data.append(0)
    out['buffers'] = [{'byteLength': len(data)}]
    j = json.dumps(out, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(data)) + struct.pack('<I4s', len(j), b'JSON') + j
                + struct.pack('<I4s', len(data), b'BIN\0') + data)
    print('%s: %s swapped, %d nodes, %d bytes' % (out_path, car, len(out['nodes']), 28 + len(j) + len(data)))


if __name__ == '__main__':
    main(*sys.argv[1:4])
