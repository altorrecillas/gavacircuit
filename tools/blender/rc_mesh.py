"""Triangle buffers -> Blender objects, with the exact normals of the analytic surface as custom normals."""
import numpy as np
import bpy
import rc_lib as L


class Buf:
    """Triangles with one position and one normal per vertex (half a car, or whole parts)."""

    def __init__(self):
        self.v, self.n, self.t, self.m = [], [], [], []
        self.count = 0

    def add(self, verts, normals, tris, mat):
        """verts, normals [k, 3]; tris [j, 3] indices into verts; mat = a material name or one per triangle."""
        verts = np.asarray(verts, float).reshape(-1, 3)
        tris = np.asarray(tris, int).reshape(-1, 3)
        if len(tris) == 0:
            return
        self.v.append(verts)
        self.n.append(np.asarray(normals, float).reshape(-1, 3))
        self.t.append(tris + self.count)
        self.count += len(verts)
        mi = [L.MI[mat]] * len(tris) if isinstance(mat, str) else [L.MI[x] for x in mat]
        self.m.append(np.asarray(mi, int))

    def arrays(self):
        return np.concatenate(self.v), np.concatenate(self.n), np.concatenate(self.t), np.concatenate(self.m)

    def to_object(self, name, mirror=True, weld=1e-5):
        v, n, t, m = self.arrays()
        # drop degenerate triangles (collapsed spans, the pole of the nose)
        a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        keep = area > 1e-9
        t, m = t[keep], m[keep]
        if mirror:
            v2, n2 = v * np.array([1.0, -1.0, 1.0]), n * np.array([1.0, -1.0, 1.0])
            t2 = t[:, ::-1] + len(v)
            v, n, t, m = np.concatenate([v, v2]), np.concatenate([n, n2]), np.concatenate([t, t2]), np.concatenate([m, m])
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', v.ravel())
        me.loops.add(len(t) * 3)
        me.loops.foreach_set('vertex_index', t.ravel())
        me.polygons.add(len(t))
        me.polygons.foreach_set('loop_start', np.arange(len(t)) * 3)
        me.polygons.foreach_set('loop_total', np.full(len(t), 3))
        me.polygons.foreach_set('material_index', m)
        me.polygons.foreach_set('use_smooth', np.ones(len(t), bool))
        for nm in L.SLOT_NAMES:
            me.materials.append(L.mat(nm))
        me.update(calc_edges=True)
        me.validate(clean_customdata=False)
        ln = np.linalg.norm(n, axis=1, keepdims=True)
        n = np.where(ln > 1e-9, n / np.maximum(ln, 1e-12), np.array([[0.0, 0.0, 1.0]]))
        me.normals_split_custom_set_from_vertices(n.tolist())
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def grid_tris(nx, nv):
    """Two triangles per cell of an nx x nv grid stored row-major (index = i * nv + j), counter-clockwise seen from
    the outside for a surface S(x decreasing with i, v increasing with j)."""
    i, j = np.meshgrid(np.arange(nx - 1), np.arange(nv - 1), indexing='ij')
    a = (i * nv + j).ravel()
    b, c, d = a + nv, a + nv + 1, a + 1
    return np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
