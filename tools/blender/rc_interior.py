"""Cockpits: the cabin as the driver sees it. Car coordinates (x forward, y left, z up, metres); the driver sits on
the left. Static trim goes into one Parts; the steering wheel and every needle are objects of their own, built around
their pivot, because the game turns them. Faces of dials and displays carry UV 0..1 (u to the viewer's right, v up)
and a material of their own ('dial_speed', 'display'...): the game draws them.

  inner_skin   the roof lining and the pillars: the real body skin above the belt, pushed in and turned inside out,
               with the reveals of every window (the glass openings are exactly those of the body)
  tub          floor, bulkheads and door cards under the belt
  dash         a dashboard lofted across the car from a profile that may change with y
  seat         bucket or road seat with bolsters, insert and head restraint
  wheel        steering wheel (round, flat-bottomed or yoke), two or three spokes, paddles, buttons
  dial/needle  instrument with bezel and recessed face / its pointer
  vent_round, vent_rect, display, toggles, mirror, visor, pedals, lever, column
"""
import math
import bpy
import numpy as np
from mathutils import Vector, Matrix
import rc_lib as L
import rc_parts as K
from rc_mesh import Buf

V = L.V
TAU = 2 * math.pi
# materials that get UVs in metres (grain, weave and brushing are drawn by the game)
UV_MATS = ('carbon', 'leather', 'leather2', 'soft', 'plastic', 'lining', 'lining2', 'carpet', 'alu', 'paint')


def mat3(x, y, z):
    """Rotation whose columns are the images of the local axes."""
    return Matrix((Vector(x), Vector(y), Vector(z))).transposed()


def frame(n, up=(0, 0, 1)):
    """(n, u, r) for something that faces a viewer: n towards the viewer, u up in its plane, r the viewer's right."""
    n = Vector(n).normalized()
    u = Vector(up)
    u = (u - n * u.dot(n)).normalized()
    return n, u, u.cross(n).normalized()


def axis_of(rake_deg, yaw_deg=0.0):
    """Unit vector that points back and up to the driver: rake above the horizontal, yaw towards the car's centre."""
    r, y = math.radians(rake_deg), math.radians(yaw_deg)
    return Vector((-math.cos(r) * math.cos(y), -math.cos(r) * math.sin(y), math.sin(r)))


# ---------------------------------------------------------------------------------------------- lining
def design_key(cid):
    """Changes when the outside of the car does: the source of the car up to its cockpit, and the modules that
    build bodies."""
    import os, hashlib
    here = os.path.dirname(os.path.abspath(__file__))
    h = hashlib.sha1()
    h.update(open(os.path.join(here, 'rc_%s.py' % cid)).read().split('\n# cockpit')[0].encode('utf8'))
    for f in ('rc_body.py', 'rc_trim.py', 'rc_mesh.py', 'rc_parts.py', 'rc_wheels.py'):
        h.update(open(os.path.join(here, f), 'rb').read())
    return h.hexdigest()[:12]


def body_of(cid, mod, lod=1, rebuild=False):
    """The body of the car without its wheels (to look through its windows, to shade the cockpit), from cache/
    while the design has not changed."""
    import os
    import bpy
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, 'cache', 'body_%s_%d_%s.blend' % (cid, lod, design_key(cid)))
    if os.path.exists(path) and not rebuild:
        with bpy.data.libraries.load(path) as (src, dst):
            dst.objects = list(src.objects)
        for o in dst.objects:
            bpy.context.scene.collection.objects.link(o)
        return dst.objects[0]
    r = mod.build(lod)
    for k in ('wheel', 'caliper', 'wing'):
        if k in r and hasattr(r[k], 'name'):
            bpy.data.objects.remove(r[k], do_unlink=True)
    r['body'].name = 'body_%s' % cid                       # not rc_*: it is not exported with the cockpit
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.data.libraries.write(path, {r['body']}, fake_user=True)
    return r['body']


def skin(cid, lod, make):
    """The trimmed body skin of a car as a Buf; kept in cache/ (meshing it takes over a minute) until the design of
    the car changes. make() -> Buf. The key is the source of the car up to its cockpit and of the surfacing modules."""
    import os
    here = os.path.dirname(os.path.abspath(__file__))
    names = list(L.SLOT_NAMES)
    path = os.path.join(here, 'cache', 'skin_%s_%d_%s.npz' % (cid, lod, design_key(cid)))
    buf = Buf()
    if os.path.exists(path):
        d = np.load(path, allow_pickle=False)
        old = [str(q) for q in d['names']]
        buf.v, buf.n, buf.t = [d['v']], [d['n']], [d['t']]
        buf.m = [np.array([L.MI[old[i]] for i in d['m']], int)]
        buf.count = len(d['v'])
        return buf
    b = make()
    v, n, t, m = b.arrays()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.savez_compressed(path, v=v, n=n, t=t, m=m, names=np.array(names))
    return b


def inner_skin(buf, B, x0, x1, t=0.022, line='belt', drop=0.0, lining='lining', pillar='lining2', dark=('frit', 'trim', 'chrome', 'grille'),
               skip=('glass', 'lightglass', 'headlight', 'led', 'taillight', 'brakelight', 'reverselight', 'indicator')):
    """Half of the lining (y >= 0) as a Buf: mirror it with to_object. buf = the trimmed body skin."""
    v, n, tri, m = buf.arrays()
    k = B.names.index(line)
    zb = np.asarray(B.fz[k](v[:, 0]), float) - drop
    okv = (v[:, 0] >= x0) & (v[:, 0] <= x1) & (v[:, 2] >= zb)
    a, b, c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    sel = okv[tri].all(1) & ~np.isin(m, [L.MI[q] for q in skip]) & (area > 1e-9)
    T, M = tri[sel], m[sel]
    darks = {L.MI[q] for q in dark}
    out = Buf()
    out.add(v - n * t, -n, T[:, ::-1], [(pillar if q in darks else lining) for q in M])
    # reveals: the thickness of the panel around every opening
    edges = {}
    for (i, j, q) in T:
        for e in ((i, j, q), (j, q, i), (q, i, j)):
            key = (min(e[0], e[1]), max(e[0], e[1]))
            edges[key] = None if key in edges else e
    P, N, Q = [], [], []
    for e in edges.values():
        if e is None:
            continue
        i, j, _ = e
        if abs(v[i, 1]) < 1e-4 and abs(v[j, 1]) < 1e-4:
            continue
        pa, pb = v[i], v[j]
        qa, qb = pa - n[i] * t, pb - n[j] * t
        nn = np.cross(qa - pa, pb - pa)
        ln = np.linalg.norm(nn)
        if ln < 1e-12:
            continue
        k0 = len(P)
        P += [pa, qa, qb, pb]
        N += [nn / ln] * 4
        Q += [(k0, k0 + 1, k0 + 2), (k0, k0 + 2, k0 + 3)]
    if Q:
        out.add(np.array(P), np.array(N), np.array(Q), 'trim')
    return out


# ---------------------------------------------------------------------------------------------- helpers
def tube(P, path, r, mname, closed=True, segs=10, up=None, squash=1.0, caps=True):
    """Round tube along a path. `up` = the normal of the plane of a planar path (keeps the section from twisting);
    squash < 1 flattens the section along `up`."""
    pts = [Vector(p) for p in path]
    n = len(pts)
    secs = []
    upv = Vector(up).normalized() if up is not None else None
    for i in range(n):
        a = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
        b = pts[(i + 1) % n] if (closed or i < n - 1) else pts[i]
        t = (b - a).normalized()
        w = upv if upv is not None else t.orthogonal().normalized()
        w = (w - t * w.dot(t)).normalized()
        s = t.cross(w).normalized()
        secs.append([pts[i] + (s * math.cos(TAU * k / segs) + w * (math.sin(TAU * k / segs) * squash)) * r for k in range(segs)])
    if closed:
        secs.append(secs[0])
    return P.loft(secs, mname, caps=(caps and not closed, caps and not closed), smooth=True, closed=True)


def uv_face(P, pts, uvs, mname):
    f = P.bm.faces.new([P.bm.verts.new(Vector(p)) for p in pts])
    f.material_index = L.MI[mname]
    f.smooth = False
    for lp, uv in zip(f.loops, uvs):
        lp[P.uv].uv = uv
    return f


def uv_disc(P, c, n, up, R, mname, segs=40):
    """Disc that faces n; the texture is upright for the viewer."""
    c = Vector(c)
    n, u, r = frame(n, up)
    pts, uvs = [], []
    for k in range(segs):
        a = TAU * k / segs
        pts.append(c + (r * math.cos(a) + u * math.sin(a)) * R)
        uvs.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
    f = uv_face(P, pts, uvs, mname)
    f.normal_update()
    if f.normal.dot(n) < 0:
        f.normal_flip()
    return f


def uv_quad(P, c, n, up, w, h, mname):
    c = Vector(c)
    n, u, r = frame(n, up)
    pts = [c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2]
    f = uv_face(P, pts, [(0, 0), (1, 0), (1, 1), (0, 1)], mname)
    f.normal_update()
    if f.normal.dot(n) < 0:
        f.normal_flip()
    return f


def slab(P, c, n, up, w, h, t, mname, chamfer=0.004):
    """Flat piece (w x h, thickness t) that faces n, its front face at c."""
    n, u, r = frame(n, up)
    return P.box(Vector(c) - n * t / 2, (t, w, h), mname, M=mat3(n, r, u), chamfer=chamfer)


def lathe(P, prof, origin, axis, segs, mname, smooth=True):
    """Surface of revolution about the axis. prof = [(radius, along the axis), ...] listed from the outside at the
    back, forwards and then in towards the axis (or down into a recess): the faces look to the right of that way,
    normal = (d along, -d radius). Unlike Parts.revolve this also gets flat and nearly flat rings right."""
    origin = Vector(origin)
    ax = Vector(axis).normalized()
    u = ax.orthogonal().normalized()
    w = ax.cross(u)
    bm = P.bm
    rings = []
    for r, a in prof:
        if r < 1e-7:
            rings.append([bm.verts.new(origin + ax * a)] * segs)
        else:
            rings.append([bm.verts.new(origin + ax * a + (u * math.cos(TAU * k / segs) + w * math.sin(TAU * k / segs)) * r) for k in range(segs)])
    faces = []
    for i in range(len(prof) - 1):
        nr, na = prof[i + 1][1] - prof[i][1], -(prof[i + 1][0] - prof[i][0])
        for k in range(segs):
            k2 = (k + 1) % segs
            q = []
            for vtx in (rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]):
                if vtx not in q:
                    q.append(vtx)
            if len(q) < 3:
                continue
            try:
                f = bm.faces.new(q)
            except ValueError:
                continue
            f.normal_update()
            am = TAU * (k + 0.5) / segs
            if f.normal.dot((u * math.cos(am) + w * math.sin(am)) * nr + ax * na) < 0:
                f.normal_flip()
            f.material_index = L.MI[mname]
            f.smooth = smooth
            faces.append(f)
    return faces


def pillow(P, c, size, mname, M=None, ex=0.4, n=14, squash=(1.0, 1.0)):
    """Rounded cushion: a superellipsoid of full lengths size (ex 1 = ellipsoid, towards 0 = box with soft edges).
    squash = (front, back) scale of the section at the +x and -x ends."""
    c = Vector(c)
    M = M or Matrix.Identity(3)
    a, b, h = size[0] / 2, size[1] / 2, size[2] / 2
    sp = lambda t: math.copysign(abs(t) ** ex, t)
    secs = []
    nv, nu = n, 2 * n
    for i in range(1, nv):
        v = -math.pi / 2 + math.pi * i / nv
        ring = []
        for j in range(nu):
            u = TAU * j / nu
            x = a * sp(math.cos(v)) * sp(math.cos(u))
            kq = squash[0] if x > 0 else squash[1]
            kq = 1 + (kq - 1) * abs(x) / a
            ring.append(c + M @ V(x, b * kq * sp(math.cos(v)) * sp(math.sin(u)), h * kq * sp(math.sin(v))))
        secs.append(ring)
    bm = P.bm
    rings = [[bm.verts.new(p) for p in ring] for ring in secs]
    lo, hi = bm.verts.new(c + M @ V(0, 0, -h)), bm.verts.new(c + M @ V(0, 0, h))
    mi = L.MI[mname]

    def face(vs):
        try:
            f = bm.faces.new(vs)
        except ValueError:
            return
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c) < 0:
            f.normal_flip()
        f.material_index = mi
        f.smooth = True

    for i in range(len(rings) - 1):
        for j in range(nu):
            j2 = (j + 1) % nu
            face([rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]])
    for j in range(nu):
        j2 = (j + 1) % nu
        face([lo, rings[0][j2], rings[0][j]])
        face([hi, rings[-1][j], rings[-1][j2]])


def puck(P, c, n, R, t, mname, segs=28, round_=0.3):
    """Short cylinder with a rounded front edge, its back face at c."""
    e = min(t, R) * round_
    return lathe(P, [(R, 0.0), (R, t - e), (R - e * 0.3, t - e * 0.3), (R - e, t), (0.0, t)], c, n, segs, mname)


# ---------------------------------------------------------------------------------------------- tub and doors
def tub(P, B, x_back, x_front, floor_z, line='belt', inset=0.05, drop=0.0, n=9, wall='plastic', floor='carpet'):
    """Floor, side walls up to the belt and the two bulkheads. Returns (xs, y(x), z(x)) of the top of the side wall."""
    k = B.names.index(line)
    xs = np.linspace(x_back, x_front, n)
    yb = np.asarray(B.fy[k](xs), float) - inset
    zb = np.asarray(B.fz[k](xs), float) - drop
    for sgn in (1, -1):
        P.grid([[V(x, sgn * y, z), V(x, sgn * y, floor_z)] for x, y, z in zip(xs, yb, zb)], wall, want=(0, -sgn, 0), smooth=True)
    P.grid([[V(x, y, floor_z), V(x, -y, floor_z)] for x, y in zip(xs, yb)], floor, want=(0, 0, 1), smooth=False)
    P.quad([V(xs[0], yb[0], zb[0]), V(xs[0], -yb[0], zb[0]), V(xs[0], -yb[0], floor_z), V(xs[0], yb[0], floor_z)], wall, want=(1, 0, 0))
    P.quad([V(xs[-1], yb[-1], zb[-1]), V(xs[-1], -yb[-1], zb[-1]), V(xs[-1], -yb[-1], floor_z), V(xs[-1], yb[-1], floor_z)], wall, want=(-1, 0, 0))
    return xs, yb, zb


def door_card(P, B, x0, x1, floor_z, sgn=1, line='belt', inset=0.05, top='soft', panel='plastic', insert='leather2',
              pull='chrome', arm_z=None, speaker=True, n=25, pocket=True, switches=True):
    """What dresses one door, as one sheet from the glass down to the sill: a padded roll under the glass, a hollow
    with the upholstered insert, the armrest that swells out of it, the lower panel with the map pocket. On it the
    grab pull, the release lever in its cup, the window switches and the speaker."""
    k = B.names.index(line)
    xs = np.linspace(x0, x1, n)
    yb = np.asarray(B.fy[k](xs), float) - inset
    zb = np.asarray(B.fz[k](xs), float)
    az = arm_z if arm_z is not None else floor_z + 0.38
    xm, hl = 0.5 * (x0 + x1), 0.5 * (x1 - x0)

    def prof(x, y, z):
        """(distance in from the wall, height, material) down the door at x."""
        e = min(1.0, (hl - abs(x - xm)) / 0.10)                  # everything dies into the wall at the two ends
        e = e * e * (3 - 2 * e)
        arm = 0.075 * e * (0.75 + 0.25 * (x - x0) / (2 * hl))    # the armrest stands out more towards the front
        return [(0.004, z + 0.004, top), (0.030 * e + 0.004, z - 0.004, top), (0.046 * e + 0.004, z - 0.028, top),
                (0.040 * e + 0.004, z - 0.056, top), (0.020 * e + 0.004, z - 0.074, top), (0.010 * e + 0.003, z - 0.088, insert),
                (0.007 * e + 0.003, 0.5 * (z - 0.088 + az + 0.03), insert), (0.012 * e + 0.003, az + 0.045, insert),
                (0.030 * e + 0.003, az + 0.026, top), (arm * 0.8 + 0.003, az + 0.012, top), (arm + 0.003, az - 0.006, top),
                (arm + 0.003, az - 0.030, top), (arm * 0.55 + 0.003, az - 0.052, panel), (0.018 * e + 0.003, az - 0.075, panel),
                (0.014 * e + 0.003, floor_z + 0.20, panel), (0.012 * e + 0.003, floor_z + 0.02, panel)]

    rows = [prof(x, y, z) for x, y, z in zip(xs, yb, zb)]
    j0 = 0
    while j0 < len(rows[0]) - 1:                                   # one smooth strip per run of the same material
        m = rows[0][j0 + 1][2]
        j1 = j0 + 1
        while j1 + 1 < len(rows[0]) and rows[0][j1 + 1][2] == m:
            j1 += 1
        P.grid([[V(x, sgn * (y - r[j][0]), r[j][1]) for j in range(j0, j1 + 1)] for x, y, r in zip(xs, yb, rows)], m, want=(0, -sgn, 0), smooth=True)
        j0 = j1

    def wall(x):
        return float(B.fy[k](x)) - inset

    # grab pull: a bar from the front of the armrest up to the roll
    xp = x1 - 0.20
    tube(P, [V(xp - 0.11, sgn * (wall(xp) - 0.060), az + 0.006), V(xp - 0.03, sgn * (wall(xp) - 0.082), az + 0.03), V(xp + 0.03, sgn * (wall(xp) - 0.080), az + 0.10),
             V(xp + 0.06, sgn * (wall(xp) - 0.060), az + 0.17), V(xp + 0.07, sgn * (wall(xp) - 0.030), az + 0.21)], 0.0105, pull, closed=False, segs=10)
    # release lever in its cup
    xr = x1 - 0.30
    cup = V(xr, sgn * (wall(xr) - 0.012), az + 0.115)
    pillow(P, cup, (0.13, 0.016, 0.052), 'trim', ex=0.45)
    pillow(P, cup + V(-0.012, -sgn * 0.010, 0.0), (0.085, 0.014, 0.024), pull, ex=0.5)
    if switches:                                                   # window switches on the armrest
        xw = x1 - 0.36
        arm_y = wall(xw) - 0.075 * (0.75 + 0.25 * (xw - x0) / (2 * hl))
        P.box((xw, sgn * (arm_y + 0.030), az - 0.004), (0.10, 0.036, 0.006), 'trim', chamfer=0.002)
        for q in (-0.026, 0.026):
            pillow(P, V(xw + q, sgn * (arm_y + 0.030), az + 0.002), (0.034, 0.024, 0.010), 'plastic', ex=0.5)
            P.box((xw + q, sgn * (arm_y + 0.030), az + 0.0072), (0.012, 0.014, 0.0008), 'alu')
    if speaker:
        xsp = x1 - 0.13
        c = V(xsp, sgn * (wall(xsp) - 0.016), floor_z + 0.17)
        lathe(P, [(0.080, -0.004), (0.080, 0.002), (0.074, 0.007), (0.064, 0.003)], c, (0, -sgn, 0), 32, pull)
        lathe(P, [(0.064, 0.003), (0.030, 0.006), (0.0, 0.007)], c, (0, -sgn, 0), 32, 'grille')
    if pocket:                                                     # map pocket: a lip along the bottom
        xa, xb = x0 + 0.16, x1 - 0.26
        pts = [V(x, sgn * (wall(x) - 0.050), floor_z + 0.165 + 0.02 * math.sin(math.pi * (x - xa) / (xb - xa))) for x in np.linspace(xa, xb, 9)]
        tube(P, pts, 0.012, panel, closed=False, segs=8)
        P.grid([[V(p.x, p.y, p.z - 0.004), V(p.x, sgn * (wall(p.x) - 0.045), floor_z + 0.03)] for p in pts], panel, want=(0, -sgn, 0), smooth=True)


# ---------------------------------------------------------------------------------------------- dashboard
def dash(P, prof, half, mname, n=17, want=(-1, 0, 0.6), y0=None, y1=None):
    """Sheet across the car: prof(y) -> list of (x, z) (same count for every y)."""
    ys = np.linspace(-half if y0 is None else y0, half if y1 is None else y1, n)
    return P.grid([[V(x, y, z) for x, z in prof(float(y))] for y in ys], mname, want=want, smooth=True)


def arc_pts(c, r, a0, a1, n):
    return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / (n - 1))), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / (n - 1))))
            for i in range(n)]


# ---------------------------------------------------------------------------------------------- seats
def _cr(rows, m):
    """Catmull-Rom through rows of numbers (each a list of equal length), m steps between two rows."""
    A = np.asarray(rows, float)
    n = len(A)
    out = []
    for i in range(n - 1):
        p0, p1, p2, p3 = A[max(i - 1, 0)], A[i], A[i + 1], A[min(i + 2, n - 1)]
        for q in range(m):
            t = q / m
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(A[-1])
    return np.array(out)


def _cushion(P, O, e1, e2, e3, rows, main, insert, m=4, nt=9, piping=None):
    """A padded part of a seat. O = origin, e1 = along it, e2 = across, e3 = out of its face. rows = (s, half
    width, bolster height, thickness, centre hollow): the face has a flat middle (the insert) and a bolster each side;
    the back is a rounded shell. Closed at both ends."""
    R = _cr(rows, m)
    secs, ins = [], []
    for s_, hw, bd, th, hol in R:
        c = O + e1 * s_
        ring, mid = [], []
        for j in range(2 * nt + 1):                             # the face, from one side to the other
            t = -1 + j / nt
            a = abs(t)
            if a < 0.56:
                h = -hol * (1 - (a / 0.56) ** 2)
            else:
                q = (a - 0.56) / 0.44
                h = bd * (math.sin(q * math.pi * 0.62) / math.sin(math.pi * 0.62)) * (1.0 if q < 0.8 else 1 - 0.25 * ((q - 0.8) / 0.2) ** 2)
            pt = c + e2 * (t * hw) + e3 * h
            ring.append(pt)
            if a <= 0.5601:
                mid.append(pt + e3 * 0.0015)
        for j in range(1, nt):                                  # round the back
            a = math.pi * j / nt
            ring.append(c + e2 * (hw * math.cos(a) * (1.0 + 0.04 * math.sin(a))) + e3 * (bd * 0.75 * max(0.0, math.cos(a)) ** 2 - th * math.sin(a) ** 0.7))
        secs.append(ring)
        ins.append(mid)
    P.loft(secs, main, smooth=True)
    P.grid(ins[m:-m] if len(ins) > 2 * m + 2 else ins, insert, want=e3, smooth=True)
    if piping:
        for side in (0, -1):
            tube(P, [r[side] for r in ins[m:-m]], 0.0035, piping, closed=False, segs=6)


def seat(P, hip, recline=20.0, w=0.50, style='sport', main='leather', insert='leather2', shell=None, piping=None, lod=0, tall=1.0):
    """hip = (x, y, z) of the hip point. style 'road' (soft, separate head restraint), 'sport' (deep bolsters, head
    restraint built in) or 'bucket' (one-piece racing shell with harness slots)."""
    hx, hy, hz = hip
    r = math.radians(recline)
    d = V(-math.sin(r), 0, math.cos(r))            # up the backrest
    f = V(math.cos(r), 0, math.sin(r))             # out of the backrest, to the front
    yv = V(0, 1, 0)
    hw = w / 2
    bucket, sport = style == 'bucket', style == 'sport'
    deep = 0.10 if bucket else 0.075 if sport else 0.045
    base = V(hx - 0.115, hy, hz - 0.045)
    # backrest: (s, half width, bolster, thickness, hollow)
    if bucket:
        rows = [(-0.02, hw * 0.80, 0.02, 0.05, 0.0), (0.05, hw * 0.98, deep * 0.9, 0.07, 0.0), (0.20, hw, deep, 0.07, 0.004), (0.38, hw * 0.96, deep * 0.9, 0.065, 0.004),
                (0.50, hw * 1.04, deep * 1.05, 0.06, 0.004), (0.60, hw * 1.0, deep * 0.9, 0.055, 0.002), (0.70, hw * 0.66, deep * 0.55, 0.05, 0.0),
                (0.80, hw * 0.60, deep * 0.6, 0.05, 0.0), (0.90, hw * 0.52, deep * 0.4, 0.045, 0.0), (0.955, hw * 0.30, 0.01, 0.03, 0.0)]
    elif sport:
        rows = [(-0.02, hw * 0.80, 0.02, 0.06, 0.0), (0.05, hw * 0.98, deep * 0.8, 0.09, 0.0), (0.20, hw, deep, 0.10, 0.006), (0.38, hw * 0.97, deep, 0.10, 0.006),
                (0.52, hw * 1.0, deep * 0.9, 0.09, 0.005), (0.62, hw * 0.92, deep * 0.5, 0.08, 0.002), (0.70, hw * 0.62, deep * 0.25, 0.07, 0.0),
                (0.80, hw * 0.58, deep * 0.25, 0.075, 0.0), (0.875, hw * 0.50, 0.01, 0.06, 0.0), (0.905, hw * 0.28, 0.0, 0.03, 0.0)]
    else:
        rows = [(-0.02, hw * 0.82, 0.015, 0.06, 0.0), (0.05, hw * 0.98, deep * 0.8, 0.10, 0.0), (0.20, hw, deep, 0.11, 0.006), (0.40, hw * 0.98, deep, 0.105, 0.006),
                (0.54, hw * 0.94, deep * 0.7, 0.09, 0.004), (0.615, hw * 0.84, deep * 0.3, 0.07, 0.0), (0.645, hw * 0.60, 0.0, 0.04, 0.0)]
    rows = [(r_[0] * tall,) + tuple(r_[1:]) for r_ in rows]              # tall < 1: a shorter backrest (low roofs)
    _cushion(P, base, d, yv, f, rows, shell or main, insert, piping=piping)
    if bucket:
        for sy in (-1, 1):                              # harness slots
            pillow(P, base + d * 0.745 * tall + yv * sy * w * 0.11 + f * 0.012, (0.02, 0.085, 0.034), 'trim', M=mat3(f, yv, d), ex=0.5)
    elif not sport:
        hc = base + d * 0.775 * tall + f * 0.035
        pillow(P, hc, (0.115, w * 0.56, 0.19), main, M=mat3(f, yv, d), ex=0.55, n=12)
        for sy in (-1, 1):
            P.cyl(hc - d * 0.06 + yv * sy * 0.065, hc - d * 0.17 + yv * sy * 0.065 - f * 0.02, 0.006, 0.006, 8, 'chrome')
    # cushion: runs forward from under the backrest
    xd, zd = V(1, 0, 0.10).normalized(), V(-0.10, 0, 1).normalized()
    cb = V(hx - 0.16, hy, hz - 0.075)
    dc = deep * (0.8 if bucket else 0.7)
    rows = [(-0.02, hw * 0.80, 0.01, 0.05, 0.0), (0.05, hw * 0.97, dc * 0.7, 0.09, 0.0), (0.18, hw, dc, 0.11, 0.008), (0.34, hw, dc, 0.11, 0.008),
            (0.46, hw * 0.98, dc * 0.75, 0.10, 0.004), (0.535, hw * 0.92, dc * 0.3, 0.075, 0.0), (0.565, hw * 0.70, 0.0, 0.04, 0.0)]
    _cushion(P, cb, xd, yv, zd, rows, shell or main, insert, piping=piping)
    # runners and the recline wheel
    for sy in (-1, 1):
        P.box((hx + 0.10, hy + sy * w * 0.34, hz - 0.215), (0.48, 0.03, 0.028), 'trim', chamfer=0.006)
    if not bucket:
        lathe(P, [(0.032, 0.0), (0.032, 0.014), (0.026, 0.02), (0.0, 0.02)], V(hx - 0.13, hy + hw + 0.012, hz - 0.03), (0, 1 if hy > 0 else -1, 0), 16, 'plastic')


def eye_of(hip, recline):
    """Where the eyes of whoever sits at hip are (in a seat as seat() builds it)."""
    r = math.radians(recline)
    return (round(hip[0] - 0.115 - 0.62 * math.sin(r) + 0.284 * math.cos(r), 4), hip[1],
            round(hip[2] - 0.045 + 0.62 * math.cos(r) + 0.284 * math.sin(r), 4))


def shelf(P, B, x0, x1, inset=0.05, drop=0.02, mname='carpet', line='belt', n=7):
    """Flat cover at the height of the belt, from side to side (parcel shelf, engine cover seen from inside)."""
    k = B.names.index(line)
    xs = np.linspace(x0, x1, n)
    yb = np.asarray(B.fy[k](xs), float) - inset
    zb = np.asarray(B.fz[k](xs), float) - drop
    P.grid([[V(x, y, z), V(x, -y, z)] for x, y, z in zip(xs, yb, zb)], mname, want=(0, 0, 1), smooth=False)


def begin(mod, lod, x_back, x_front, floor, inset=0.055, lin_back=None, trim_kw=None, n=11, wall='plastic', carpet='carpet', **skin_kw):
    """What every cockpit starts from: (B, the lining as an object, a Parts with the tub in it). x_back, x_front =
    the two bulkheads of the tub; the lining runs from lin_back (the end of the glass) to x_front."""
    from rc_trim import Trim
    from rc_mesh import Buf
    B = mod.design()

    def make():
        T = Trim(B, lod, **(dict(tail=0.006, tail_len=0.5) if trim_kw is None else trim_kw))
        mod.trims(T, lod)
        b = Buf()
        T.mesh(b)
        return b

    buf = skin(mod.ID, lod, make)
    lin = inner_skin(buf, B, x_back if lin_back is None else lin_back, x_front, **skin_kw).to_object('lin_tmp')
    P = L.Parts()
    tub(P, B, x_back, x_front + 0.04, floor, inset=inset, n=n, wall=wall, floor=carpet)
    return B, lin, P


def end(cid, P, lin, lining, Pw, wheel_c, ax):
    """(the static cockpit, the steering wheel) as the two objects of the model."""
    st = finish(P, 'st_tmp')
    if not lining:
        bpy.data.objects.remove(lin, do_unlink=True)
    ob = L.join([lin, st] if lining else [st], 'rc_%s_int' % cid)
    L.uv_metres(ob, mats=UV_MATS)
    wh = place(Pw, 'rc_%s_int_wheel' % cid, wheel_c, ax)
    L.uv_metres(wh, mats=UV_MATS)
    return ob, wh


# ---------------------------------------------------------------------------------------------- steering wheel
def wheel(P, R=0.18, tube_r=0.0165, style='three', shape='round', rim='leather', spoke='alu', pad='plastic', paddles=False,
          buttons=True, flat=0.78, yoke=(0.172, 0.112), marker=None, lights=False, paddle_m='alu'):
    """Steering wheel around the origin, its axis along +z (towards the driver), 12 o'clock along +y... of the wheel:
    the caller places it with a matrix. Returns nothing; everything is added to P (a Parts of its own)."""
    ax, up, rt = V(0, 0, 1), V(0, 1, 0), V(1, 0, 0)

    def rho(a):                                   # a from 12 o'clock, clockwise for the driver
        if shape == 'flat':
            c = -math.cos(a)
            return min(R, R * flat / c) if c > 0.2 else R
        if shape == 'yoke':
            ca, sa = abs(math.sin(a)), abs(math.cos(a))
            return 1.0 / ((ca / yoke[0]) ** 5 + (sa / yoke[1]) ** 5) ** 0.2
        return R

    def at(a, r=None):
        r = rho(a) if r is None else r
        return up * (r * math.cos(a)) + rt * (r * math.sin(a))

    n = 72
    path = [at(TAU * i / n) for i in range(n)]
    tube(P, path, tube_r, rim, closed=True, segs=12, up=ax, squash=0.86)
    if shape != 'yoke':                           # thumb rests at ten and two
        for a in (math.radians(-62), math.radians(62)):
            c = at(a)
            P.box(c - at(a, 1.0).normalized() * 0.012 - ax * 0.002, (0.03, 0.05, 0.026), rim, M=mat3(at(a, 1.0).normalized(), ax.cross(at(a, 1.0).normalized()), ax), chamfer=0.011)
    if marker:                                    # centre mark at 12 o'clock
        tube(P, [at(math.radians(a)) for a in (-4, -2, 0, 2, 4)], tube_r * 1.04, marker, closed=False, segs=12, up=ax, squash=0.86, caps=False)
    # hub pad
    lathe(P, [(0.066, -0.02), (0.064, 0.010), (0.056, 0.024), (0.040, 0.030), (0.0, 0.030)], V(0, 0, 0), ax, 28, pad)
    angs = {'three': (90, 270, 180), 'two': (90, 270), 'four': (70, 290, 115, 245)}[style]
    for a in angs:
        ar = math.radians(a)
        dirv = at(ar, 1.0).normalized()
        r1 = rho(ar) - tube_r * 0.4
        L0 = r1 - 0.05
        wide = 0.052 if a in (90, 270) else 0.040
        P.box(dirv * (0.05 + L0 / 2) - ax * 0.008, (L0, wide, 0.014), spoke, M=mat3(dirv, ax.cross(dirv), ax), chamfer=0.005, taper=(0.72, 1.0))
        if buttons and a in (90, 270):
            for q in range(3):
                P.box(dirv * (0.085 + q * 0.021) + ax * 0.001, (0.016, 0.03, 0.006), 'trim', M=mat3(dirv, ax.cross(dirv), ax), chamfer=0.002)
    if paddles:
        for sgn in (-1, 1):
            P.box(rt * sgn * 0.112 + up * 0.022 - ax * 0.040, (0.06, 0.005, 0.078), paddle_m, M=mat3(rt, ax, up), chamfer=0.002)
            P.box(rt * sgn * 0.070 + up * 0.022 - ax * 0.040, (0.05, 0.008, 0.02), 'trim', M=mat3(rt, ax, up), chamfer=0.002)
    if lights:
        for q in range(9):
            P.box(up * 0.060 + rt * (q - 4) * 0.0105 + ax * 0.024, (0.008, 0.004, 0.004), 'lit', M=mat3(rt, up, ax))


def place(P_src, name, c, axis, up=(0, 0, 1)):
    """Turn a Parts built around the origin (axis +z, top +y, right +x) into an object standing at c, facing axis.
    The wheel's right is the driver's right."""
    n, u, r = frame(axis, up)
    ob = P_src.to_object(name)
    M = mat3(r, u, n).to_4x4()
    M.translation = Vector(c)
    ob.data.transform(M)
    ob.data.update()
    return ob


def column(P, c, axis, length=0.26, mname='plastic', stalks=True):
    """Shroud behind the wheel, with the two stalks."""
    c, a = Vector(c), Vector(axis).normalized()
    n, u, r = frame(a)
    P.cyl(c - a * 0.02, c - a * 0.07, 0.03, 0.036, 16, mname)
    P.box(c - a * (0.07 + (length - 0.07) / 2) - u * 0.012, (length - 0.07, 0.115, 0.10), mname, M=mat3(a, r, u), chamfer=0.03)
    if stalks:
        for sgn in (-1, 1):
            p0 = c - a * 0.10 + r * sgn * 0.05
            p1 = c - a * 0.075 + r * sgn * 0.19 + u * 0.012
            P.cyl(p0, p1, 0.008, 0.007, 8, 'trim')
            P.cyl(p1, p1 + (p1 - p0).normalized() * 0.04, 0.011, 0.010, 10, 'trim')


# ---------------------------------------------------------------------------------------------- instruments
def dial(P, c, n, R, face, up=(0, 0, 1), bezel='chrome', depth=0.016, lip=0.007, cup='trim', segs=40, hood=None):
    """Round instrument: c = centre of the front of the bezel. Returns the pivot of its needle (on the face)."""
    c = Vector(c)
    n, u, r = frame(n, up)
    lathe(P, [(R + lip, -0.004), (R + lip, 0.0), (R + lip * 0.5, 0.004), (R, 0.0), (R - 0.0015, -depth)], c, n, segs, bezel)
    uv_disc(P, c - n * depth, n, u, R - 0.0015, face, segs)
    if hood:                                                    # cowl over the top half
        hl, hm = hood
        secs = []
        for i in range(13):
            a = math.radians(-20 + 220 * i / 12)
            dv = r * math.cos(a) + u * math.sin(a)
            secs.append([c + dv * (R + lip + 0.003) - n * 0.02, c + dv * (R + lip + 0.006) + n * hl * (0.35 + 0.65 * max(0.0, math.sin(a)))])
        P.grid(secs, hm, want=u, smooth=True)
        P.grid([[q[1], q[0]] for q in secs], hm, want=-u, smooth=True)
    return c - n * (depth - 0.003)


def needle(pivot, n, R, name, up=(0, 0, 1), mname='needle', tail=0.18, cap='trim', cap_r=0.011, w=0.0032):
    """Pointer as an object of its own, pointing up at angle 0 (the game turns it about n through the pivot)."""
    P = L.Parts()
    P.box((0, R * (0.5 - tail / 2), 0.0015), (w, R * (1 + tail) * 0.92, 0.002), mname, taper=(1.0, 1.0))
    lathe(P, [(cap_r, 0.0), (cap_r, 0.003), (cap_r * 0.8, 0.006), (0.0, 0.006)], V(0, 0, 0), V(0, 0, 1), 16, cap)
    return place(P, name, pivot, n, up)


def display(P, c, n, w, h, face='display', up=(0, 0, 1), frame_m='trim', border=0.008, t=0.012, chamfer=0.004):
    """Screen: the game writes on its face."""
    c = Vector(c)
    nn, u, r = frame(n, up)
    slab(P, c - nn * 0.0015, nn, u, w + 2 * border, h + 2 * border, t, frame_m, chamfer)
    uv_quad(P, c, nn, u, w, h, face)


def vent_round(P, c, n, R, up=(0, 0, 1), bezel='chrome', segs=28, slats=4):
    """Round vent in a housing of its own that stands out of the panel: c = where it sits on the panel."""
    n, u, r = frame(n, up)
    c = Vector(c) + n * 0.030
    lathe(P, [(R + 0.008, -0.036), (R + 0.008, 0.0), (R + 0.003, 0.004), (R, 0.0), (R - 0.002, -0.03)], c, n, segs, bezel)
    lathe(P, [(R - 0.002, -0.03), (0.0, -0.03)], c, n, segs, 'trim')
    for i in range(slats):
        o = (i - (slats - 1) / 2) * 2 * R / (slats + 0.6)
        hw = math.sqrt(max(1e-6, (R - 0.004) ** 2 - o * o))
        P.box(c + u * o - n * 0.012, (0.016, 2 * hw, 0.0025), 'plastic', M=mat3(n, r, (u + n * 0.25).normalized()))
    lathe(P, [(0.010, -0.004), (0.008, 0.003), (0.0, 0.003)], c - n * 0.004, n, 12, bezel)


def vent_rect(P, c, n, w, h, up=(0, 0, 1), bezel='plastic', slats=4):
    """Flat vent in a frame that stands out of the panel: c = where it sits on the panel."""
    n, u, r = frame(n, up)
    c = Vector(c) + n * 0.028
    for sy, sz, ww, hh in ((0, 1, w, 0.006), (0, -1, w, 0.006), (1, 0, 0.006, h), (-1, 0, 0.006, h)):
        P.box(c + r * sy * (w / 2) + u * sz * (h / 2) - n * 0.012, (0.036, ww + (0.006 if sz else 0), hh), bezel, M=mat3(n, r, u), chamfer=0.002)
    slab(P, c - n * 0.028, n, u, w, h, 0.004, 'trim', 0.0)
    for i in range(slats):
        o = (i - (slats - 1) / 2) * h / (slats + 0.4)
        P.box(c + u * o - n * 0.010, (0.016, w - 0.004, 0.0025), 'plastic', M=mat3(n, r, (u + n * 0.3).normalized()))
    P.box(c - n * 0.002, (0.006, 0.014, h * 0.7), 'alu', M=mat3(n, r, u), chamfer=0.002)


def toggles(P, c, n, count, pitch=0.034, up=(0, 0, 1), guard='chrome'):
    """Row of toggle switches between guard hoops."""
    c = Vector(c)
    n, u, r = frame(n, up)
    for i in range(count):
        p = c + r * (i - (count - 1) / 2) * pitch
        P.cyl(p, p + n * 0.006, 0.0075, 0.0075, 12, guard)
        P.cyl(p + n * 0.004, p + n * 0.026 + u * 0.007, 0.0035, 0.0045, 8, guard)
    for i in range(count + 1):
        p = c + r * (i - count / 2) * pitch
        tube(P, [p - u * 0.014, p - u * 0.014 + n * 0.022, p + u * 0.014 + n * 0.022, p + u * 0.014], 0.0028, guard, closed=False, segs=6)


def knob(P, c, n, R, t=0.014, mname='alu', segs=20):
    lathe(P, [(R, 0.0), (R, t * 0.75), (R * 0.8, t), (0.0, t)], Vector(c), Vector(n).normalized(), segs, mname)


def lever(P, base, top, knob_r=0.024, boot=0.05, shaft='chrome', knob_m='leather', boot_m='leather', ball=True):
    """Gear lever: boot, shaft and knob."""
    base, top = Vector(base), Vector(top)
    d = (top - base).normalized()
    P.cyl(base, base + d * (top - base).length * 0.45, boot, 0.014, 12, boot_m)
    P.cyl(base + d * (top - base).length * 0.4, top, 0.007, 0.007, 8, shaft)
    if ball:
        lathe(P, [(0.0, -knob_r), (knob_r * 0.7, -knob_r * 0.72), (knob_r, 0.0), (knob_r * 0.7, knob_r * 0.72), (0.0, knob_r)], top, d, 16, knob_m)
    else:
        P.box(top, (0.045, 0.036, 0.06), knob_m, M=mat3(d.orthogonal().normalized(), d.cross(d.orthogonal().normalized()), d), chamfer=0.014)


def handbrake(P, base, length=0.24, rise=14.0, grip='leather'):
    base = Vector(base)
    d = V(math.cos(math.radians(rise)), 0, math.sin(math.radians(rise)))
    P.cyl(base, base + d * length * 0.45, 0.014, 0.012, 10, 'trim')
    P.cyl(base + d * length * 0.42, base + d * length, 0.016, 0.015, 12, grip)
    P.cyl(base + d * length, base + d * (length + 0.014), 0.008, 0.007, 8, 'chrome')


def mirror(P, c, w=0.23, h=0.062, tilt=(-1, 0.08, -0.10), stalk_to=None, housing='plastic', eye=None, aim=None):
    """Rear-view mirror: c = centre of the glass. With eye and aim it is set as a driver sets it: whoever looks from
    eye sees aim (the middle of the rear window) in its centre; otherwise it faces tilt. Returns (centre, normal)."""
    c = Vector(c)
    if eye is not None and aim is not None:
        tilt = (Vector(eye) - c).normalized() + (Vector(aim) - c).normalized()
    n, u, r = frame(tilt)
    P.box(c - n * 0.014, (0.026, w + 0.016, h + 0.016), housing, M=mat3(n, r, u), chamfer=0.012)
    uv_quad(P, c + n * 0.0005, n, u, w, h, 'mirror')
    if stalk_to is not None:
        P.cyl(c - n * 0.026, Vector(stalk_to), 0.009, 0.012, 8, housing)
    return [round(v, 4) for v in c], [round(v, 4) for v in n]


def visor(P, c, w=0.34, d=0.15, pitch=8.0, mname='lining'):
    """Sun visor folded up against the roof: a thin pad with round corners, its hinge rod at the front."""
    c = Vector(c)
    M = K.rot_y(pitch)
    pillow(P, c, (d, w, 0.02), mname, M=M, ex=0.32, n=12)
    P.cyl(c + M @ Vector((d * 0.46, -w * 0.5, 0.004)), c + M @ Vector((d * 0.46, w * 0.5, 0.004)), 0.005, 0.005, 6, 'plastic')


def pedals(P, x, y, z, manual=True, pad='alu'):
    """Pedal pads; x = their face, y = centre of the brake pedal."""
    defs = [(-0.105, 0.045, 0.11, 0.0)] + [(0.0, 0.06, 0.07, 0.05)] + ([(0.11, 0.05, 0.07, 0.05)] if manual else [])
    for dy, w, h, dz in defs:
        c = V(x, y + dy, z + dz)
        P.box(c, (0.012, w, h), pad, M=K.rot_y(28), chamfer=0.004)
        for q in range(3):
            P.box(c + V(-0.007, 0, (q - 1) * h * 0.28), (0.004, w * 0.86, 0.008), 'rubber', M=K.rot_y(28))
        P.cyl(c + V(0.006, 0, 0), c + V(0.12, 0, 0.16), 0.006, 0.006, 6, 'trim')
    P.box((x - 0.02, y + (0.26 if manual else 0.19), z + 0.03), (0.02, 0.07, 0.22), 'rubber', M=K.rot_y(40), chamfer=0.006)      # footrest


def refine(P, lmax=0.07, rounds=3):
    """Split the long edges, so that what is stored per vertex (the baked light of the sky) has enough to hold on to."""
    import bmesh
    bm = P.bm
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for _ in range(rounds):
        long = [e for e in bm.edges if e.calc_length() > lmax]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])


def finish(P, name, sharp_deg=38, lmax=0.07):
    if lmax:
        refine(P, lmax)
    ob = P.to_object(name, sharp_deg=sharp_deg)
    return ob


def bake_sky(obs, occluders, samples=64, eps=0.004, reach=8.0, name='Color', clear=('glass', 'lightglass'), bounces=3):
    """The ambient light every corner of the meshes gets, as the colour attribute: red = light of the sky that
    arrives (straight through the windows plus what the cabin itself bounces back, as a fraction of an open sky),
    green = how much of the sky is seen straight (cosine weighted). The game multiplies the ambient light by red and
    the reflections by green: the cabin is dark where a cabin is dark. occluders = objects in the way (the body, the
    cockpit itself; those that are also in obs bounce light); the faces of the `clear` materials let the light through."""
    from mathutils.bvhtree import BVHTree
    verts, polys, owner = [], [], []                       # owner = (index of the object in obs or -1, polygon in it)
    index = {id(o): i for i, o in enumerate(obs)}
    for ob in occluders:
        me = ob.data
        names = [m.name.split('.')[0] for m in me.materials]
        base = len(verts)
        k = index.get(id(ob), -1)
        verts.extend(v.co.copy() for v in me.vertices)
        for p in me.polygons:
            if names[p.material_index] not in clear:
                polys.append(tuple(base + i for i in p.vertices))
                owner.append((k, p.index))
    owner = np.array(owner, np.int64)
    tree = BVHTree.FromPolygons(verts, polys)
    D = []
    for i in range(samples):
        u = (i + 0.5) / samples
        phi = i * 2.39996323
        r = math.sqrt(u)
        D.append((r * math.cos(phi), r * math.sin(phi), math.sqrt(1 - u)))
    D = np.array(D)
    work = []
    for ob in obs:
        me = ob.data
        nl = len(me.loops)
        cn = np.empty(nl * 3, np.float32)
        me.corner_normals.foreach_get('vector', cn)
        cn = cn.reshape(-1, 3).astype(float)
        vi = np.empty(nl, np.int32)
        me.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3).astype(float)
        key = np.concatenate([vi[:, None], np.round(cn * 5).astype(np.int32)], 1)
        _, rep, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = np.asarray(inv).ravel()
        hit = np.full((len(rep), samples), -1, np.int64)       # the polygon of the tree each ray ends on (-1: the sky)
        cast = tree.ray_cast
        for k, li in enumerate(rep):
            n = cn[li]
            ln = np.linalg.norm(n)
            if ln < 1e-6:
                hit[k] = -2
                continue
            n = n / ln
            a = np.array((0.0, 0.0, 1.0)) if abs(n[2]) < 0.9 else np.array((1.0, 0.0, 0.0))
            t = np.cross(a, n)
            t /= np.linalg.norm(t)
            b = np.cross(n, t)
            dirs = D[:, 0:1] * t + D[:, 1:2] * b + D[:, 2:3] * n
            o = Vector(co[vi[li]] + n * eps)
            row = hit[k]
            for q, d in enumerate(dirs):
                h = cast(o, Vector(d), reach)
                if h[0] is not None:
                    row[q] = h[2]
        # what each polygon of this object gives back: its colour, and the light of its corners (filled in below)
        np_ = len(me.polygons)
        ls = np.empty(np_, np.int32)
        me.polygons.foreach_get('loop_start', ls)
        lt = np.empty(np_, np.int32)
        me.polygons.foreach_get('loop_total', lt)
        mi = np.empty(np_, np.int32)
        me.polygons.foreach_get('material_index', mi)
        alb = np.array([min(0.75, max(0.03, sum(L.MATS.get(m.name.split('.')[0], ((0.1, 0.1, 0.1),))[0]) / 3)) for m in me.materials])
        work.append(dict(me=me, nl=nl, inv=inv, hit=hit, ls=ls, lt=lt, rho=alb[mi] if len(alb) else np.full(np_, 0.1)))
    sky = [(w['hit'] == -1).mean(1) for w in work]
    light = [v.copy() for v in sky]
    for _ in range(bounces):
        # light of every polygon of the tree = albedo x mean light of its corners (0 for the body: it is outside)
        back = np.zeros(len(owner))
        for i, w in enumerate(work):
            per_loop = light[i][w['inv']]
            csum = np.concatenate([[0.0], np.cumsum(per_loop)])
            poly = (csum[w['ls'] + w['lt']] - csum[w['ls']]) / np.maximum(w['lt'], 1) * w['rho']
            sel = owner[:, 0] == i
            back[sel] = poly[owner[sel, 1]]
        new = []
        for i, w in enumerate(work):
            h = w['hit']
            got = np.where(h >= 0, back[np.clip(h, 0, len(back) - 1)], 0.0)
            new.append(sky[i] + got.mean(1))
        light = new
    for i, w in enumerate(work):
        me = w['me']
        col = np.ones((w['nl'], 4), np.float32)
        col[:, 0] = np.clip(light[i][w['inv']], 0, 1)
        col[:, 1] = sky[i][w['inv']]
        col[:, 2] = 0.0
        attr = me.color_attributes.get(name) or me.color_attributes.new(name, 'FLOAT_COLOR', 'CORNER')
        attr.data.foreach_set('color', col.ravel())
        me.color_attributes.active_color = attr
        me.update()
