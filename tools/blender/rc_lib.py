"""Toolbox for the player cars of Gavá Circuit (used by build_racecars.py).

  * Cage      the body as a box-topology SUBDIVISION CAGE of half a car: a top band (stations x rows from the centre
              line to the shoulder), a side (stations x rows from the sill to the shoulder), a front and a rear
              fascia. Wheel arches are holes in the side whose rim lies on the arch circle, with a concentric ring
              of cage points round them; lamp housings, intakes and grilles are pockets (inset + pushed in) of cage
              cells; glass and panels are cells with another tag. Creases mark the character lines.
  * skin()    mirror + Catmull-Clark (limit surface), tags -> materials, black frit rings round the glass, panel gaps
              as real grooves, normals copied from a finer subdivision of the same cage (the reflections of the
              limit surface on the game mesh).
  * Parts     small-part modelling on top of the skin: chamfered boxes, tubes, lofts, airfoils, meshes of bars...
  * uv_*      UV layouts the game asks for (metres for paint/carbon, wheel-wrapped for tyres, 0..1 for the plate).

Car frame: +X forward, +Y left, +Z up, origin on the ground at the centre of the wheelbase.
"""
import math, bisect
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

# name: (base colour, metallic, roughness)  -- written in the .glb; the game replaces most of them by name
MATS = {
    'paint': ((0.62, 0.04, 0.05), 0.6, 0.35), 'paint2': ((0.02, 0.022, 0.026), 0.6, 0.3),
    'carbon': ((0.02, 0.021, 0.024), 0.3, 0.4), 'trim': ((0.012, 0.012, 0.014), 0.1, 0.6),
    'grille': ((0.008, 0.008, 0.009), 0.3, 0.6), 'glass': ((0.02, 0.03, 0.035), 0.2, 0.04),
    'lightglass': ((0.85, 0.87, 0.9), 0.0, 0.03), 'chrome': ((0.75, 0.77, 0.80), 1.0, 0.1),
    'rim': ((0.30, 0.31, 0.33), 0.9, 0.3), 'tyre': ((0.011, 0.011, 0.012), 0.0, 0.88),
    'disc': ((0.20, 0.20, 0.21), 0.9, 0.4), 'caliper': ((0.55, 0.03, 0.02), 0.3, 0.4),
    'headlight': ((0.90, 0.92, 0.93), 0.0, 0.1), 'led': ((0.92, 0.95, 1.0), 0.0, 0.2),
    'taillight': ((0.25, 0.004, 0.004), 0.0, 0.25), 'brakelight': ((0.40, 0.006, 0.004), 0.0, 0.25),
    'reverselight': ((0.70, 0.71, 0.72), 0.0, 0.2), 'indicator': ((0.58, 0.14, 0.005), 0.0, 0.25),
    'exhaust': ((0.30, 0.30, 0.31), 1.0, 0.3), 'interior': ((0.02, 0.02, 0.022), 0.0, 0.8),
    'plate': ((0.86, 0.86, 0.84), 0.0, 0.5),
    'frit': ((0.006, 0.006, 0.007), 0.0, 0.06),          # glossy black: glass border, canopy
    # ---- cockpit (rc_interior.py); the game draws the faces of the dials and the displays (UV 0..1)
    'leather': ((0.075, 0.073, 0.071), 0.0, 0.55), 'leather2': ((0.30, 0.16, 0.08), 0.0, 0.6),
    'plastic': ((0.085, 0.085, 0.09), 0.0, 0.62), 'soft': ((0.07, 0.07, 0.074), 0.0, 0.85),
    'lining': ((0.50, 0.50, 0.48), 0.0, 0.95), 'lining2': ((0.16, 0.16, 0.165), 0.0, 0.95), 'carpet': ((0.05, 0.05, 0.053), 0.0, 1.0),
    'alu': ((0.72, 0.73, 0.74), 1.0, 0.32), 'rubber': ((0.01, 0.01, 0.01), 0.0, 0.9),
    'red': ((0.50, 0.035, 0.03), 0.0, 0.7), 'needle': ((0.9, 0.22, 0.04), 0.0, 0.4), 'lit': ((0.9, 0.55, 0.15), 0.0, 0.4),
    'mirror': ((0.55, 0.57, 0.6), 1.0, 0.02),
    'dial_speed': ((0.02, 0.02, 0.02), 0.0, 0.35), 'dial_rpm': ((0.02, 0.02, 0.02), 0.0, 0.35),
    'dial_aux': ((0.02, 0.02, 0.02), 0.0, 0.35), 'display': ((0.01, 0.012, 0.016), 0.0, 0.15),
    'display2': ((0.01, 0.012, 0.016), 0.0, 0.15),
}
SLOT_NAMES = list(MATS)
MI = {n: i for i, n in enumerate(SLOT_NAMES)}
TRANSPARENT = {'glass': 0.45, 'lightglass': 0.25}


# ======================================================================================================
# small helpers
# ======================================================================================================
def V(*a):
    return Vector(a)


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


class Curve:
    """Monotone cubic (PCHIP) through knots [(x, v), ...]: no overshoot, constant outside. A number is a constant."""

    def __init__(self, pts):
        if isinstance(pts, (int, float)):
            pts = [(0.0, float(pts))]
        pts = sorted(pts)
        self.x = [p[0] for p in pts]
        self.y = [p[1] for p in pts]
        n = len(pts)
        self.m = [0.0] * n
        if n > 1:
            h = [self.x[i + 1] - self.x[i] for i in range(n - 1)]
            assert min(h) > 1e-9, 'curve knots must have different x: %s' % (pts,)
            d = [(self.y[i + 1] - self.y[i]) / h[i] for i in range(n - 1)]
            self.m[0], self.m[-1] = d[0], d[-1]
            for i in range(1, n - 1):
                if d[i - 1] * d[i] > 0:
                    w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                    self.m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

    def __call__(self, x):
        X, Y, M = self.x, self.y, self.m
        if x <= X[0]:
            return Y[0]
        if x >= X[-1]:
            return Y[-1]
        i = bisect.bisect_right(X, x) - 1
        h = X[i + 1] - X[i]
        t = (x - X[i]) / h
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * M[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * M[i + 1]


def mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        col, metal, rough = MATS[name]
        alpha = TRANSPARENT.get(name, 1.0)
        m.diffuse_color = (*col, alpha)
        m.metallic, m.roughness = metal, rough
        m.use_backface_culling = name != 'grille'
        try:
            m.use_nodes = True
        except Exception:
            pass
        bsdf = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
        if bsdf:
            bsdf.inputs['Base Color'].default_value = (*col, 1.0)
            bsdf.inputs['Metallic'].default_value = metal
            bsdf.inputs['Roughness'].default_value = rough
            if alpha < 1:
                bsdf.inputs['Alpha'].default_value = alpha
                for attr, val in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED')):
                    try:
                        setattr(m, attr, val)
                    except Exception:
                        pass
    return m


def new_object(name, bm, free=True):
    """bmesh -> object with every material slot (faces carry material_index into SLOT_NAMES)."""
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    if free:
        bm.free()
    for n in SLOT_NAMES:
        me.materials.append(mat(n))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def apply_mods(ob):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    ob.select_set(False)


def shade(ob, sharp_deg=None):
    me = ob.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if sharp_deg is not None:
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    me.update()


def tris_of(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def patch_extras(path, extras):
    """Write the nested-list extras into the .glb (Blender custom properties cannot hold lists of lists)."""
    import json, struct
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, _ = struct.unpack_from('<III', data, 0)
    n0, t0 = struct.unpack_from('<II', data, 12)
    js = json.loads(data[20:20 + n0].decode('utf8'))
    rest = data[20 + n0:]
    for node in js['nodes']:
        if node.get('name') in extras:
            node['extras'] = extras[node['name']]
    out = json.dumps(js, separators=(',', ':')).encode('utf8')
    out += b' ' * (-len(out) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', magic, ver, 12 + 8 + len(out) + len(rest)))
        f.write(struct.pack('<II', len(out), t0))
        f.write(out)
        f.write(rest)


def join(obs, name):
    obs = [o for o in obs if o is not None]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = obs[0]
    ob.select_set(False)
    ob.name = name
    ob.data.name = name
    return ob


# ======================================================================================================
# the body cage
# ======================================================================================================
class Cage:
    """Half a body (y >= 0) as a quad cage in box topology.

    T[i][v]  top band:   station i = 0 (front) .. n (rear), row v = 0 (centre line) .. k (shoulder edge)
    S[i][b]  side:       station i, row b = 0 (sill) .. m (shoulder edge; S[i][m] is T[i][k])
    F[b][v]  front fascia: b = 0 (chin) .. m (F[m][v] is T[0][v]), v = 0 .. k (F[b][k] is S[0][b])
    R[b][v]  rear fascia, likewise with T[n] and S[n]
    holes    set of side cells (i, b) left out (wheel arches)
    Cells are named (grid, a, b): ('T', i, v) is the quad between stations i, i+1 and rows v, v+1, and so on.
    """

    def __init__(self, T, S, F, R, holes=()):
        self.n, self.k, self.m = len(T) - 1, len(T[0]) - 1, len(S[0]) - 1
        n, k, m = self.n, self.k, self.m
        self.bm = bm = bmesh.new()
        self.cr = bm.edges.layers.float.new('crease_edge')
        self.vcr = bm.verts.layers.float.new('crease_vert')
        self.tl = bm.faces.layers.int.new('tag')
        self.tags = [dict(mat='paint', panel='body', kind='skin')]
        self.verts, self.cell = {}, {}
        self.lenses = []
        src = {'T': T, 'S': S, 'F': F, 'R': R}

        def vert(g, a, b):
            key = self.key(g, a, b)
            v = self.verts.get(key)
            if v is None:
                v = self.verts[key] = bm.verts.new(Vector(src[key[0]][key[1]][key[2]]))
            return v

        for i in range(n):
            for v in range(k):
                self.cell[('T', i, v)] = bm.faces.new((vert('T', i, v), vert('T', i, v + 1), vert('T', i + 1, v + 1), vert('T', i + 1, v)))
            for b in range(m):
                if (i, b) not in holes:
                    self.cell[('S', i, b)] = bm.faces.new((vert('S', i, b), vert('S', i + 1, b), vert('S', i + 1, b + 1), vert('S', i, b + 1)))
        for b in range(m):
            for v in range(k):
                self.cell[('F', b, v)] = bm.faces.new((vert('F', b, v), vert('F', b, v + 1), vert('F', b + 1, v + 1), vert('F', b + 1, v)))
                self.cell[('R', b, v)] = bm.faces.new((vert('R', b, v), vert('R', b + 1, v), vert('R', b + 1, v + 1), vert('R', b, v + 1)))
        bm.faces.ensure_lookup_table()
        bm.normal_update()

    def key(self, g, a, b):
        n, k, m = self.n, self.k, self.m
        if g == 'S' and b == m:
            return ('T', a, k)
        if g == 'F':
            if a == m:
                return ('T', 0, b)
            if b == k:
                return ('S', 0, a)
        if g == 'R':
            if a == m:
                return ('T', n, b)
            if b == k:
                return ('S', n, a)
        return (g, a, b)

    def vt(self, g, a, b):
        return self.verts[self.key(g, a, b)]

    def cells(self, g, a0, a1, b0, b1):
        """Faces of the cells a0 <= a < a1, b0 <= b < b1 of grid g."""
        return [self.cell[(g, a, b)] for a in range(a0, a1) for b in range(b0, b1) if (g, a, b) in self.cell]

    # ---- tags -------------------------------------------------------------------------------------
    def tag(self, faces, **kw):
        cache = {}
        for f in faces:
            old = f[self.tl]
            if old not in cache:
                d = dict(self.tags[old])
                d.update(kw)
                if d in self.tags:
                    cache[old] = self.tags.index(d)
                else:
                    self.tags.append(d)
                    cache[old] = len(self.tags) - 1
            f[self.tl] = cache[old]

    def tag_of(self, f):
        return self.tags[f[self.tl]]

    # ---- creases ----------------------------------------------------------------------------------
    def edge(self, ka, kb):
        return self.bm.edges.get((self.vt(*ka), self.vt(*kb)))

    def crease_path(self, keys, w):
        """Crease along consecutive cage vertices (keys = [(grid, a, b), ...]); w is a number or one per edge."""
        for j in range(len(keys) - 1):
            e = self.edge(keys[j], keys[j + 1])
            if e is None:
                raise ValueError('no cage edge %s - %s' % (keys[j], keys[j + 1]))
            e[self.cr] = w[j] if isinstance(w, (list, tuple)) else w

    def crease_region(self, faces, w, corner=None):
        """Crease the outline of a set of faces (not the mesh boundary / centre line)."""
        fs = set(faces)
        rim = [e for f in fs for e in f.edges if sum(1 for g in e.link_faces if g in fs) == 1 and len(e.link_faces) == 2]
        for e in rim:
            e[self.cr] = w
        if corner is not None:
            self._corners(rim, corner)
        return rim

    def _corners(self, rim, w, min_deg=35):
        rs = set(rim)
        for v in {v for e in rim for v in e.verts}:
            es = [e for e in v.link_edges if e in rs]
            if len(es) == 2:
                d0 = (es[0].other_vert(v).co - v.co).normalized()
                d1 = (es[1].other_vert(v).co - v.co).normalized()
                if math.degrees(math.acos(max(-1, min(1, -d0.dot(d1))))) > min_deg:
                    v[self.vcr] = w

    # ---- pockets ----------------------------------------------------------------------------------
    def pocket(self, faces, depth, direction=None, inset=0.008, rim=1.0, floor=0.5, corner=None,
               wall=None, bottom=None, lens=None, taper=0.0):
        """Sink a group of cells: a rim, walls and a floor. `lens` = tag dict: keep a copy of the original cells
        as a cover flush with the body (returned through self.lenses). Returns the floor faces (same objects)."""
        bm = self.bm
        faces = list(faces)
        fs = set(faces)
        if lens is not None:
            self.lenses.append(([[v.co.copy() for v in f.verts] for f in faces], dict(lens)))
        nrm = Vector((0, 0, 0))
        for f in faces:
            nrm += f.normal * f.calc_area()
        nrm.normalize()
        d = Vector(direction).normalized() if direction is not None else -nrm
        rim_edges = [e for f in fs for e in f.edges if sum(1 for g in e.link_faces if g in fs) == 1 and len(e.link_faces) == 2]
        r = bmesh.ops.inset_region(bm, faces=faces, thickness=inset, depth=0.0, use_boundary=False, use_even_offset=True)
        walls = r['faces']
        for e in rim_edges:
            if e.is_valid:
                e[self.cr] = rim
        if corner is not None:
            self._corners([e for e in rim_edges if e.is_valid], corner)
        inner = {v for f in faces for v in f.verts}
        c = Vector((0, 0, 0))
        for v in inner:
            c += v.co
        c /= len(inner)
        for v in inner:
            off = d * depth
            if taper:
                off += (c - v.co) * taper
            if abs(v.co.y) < 1e-7:
                off.y = 0.0
            v.co += off
        for f in faces:
            for e in f.edges:
                if any(g in walls for g in e.link_faces):
                    e[self.cr] = floor
        self.tag(walls, kind='wall', **(wall or dict(mat='trim')))
        self.tag(faces, kind='floor', **(bottom or dict(mat='trim')))
        return faces

    # ---- flange: the open bottom edge and the arch lips turn inward ------------------------------------
    def flange(self, offset, crease):
        """Extrude the open boundary (not the centre line). offset(v) -> Vector, crease(e) -> weight of the
        original boundary edge."""
        bm = self.bm
        be = [e for e in bm.edges if len(e.link_faces) == 1 and not (abs(e.verts[0].co.y) < 1e-7 and abs(e.verts[1].co.y) < 1e-7)]
        old = {v for e in be for v in e.verts}
        offs = {v: offset(v) for v in old}
        for e in be:
            e[self.cr] = crease(e)
        r = bmesh.ops.extrude_edge_only(bm, edges=be)
        newv = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
        newf = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
        for v in newv:
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in old:
                    off = Vector(offs[o])
                    if abs(o.co.y) < 1e-7:
                        off.y = 0.0
                    v.co = o.co + off
                    break
        bm.normal_update()
        # the new faces must look the same way as their neighbour across the old edge
        for f in newf:
            for e in f.edges:
                if e in be:
                    g = [h for h in e.link_faces if h is not f][0]
                    lf = [l for l in f.loops if l.edge is e][0]
                    lg = [l for l in g.loops if l.edge is e][0]
                    if lf.vert is lg.vert:
                        f.normal_flip()
                    f[self.tl] = g[self.tl]
                    break
        self.tag(newf, kind='flange')
        return newf

    def where(self, v):
        for k_, w in self.verts.items():
            if w is v:
                return k_
        return None


# ======================================================================================================
# cage -> skin
# ======================================================================================================
def _subdivide(bm_src, name, levels, mirror=True):
    me = bpy.data.meshes.new(name)
    bm_src.to_mesh(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mirror:
        mm = ob.modifiers.new('mirror', 'MIRROR')
        mm.use_axis = (False, True, False)
        mm.use_mirror_merge = True
        mm.merge_threshold = 1e-5
        mm.use_clip = False
    if levels:
        sm = ob.modifiers.new('subd', 'SUBSURF')
        sm.subdivision_type = 'CATMULL_CLARK'
        sm.levels = sm.render_levels = levels
        sm.use_limit_surface = True
        sm.quality = 4
        sm.boundary_smooth = 'ALL'
        sm.use_creases = True
    apply_mods(ob)
    return ob


def skin(cage, name, levels=2, gaps=True, gap_w=0.0035, gap_d=0.003, frit=True, ref_levels=4, sharp_deg=32, lens_off=0.0):
    """The cage as a game mesh. Returns (object, bvh-ready reference object name)."""
    tags = cage.tags
    ob = _subdivide(cage.bm, name, levels)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    tl = bm.faces.layers.int.get('tag')
    bm.faces.ensure_lookup_table()
    T = [tags[f[tl]] for f in bm.faces]
    # glass: a black band round every pane
    if frit:
        glassy = {f for f, t in zip(bm.faces, T) if t.get('frit')}
        ring = set()
        for f in glassy:
            for v in f.verts:
                if any((g not in glassy) for g in v.link_faces):
                    ring.add(f)
                    break
        for f in ring:
            f.material_index = MI['trim']
        ringset = ring
    else:
        ringset = set()
    for f, t in zip(bm.faces, T):
        if f not in ringset:
            f.material_index = MI[t['mat']]
    # panel gaps: grooves along the borders between panels
    if gaps:
        pid = {f: t.get('panel') for f, t in zip(bm.faces, T)}
        kind = {f: t.get('kind') for f, t in zip(bm.faces, T)}
        ge = []
        for e in bm.edges:
            lf = e.link_faces
            if len(lf) == 2 and pid[lf[0]] != pid[lf[1]] and kind[lf[0]] == 'skin' and kind[lf[1]] == 'skin':
                ge.append(e)
        if ge:
            oldf = set(bm.faces)
            r = bmesh.ops.bevel(bm, geom=ge, offset=gap_w / 2, offset_type='OFFSET', segments=2, profile=0.5,
                                affect='EDGES', clamp_overlap=True, loop_slide=True)
            bm.normal_update()
            nf = set(r['faces'])
            for f in nf:
                f.material_index = MI['trim']
            for v in {v for f in nf for v in f.verts}:
                if all(g in nf for g in v.link_faces):
                    v.co -= v.normal * gap_d
            sharp = bm.edges.layers.bool.get('sharp_edge') or bm.edges.layers.bool.new('sharp_edge')
            for f in nf:
                for e in f.edges:
                    if any(g not in nf for g in e.link_faces):
                        e[sharp] = True
                        e.smooth = False
    bm.to_mesh(me)
    bm.free()
    for n in SLOT_NAMES:
        me.materials.append(mat(n))
    shade_keep(ob, sharp_deg)
    return ob


def shade_keep(ob, sharp_deg):
    """Smooth shading; edges sharper than the angle are split, edges already marked sharp stay sharp."""
    me = ob.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    keep = None
    at = me.attributes.get('sharp_edge')
    if at is not None:
        keep = [d.value for d in at.data]
    me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    if keep is not None:
        at = me.attributes.get('sharp_edge')
        if at is None:
            at = me.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE')
        for d, k_ in zip(at.data, keep):
            if k_:
                d.value = True
    me.update()


def lens_object(cage, name, levels=2, offset=0.0):
    """Covers of the pockets that asked for one: the original cells, subdivided on their own."""
    if not cage.lenses:
        return None
    bm = bmesh.new()
    cr = bm.edges.layers.float.new('crease_edge')
    for quads, tag in cage.lenses:
        vs = {}
        for q in quads:
            f = []
            for co in q:
                key = (round(co.x, 6), round(co.y, 6), round(co.z, 6))
                if key not in vs:
                    vs[key] = bm.verts.new(co)
                f.append(vs[key])
            face = bm.faces.new(f)
            face.material_index = MI[tag.get('mat', 'lightglass')]
    ob = _subdivide(bm, name, levels)
    bm.free()
    for n in SLOT_NAMES:
        ob.data.materials.append(mat(n))
    shade(ob, 40)
    return ob


class Skin:
    """A mesh as a reference surface: ray casts and nearest points return its smooth normal."""

    def __init__(self, ob):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        me = bpy.data.meshes.new('skinref')
        bm.to_mesh(me)
        bm.free()
        self.co = [v.co.copy() for v in me.vertices]
        self.tris = [tuple(p.vertices) for p in me.polygons]
        cn = me.corner_normals
        self.tn = [[cn[li].vector.copy() for li in p.loop_indices] for p in me.polygons]
        self.bvh = BVHTree.FromPolygons(self.co, self.tris)
        bpy.data.meshes.remove(me)

    def normal_at(self, p, idx):
        tri = [self.co[i] for i in self.tris[idx]]
        w = poly_3d_calc(tri, p)
        n = self.tn[idx][0] * w[0] + self.tn[idx][1] * w[1] + self.tn[idx][2] * w[2]
        return n.normalized()

    def cast(self, o, d, dist=12.0):
        loc, nrm, idx, _ = self.bvh.ray_cast(Vector(o), Vector(d).normalized(), dist)
        if loc is None:
            return None
        return loc, self.normal_at(loc, idx)

    def near(self, p):
        loc, nrm, idx, dist = self.bvh.find_nearest(Vector(p))
        return loc, self.normal_at(loc, idx)

    def z_at(self, x, y, z0=3.0):
        r = self.cast((x, y, z0), (0, 0, -1))
        return r[0].z if r else None


def limit_normals(ob, cage, levels):
    """Custom normals for a skin: those of a finer subdivision of the same cage (close to the limit surface),
    picked per corner at the same place with the best matching face normal, so hard creases stay hard."""
    ref = _subdivide(cage.bm, 'ref', levels)
    shade(ref, 32)
    rm = ref.data
    from mathutils.kdtree import KDTree
    kd = KDTree(len(rm.vertices))
    for v in rm.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    cn = rm.corner_normals
    per_vert = {}
    for l in rm.loops:
        per_vert.setdefault(l.vertex_index, []).append(cn[l.index].vector.copy())
    for k_, lst in per_vert.items():           # unique normals per vertex
        u = []
        for nn in lst:
            if not any((nn - o).length < 1e-4 for o in u):
                u.append(nn)
        per_vert[k_] = u
    me = ob.data
    auto = [c.vector.copy() for c in me.corner_normals]
    out = [None] * len(me.loops)
    fn = [p.normal.copy() for p in me.polygons]
    hit = 0
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            _, idx, dist = kd.find(co)
            if dist < 0.012:
                cands = per_vert[idx]
                best = max(cands, key=lambda nn: nn.dot(auto[li]))
                if best.dot(auto[li]) > (0.9 if dist < 2e-4 else 0.985):
                    out[li] = best
                    hit += 1
                    continue
            out[li] = auto[li]
    me.normals_split_custom_set(out)
    me.update()
    bpy.data.objects.remove(ref, do_unlink=True)
    bpy.data.meshes.remove(rm)
    return hit, len(me.loops)


# ======================================================================================================
# design -> cage arrays
# ======================================================================================================
def arch_points(S, A, hz):
    """Rim of a wheel-arch hole and the concentric ring of cage points round it, written into S.
    A: a0 (first of the 5 arch columns), xc, Ra, lip_y, zf/zr (height where the rim meets the bottom edge in front
    of / behind the wheel), yf/yr (y of the bottom edge there), d_f/d_r/d_top (ring distance), in_f/in_r/in_top
    (how far inboard of the lip plane the ring sits)."""
    a0, xc, Ra = A['a0'], A['xc'], A['Ra']
    B = [(a0, 0), (a0, 1), (a0, 2), (a0, 3), (a0 + 1, 3), (a0 + 2, 3), (a0 + 3, 3), (a0 + 4, 3), (a0 + 4, 2), (a0 + 4, 1), (a0 + 4, 0)]
    G = [(a0 - 1, b) for b in range(5)] + [(a0 + j, 4) for j in range(5)] + [(a0 + 5, b) for b in (4, 3, 2, 1, 0)]
    blend = A.get('yblend', 0.16)

    def yat(th, z, lipy):
        front = math.cos(th) > 0
        zb, yb = (A['zf'], A['yf']) if front else (A['zr'], A['yr'])
        return yb + (lipy - yb) * smooth((z - zb) / blend)

    thF = math.asin((A['zf'] - hz) / Ra)
    thR = math.pi - math.asin((A['zr'] - hz) / Ra)
    for j, (i, b) in enumerate(B):
        th = thF + (thR - thF) * j / 10
        z = hz + Ra * math.sin(th)
        S[i][b] = Vector((xc + Ra * math.cos(th), yat(th, z, A['lip_y']), z))
    dF, dR, dT = A['d_f'], A['d_r'], A['d_top']
    iF, iR, iT = A.get('in_f', 0.012), A.get('in_r', 0.012), A.get('in_top', 0.006)
    thF = math.asin((A['zf'] - hz) / (Ra + dF))
    thR = math.pi - math.asin((A['zr'] - hz) / (Ra + dR))
    for j, (i, b) in enumerate(G):
        th = thF + (thR - thF) * j / 14
        c = math.cos(th)
        w = abs(c) ** 1.3
        d = dT + ((dF if c > 0 else dR) - dT) * w
        inn = iT + ((iF if c > 0 else iR) - iT) * w
        z = hz + (Ra + d) * math.sin(th)
        S[i][b] = Vector((xc + (Ra + d) * c, yat(th, z, A['lip_y'] - inn), z))
    return {(i, b) for i in range(a0, a0 + 4) for b in range(3)}, B


def design_arrays(D):
    """Design dict -> T, S, F, R, holes (see rc_marina.py for a commented example)."""
    k, m = D['k'], D['m']
    xe, xc = D['xe'], D['xc']
    n = len(xe) - 1
    KEY = D['key']
    assert 0 in KEY and n in KEY
    f_v = D.get('fv') or [v / k for v in range(k + 1)]
    bow = D.get('bow', 2.0)
    # top band: rows are curves through the key sections
    T = [[None] * (k + 1) for _ in range(n + 1)]
    ks = sorted(KEY)
    for v in range(k + 1):
        cy = Curve([(KEY[i][v][0], KEY[i][v][1]) for i in ks])
        cz = Curve([(KEY[i][v][0], KEY[i][v][2]) for i in ks])
        for i in range(n + 1):
            if i in KEY:
                T[i][v] = Vector(KEY[i][v])
            else:
                if i in D.get('xrow', {}):
                    x = D['xrow'][i][v]
                else:
                    c = xc[i] if xc[i] is not None else xe[i]
                    x = xe[i] + (c - xe[i]) * (1 - f_v[v] ** bow)
                T[i][v] = Vector((x, cy(x), cz(x)))
    # fascias
    def fascia(spec, top, sgn):
        G = [[None] * (k + 1) for _ in range(m + 1)]
        bw = spec.get('bw') or [1.0] * (k + 1)
        for b in range(m + 1):
            for v in range(k + 1):
                c = Vector(spec['chin'][v])
                tb = spec['t'][b] if not isinstance(spec['t'][0], (list, tuple)) else spec['t'][v][b]
                p = c + (top[v] - c) * tb
                p.x += sgn * spec['bulge'][b] * bw[v]
                if 'ybulge' in spec:
                    p.y += spec['ybulge'][b] * (v / k)
                G[b][v] = p
        return G
    F = fascia(D['front'], T[0], 1)
    R = fascia(D['rear'], T[n], -1)
    # side
    S = [[None] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        S[i][m] = T[i][k]
    for b in range(m):
        S[0][b] = F[b][k]
        S[n][b] = R[b][k]
    for i, sp in D['side'].items():
        zt = T[i][k].z
        for b in range(m):
            z = sp['z'][b] if 'z' in sp else sp['zb'] + sp['f'][b] * (zt - sp['zb'])
            x = sp['x'][b] if 'x' in sp else T[i][k].x
            S[i][b] = Vector((x, sp['y'][b], z))
    holes = set()
    for A in D['arches']:
        h, _ = arch_points(S, A, D['R'])
        holes |= h
    for key, d in D.get('tweak', {}).items():
        g, a, b = key
        arr = {'T': T, 'S': S, 'F': F, 'R': R}[g]
        arr[a][b] = arr[a][b] + Vector(d)
    for i in range(n + 1):
        for b in range(m + 1):
            if S[i][b] is None:
                if any((i, bb) in holes for bb in (b, b - 1)) or any((i - 1, bb) in holes for bb in (b, b - 1)):
                    S[i][b] = Vector((0, 0, 0))
                else:
                    raise ValueError('side station %d row %d undefined' % (i, b))
    return T, S, F, R, holes


def make_cage(D):
    T, S, F, R, holes = design_arrays(D)
    C = Cage(T, S, F, R, holes)
    C.D = D
    C.arr = dict(T=[[Vector(p) for p in r] for r in T], S=[[Vector(p) for p in r] for r in S],
                 F=[[Vector(p) for p in r] for r in F], R=[[Vector(p) for p in r] for r in R])
    return C


# ======================================================================================================
# small parts
# ======================================================================================================
class Parts:
    """A bag of small solids (one bmesh). Closed shells get outward normals by themselves; open ones take `want`."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def _finish(self, faces, mname, smooth, closed=True, want=None):
        mi = MI[mname] if isinstance(mname, str) else None
        for f in faces:
            if mi is not None:
                f.material_index = mi
            f.smooth = smooth
        if closed:
            bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        elif want is not None:
            w = Vector(want)
            for f in faces:
                f.normal_update()
                if f.normal.dot(w) < 0:
                    f.normal_flip()
        return faces

    def quad(self, pts, mname, want=None, smooth=False):
        f = self.bm.faces.new([self.bm.verts.new(Vector(p)) for p in pts])
        return self._finish([f], mname, smooth, closed=False, want=want)

    def loft(self, secs, mname, caps=(True, True), smooth=True, ring=True, closed=None, want=None):
        """Skin through sections (lists of points, same length). ring: sections are closed loops."""
        bm = self.bm
        vs = [[bm.verts.new(Vector(p)) for p in s] for s in secs]
        n = len(secs[0])
        faces = []
        for a, b in zip(vs, vs[1:]):
            for j in range(n if ring else n - 1):
                j2 = (j + 1) % n
                try:
                    faces.append(bm.faces.new((a[j], a[j2], b[j2], b[j])))
                except ValueError:
                    pass
        if ring:
            if caps[0]:
                faces.append(bm.faces.new(list(reversed(vs[0]))))
            if caps[1]:
                faces.append(bm.faces.new(vs[-1]))
        if closed is None:
            closed = ring and caps[0] and caps[1]
        return self._finish(faces, mname, smooth, closed=closed, want=want)

    def grid(self, rows, mname, want, smooth=True):
        """Open sheet through rows of points."""
        return self.loft(rows, mname, ring=False, smooth=smooth, closed=False, want=want)

    def box(self, c, size, mname, M=None, chamfer=0.0, smooth=False, taper=(1.0, 1.0)):
        """Box centred at c (size = full lengths); chamfer > 0 cuts the 12 edges; M = 3x3 rotation.
        taper = (y, z) scale of the +x end."""
        c = Vector(c)
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        M = M or Matrix.Identity(3)
        bm = self.bm
        if chamfer <= 0:
            vs = []
            for sx in (-1, 1):
                ty, tz = (taper if sx > 0 else (1.0, 1.0))
                for sy, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    vs.append(bm.verts.new(c + M @ Vector((sx * hx, sy * hy * ty, sz * hz * tz))))
            idx = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
            faces = [bm.faces.new([vs[i] for i in q]) for q in idx]
            return self._finish(faces, mname, smooth)
        ch = min(chamfer, hx * 0.49, hy * 0.49, hz * 0.49)
        # convex hull of the 24 corner points of a chamfered box
        pts = []
        for sx in (-1, 1):
            ty, tz = (taper if sx > 0 else (1.0, 1.0))
            for sy in (-1, 1):
                for sz in (-1, 1):
                    for k in range(3):
                        d = [hx, hy * ty, hz * tz]
                        d[k] -= 0  # the point lies on face k: the other two coords are pulled in
                        q = [sx * hx, sy * hy * ty, sz * hz * tz]
                        for j in range(3):
                            if j != k:
                                q[j] -= (sx, sy, sz)[j] * ch
                        pts.append(bm.verts.new(c + M @ Vector(q)))
        r = bmesh.ops.convex_hull(bm, input=pts, use_existing_faces=False)
        faces = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
        bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=list({v for f in faces for v in f.verts}), edges=list({e for f in faces for e in f.edges}))
        faces = [f for f in bm.faces if any(v in pts for v in f.verts)]
        return self._finish(faces, mname, smooth)

    def cyl(self, p0, p1, r0, r1=None, segs=16, mname='trim', caps=(True, True), smooth=True, inner=None):
        """Cylinder / cone from p0 to p1. inner = radius of a bore (tube with thick wall, open through)."""
        p0, p1 = Vector(p0), Vector(p1)
        r1 = r0 if r1 is None else r1
        ax = (p1 - p0).normalized()
        u = ax.orthogonal().normalized()
        w = ax.cross(u)
        def circ(p, r):
            return [p + (u * math.cos(TAU_ * k / segs) + w * math.sin(TAU_ * k / segs)) * r for k in range(segs)]
        if inner is None:
            return self.loft([circ(p0, r0), circ(p1, r1)], mname, caps=caps, smooth=smooth)
        # thick tube: outer wall, front annulus, inner wall, back annulus
        secs = [circ(p0, r0), circ(p1, r1), circ(p1, inner), circ(p0, inner), circ(p0, r0)]
        return self.loft(secs, mname, caps=(False, False), smooth=smooth, closed=True)

    def revolve(self, prof, origin, axis, segs, mname, smooth=True, want_out=True):
        """prof = [(radius, along-axis)], open profile; faces look away from the axis if want_out."""
        origin = Vector(origin)
        ax = Vector(axis).normalized()
        u = ax.orthogonal().normalized()
        w = ax.cross(u)
        bm = self.bm
        rings = []
        for r, a in prof:
            if r < 1e-7:
                v = bm.verts.new(origin + ax * a)
                rings.append([v] * segs)
            else:
                rings.append([bm.verts.new(origin + ax * a + (u * math.cos(TAU_ * k / segs) + w * math.sin(TAU_ * k / segs)) * r) for k in range(segs)])
        faces = []
        for a, b in zip(rings, rings[1:]):
            for k in range(segs):
                k2 = (k + 1) % segs
                q = []
                for v in (a[k], a[k2], b[k2], b[k]):
                    if v not in q:
                        q.append(v)
                if len(q) >= 3:
                    try:
                        faces.append(bm.faces.new(q))
                    except ValueError:
                        pass
        for f in faces:
            f.material_index = MI[mname]
            f.smooth = smooth
            f.normal_update()
            c = f.calc_center_median() - origin
            rad = c - ax * c.dot(ax)
            # decide by the radial direction, or by the axis for flat end faces
            d = f.normal.dot(rad) if abs(f.normal.dot(ax)) < 0.9 else None
            if d is not None and (d < 0) == want_out:
                f.normal_flip()
        return faces

    def prism(self, poly, axis_from, axis_to, mname, smooth=False, M=None):
        """Extrude a closed 3D polygon (list of points at axis_from) by the vector axis_to - axis_from."""
        d = Vector(axis_to) - Vector(axis_from)
        a = [Vector(p) for p in poly]
        b = [p + d for p in a]
        return self.loft([a, b], mname, smooth=smooth)

    def bars(self, origin, u, v, w, h, pitch, bar, mname='grille', clip=None, depth=0.0, angle=45):
        """Diamond mesh in the rectangle origin + s*u + t*v (s in 0..w, t in 0..h): two families of flat bars.
        clip(s, t) -> bool keeps a bar segment point (convex outlines)."""
        origin, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
        nrm = u.cross(v).normalized()
        faces = []
        ta = math.tan(math.radians(angle))
        for fam in (1, -1):
            off = nrm * (0.0015 * fam)
            n = int((w + h / ta) / pitch) + 2
            for i in range(-1, n):
                s0 = i * pitch
                # line: s = s0 + fam * t / ta (fam 1), or s = s0 - h/ta + ... keep both families covering the box
                pts = []
                for t in (0.0, h):
                    s = s0 - (t / ta if fam > 0 else (h - t) / ta)
                    pts.append((s, t))
                (sa, ta_), (sb, tb) = pts
                # clip to 0..w
                seg = _clip_seg(sa, ta_, sb, tb, 0.0, w)
                if seg is None:
                    continue
                (sa, ta_), (sb, tb) = seg
                if clip is not None:
                    seg = _clip_fn(sa, ta_, sb, tb, clip)
                    if seg is None:
                        continue
                    (sa, ta_), (sb, tb) = seg
                d = Vector((sb - sa, tb - ta_))
                if d.length < 1e-4:
                    continue
                d.normalize()
                px, py = -d.y * bar / 2, d.x * bar / 2
                q = [origin + u * (sa + px) + v * (ta_ + py) + off, origin + u * (sb + px) + v * (tb + py) + off,
                     origin + u * (sb - px) + v * (tb - py) + off, origin + u * (sa - px) + v * (ta_ - py) + off]
                faces += self.quad(q, mname, want=nrm)
        return faces

    def to_object(self, name, sharp_deg=35, weighted=False):
        ob = new_object(name, self.bm)
        me = ob.data
        if sharp_deg is not None:
            me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        if weighted:
            wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
            wn.keep_sharp = True
            wn.weight = 60
            apply_mods(ob)
        return ob


TAU_ = 2 * math.pi


def _clip_seg(sa, ta, sb, tb, lo, hi):
    """Clip the segment to lo <= s <= hi."""
    if abs(sb - sa) < 1e-12:
        return ((sa, ta), (sb, tb)) if lo <= sa <= hi else None
    t0, t1 = 0.0, 1.0
    for bound, sign in ((lo, 1), (hi, -1)):
        # sign * (s - bound) >= 0
        fa, fb = sign * (sa - bound), sign * (sb - bound)
        if fa < 0 and fb < 0:
            return None
        if fa < 0:
            t0 = max(t0, fa / (fa - fb))
        elif fb < 0:
            t1 = min(t1, fa / (fa - fb))
    if t0 >= t1:
        return None
    return ((sa + (sb - sa) * t0, ta + (tb - ta) * t0), (sa + (sb - sa) * t1, ta + (tb - ta) * t1))


def _clip_fn(sa, ta, sb, tb, fn, steps=24):
    """Longest run of the segment inside fn (sampled)."""
    best, cur = None, None
    pts = [(sa + (sb - sa) * i / steps, ta + (tb - ta) * i / steps) for i in range(steps + 1)]
    runs = []
    for p in pts:
        if fn(*p):
            cur = [p, p] if cur is None else [cur[0], p]
        else:
            if cur:
                runs.append(cur)
            cur = None
    if cur:
        runs.append(cur)
    if not runs:
        return None
    best = max(runs, key=lambda r: (r[1][0] - r[0][0]) ** 2 + (r[1][1] - r[0][1]) ** 2)
    return (best[0], best[1])


# ======================================================================================================
# UVs
# ======================================================================================================
def uv_metres(ob, mats=('paint', 'paint2', 'carbon', 'grille'), plate=None):
    """Box projection in metres (1 UV unit = 1 m) for the faces of the given materials: each face is projected along
    the axis its normal is closest to. plate = (x, y0, y1, z0, z1): faces of 'plate' get 0..1 over that rectangle."""
    me = ob.data
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    want = {MI[m] for m in mats}
    V_ = me.vertices
    for p in me.polygons:
        if p.material_index in want:
            n = p.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for li in p.loop_indices:
                co = V_[me.loops[li].vertex_index].co
                if ax == 0:
                    uv = (co.y if n.x > 0 else -co.y, co.z)
                elif ax == 1:
                    uv = (-co.x if n.y > 0 else co.x, co.z)
                else:
                    uv = (co.y, -co.x)
                uvl.data[li].uv = uv
        elif plate is not None and p.material_index == MI['plate']:
            x, y0, y1, z0, z1 = plate
            for li in p.loop_indices:
                co = V_[me.loops[li].vertex_index].co
                uvl.data[li].uv = ((y0 - co.y) / (y0 - y1), (co.z - z0) / (z1 - z0))


def freeze_normals(ob):
    """Write the current corner normals as custom normals (so a later join keeps them)."""
    me = ob.data
    me.normals_split_custom_set([c.vector.copy() for c in me.corner_normals])
    me.update()


def base_extras(SP, co):
    wb, (tf, tr), R = SP['wb'], SP['track'], SP['R']
    return dict(L=round(max(c.x for c in co) - min(c.x for c in co), 3), W=round(2 * max(abs(c.y) for c in co), 3),
                H=round(max(c.z for c in co), 3), wheelbase=wb, track_f=tf, track_r=tr, wheel_r=R, wheel_w=SP['tw'],
                wheels=[[round(sx * wb / 2, 4), round(sy * (tf if sx > 0 else tr) / 2, 4), R] for sx in (1, -1) for sy in (1, -1)])


# ======================================================================================================
# more part helpers
# ======================================================================================================
def _polyline(pts):
    pts = [Vector(p) for p in pts]
    d = [0.0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + (b - a).length)
    return pts, d


def _at(pts, d, s):
    """Point at arc length s of a polyline."""
    s = min(max(s, 0.0), d[-1])
    i = min(bisect.bisect_right(d, s) - 1, len(pts) - 2)
    t = (s - d[i]) / max(d[i + 1] - d[i], 1e-12)
    return pts[i] + (pts[i + 1] - pts[i]) * t


def rail(P, path, up, w, h, mname, smooth=False, caps=(True, True), off=(0.0, 0.0), scale=None):
    """Rectangular bar along a path. up = vector (or one per point); the section is w wide (along tangent x up)
    and h high (along up), shifted by off = (side, up). scale = per-point (w, h) factors."""
    path = [Vector(p) for p in path]
    n = len(path)
    secs = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        u = Vector(up[i] if isinstance(up, list) else up)
        side = t.cross(u).normalized()
        u2 = side.cross(t).normalized()
        sw, sh = scale[i] if scale else (1.0, 1.0)
        c = p + side * off[0] + u2 * off[1]
        a, b = side * (w * sw / 2), u2 * (h * sh / 2)
        secs.append([c + a + b, c - a + b, c - a - b, c + a - b])
    return P.loft(secs, mname, caps=caps, smooth=smooth)


def airfoil(chord, thick, camber=0.0, n=9, flip=False):
    """Closed section [(x, z)]: x from 0 (leading edge) to chord; camber > 0 bows it upward (flip for a wing that
    pushes down)."""
    up, lo = [], []
    for i in range(n + 1):
        t = i / n
        x = (1 - math.cos(math.pi * t)) / 2
        yt = 5 * thick * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4)
        yc = camber * 4 * x * (1 - x)
        up.append((x * chord, (yc + yt) * chord))
        lo.append((x * chord, (yc - yt) * chord))
    pts = up + lo[-2:0:-1]
    if flip:
        pts = [(x, -z) for x, z in reversed(pts)]
    return pts


def mesh_patch(P, bot, top, pitch=0.03, bar=0.0045, mname='grille', want=(1, 0, 0), step=None, offset=(0, 0, 0)):
    """Diamond mesh of flat bars on the ruled surface between two polylines (bottom and top edge)."""
    bp, bd = _polyline(bot)
    tp, td = _polyline(top)
    off = Vector(offset)
    W = (bd[-1] + td[-1]) / 2
    H = sum((_at(tp, td, td[-1] * k / 4) - _at(bp, bd, bd[-1] * k / 4)).length for k in range(5)) / 5
    step = step or max(H / 3, 0.05)

    def pt(a, b):
        u = a / W
        return _at(bp, bd, bd[-1] * u) * (1 - b / H) + _at(tp, td, td[-1] * u) * (b / H) + off

    faces = []
    nb = int((W + H) / pitch) + 1
    wv = Vector(want)
    for fam in (1, -1):
        for i in range(nb + 1):
            a0 = i * pitch - (H if fam > 0 else 0)
            # line a = a0 + fam * b, b in 0..H, clipped to 0 <= a <= W
            b_lo, b_hi = 0.0, H
            if fam > 0:
                b_lo, b_hi = max(b_lo, -a0), min(b_hi, W - a0)
            else:
                b_lo, b_hi = max(b_lo, a0 - W), min(b_hi, a0)
            if b_hi - b_lo < 0.004:
                continue
            ns = max(1, int(round((b_hi - b_lo) / step)))
            hw = bar / 2 * 0.7071
            prev = None
            for j in range(ns + 1):
                b = b_lo + (b_hi - b_lo) * j / ns
                a = a0 + fam * b
                # the bar is hw wide either side, perpendicular to its direction (fam, 1)/sqrt2 in (a, b)
                p0 = pt(min(max(a - hw, 0), W), min(max(b + fam * hw, 0), H))
                p1 = pt(min(max(a + hw, 0), W), min(max(b - fam * hw, 0), H))
                if prev is not None:
                    faces += P.quad([prev[0], prev[1], p1, p0], mname, want=wv)
                prev = (p0, p1)
    return faces


def slats(P, bot, top, n, depth, thick, mname='trim', normal=(1, 0, 0), tilt=0.0):
    """n horizontal slats between two polylines (rows of a louvre), each a thin bar."""
    bp, bd = _polyline(bot)
    tp, td = _polyline(top)
    nv = Vector(normal).normalized()
    out = []
    for k in range(n):
        f = (k + 0.5) / n
        path = [(_at(bp, bd, bd[-1] * u) * (1 - f) + _at(tp, td, td[-1] * u) * f) for u in [j / 6 for j in range(7)]]
        out += rail(P, path, nv, thick, depth, mname)
    return out


def arch_liner(P, xc, zc, r, y_out, y_in, a0=-40, a1=220, segs=18, lip_r=None, mname='trim'):
    """Inside of a wheel housing, seen from the wheel: a ring from the arch lip out to the tub radius, the tub
    and its inboard wall."""
    def pt(a, rad, y):
        return Vector((xc + math.cos(a) * rad, y, zc + math.sin(a) * rad))
    angs = [math.radians(a0 + (a1 - a0) * k / segs) for k in range(segs + 1)]
    rows = []
    if lip_r is not None:
        rows.append([pt(a, lip_r, y_out) for a in angs])
        rows.append([pt(a, r, y_out - 0.02) for a in angs])
    else:
        rows.append([pt(a, r, y_out) for a in angs])
    rows.append([pt(a, r, y_in) for a in angs])
    f = P.grid(rows, mname, want=(0, 0, -1), smooth=True)
    # orientation: faces must look at the axle
    for q in f:
        q.normal_update()
        c = q.calc_center_median()
        d = Vector((xc - c.x, 0, zc - c.z))
        if q.normal.dot(d) < 0:
            q.normal_flip()
    # inboard wall (fan)
    wall = [pt(a, r, y_in) for a in angs]
    for k in range(segs):
        P.quad([Vector((xc, y_in, zc)), wall[k], wall[k + 1]], mname, want=(0, 1, 0))
    # front and rear closing walls below the axle line are left open (the floor hides them)


class Kit:
    """Parts of a body: P (left-hand parts, mirrored to the right at the end) and Pc (centre parts)."""

    def __init__(self, cage, skin_ob=None):
        self.P = Parts()
        self.Pc = Parts()
        self.cage = cage
        self.skin = Skin(skin_ob) if skin_ob is not None else None
        self.ex = {}

    def surf(self, x, y, z0=2.5):
        """Point of the skin under (x, y) and its normal."""
        r = self.skin.cast((x, y, z0), (0, 0, -1))
        return r

    def finish(self, name, sharp_deg=35):
        obs = []
        if len(self.P.bm.faces):
            ob = self.P.to_object(name + '_l', None)
            mm = ob.modifiers.new('mirror', 'MIRROR')
            mm.use_axis = (False, True, False)
            mm.use_mirror_merge = False
            apply_mods(ob)
            obs.append(ob)
        else:
            self.P.bm.free()
        if len(self.Pc.bm.faces):
            obs.append(self.Pc.to_object(name + '_c', None))
        else:
            self.Pc.bm.free()
        if not obs:
            return None
        ob = join(obs, name)
        ob.data.set_sharp_from_angle(angle=math.radians(sharp_deg))
        ob.data.update()
        freeze_normals(ob)
        return ob
