"""Detail parts shared by the cars: lights, aero, mirrors, exhausts, cabin. Built with rc_lib.Parts on the analytic
body (rc_body.Body), so every part sits exactly on the surface it belongs to.

Axes: x forward, y to the left, z up, metres. Parts made for the left side are mirrored by `finish(..., mirror=True)`.
"""
import math
import numpy as np
from mathutils import Vector, Matrix
import rc_lib as L

V = Vector
TAU = 2 * math.pi


def finish(P, name, mirror=False, sharp=35):
    """Parts -> object with frozen normals (ready to join with the body, which carries its own exact normals)."""
    ob = P.to_object(name, sharp_deg=sharp)
    if mirror:
        m = ob.modifiers.new('m', 'MIRROR')
        m.use_axis = (False, True, False)
        m.use_mirror_merge = False
        L.apply_mods(ob)
    L.freeze_normals(ob)
    return ob


def bspline(pts, n=24):
    """Smooth path through a control polygon (clamped uniform cubic B-spline): list of Vectors."""
    P = [np.asarray(p, float) for p in pts]
    P = [P[0]] * 2 + P + [P[-1]] * 2
    out = []
    segs = len(P) - 3
    for i in range(n + 1):
        t = i / n * segs
        k = min(int(t), segs - 1)
        u = t - k
        b = ((1 - u) ** 3 / 6, (3 * u ** 3 - 6 * u ** 2 + 4) / 6, (-3 * u ** 3 + 3 * u ** 2 + 3 * u + 1) / 6, u ** 3 / 6)
        out.append(V(sum(w * p for w, p in zip(b, P[k:k + 4]))))
    return out


def rot_y(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Y')


def rot_z(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def torus(P, c, axis, R, r, mname, seg=24, rs=8, a0=0.0, a1=TAU):
    c, ax = V(c), V(axis).normalized()
    u = ax.orthogonal().normalized()
    w = ax.cross(u)
    secs = []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        d = u * math.cos(a) + w * math.sin(a)
        secs.append([c + d * (R + r * math.cos(TAU * k / rs)) + ax * (r * math.sin(TAU * k / rs)) for k in range(rs)])
    full = abs(a1 - a0 - TAU) < 1e-6
    return P.loft(secs, mname, caps=(not full, not full), smooth=True, closed=True)


def ring(c, u, w, a, b, n=16, power=2.6):
    """Superellipse loop round c in the plane (u, w), half axes a, b."""
    out = []
    for k in range(n):
        t = TAU * k / n
        ct, st = math.cos(t), math.sin(t)
        out.append(V(c) + V(u) * (a * math.copysign(abs(ct) ** (2 / power), ct)) + V(w) * (b * math.copysign(abs(st) ** (2 / power), st)))
    return out


# ------------------------------------------------------------------------------------------------ on the body
def section(B, x, v0, v1, n=40):
    """Points and outward normals of the section of the body at x, between two lines."""
    vs = np.linspace(v0, v1, n)
    return B.eval(np.full(n, x), vs)


def inset_path(pts, nrm, inset, dx=0.0):
    """A path that follows a section of the body `inset` metres inside it (in the plane of the section), moved dx."""
    out = []
    for p, n in zip(pts, nrm):
        d = np.array([0.0, n[1], n[2]])
        d /= max(np.linalg.norm(d), 1e-9)
        out.append(V((p[0] + dx, p[1] - d[1] * inset, p[2] - d[2] * inset)))
    return out


def light_bar(P, B, x, v0, v1, inset, dx, height, depth, mname, n=40, caps=(False, True)):
    """A strip of light that follows the lip of the tail (or of any section of the body)."""
    pts, nrm = section(B, x, v0, v1, n)
    path = inset_path(pts, nrm, inset, dx)
    L.rail(P, path, V((1, 0, 0)), height, depth, mname, smooth=False, caps=caps)
    return path


def on_top(B, x, y, lo=0.0, hi=4.0):
    """Point and normal of the upper surface over (x, y)."""
    v = B.v_where([x], [y], 0, lo, hi)
    p, n = B.eval([x], v)
    return p[0], n[0]


def under(B, x, y, lo=5.0, hi=6.0):
    v = B.v_where([x], [y], 0, lo, hi)
    p, n = B.eval([x], v)
    return p[0], n[0]


# ------------------------------------------------------------------------------------------------------- aero
def diffuser_fins(P, B, ys, x0, x1, zb0, zb1, t=0.012, mname='carbon', n=9, gap=0.003):
    """Vertical fins under the rising floor of the tail: top edge on the floor, bottom edge from zb0 (front) to zb1."""
    xs = np.linspace(x0, x1, n)
    for y in ys:
        top = [under(B, x, y)[0][2] + gap for x in xs]
        poly = [V((x, y - t / 2, z)) for x, z in zip(xs, top)]
        poly += [V((x, y - t / 2, zb0 + (zb1 - zb0) * (x - x0) / (x1 - x0))) for x in xs[::-1][::4]]
        P.prism(poly, (0, 0, 0), (0, t, 0), mname)


def splitter(P, B, x_end, z, out=0.0, depth=0.17, t=0.014, mname='carbon', n=26, line='edge', scale=1.0):
    """A blade under the nose that follows the plan outline of the body from x_end on one side to x_end on the other."""
    fy = B.fy[B.names.index(line)]
    s = np.linspace(1.0, 0.0, n)
    xs = B.x1 - (B.x1 - x_end) * s ** 2
    ys = np.asarray(fy(xs), float) * scale
    left = [(x, y) for x, y in zip(xs, ys)]
    path = left + [(x, -y) for x, y in left[-2::-1]]
    path = np.array(path)
    secs = []
    cen = np.array([x_end, 0.0])
    for i, p in enumerate(path):
        tg = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        nr = np.array([tg[1], -tg[0]])
        nr /= max(np.linalg.norm(nr), 1e-9)
        if np.dot(nr, p - cen) < 0:
            nr = -nr
        a, b = p + nr * out, p - nr * depth
        secs.append([V((a[0], a[1], z)), V((b[0], b[1], z)), V((b[0], b[1], z - t)), V((a[0], a[1], z - t))])
    P.loft(secs, mname, caps=(True, True), smooth=False)


def roof_lip(P, B, x0, length, v1=0.93, thick=0.022, drop=0.012, mname='paint2', n=14, taper=0.05):
    """A spoiler that carries the roof on behind its rear edge: the section of the roof at x0 (from the centre line to
    v1) pushed back `length`, a little lower and narrower at its tip. Left half."""
    pts, nrm = section(B, x0, 0.0, v1, n)
    top0 = [V(p) for p in pts]
    top1 = [V((p[0] - length, p[1] * (1 - taper), p[2] - drop)) for p in pts]
    bot0 = [V((p[0] + 0.01, p[1], p[2] - thick)) for p in pts]
    bot1 = [V((p[0] - length + 0.012, p[1] * (1 - taper), p[2] - drop - thick * 0.5)) for p in pts]
    P.loft([top0, top1], mname, ring=False, smooth=True, closed=False, want=(0, 0, 1))
    P.loft([top1, bot1], mname, ring=False, smooth=False, closed=False, want=(-1, 0, 0))
    P.loft([bot1, bot0], 'trim', ring=False, smooth=True, closed=False, want=(0, 0, -1))
    # outer end
    P.quad([top0[-1], top1[-1], bot1[-1], bot0[-1]], mname, want=(0, 1, 0))


def wing_object(name, hinge, span, chord, mname='carbon', thick=0.12, camber=0.07, pitch=7.0, plates=(0.36, 0.16),
                dip=0.0, lod=0):
    """An inverted wing as an object of its own, with its origin on the hinge (30 % of the chord): the game tilts it."""
    P = L.Parts()
    prof = L.airfoil(chord, thick, camber, n=9 if lod == 0 else 5, flip=True)
    c, s = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))

    def sec(y, k=1.0, dz=0.0):
        out = []
        for ax, az in prof:
            xl, zl = (0.3 * chord - ax) * k, az * k
            out.append(V((xl * c + zl * s, y, -xl * s + zl * c + dz)))             # nose down
        return out
    h = span / 2
    if dip:
        ys = [-h, -h * 0.55, 0.0, h * 0.55, h]
        secs = [sec(y, 1.0, -dip * (abs(y) / h) ** 2) for y in ys]
    else:
        secs = [sec(-h), sec(h)]
    P.loft(secs, mname, caps=(True, True), smooth=True)
    pl, ph = plates
    if pl:
        for sy in (-1, 1):
            P.box((-0.04, sy * (h + 0.004), -dip + 0.01), (pl, 0.008, ph), mname, chamfer=0.003)
    # gurney lip on the trailing edge
    P.box((-(0.7 * chord) * c - 0.004, 0, (0.7 * chord) * s + 0.012), (0.006, span, 0.022), mname)
    ob = P.to_object(name, sharp_deg=40)
    L.freeze_normals(ob)
    ob.location = V(hinge)
    return ob


def swan_necks(P, ys, base, hinge, mname='carbon', t=0.012, w=0.07, rise=0.05):
    """Pylons that rise from the deck ahead of the wing and hold it from above."""
    bx, bz = base
    hx, hz = hinge[0], hinge[2]
    for y in ys:
        ctrl = [(bx, y, bz - 0.04), (bx - 0.04, y, bz + 0.05), (bx - 0.13, y, hz + rise * 0.4), (hx + 0.12, y, hz + rise),
                (hx + 0.03, y, hz + rise * 0.9), (hx - 0.03, y, hz + 0.02)]
        path = bspline(ctrl, 14)
        sc = [(1.3 - 0.75 * i / (len(path) - 1), 1.0) for i in range(len(path))]
        L.rail(P, path, V((0, 1, 0)), w, t, mname, smooth=True, scale=sc)


def tail_slats(P, B, x, zs, y0, depth=0.05, t=0.007, tilt=18.0, inset=0.03, mname='trim', v0=3.0, v1=5.0, dx=0.11):
    """Louvres across the open tail, from y0 out to the lip (left side): one per height in zs."""
    for z in zs:
        v = B.v_where([x], [z], 1, v0, v1)
        y1 = float(B.eval([x], v, normals=False)[0][1]) - inset
        if y1 - y0 < 0.05:
            continue
        P.box((x + dx, (y0 + y1) / 2, z), (depth, y1 - y0, t), mname, M=rot_y(tilt))


def mirror(P, root, head, size=(0.09, 0.19, 0.105), body='paint2', stalk='paint2', foot=(0.05, 0.014)):
    """Door mirror of the left side: a stalk from `root` (on the body) to `head`, the centre of a teardrop housing."""
    root, head = V(root), V(head)
    d, wy, hz = size
    mid = (root + head) / 2 + V((0, 0, -0.012))
    L.rail(P, [root, mid, head + V((0.0, -wy * 0.3, -hz * 0.25))], V((0, 0, 1)), foot[0], foot[1], stalk, smooth=False)
    u, w = V((0, 1, 0)), V((0, 0, 1))
    secs = []
    for fx, k in ((-0.38, 0.97), (-0.10, 1.0), (0.25, 0.86), (0.50, 0.55), (0.62, 0.16)):
        secs.append(ring(head + V((fx * d, 0, 0)), u, w, wy / 2 * k, hz / 2 * k, 14))
    P.loft(secs, body, caps=(False, True), smooth=True, closed=False)
    rim = secs[0]
    inner = ring(head + V((-0.34 * d, 0, 0)), u, w, wy / 2 * 0.88, hz / 2 * 0.86, 14)
    P.loft([rim, inner], 'trim', caps=(False, False), smooth=False, closed=False, want=(-1, 0, 0))
    P.quad(inner, 'chrome', want=(-1, 0, 0))


def exhaust(P, tip, length=0.16, r=0.05, wall=0.006, axis=(1, 0, 0), segs=20):
    """A round tail pipe: `tip` is the centre of its mouth, the pipe runs `length` along `axis` into the car."""
    tip, ax = V(tip), V(axis).normalized()
    P.cyl(tip + ax * length, tip, r, r, segs, 'exhaust', inner=r - wall)
    P.cyl(tip + ax * (length * 0.75), tip + ax * (length * 0.5), r - wall, r - wall, segs, 'trim', caps=(False, True), smooth=True)


def projector(P, c, axis, r=0.026, depth=0.035, segs=14):
    """A headlamp module: chrome barrel with a lit lens."""
    c, ax = V(c), V(axis).normalized()
    P.cyl(c - ax * depth, c, r, r, segs, 'chrome', inner=r * 0.82)
    P.cyl(c - ax * depth * 0.5, c - ax * 0.004, r * 0.82, r * 0.82, segs, 'headlight', caps=(False, True))


# ------------------------------------------------------------------------------------------------------ cabin
def cabin(P, B, x_back, x_front, floor_z, seats, wheel, line='belt', inset=0.045, drop=0.02, dash_z=None, lod=0,
          seat_w=0.44, recline=22.0):
    """A dark tub under the glass with seats, dashboard and steering wheel, so that the car is not see-through.
    seats = [(x of the hip point, y), ...]; wheel = (x, y, z) of the centre of the steering wheel."""
    k = B.names.index(line)
    xs = np.linspace(x_back, x_front, 7)
    yb = np.asarray(B.fy[k](xs), float) - inset
    zb = np.asarray(B.fz[k](xs), float) - drop
    secs = [[V((x, y, z)), V((x, y, floor_z)), V((x, -y, floor_z)), V((x, -y, z))] for x, y, z in zip(xs, yb, zb)]
    P.loft(secs, 'interior', ring=False, smooth=False, closed=False)
    P.quad([secs[0][0], secs[0][3], secs[0][2], secs[0][1]], 'interior', want=(1, 0, 0))
    P.quad([secs[-1][0], secs[-1][1], secs[-1][2], secs[-1][3]], 'interior', want=(-1, 0, 0))
    # parcel shelf / bulkhead top and the dashboard
    dz = dash_z if dash_z is not None else zb[-1]
    P.box((x_front - 0.16, 0, dz - 0.05), (0.34, 2 * yb[-1] - 0.02, 0.13), 'interior', chamfer=0.03)
    P.box((x_front - 0.27, wheel[1], dz + 0.005), (0.12, 0.30, 0.07), 'interior', chamfer=0.02)          # binnacle
    if lod == 0:
        ax = V((-1, 0, 0.36)).normalized()
        torus(P, wheel, ax, 0.165, 0.016, 'interior', 18, 6)
        P.cyl(V(wheel), V(wheel) - ax * 0.22, 0.024, 0.03, 8, 'interior')
        P.box(V(wheel) - ax * 0.01, (0.03, 0.27, 0.035), 'interior', M=rot_y(-20), chamfer=0.008)
        P.box((x_front - 0.52, 0, floor_z + 0.11), (0.62, 0.20, 0.20), 'interior', chamfer=0.03)       # tunnel
    for sx, sy in seats:
        M = rot_y(-recline)
        P.box((sx + 0.20, sy, floor_z + 0.10), (0.50, seat_w, 0.13), 'interior', chamfer=0.035, smooth=False)
        cb = V((sx - 0.07, sy, floor_z + 0.43))
        P.box(cb, (0.11, seat_w, 0.62), 'interior', M=M, chamfer=0.04, taper=(1.0, 1.0))
        P.box(cb + M @ V((0.0, 0, 0.39)), (0.10, seat_w * 0.56, 0.17), 'interior', M=M, chamfer=0.035)
        if lod == 0:
            for side in (-1, 1):                                                                   # bolsters
                P.box(cb + M @ V((0.045, side * seat_w * 0.43, -0.03)), (0.10, 0.06, 0.46), 'interior', M=M, chamfer=0.025)
                P.box((sx + 0.22, sy + side * seat_w * 0.43, floor_z + 0.145), (0.44, 0.06, 0.09), 'interior', chamfer=0.025)


def wiper(P, pivot, tip, n_up, arm='trim'):
    """A wiper parked on the screen: arm from the pivot to the middle of a blade."""
    pivot, tip, up = V(pivot), V(tip), V(n_up).normalized()
    d = (tip - pivot)
    L.rail(P, [pivot + up * 0.012, pivot + d * 0.5 + up * 0.02, pivot + d * 0.62 + up * 0.016], up, 0.012, 0.008, arm)
    L.rail(P, [pivot + d * 0.24 + up * 0.008, tip + up * 0.008], up, 0.010, 0.014, arm)
    P.cyl(pivot, pivot + up * 0.02, 0.012, 0.012, 8, arm)


def plate(P, c, w=0.52, h=0.11, normal=(-1, 0, 0), up=(0, 0, 1), frame=0.006):
    """Number plate (material 'plate': the game writes the text) with a thin dark frame behind."""
    c, n, u = V(c), V(normal).normalized(), V(up).normalized()
    s = u.cross(n).normalized()
    q = [c + s * (w / 2) - u * (h / 2), c - s * (w / 2) - u * (h / 2), c - s * (w / 2) + u * (h / 2), c + s * (w / 2) + u * (h / 2)]
    P.quad(q, 'plate', want=tuple(n))
    P.box(c - n * 0.006, (0.01, w + 2 * frame, h + 2 * frame), 'trim',
          M=Matrix((tuple(n), tuple(s), tuple(u))).transposed())
    return q
