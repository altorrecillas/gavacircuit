"""Urbano Uno: three-door city hatchback (invented, unbranded) in the spirit of the small British hatchbacks of the
early 2000s: wheels at the corners, clamshell bonnet with big oval lamps, a grille of chrome slats that widens downwards,
chrome bumper strips, a screen well curved in plan, glass all round under a floating roof, broad black arch mouldings
and sills, upright tail lamps. Black with tinted glass and silver five-spoke wheels by default.

2027-01-02: redrawn from four photographs of a real car of that kind. The camera of each photograph was solved from its
wheels (circles of known size) and some twenty points seen in two or three of them, so the lines below are measured
(1-2 cm), not guessed: the first version had its glasshouse 20 cm too long at the back, a flat screen 15 cm too far
back, the bonnet and the wings 7 cm too low and a flat wall for a tail: it read as an estate car."""
import numpy as np
from rc_body import Body, Spl, smin

ID = 'urbano'
SPEC = dict(wb=2.47, track=(1.46, 1.47), R=0.305, tw=0.185, hl=1.82, hw=0.845, H=1.413, lock=36, bump=0.09)
XN, XT = 1.845, -1.752       # ends of the body; the rear bumper is a piece of its own that reaches XB
XB = -1.810
XF, XR = 1.235, -1.235


def smax(a, b, beta=45.0):
    return -smin(-np.asarray(a, float), -np.asarray(b, float), beta)


# How far every end of the car bends back from the centre line, in plan: x(y) = x(0) -/+ bow(y)
def bow_nose(y):
    return 0.30 * y ** 2 + 0.60 * np.abs(y) ** 6


def bow_tail(y):
    return 0.28 * y ** 2 + 0.50 * np.abs(y) ** 6


def bow_back(y):                                                     # the body over it: level with the bumper at the arch
    return 0.26 * y ** 2 + 0.30 * np.abs(y) ** 6


def bow_screen(y):
    return 0.52 * y ** 2


def _inv(bow):
    y = np.linspace(0.0, 1.3, 2600)
    return lambda d: np.interp(np.maximum(d, 0.0), bow(y), y)


def design():
    """Every end of the car (screen, nose, tail) is a profile on the centre line plus its bow in plan, so all the lines
    that reach it lie on one surface; along the sides each line has its own height and width."""
    roof = Spl([(1.0, 1.30), (0.55, 1.352), (0.40, 1.376), (0.20, 1.398), (0.0, 1.408), (-0.35, 1.414), (-0.75, 1.411),
                (-1.05, 1.398), (-1.25, 1.376), (-1.40, 1.352), (-1.6, 1.32)])
    screen = lambda x: 1.015 + (0.925 - np.asarray(x, float)) * 0.79
    hood = Spl([(0.3, 1.055), (0.80, 1.030), (0.95, 1.008), (1.08, 0.983), (1.23, 0.957), (1.38, 0.929), (1.50, 0.902),
                (1.61, 0.862), (1.70, 0.808), (1.76, 0.745), (1.795, 0.675), (1.815, 0.610), (1.83, 0.566), (XN, 0.535),
                (XN + 0.02, 0.50), (XN + 0.5, -0.5)])
    tail = Spl([(-1.0, 1.95), (-1.15, 1.69), (-1.27, 1.478), (-1.35, 1.352), (-1.434, 1.229), (-1.519, 1.102), (-1.600, 0.985),
                (-1.653, 0.922), (-1.688, 0.862), (-1.710, 0.785), (-1.726, 0.700), (-1.737, 0.610), (-1.744, 0.520),
                (-1.749, 0.450), (XT, 0.400), (XT - 0.02, 0.20), (XT - 0.5, -3.0)])

    def top(x):                                                    # the centre line of the car
        x = np.asarray(x, float)
        return smin(smax(smin(roof(x), screen(x), 60.0), hood(x), 110.0), tail(x), 70.0)
    side_y = Spl([(XN, 0.85), (1.55, 0.85), (XF, 0.838), (0.85, 0.832), (0.0, 0.829), (-0.85, 0.832), (XR, 0.838), (-1.55, 0.85), (XT, 0.85)])
    fn, ft = _inv(bow_nose), _inv(bow_back)

    def ye(x):
        x = np.asarray(x, float)
        return smin(smin(side_y(x), fn(XN - x), 60.0), ft(x - XT), 60.0)

    def ends(x, y, z):                                             # a line of the side meets the nose and the tail
        xh = x + bow_nose(y)
        return smin(smin(z, hood(xh) + 2.0 * np.maximum(1.05 - xh, 0.0), 60.0), tail(x - bow_back(y)), 60.0)

    def line(ys, zs, frac, over=None):
        ys, zs = Spl(ys), Spl(zs)

        def fy(x):
            return smin(ys(x), frac * ye(x), 70.0)

        def fz(x):
            x = np.asarray(x, float)
            y = fy(x)
            z = zs(x)
            if over is not None:                                   # it also climbs the screen up to the roof
                z = smax(smin(Spl(over)(x), screen(x + bow_screen(y)), 70.0), z, 110.0)
            return ends(x, y, z)
        return fy, fz
    # 1 swage of the bonnet, shoulder of the roof
    rail = line([(XN, 0.36), (1.4, 0.42), (1.0, 0.50), (0.75, 0.545), (0.45, 0.515), (0.2, 0.512), (-0.4, 0.530), (-0.9, 0.520),
                 (-1.15, 0.475), (-1.30, 0.385), (-1.45, 0.40), (XT, 0.44)],
                [(XN, 0.86), (1.5, 0.895), (1.3, 0.930), (1.0, 0.973), (0.8, 0.995), (0.4, 1.0), (0.2, 0.5), (-2, 0.5)], 0.45,
                [(1.0, 1.30), (0.5, 1.352), (0.2, 1.374), (-0.35, 1.384), (-0.9, 1.376), (-1.2, 1.360), (-1.6, 1.33)])
    # 2 foot of the swage, rain channel of the roof
    gutter = line([(XN, 0.50), (1.4, 0.55), (1.0, 0.625), (0.75, 0.655), (0.45, 0.575), (0.2, 0.572), (-0.4, 0.592), (-0.9, 0.582),
                   (-1.13, 0.540), (-1.27, 0.452), (-1.45, 0.49), (XT, 0.54)],
                  [(XN, 0.83), (1.5, 0.872), (1.3, 0.906), (1.0, 0.938), (0.8, 0.945), (0.4, 0.94), (0.2, 0.5), (-2, 0.5)], 0.64,
                  [(1.0, 1.338), (-1.6, 1.338)])
    # 3 edge of the clamshell bonnet, foot of the glass, corner of the tail
    belt = line([(XN, 0.63), (1.5, 0.655), (1.3, 0.69), (1.0, 0.728), (0.73, 0.746), (0.5, 0.737), (-0.45, 0.740), (-0.9, 0.728),
                 (-1.2, 0.692), (-1.36, 0.635), (-1.50, 0.565), (-1.65, 0.59), (XT, 0.62)],
                [(XN, 0.82), (1.5, 0.862), (1.3, 0.886), (1.0, 0.908), (0.73, 0.916), (0.5, 0.922), (-0.45, 0.962), (-1.2, 0.980),
                 (-1.6, 0.986), (-2, 0.99)], 0.79)
    # 4 wing top, shoulder under the glass
    crest = line([(XN, 0.74), (1.5, 0.765), (1.3, 0.785), (1.0, 0.794), (0.5, 0.800), (-0.5, 0.806), (-1.0, 0.800), (-1.25, 0.772),
                  (-1.45, 0.715), (-1.6, 0.68), (XT, 0.69)],
                 [(XN, 0.76), (1.5, 0.815), (1.3, 0.840), (1.0, 0.850), (0.5, 0.858), (-0.5, 0.880), (-1.2, 0.895), (-1.6, 0.89),
                  (-2, 0.89)], 0.91)
    ze = Spl([(XN, 0.505), (1.6, 0.54), (XF, 0.60), (0.5, 0.60), (-0.5, 0.61), (XR, 0.62), (-1.5, 0.58), (-1.7, 0.515), (XT, 0.485)])
    ysl = Spl([(XN, 0.86), (1.5, 0.83), (XF, 0.80), (0.0, 0.806), (XR, 0.80), (-1.5, 0.81), (XT, 0.84)])
    sill_y = lambda x: smin(ysl(x), 0.95 * ye(x), 70.0)
    # every line as a table (1 mm apart, finer at the ends): the cuts evaluate the body many thousands of times
    gr = np.geomspace(1e-7, 0.05, 400)
    X = np.unique(np.concatenate([np.linspace(XT - 0.05, XN + 0.05, 3600), np.linspace(XT, -1.60, 1600), np.linspace(1.70, XN, 1000),
                                  XN - gr, XT + gr, [XT, XN]]))

    def tab(f):
        Y = np.asarray(f(X), float)
        return lambda x: np.interp(x, X, Y)
    rail, gutter, belt, crest = [(tab(a), tab(b)) for a, b in (rail, gutter, belt, crest)]
    ye, sill_y, top = tab(ye), tab(sill_y), tab(top)

    def corners(zc):
        out = [
            ('centre', 0.0, zc,
             Spl([(XN, 0.5), (1.7, 1.6), (1.4, 3.0), (1.0, 3.0), (0.75, 1.9), (0.5, 1.8), (0.25, 3.0), (-1.2, 3.0), (-1.45, 1.6), (-1.7, 1.2), (XT, 0.5)])),
            ('rail', rail[0], rail[1],
             Spl([(XN, 0.3), (1.4, 0.25), (0.95, 0.12), (0.7, 0.35), (0.4, 0.3), (0.2, 0.11), (-1.2, 0.11), (-1.45, 0.3), (XT, 0.3)])),
            ('gutter', gutter[0], gutter[1],
             Spl([(XN, 0.3), (1.4, 0.3), (0.95, 0.14), (0.7, 0.03), (0.35, 0.018), (-1.15, 0.018), (-1.30, 0.05), (-1.42, 0.18), (-1.52, 0.36), (XT, 0.4)])),
            ('belt', belt[0], belt[1],
             Spl([(XN, 0.3), (1.4, 0.20), (1.0, 0.09), (0.78, 0.02), (-1.20, 0.02), (-1.38, 0.05), (-1.50, 0.13), (-1.62, 0.26), (XT, 0.3)])),
            ('crest', crest[0], crest[1],
             Spl([(XN, 0.2), (1.5, 0.16), (1.2, 0.13), (0.7, 0.14), (-1.0, 0.14), (-1.5, 0.15), (XT, 0.1)]), 0.004),
            ('edge', ye, ze,
             Spl([(XN, 0.06), (1.7, 0.10), (1.4, 0.3), (-1.4, 0.3), (-1.7, 0.10), (XT, 0.05)]), 0.006),
            ('sill', sill_y,
             Spl([(XN, 0.375), (1.835, 0.33), (1.78, 0.255), (1.6, 0.215), (XF, 0.195), (0.86, 0.190), (-0.87, 0.226), (XR, 0.232),
                  (-1.5, 0.265), (-1.6, 0.318), (-1.70, 0.335), (XT, 0.36)]), 0.04),
            ('floor', 0.0,
             Spl([(XN, 0.37), (1.835, 0.31), (1.78, 0.235), (1.6, 0.19), (0.0, 0.17), (-1.4, 0.19), (-1.6, 0.305), (-1.7, 0.325), (XT, 0.355)]), 0.5),
        ]
        return [tuple(tab(f) if isinstance(f, Spl) else f for f in c) for c in out]
    base = corners(None)
    with_top = lambda f: [('centre', 0.0, tab(f), base[0][3])] + base[1:]
    # the fillet of the centre line rounds its corner off: raise it until the surface itself passes through the profile
    xs = np.unique(np.concatenate([np.linspace(XT, XN, 900), np.linspace(XT, -1.60, 420), np.linspace(1.70, XN, 290)]))
    want, add = top(xs), np.zeros(len(xs))
    for _ in range(3):
        B = Body(with_top(lambda x, a=add: top(x) + np.interp(x, xs, a)), XT, XN)
        add = add + want - B.eval(xs, np.zeros(len(xs)), normals=False)[:, 2]
        add = np.clip(np.convolve(np.pad(add, 7, mode='edge'), np.hanning(17)[1:-1] / np.hanning(17).sum(), 'valid'), 0.0, 0.2)
    B = Body(with_top(lambda x: top(x) + np.interp(x, xs, add)), XT + 1e-4, XN - 1e-4)
    raw, last = B.sections, [None, None]

    def sections(x):                                               # the cuts ask for the same stations twice in a row
        k = np.asarray(x, float).tobytes()
        if last[0] != k:
            last[0], last[1] = k, raw(x)
        return last[1]
    B.sections = sections
    ev = B.eval
    B.eval = lambda x, v, normals=True, h=0.0007: ev(x, v, normals, h)      # the tail is steep: 2 mm of x are 3 cm of panel
    return B


WHEEL = dict(R=SPEC['R'], tw=SPEC['tw'], rr=0.212, style='urbano')
RA, RM = 0.364, 0.089                                       # radius of the wheel opening, width of its black moulding


def ellipse(c, a, b, rot=0.0, n=40):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    cr, sr = np.cos(np.radians(rot)), np.sin(np.radians(rot))
    x, y = a * np.cos(t), b * np.sin(t)
    Q = np.stack([c[0] + x * cr - y * sr, c[1] + x * sr + y * cr], 1)
    return np.vstack([Q, Q[:1]])


def rrect(y0, y1, z0, z1, r=0.02, n=6):
    """Rounded rectangle in a front / rear / side view, closed."""
    from rc_trim import rounded
    Q = rounded(np.array([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], float), r, True, n)
    return np.vstack([Q, Q[:1]])


def hrect(y1, z0, z1, r=0.02, n=6):
    """Left half of a rounded rectangle across the centre line [(y, z)]: open, from the centre line to the centre line."""
    from rc_trim import rounded
    return rounded(np.array([(0.0, z1), (y1, z1), (y1, z0), (0.0, z0)], float), r, False, n)


# Measured on the photographs. Front and rear views are (y, z).
LAMP_C, LAMP_A, LAMP_B, LAMP_ROT = (0.620, 0.696), 0.072, 0.119, -8.0          # glass of the headlamp, front view
RING_C, RING_A, RING_B = (0.626, 0.702), 0.089, 0.141                          # its bright frame, wider above and outside
GRILLE = [(0.0, 0.688), (0.305, 0.680), (0.405, 0.622), (0.450, 0.562), (0.0, 0.562)]
TURN = (0.538, 0.461, 0.034)                                                   # round front indicator (y, z, r)
TAIL = [(0.574, 0.908), (0.650, 0.908), (0.676, 0.668), (0.562, 0.668)]        # tail lamp
HANDLE = (-0.250, -0.470, 0.836)                                               # door handle (x0, x1, z)
DOOR_F = [(0.598, 0.916), (0.672, 0.866), (0.700, 0.780), (0.715, 0.640), (0.720, 0.480), (0.712, 0.345)]
DOOR_R = [(-0.430, 0.955), (-0.475, 0.935), (-0.512, 0.879), (-0.530, 0.798), (-0.530, 0.716), (-0.520, 0.635), (-0.492, 0.506),
          (-0.470, 0.400), (-0.466, 0.345)]


def sill_top(x):
    return np.interp(x, [-0.85, -0.40, 0.0, 0.87], [0.338, 0.336, 0.331, 0.308])


def scuttle(y):                                                                # foot of the screen, plan view
    return 0.905 - 0.36 * np.asarray(y, float) ** 2


def roof_edge(n=90):
    """The rim of the roof in plan, from the centre of the front edge to the centre of the rear one: (points, outward)."""
    from rc_trim import rounded, resample
    yf = np.linspace(0.0, 0.50, 12)
    front = np.stack([0.508 - 0.49 * yf ** 2, yf], 1)
    side = np.array([(0.345, 0.5625), (0.20, 0.570), (-0.10, 0.580), (-0.40, 0.588), (-0.80, 0.582), (-1.00, 0.566), (-1.14, 0.532),
                     (-1.270, 0.452)])
    yr = np.linspace(0.40, 0.0, 10)
    rear = np.stack([-1.338 + 0.28 * yr ** 2, yr], 1)
    r = [0.0] * 12 + [0.10] + [0.10] * 6 + [0.07] + [0.0] * 10
    P = rounded(np.vstack([front, side, rear]), r, False, 9)
    for _ in range(3):                                                         # no corners left in the long sides
        P[1:-1] = 0.25 * P[:-2] + 0.5 * P[1:-1] + 0.25 * P[2:]
    L_ = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    u = np.linspace(0.0, L_[-1], n)
    P = np.stack([np.interp(u, L_, P[:, 0]), np.interp(u, L_, P[:, 1])], 1)
    t = np.gradient(P, axis=0)
    t[0], t[-1] = (0.0, 1.0), (0.0, -1.0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    return P, np.stack([t[:, 1], -t[:, 0]], 1)


def foot_line(T):
    """The foot of the screen, from the centre line to the corner, where it swings down to meet the belt line."""
    import rc_parts as K
    y = np.linspace(0.0, 0.50, 9)
    P = [(float(scuttle(q)), float(q), 0.0) for q in y] + [(0.785, 0.585, 0.0), (0.752, 0.650, 0.0), (0.722, 0.695, 0.0)]
    P = np.array([tuple(p) for p in K.bspline(P, 22)])[:, :2]
    Q = T.plan(P, 'centre', 'belt', step=9.0)
    w = float(T.w_of(3.01))
    return np.vstack([Q[:16], soften(np.vstack([Q[16:], [[0.690, 0.35 * Q[-1, 1] + 0.65 * w], [0.655, w], [0.600, w]]]))])


def on_tail(T, pts, step=0.012):
    """A polyline drawn in the rear view [(y, z), ...] laid on the tail and its corners. Like Trim.face, but it goes by the
    outline of the car at every height, which also holds where the tail has turned into the side."""
    from rc_trim import resample
    P = resample(np.asarray(pts, float), step)
    xs = XT + np.concatenate([[2e-4], np.geomspace(4e-4, 0.56, 260)])
    zc = T.B.eval(xs, np.zeros(len(xs)), normals=False)[:, 2]
    out = []
    for y, z in P:
        v = T.B.v_where(xs, z, 1, 0.0, 5.2)
        p = T.B.eval(xs, v, normals=False)
        ok = np.abs(p[:, 2] - z) < 2e-3
        q = np.concatenate([[0.0], np.maximum.accumulate(p[ok, 1] + 1e-7 * np.arange(1, ok.sum() + 1))])
        x0 = float(np.interp(z, zc, xs)) if z > zc[0] else xs[0]              # ... on the centre line
        out.append((np.interp(y, q, np.r_[x0, xs[ok]]), np.interp(y, q, np.r_[0.0, v[ok]])))
    out = np.array(out)
    return np.stack([out[:, 0], T.w_of(out[:, 1])], 1)


def belt_strip(T, n=1):
    """The line under the glass: along the side from the doors, round the corner and across the tailgate."""
    x = np.linspace(0.600, -1.470, 60 // n)
    side = np.stack([x, T.w_of(np.full(len(x), 3.01))], 1)
    e = T.B.eval([-1.470], [3.01], normals=False)[0]
    y = np.array([0.562, 0.540, 0.505, 0.46, 0.40, 0.32, 0.24, 0.16, 0.08, 0.0])[::n]
    if y[-1]:
        y = np.append(y, 0.0)
    back = on_tail(T, np.stack([y, e[2] + (1.000 - e[2]) * (1 - (y / 0.60) ** 2)], 1), 0.02 * n)
    return np.vstack([side, back])


def trims(T, lod):
    from rc_trim import rounded
    hi = lod == 0
    B = T.B
    front = dict(x_lo=1.42, x_hi=XN - 0.002)
    rear = dict(x_lo=-1.24, x_hi=XT + 0.002)
    lowf = dict(x_a=T.xs[0], x_b=1.45)                                            # (right to the end of the mesh: closing() goes on from there)

    def plan_edge(s):                                                          # a line parallel to the rim of the roof
        P, o = roof_edge()
        Q = P - o * s
        Q[:, 1] = np.maximum(Q[:, 1], 0.0)
        v = B.v_where(Q[:, 0], Q[:, 1], 0, 0.0, 2.0)
        return np.stack([Q[:, 0], T.w_of(v)], 1)

    def skirt(pts, low, x_arch):
        """The matt black lower part of a bumper: everything under the line pts [(y, z), ...], which ends under the moulding."""
        P = T.low(np.array(pts, float), v1='floor', **low)
        w9 = T.W + 0.4
        end = np.array([[x_arch, P[-1, 1]], [x_arch, w9], [P[0, 0], w9]])
        T.region(np.vstack([P, end]), mat='trim')
    # ---- underbody, sills, bumper skirts, wheel arches with their black mouldings
    T.region(T.quad([(1.80, 6.25), (-1.77, 6.25), (-1.77, 7.3), (1.80, 7.3)]), mat='trim')
    T.region(T.quad([(-1.30, 5.5), (-1.77, 5.5), (-1.77, 6.4), (-1.30, 6.4)]), mat='trim')       # (behind the skirt of the rear bumper)
    xs = np.linspace(0.95, -0.95, 60)
    st = T.side(np.stack([xs, sill_top(xs) - 0.004], 1))
    w9 = T.W + 0.4
    T.region(np.vstack([st, [[-0.95, w9], [0.95, w9]]]), mat='trim')
    skirt([(0.0, 0.272), (0.369, 0.272), (0.590, 0.277), (0.640, 0.296), (0.668, 0.322), (0.690, 0.334)], lowf, 1.45)
    T.arch(XF, SPEC['R'], RA, 0.60, flare=(RM - 0.012, 'trim'))
    T.arch(XR, SPEC['R'], RA, 0.60, flare=(RM - 0.012, 'trim'))
    # ---- glasshouse: black all round from the belt line up, the roof panel floats on it
    foot = foot_line(T)
    w0 = -0.4
    strip = belt_strip(T)
    T.region(np.vstack([[[foot[0, 0], w0]], foot, strip[1:], [[strip[-1, 0], w0]]]), mat='frit')
    roof = plan_edge(0.028)
    T.region(np.vstack([[[roof[0, 0], w0]], roof, [[roof[-1, 0], w0]]]), mat='paint2')
    yy = np.linspace(0.0, 0.560, 12)
    lo = T.plan(np.stack([scuttle(yy) - 0.030, yy], 1), 'centre', 'gutter')
    up = T.plan(np.stack([0.500 - 0.49 * yy[::-1] ** 2, yy[::-1]], 1), 'centre', 'gutter')
    vg = float(np.atleast_1d(T.w_of(np.array([1.90])))[0])
    for Q in (lo, up):
        Q[:, 1] = np.minimum(Q[:, 1], vg)
    T.region(np.vstack([[[lo[0, 0], w0]], lo, up, [[up[-1, 0], w0]]]), mat='glass')
    side = dict(top=2.0, bottom=3.0)
    T.region(T.side(shut(rounded(np.array([(0.548, 0.948), (0.452, 1.094), (0.372, 1.202), (0.275, 1.318), (-0.424, 1.318), (-0.424, 0.984)]),
                                 [0.02, 0.0, 0.0, 0.03, 0.012, 0.012])), **side), mat='glass')
    T.region(T.side(shut(rounded(np.array([(-0.478, 0.986), (-0.478, 1.318), (-1.135, 1.318), (-1.190, 1.224), (-1.275, 1.006)]),
                                 [0.012, 0.012, 0.05, 0.0, 0.04])), **side), mat='glass')
    T.centred(T.face(rounded(np.array([(0.0, 1.330), (0.395, 1.330), (0.490, 1.024), (0.0, 1.030)]), [0, 0.03, 0.06, 0], False),
                     v1='belt', **rear), mat='glass')
    # ---- flank: the black slatted piece behind the wing with the orange repeater
    T.region(T.side(shut(rounded(np.array([(0.956, 0.765), (0.918, 0.806), (0.765, 0.806), (0.765, 0.765)]), [0.012, 0.014, 0.018, 0.018]))),
             mat='trim')
    T.region(T.side(ellipse((0.789, 0.786), 0.034, 0.018)), mat='indicator')
    # ---- nose: grille of chrome slats in the bonnet, bumper strips, round indicators, lower intake, lamps
    g = np.array(GRILLE)
    T.centred(T.face(rounded(g, [0, 0.045, 0.05, 0.02, 0], False), **front), mat='chrome')
    gi = np.array([(0.0, 0.672), (0.297, 0.664), (0.387, 0.614), (0.424, 0.574), (0.0, 0.574)])
    T.hole_c(T.face(rounded(gi, [0, 0.04, 0.045, 0.012, 0], False), **front),
             wall=dict(dir=(-1, 0, 0), rows=[(0.010, 'chrome'), (0.055, 'trim')], cap='grille', lip=0.004))
    T.region(T.low(hrect(0.405, 0.452, 0.504, 0.018), **lowf), mat='trim')
    T.region(T.low(hrect(0.470, 0.290, 0.345, 0.02), **lowf), mat='grille')
    ty, tz, tr = TURN
    T.region(T.low(ellipse((ty, tz), tr + 0.006, tr + 0.006), **lowf), mat='chrome')
    T.pocket(T.low(ellipse((ty, tz), tr, tr), **lowf), depth=0.022, wall='chrome', floor='indicator')
    T.region(T.face(ellipse(RING_C, RING_A, RING_B, LAMP_ROT), **front), mat='chrome')
    T.pocket(T.face(ellipse(LAMP_C, LAMP_A, LAMP_B, LAMP_ROT), **front), depth=0.070, wall='chrome', floor='chrome')
    # ---- tail: lamps in bright frames, plate recess
    t = np.array(TAIL)
    c = t.mean(0)

    def lamp(z0, z1, k=0.88):                                                   # a slice of the lamp between two heights
        q = c + (t - c) * [k, 0.95]
        yi = lambda z: np.interp(z, [q[3, 1], q[0, 1]], [q[3, 0], q[0, 0]])
        yo = lambda z: np.interp(z, [q[2, 1], q[1, 1]], [q[2, 0], q[1, 0]])
        return shut(rounded(np.array([(yi(z1), z1), (yo(z1), z1), (yo(z0), z0), (yi(z0), z0)]), 0.014))
    T.region(on_tail(T, shut(rounded(t, 0.026))), mat='chrome')
    T.region(on_tail(T, lamp(0.674, 0.902)), mat='taillight')
    T.region(on_tail(T, lamp(0.806, 0.893, 0.72)), mat='brakelight')
    T.region(on_tail(T, lamp(0.771, 0.785, 0.72)), mat='reverselight')
    T.hole_c(T.face(rounded(np.array([(0.0, 0.896), (0.255, 0.896), (0.284, 0.868), (0.284, 0.730), (0.0, 0.730)]), 0.018, False), **rear),
             wall=dict(dir=(1, 0, 0), rows=[(0.014, 'paint')], cap='paint', lip=0.006))
    if hi:
        # shut lines: door; clamshell bonnet (along the scuttle, down the wing to the arch, round the nose over the
        # bumper); tailgate; rear bumper
        T.gap(np.vstack([T.side(rounded(np.array(DOOR_F), 0.05, False), top=3.0),
                         T.side(rounded(np.array([(0.712, 0.340), (0.690, 0.3255), (0.0, 0.3455), (-0.440, 0.3505)]), 0.012, False)),
                         T.side(np.array(DOOR_R[::-1]), top=3.0)]))
        y = np.linspace(0.0, 0.64, 10)
        back = T.plan(np.stack([0.964 - 0.105 * y ** 2, y], 1), 'centre', 'belt', step=9.0)
        down = T.side(np.array([(0.897, 0.884), (0.920, 0.860), (0.950, 0.825), (1.027, 0.738), (1.100, 0.660), (1.13, 0.625)]), top=3.0, step=9.0)
        T.gap(soften(np.vstack([[[back[0, 0], -0.2]], back, [[0.912, 0.5 * (back[-1, 1] + down[0, 1])]], down])))
        g = T.low(np.array([(0.0, 0.512), (0.30, 0.513), (0.60, 0.518), (0.76, 0.524)]), v0=4.0, v1='sill', **lowf)
        T.gap(g[max(0, int((g[:, 0] > T.xs[0] - 1e-6).sum()) - 1):])                # (from the end of the mesh: nearer the middle all its points are one)
        T.gap(T.face(rounded(np.array([(0.552, 0.978), (0.552, 0.800), (0.540, 0.650), (0.500, 0.622), (0.0, 0.622)]), [0, 0.05, 0.03, 0.03, 0],
                             False), **rear))


def shut(P):
    """A closed outline with its first point repeated, so that its last side is sampled along the panel like the others."""
    return np.vstack([P, P[:1]])


def soften(P, n=2):
    """Round the corners of an open polyline (Chaikin), its ends stay."""
    P = np.asarray(P, float)
    for _ in range(n):
        a, b = P[:-1], P[1:]
        Q = np.stack([0.75 * a + 0.25 * b, 0.25 * a + 0.75 * b], 1).reshape(-1, 2)
        P = np.vstack([P[:1], Q[1:-1], P[-1:]])
    return P


def closing(B, T, buf):
    """Both ends of the car come to a point on the centre line, and the mesh stops 0.1-0.2 mm before it, where the body is
    already 4-5 cm wide. What is left is closed by carrying the edge of the mesh across to the other half, with the
    gaps, recesses and materials it has: a plain strip left a patch in the gap over the bumper."""
    from rc_lib import SLOT_NAMES
    v, n, t, m = buf.arrays()
    w = np.unique(np.round(v / 2e-5).astype(np.int64), axis=0, return_inverse=True)[1].ravel()       # same place, same point
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    mat = np.tile(m, 3)
    we = np.sort(w[e], 1)
    _, inv, count = np.unique(we[:, 0] * (int(w.max()) + 1) + we[:, 1], return_inverse=True, return_counts=True)
    edge = (count[inv.ravel()] == 1) & (we[:, 0] != we[:, 1])
    for x, sg in ((T.xs[0], 1.0), (T.xs[-1], -1.0)):
        wide = B.eval(np.full(60, x), np.linspace(0.0, 6.0, 60), normals=False)[:, 1].max() + 3e-3
        near = (v[:, 0] * sg > x * sg - 0.08) & (v[:, 1] < wide) & (v[:, 1] > 1e-6)
        k = np.nonzero(edge & near[e].all(1))[0]
        a, b = e[k, 0], e[k, 1]
        p = np.concatenate([v[a], v[b], v[a], v[b]])
        nn = np.concatenate([n[a], n[b], n[a], n[b]])
        c = len(k)
        p[2 * c:, 1] = 0.0
        nn[:, 1] = 0.0                                                         # on the centre line they look straight ahead
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        i = np.arange(c)
        buf.add(p, nn, np.concatenate([np.stack([i + c, i, i + 2 * c], 1), np.stack([i + c, i + 2 * c, i + 3 * c], 1)]),
                [SLOT_NAMES[q] for q in np.tile(mat[k], 2)])


def contour(B, z, ys, nose=True):
    """Where the outline of an end of the car passes at the height z: points and normals for the given y (from the
    centre line outwards). Bars, slats and plates of the bumpers follow it."""
    d = np.concatenate([[1e-5], np.geomspace(1e-4, 0.55, 260)])
    xs = B.x1 - d if nose else B.x0 + d
    v = B.v_where(xs, z, 1, 0.0, 6.0)
    p = B.eval(xs, v, normals=False)
    ok = np.abs(p[:, 2] - z) < 2e-3
    xs, v, y = xs[ok], v[ok], np.maximum.accumulate(p[ok, 1] + 1e-7 * np.arange(ok.sum()))
    ys = np.asarray(ys, float)
    pos, nrm = B.eval(np.interp(ys, y, xs), np.interp(ys, y, v))
    pos[:, 1] = ys
    flat = ys < 0.02                                         # on the centre line the normal has no side component
    nrm[flat, 1] = 0.0
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    return pos, nrm


def sheet(P, rows, mname, ref):
    """An open skin through rows of points, seen from the side away from the point ref(centre of a face)."""
    faces = P.loft([[tuple(q) for q in r] for r in rows], mname, ring=False, smooth=True, closed=False)
    d = 0.0
    for f in faces:
        f.normal_update()
        c = f.calc_center_median()
        d += f.normal.dot(c - ref(c)) * f.calc_area()
    if d < 0:
        for f in faces:
            f.normal_flip()
    return faces


def number_plate(P, c, n, up, hi, w=0.52, h=0.11, rim=0.006):
    """Number plate (the game writes the text) inside a dark frame flush with it, both in small squares. A dent moves
    corners, not faces: in one piece, with the frame a millimetre behind, the frame came out through the plate."""
    from rc_lib import V
    c, n, u = V(*c), V(*n).normalized(), V(*up).normalized()
    s = u.cross(n).normalized()
    nx, ny = (10, 3) if hi else (4, 1)
    at = lambda a, b, d: c + s * (a * w / 2) + u * (b * h / 2) + n * d
    P.grid([[at(a, b, 0.0) for a in np.linspace(-1, 1, nx + 1)] for b in np.linspace(-1, 1, ny + 1)], 'plate', tuple(n), smooth=False)
    ring = [(a, -1.0) for a in np.linspace(-1, 1, nx + 1)] + [(1.0, b) for b in np.linspace(-1, 1, ny + 1)[1:]]
    ring += [(-a, -b) for a, b in ring[1:]]
    ka, kb = 1 + 2 * rim / w, 1 + 2 * rim / h
    for f in sheet(P, [[at(a * i, b * j, d) for a, b in ring] for i, j, d in ((ka, kb, -0.011), (ka, kb, 0.0), (1.0, 1.0, 0.0))], 'trim',
                   lambda q: c - n * 0.05):
        f.smooth = False


def bar(P, pos, nrm, h, depth, mname, off=0.0, ends=0.012, n=8, cap=(False, True)):
    """A bright bar with a rounded face that follows a line on the body: h high, standing `depth` proud of it."""
    import rc_parts as K
    V = K.V
    pos, nrm = np.asarray(pos, float), np.asarray(nrm, float)
    if cap[1] and n > 5:
        s = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pos, axis=0), axis=1))])
        tip = s[-1] - ends * np.array([1.0, 0.72, 0.48, 0.28, 0.13, 0.03, 0.0])
        q = np.concatenate([s[s < tip[0] - 1e-3], tip])
        pos, nrm = (np.stack([np.interp(q, s, a[:, i]) for i in range(3)], 1) for a in (pos, nrm))
    pos = [V(p) for p in pos]
    nrm = [V(q) for q in nrm]
    k = len(pos)
    secs = []
    for i in range(k):
        t = (pos[min(i + 1, k - 1)] - pos[max(i - 1, 0)]).normalized()
        u = nrm[i].cross(t).normalized()
        u = u if u.z >= 0 else -u
        c = pos[i] + nrm[i] * off
        # the outer end closes with a quarter of an ellipse
        d = (pos[-1] - pos[i]).length
        e = 1.0 if not cap[1] or d > ends else max(0.12, (1 - (1 - d / ends) ** 2) ** 0.5)
        secs.append([c + u * (h / 2 * e * np.cos(a)) + nrm[i] * (depth * e * np.sin(a)) for a in np.linspace(0, np.pi, n)]
                    + [c - u * (h / 2 * e) - nrm[i] * 0.01, c + u * (h / 2 * e) - nrm[i] * 0.01])
    P.loft(secs, mname, caps=cap, smooth=True, closed=True)


def bead(P, T, Q, w, h, mname, closed=True, n=5):
    """A half-round frame along a curve of the parameter plane."""
    import rc_parts as K
    V = K.V
    from rc_trim import resample
    Q = T._fwd(Q)
    if closed and np.linalg.norm(Q[0] - Q[-1]) < 1e-6:
        Q = Q[:-1]
    # long steps would leave the bead under the skin where it turns a corner
    Q = T._back(resample(Q, 0.045 if T.lod == 0 else 0.15, closed))
    p, nn = T.xyz(Q)
    k = len(p)
    secs = []
    for i in range(k + (1 if closed else 0)):
        i %= k
        a, b = (p[(i + 1) % k], p[i - 1]) if closed else (p[min(i + 1, k - 1)], p[max(i - 1, 0)])
        t, m = V(a - b).normalized(), V(nn[i])
        u = m.cross(t).normalized()
        secs.append([V(p[i]) + u * (w / 2 * np.cos(f)) + m * (h * np.sin(f)) for f in np.linspace(0, np.pi, n)]
                    + [V(p[i]) - m * 0.004])
    P.loft(secs, mname, caps=(not closed, not closed), smooth=True, closed=True)


def swell(s):
    """How far the roof panel stands over the body at the distance s from its rim."""
    t = np.clip(1.0 - np.asarray(s, float) / 0.100, 0.0, 1.0)
    return 0.0215 * t * t * (3 - 2 * t) - 0.0004


def helmet(P, B, lod):
    """The rim of the roof: the panel swells towards its edge and overhangs the glass, like the brim of a helmet."""
    E, o = roof_edge(74 if lod == 0 else 24)
    rows = []
    for s in (0.100, 0.080, 0.062, 0.046, 0.032, 0.020, 0.010) if lod == 0 else (0.10, 0.05, 0.012):
        Q = E - o * s
        Q[:, 1] = np.maximum(Q[:, 1], 0.0)
        p, n = B.eval(Q[:, 0], B.v_where(Q[:, 0], Q[:, 1], 0, 0.0, 2.0))
        rows.append(p + n * (swell(s) - 0.0015 * (s < 0.015)))
    O = np.concatenate([o, np.zeros((len(o), 1))], 1)
    up = np.array([0.0, 0.0, 1.0])
    low, _ = B.eval(E[:, 0], B.v_where(E[:, 0], E[:, 1], 0, 0.0, 2.0))         # the glass right under the rim
    for out, dz in ((0.0115, 0.012), (0.0135, 0.004), (0.0135, -0.006), (0.0115, -0.0125), (0.0070, -0.0155), (-0.010, -0.014), (-0.014, 0.004)) if lod == 0 else (
            (0.0125, 0.006), (0.0115, -0.0125), (-0.010, -0.014), (-0.014, 0.004)):        # (the last one closes it against the glass)
        rows.append(low + O * out + up * dz)
    for r in rows:
        r[0, 1] = r[-1, 1] = 0.0
    sheet(P, rows, 'paint2', lambda c: type(c)((min(max(c.x, -1.0), 0.1), min(c.y, 0.2), 1.25)))


def flank(B, x, z, off):
    """Points of the side at (x, z), moved `off` outwards."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    p = B.eval(x, B.v_where(x, z, 1, B.line('crest'), B.line('sill')), normals=False)
    p[:, 2] = z
    p[:, 1] += off
    return p


class Rear:
    """The rear bumper: a section swept along its outline in plan, from the centre line round the corner to the arch. It is
    a skin of its own and not a fold of the body, so its mesh runs along the shelf under the tailgate and the reflections
    stay clean. Section: how far inside the outline it is at every height."""
    SEC = Spl([(0.610, -0.085), (0.600, -0.062), (0.591, -0.036), (0.580, -0.017), (0.564, -0.006), (0.540, -0.001), (0.500, 0.0),
               (0.430, -0.003), (0.370, -0.010), (0.335, -0.018), (0.312, -0.030), (0.300, -0.050), (0.296, -0.085)])

    def __init__(self, B):
        fn = _inv(bow_tail)
        d = np.concatenate([[0.0], np.geomspace(1e-5, 0.36, 700)])
        x = XB + d
        y = smin(fn(d), np.interp(x, [XB, -1.55, XR], [0.850, 0.850, 0.8395]), 60.0)
        y[0] = 0.0
        L_ = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
        self.L, self.x, self.y = L_, x, y
        tx, ty = np.gradient(x, L_), np.gradient(y, L_)
        self.nx, self.ny = -ty, tx
        self.nx[0], self.ny[0] = -1.0, 0.0

    def end(self, z):
        """Where the outline meets the wheel opening at the height z."""
        r = RA + 0.004
        xe = XR - np.sqrt(np.maximum(r * r - (np.asarray(z, float) - SPEC['R']) ** 2, 0.02))
        return np.interp(xe, self.x, self.L)

    def at(self, u, z, off=0.0):
        """Points [n, 3] and plan normals at the arc length u and the height z."""
        u, z = np.broadcast_arrays(np.asarray(u, float), np.asarray(z, float))
        f = lambda a: np.interp(u, self.L, a)
        nx, ny = f(self.nx), f(self.ny)
        k = np.hypot(nx, ny)
        d = self.SEC(z) + off
        # near the arch the bumper lies flush with the side
        return np.stack([f(self.x) + nx / k * d, f(self.y) + ny / k * d, z], -1), np.stack([nx / k, ny / k, np.zeros(u.shape)], -1)

    def across(self, y, z, off=0.0):
        return self.at(np.interp(np.asarray(y, float), self.y, self.L), z, off)

    def build(self, P, lod):
        n = 34 if lod == 0 else 10
        t = np.linspace(0.0, 1.0, n)
        # the paint ends a little lower at the centre; beside the wheel it runs under the moulding of the arch
        zb = np.interp(t, [0.0, 0.25, 0.60, 0.80, 1.0], [0.340, 0.340, 0.350, 0.358, 0.362])
        zb = np.convolve(np.pad(zb, 2, mode='edge'), np.ones(5) / 5, 'valid') if lod == 0 else zb
        top = (0.608, 0.603, 0.597, 0.590, 0.581, 0.570) if lod == 0 else (0.604, 0.590, 0.570)
        low = (0.0, 0.25, 0.5, 0.75, 1.0) if lod == 0 else (0.5, 1.0)

        def row(z):
            p, _ = self.at(t * float(self.end(z[-1])), z)
            p[0, 1] = 0.0
            q = p[-1:] + [[0.0, -0.040, 0.0]]                                  # it turns in round the wheel opening
            return np.vstack([p, q])
        rows = [row(np.full(n, z)) for z in top] + [row(0.566 + (zb - 0.566) * k) for k in low]
        z2 = (0.0, 0.3, 0.6, 0.8, 0.92, 1.0) if lod == 0 else (0.0, 0.7, 1.0)
        ref = lambda c: type(c)((-1.30, min(c.y, 0.45), 0.44))
        sheet(P, rows, 'paint', ref)
        sheet(P, [row(zb + (0.297 - zb) * k) for k in z2], 'trim', ref)


def mouldings(P, B, R, lod):
    """The broad matt mouldings of the wheel arches and the sill between them, standing proud of the paint. They keep their
    width right down to the black skirts: a first length on the wing, and another on the bumper, which comes off with it."""
    prof = [(0.006, -0.030), (0.0, 0.004), (0.004, 0.011), (0.022, 0.0155), (0.050, 0.0140), (0.074, 0.0085), (0.086, 0.0025), (RM + 0.002, -0.004)]
    if lod:
        prof = [prof[0], prof[1], prof[3], prof[7]]

    def front(x, z, off):
        p, n = B.eval(x, B.v_where(x, z, 1, B.line('crest'), B.line('sill')))
        return p + n * off[:, None]

    def rear(x, z, off):
        return R.at(np.interp(x, R.x, R.L), z, off)[0]
    for xc, sg, zj, skin in ((XF, 1, 0.5235, front), (XR, -1, 0.6105, rear)):
        wing, bump = [], []
        for dr, off in prof:
            r = RA + dr
            a0 = np.arcsin((zj - SPEC['R']) / r)
            a = np.linspace(a0 + 0.0015 / r, np.pi + 0.21, 36 if lod == 0 else 12)
            wing.append(flank(B, xc + sg * r * np.cos(a), SPEC['R'] + r * np.sin(a), off))
            a = np.linspace(0.02, a0 - 0.0015 / r, 14 if lod == 0 else 5)
            k = np.clip((a - a[0]) * r / 0.07, 0.0, 1.0)                       # it dies away into the skirt
            bump.append(skin(xc + sg * r * np.cos(a), SPEC['R'] + r * np.sin(a), (off + 0.004) * k * k * (3 - 2 * k) - 0.004 if off > 0 else off + 0 * a))
        for rows in (wing, bump):
            sheet(P, rows, 'trim', lambda c, xc=xc: type(c)((xc, 0.55, 0.45)))
    xs = np.linspace(0.872, -0.872, 30 if lod == 0 else 8)
    zt = sill_top(xs)
    zb = B.eval(xs, np.full(len(xs), B.line('sill')), normals=False)[:, 2]
    prof = [(0.0, -0.003), (0.004, 0.005), (0.012, 0.0095), (0.030, 0.0115)] if lod == 0 else [(0.0, -0.002), (0.012, 0.0095)]
    rows = [flank(B, xs, zt - d, off) for d, off in prof] + [flank(B, xs, zb + 0.03, 0.0115), flank(B, xs, zb + 0.004, 0.004)]
    low = rows[-1].copy()
    low[:, 1] -= 0.05
    low[:, 2] -= 0.008
    sheet(P, rows + [low], 'trim', lambda c: type(c)((c.x, 0.5, 0.35)))


def parts(B, T, lod):
    import rc_lib as L
    import rc_parts as K
    from rc_trim import rounded
    V = K.V
    hi = lod == 0
    S, M = L.Parts(), L.Parts()
    front = dict(x_lo=1.42, x_hi=XN - 0.002)
    rear = dict(x_lo=-1.24, x_hi=XT + 0.002)
    helmet(S, B, lod)
    R = Rear(B)
    mouldings(S, B, R, lod)
    # ---- headlamps: a bright frame; behind the glass the big bowl with the main beam below, the small one above
    if hi:
        bead(S, T, T.face(ellipse(RING_C, RING_A - 0.005, RING_B - 0.005, LAMP_ROT, 44), **front), 0.012, 0.0045, 'chrome')
        bead(S, T, T.face(ellipse(LAMP_C, LAMP_A + 0.002, LAMP_B + 0.002, LAMP_ROT, 44), **front), 0.007, 0.0040, 'chrome')
    nose_p = lambda y_, z_: [q[0] for q in contour(B, z_, [y_])]
    p, n = nose_p(0.606, 0.655)
    ax = (V(n) + V((1.6, 0.0, 0.0))).normalized()
    c0 = V(p) - V(n) * 0.052
    S.revolve([(0.0, -0.030), (0.034, -0.026), (0.058, -0.002), (0.064, 0.020)], c0, ax, 20 if hi else 10, 'chrome')
    S.cyl(c0 + ax * -0.018, c0 + ax * 0.008, 0.036, 0.036, 16 if hi else 8, 'headlight', caps=(False, True))
    heads = [[round(float(c), 3) for c in p]]
    p, n = nose_p(0.637, 0.765)
    ax2 = (V(n) + V((1.2, 0.0, 0.0))).normalized()
    c2 = V(p) - V(n) * 0.045
    S.revolve([(0.0, -0.016), (0.022, -0.012), (0.036, 0.004), (0.039, 0.016)], c2, ax2, 16 if hi else 8, 'chrome')
    S.cyl(c2 + ax2 * -0.010, c2 + ax2 * 0.004, 0.019, 0.019, 12 if hi else 6, 'headlight', caps=(False, True))
    # ---- grille: frame and slats that follow the bow of the nose; bars of the bumper; plates
    ny = 15 if hi else 5
    if hi:
        g = rounded(np.array(GRILLE), [0, 0.045, 0.05, 0.02, 0], False)
        g = c_shrink(g, 0.008)
        bead(S, T, T.face(g[:-1], **front), 0.015, 0.006, 'chrome', closed=False)
        for z, y1 in ((0.590, 0.410), (0.6135, 0.388), (0.637, 0.345), (0.6585, 0.302)):
            bar(S, *contour(B, z, np.linspace(0.0, y1, ny)), 0.0135, 0.007, 'chrome', off=-0.010, n=6)
    bar(S, *contour(B, 0.489, np.linspace(0.0, 0.392, ny)), 0.022, 0.016, 'chrome', ends=0.02, n=8 if hi else 4)
    if hi:
        bar(S, *contour(B, 0.463, np.linspace(0.0, 0.372, ny)), 0.011, 0.010, 'chrome', n=6)
    bar(S, *contour(B, 0.384, np.linspace(0.285, 0.628, ny)), 0.046, 0.026, 'chrome', ends=0.03, n=9 if hi else 4, cap=(True, True))
    R.build(S, lod)
    ys = np.linspace(0.0, 0.640, 24 if hi else 7)
    bar(S, *R.across(ys, 0.497 - 0.020 * np.interp(ys, [0.3, 0.64], [0.0, 1.0])), 0.046, 0.024, 'chrome', ends=0.035, n=9 if hi else 4)
    number_plate(M, (XN + 0.014, 0, 0.383), (1, 0, 0), (0, 0, 1), hi)
    if hi:
        M.box((XN - 0.010, 0, 0.383), (0.028, 0.40, 0.07), 'trim')
    pt, nt = contour(B, 0.795, [0.0], False)
    nt = V(nt[0])
    number_plate(M, V(pt[0]) - nt * 0.001, nt, (nt.z, 0, -nt.x), hi)
    ys = np.linspace(0.0, 0.272, 12 if hi else 4)                              # the grip over it, its ends turned down
    pb = [contour(B, 0.885 - 0.014 * (y_ / 0.272) ** 4, [y_], False) for y_ in ys]
    bar(S, np.array([q[0][0] for q in pb]), np.array([q[1][0] for q in pb]), 0.040, 0.022, 'chrome', ends=0.03, n=8 if hi else 4)
    # ---- bright strip under the glass, all the way round; the seal at the foot of the screen that carries it on
    bead(S, T, belt_strip(T, 1 if hi else 4), 0.0125, 0.005, 'chrome', closed=False, n=5 if hi else 3)
    if hi:
        bead(S, T, foot_line(T), 0.009, 0.004, 'chrome', closed=False)
    # ---- fog lamp of the tail, third brake light in the brim of the roof, frames of the tail lamps
    pf, nf = R.across([0.0], 0.432)
    M.cyl(V(pf[0]), V(pf[0]) + V(nf[0]) * 0.008, 0.024, 0.022, 16 if hi else 8, 'chrome')
    M.cyl(V(pf[0]) + V(nf[0]) * 0.006, V(pf[0]) + V(nf[0]) * 0.011, 0.018, 0.016, 14 if hi else 8, 'taillight')
    if hi:
        bead(S, T, on_tail(T, shut(rounded(np.array(TAIL), 0.026))), 0.007, 0.0045, 'chrome')
    # (the brake light looks back from the edge of the brim: lying on top of it, it was seen from the front)
    ys = np.linspace(-0.165, 0.165, 13 if hi else 5)
    f = np.sqrt(np.maximum(1 - (ys / 0.168) ** 2, 0.03))
    xe = -1.338 + 0.28 * ys ** 2
    ze = B.eval(xe, B.v_where(xe, np.abs(ys), 0, 0.0, 2.0), normals=False)[:, 2]
    rows = []
    for k, out in ((1.0, 0.0095), (0.75, 0.0160), (0.0, 0.0185), (-0.75, 0.0160), (-1.0, 0.0095)):
        rows.append(np.stack([xe - out, ys, ze + 0.0005 + k * 0.0115 * f], 1))
    sheet(M, rows, 'brakelight', lambda c: c + V((1, 0, 0)))
    # ---- aerial
    if hi:
        M.cyl((-1.100, 0, 1.392), (-1.112, 0, 1.424), 0.017, 0.009, 10, 'trim')
        M.cyl((-1.110, 0, 1.420), (-1.205, 0, 1.615), 0.0045, 0.0022, 6, 'trim')
    # ---- slats of the side piece, mirrors, door handles
    if hi:
        for z in (0.7755, 0.786, 0.7965):
            x0 = 0.9440 - (z - 0.770) * 0.55
            q = flank(B, np.linspace(x0, 0.826, 6), np.full(6, z), 0.0)
            _, nq = B.eval(q[:, 0], B.v_where(q[:, 0], q[:, 2], 1, B.line('crest'), B.line('sill')))
            bar(S, q, nq, 0.0055, 0.004, 'frit', n=5, ends=0.006, cap=(True, True))
        q = ellipse((0.789, 0.786), 0.034, 0.018, 0, 20)
        bead(S, T, T.side(q), 0.006, 0.003, 'trim')
        mirror(S, (0.492, 0.756, 0.858), (0.390, 0.880, 0.950))
        x0, x1, z = HANDLE
        xh = np.linspace(x0, x1, 15)
        q = flank(B, xh, np.full(15, z), 0.0)
        _, nq = B.eval(xh, B.v_where(xh, q[:, 2], 1, B.line('crest'), B.line('sill')))
        k = np.linspace(-1, 1, 15)
        bar(S, q + nq * (0.021 * (1 - np.abs(k) ** 5))[:, None], nq, 0.024, 0.010, 'chrome', ends=0.014, n=8, cap=(True, True))
    else:
        mirror(S, (0.492, 0.756, 0.858), (0.390, 0.880, 0.950), n=8)
    # ---- filler flap, only on the left
    if hi:
        a = np.linspace(2 * np.pi, 0, 41)                                      # (this way round its faces look out)
        q = flank(B, -0.960 + 0.080 * np.cos(a), 0.845 + 0.080 * np.sin(a) * 0.86, 0.0)
        v = B.v_where(q[:, 0], q[:, 2], 1, 3.1, B.line('sill'))
        q, nq = B.eval(q[:, 0], v)
        L.rail(M, [V(a_) for a_ in q], [V(b_) for b_ in nq], 0.0035, 0.0012, 'trim', caps=(False, False))
    # ---- wipers: two on the screen, one on the rear window
    if hi:
        for y0, y1 in ((0.36, -0.17), (-0.20, -0.53)):
            # (not K.wiper: the screen is bowed, and a straight blade sank into the middle of it)
            x0, x1 = float(scuttle(y0)) - 0.016, float(scuttle(y1)) - 0.052

            def on_glass(t, h):
                y = y0 + (y1 - y0) * t
                q, nq = K.on_top(B, x0 + (x1 - x0) * t, abs(y), 0.0, 3.0)
                nq = V((nq[0], nq[1] * np.sign(y), nq[2])).normalized()
                return V((q[0], y, q[2])) + nq * h, nq
            for ts, hs, w, h in (((0.0, 0.17, 0.33, 0.5, 0.62), (0.012, 0.015, 0.018, 0.020, 0.016), 0.012, 0.008),
                                 (np.linspace(0.24, 1.0, 8), (0.008,) * 8, 0.010, 0.014)):
                q = [on_glass(t, k) for t, k in zip(ts, hs)]
                L.rail(M, [c for c, _ in q], [c for _, c in q], w, h, 'trim')
            q, nq = on_glass(0.0, 0.0)
            M.cyl(q, q + nq * 0.02, 0.012, 0.012, 8, 'trim')
        pa, na = contour(B, 1.040, [0.0, 0.40], False)
        K.wiper(M, V(pa[0]), V(pa[1]) + V((0.006, 0, 0.012)), V(na[0]))
    # ---- exhaust (one, to the right), cabin
    ey = -0.370
    K.exhaust(M, (-1.795, ey, 0.268), 0.16, 0.030, segs=16 if hi else 8)
    K.cabin(M, B, -1.36, 0.700, 0.215, [(-0.05, 0.36), (-0.05, -0.36)], (0.42, 0.36, 0.82), dash_z=0.87, lod=lod, seat_w=0.46,
            recline=18, inset=0.055)
    M.box((-0.92, 0, 0.44), (0.50, 1.20, 0.16), 'interior', chamfer=0.04)                        # rear bench
    M.box((-1.240, 0, 0.66), (0.08, 1.12, 0.36), 'interior', M=K.rot_y(-17), chamfer=0.03)        # (inside the seats of the cockpit)
    obs = [K.finish(S, 'side_tmp', mirror=True), K.finish(M, 'mid_tmp')]
    pl, _ = contour(B, 0.79, [0.60], False)
    tl = [round(float(pl[0, 0]) - 0.01, 3), 0.615, 0.80]
    ex = dict(headlights=[heads[0], [heads[0][0], -heads[0][1], heads[0][2]]], taillights=[tl, [tl[0], -tl[1], tl[2]]],
              exhausts=[[-1.795, ey, 0.268, -1, 0, 0]],
              hood_cam=[0.95, 0.0, 1.12])      # the bonnet camera: the usual point (0.35, 1.02) is behind this screen
    return obs, None, ex


def c_shrink(P, d):
    """The open outline P of half a shape across the centre line, moved d inwards."""
    from rc_trim import offset
    a = offset(P, d, False)
    b = offset(P, -d, False)
    c = P.mean(0)
    Q = a if np.linalg.norm(a - c, axis=1).sum() < np.linalg.norm(b - c, axis=1).sum() else b
    Q[0, 0] = Q[-1, 0] = 0.0
    return Q


def mirror(P, root, head, n=18):
    """Door mirror of the left side: a round shell on a thick foot, which goes into it ahead of the glass."""
    import rc_lib as L
    import rc_parts as K
    V = K.V
    root, head = V(root), V(head)
    path = K.bspline([root - V((0.0, 0.045, 0.012)), root + V((-0.008, 0.030, 0.0)), root + V((-0.040, 0.075, 0.010)),
                      head + V((0.030, -0.034, -0.056)), head + V((0.042, -0.006, -0.030))], 16 if n > 10 else 3)
    m = len(path) - 1
    foot = []
    for i, c in enumerate(path):
        t = (path[min(i + 1, m)] - path[max(i - 1, 0)]).normalized()
        u = (V((1, 0, 0)) - t * t.x).normalized()
        f = i / m
        foot.append(K.ring(c, u, t.cross(u), 0.056 - 0.030 * f, 0.027 + 0.004 * f, 12 if n > 10 else 6, power=2.3))
    P.loft(foot, 'paint2', caps=(False, False), smooth=True, closed=True)
    secs = []
    wy, hz, d = 0.104, 0.086, 0.092                                            # half width, half height, length of the nose
    for t in ((-0.34, -0.20, 0.0, 0.25, 0.50, 0.72, 0.88, 0.97) if n > 10 else (-0.34, 0.0, 0.5, 0.9)):
        k = (1 - max(t, 0.0) ** 2.3) ** 0.5 * (1.0 if t >= 0 else 1 - 0.35 * t * t)
        # the shell leans back towards its outer end
        secs.append([q + V((-(q.y - head.y) * 0.16, 0, 0)) for q in
                     K.ring(head + V((t * d, 0, 0)), V((0, 1, 0)), V((0, 0, 1)), wy * k, hz * k, n, power=2.25)])
    P.loft(secs, 'paint2', caps=(False, True), smooth=True, closed=False)
    f0 = secs[0]
    c = sum(f0, V((0, 0, 0))) / len(f0)
    f1 = [c + (q - c) * 0.90 for q in f0]
    f2 = [q + V((0.012, 0, 0)) for q in f1]
    P.loft([f0, f1], 'trim', ring=True, caps=(False, False), smooth=False, closed=False, want=(-1, 0, 0))
    for f in P.loft([f1, f2], 'trim', ring=True, caps=(False, False), smooth=False, closed=False):        # seen from inside
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c) > 0:
            f.normal_flip()
    P.quad(f2, 'mirror', want=(-1, 0, 0))


# rows of the mesh in every span of the section: many where it turns, few on the flat of the glass and the doors
SPANS = ((0.0, 0.10, 0.22, 0.36, 0.52, 0.68, 0.80, 0.88, 0.94, 0.975), (0.0, 0.08, 0.25, 0.5, 0.75, 0.90, 0.97),
         (0.0, 0.02, 0.05, 0.12, 0.35, 0.65, 0.88, 0.95, 0.98), (0.0, 0.04, 0.12, 0.28, 0.48, 0.70, 0.88),
         (0.0, 0.07, 0.16, 0.28, 0.42, 0.58, 0.74, 0.88, 0.95), (0.0, 0.05, 0.14, 0.30, 0.50, 0.72, 0.87, 0.95), (0.0, 0.08, 0.3, 0.65))


def cut(B, lod):
    from rc_trim import Trim
    T = Trim(B, lod, step=0.031 if lod == 0 else 0.10)
    T.fine = 0.015 if lod == 0 else 0.04
    T.unroll()
    if lod == 0:
        T.vrows = np.array([k + q for k, r in enumerate(SPANS) for q in r] + [float(B.ns)])
    trims(T, lod)
    return T


def build(lod=0):
    import rc_lib as L
    import rc_wheels as Wh
    from rc_mesh import Buf
    B = design()
    T = cut(B, lod)
    buf = Buf()
    T.mesh(buf)
    closing(B, T, buf)
    skin = buf.to_object('skin_tmp')
    obs, wing, ex = parts(B, T, lod)
    ob = L.join([skin] + obs, 'rc_%s_body_lod%d' % (ID, lod))
    L.uv_metres(ob, plate=None)
    out = dict(body=ob, wheel=Wh.build_wheel(ID, WHEEL, lod))
    if lod == 0:
        out['caliper'] = Wh.build_caliper(ID, WHEEL)
        v = buf.arrays()[0]
        e = L.base_extras(SPEC, [L.V(*p) for p in v[::7]])
        e.update(L=round(XN - XB, 3), W=round(2 * (float(B.eval([XF], [5.0], normals=False)[0, 1]) + 0.0155), 3))    # with bumper, mouldings
        e.update(ex)
        out['extras'] = e
    return out


# ======================================================================================================
# cockpit (first-person view): a big speedometer in the middle of the dashboard, the rev counter on the steering
# column, round vents, a silver band across, a row of toggle switches and two silver struts down to the tunnel
# ======================================================================================================
HIP = (-0.05, 0.36, 0.47)
EYE = (-0.08, 0.36, 1.15)             # high enough to see the road from ten metres on over the foot of the screen
WHEEL_C = (0.345, 0.36, 0.865)
WHEEL_RAKE = 24.0


def interior(lod=0, lining=True):
    import math
    import rc_lib as L
    import rc_parts as K
    import rc_interior as I
    from rc_mesh import Buf
    V = L.V
    B = design()

    def make():
        T = cut(B, lod)
        b = Buf()
        T.mesh(b)
        return b

    buf = I.skin(ID, lod, make)
    FL = 0.215
    XB, XD = -1.47, 0.90
    lin = I.inner_skin(buf, B, XB, XD + 0.02).to_object('lin_tmp')
    P = L.Parts()
    I.tub(P, B, XB, XD + 0.06, FL, inset=0.055, n=11)
    for sgn in (1, -1):
        I.door_card(P, B, -0.66, 0.60, FL, sgn, inset=0.055, insert='leather2', arm_z=0.62)
        # the oval ring that frames each door
        k = B.names.index('belt')
        ring = []
        for i in range(40):
            a = math.tau * i / 40
            x = -0.10 + 0.36 * math.cos(a)
            ring.append(V(x, sgn * (float(B.fy[k](x)) - 0.055 - 0.022), 0.46 + 0.13 * math.sin(a)))
        I.tube(P, ring, 0.010, 'alu', closed=True, segs=8, up=(0, sgn, 0))
        # the sill under the glass, from the lining to the door: the road was seen through the gap between the two
        xs = np.linspace(XB + 0.04, 0.70, 36)                                  # (further on it came out through the bonnet)
        yb, zb = np.asarray(B.fy[k](xs), float), np.asarray(B.fz[k](xs), float)
        P.grid([[V(x, sgn * (y - d), z + h) for d, h in ((0.006, 0.010), (0.030, 0.012), (0.052, 0.010), (0.066, 0.002))]
                for x, y, z in zip(xs, yb, zb)], 'soft', want=(0, 0, 1))
    # ---- dashboard: pad under the screen, silver band, lower panel
    HALF = 0.70

    def room(x, z):                                                            # half the width there is at (x, z)
        return float(B.eval([x], B.v_where([x], [z], 1, 0.0, B.line('sill')), normals=False)[0, 1]) - 0.028

    def pad(y):
        # it climbs to the foot of the glass: the road was seen between the two
        x0 = float(scuttle(y)) - 0.012
        z0 = float(B.eval([x0], B.v_where([x0], [abs(y)], 0, 0.0, 3.0), normals=False)[0, 2])
        return [(x0, z0 - 0.007), (x0 - 0.035, z0 - 0.030), (x0 - 0.075, max(0.955, z0 - 0.058)), (0.60, 0.95), (0.545, 0.945), (0.515, 0.925), (0.502, 0.895), (0.50, 0.878)]

    def band(y):
        return [(0.50, 0.878), (0.487, 0.86), (0.481, 0.832), (0.481, 0.812), (0.487, 0.786), (0.50, 0.768)]

    def lower(y):
        return [(0.50, 0.768), (0.512, 0.745), (0.535, 0.70), (0.575, 0.645), (0.63, 0.61), (0.74, 0.60)]

    P.grid([[V(x, math.copysign(min(abs(y), room(x, z)), y), z) for x, z in pad(y)] for y in np.linspace(-HALF, HALF, 29)],
           'soft', want=(-0.3, 0, 1), smooth=True)
    I.dash(P, band, HALF, 'alu', n=21, want=(-1, 0, 0))
    I.dash(P, lower, HALF, 'plastic', n=21, want=(-1, 0, -0.5))
    # ---- the big speedometer in the middle, in its own pod
    sp_n = V(-1, 0, 0.14).normalized()
    sp_c = V(0.468, 0.0, 0.872)
    I.lathe(P, [(0.118, -0.075), (0.118, -0.012), (0.110, 0.0)], sp_c, sp_n, 40, 'soft')
    sp_piv = I.dial(P, sp_c, sp_n, 0.098, 'dial_speed', bezel='chrome', depth=0.018, lip=0.010)
    # ---- vents: one at each end of the band, two beside the speedometer
    for y in (0.60, -0.60, 0.215, -0.215):
        I.vent_round(P, (0.479, y, 0.822), (-1, 0, 0.05), 0.037)
    # passenger grab handle and glovebox line
    I.tube(P, [V(0.49, -0.50, 0.70), V(0.47, -0.46, 0.70), V(0.47, -0.30, 0.70), V(0.49, -0.26, 0.70)], 0.010, 'alu', closed=False, segs=8)
    P.box((0.545, -0.40, 0.655), (0.012, 0.30, 0.006), 'trim', M=K.rot_y(-52))
    # ---- centre stack: radio, three rotary heater controls, the toggle row; two silver struts down to the tunnel
    I.slab(P, (0.528, 0, 0.712), (-1, 0, -0.45), (0, 0, 1), 0.20, 0.058, 0.02, 'trim', 0.006)
    I.display(P, (0.5245, 0, 0.713), (-1, 0, -0.45), 0.105, 0.026, 'display2', border=0.004, t=0.006)
    for y in (-0.078, 0.078):
        I.knob(P, (0.523, y, 0.713), (-1, 0, -0.45), 0.013, 0.012)
    for y in (-0.062, 0.0, 0.062):
        c = V(0.572, y, 0.652)
        I.lathe(P, [(0.027, -0.004), (0.027, 0.0), (0.024, 0.003)], c, (-1, 0, -0.75), 20, 'chrome')
        I.knob(P, c, (-1, 0, -0.75), 0.021, 0.016, 'plastic')
    I.slab(P, (0.632, 0, 0.607), (-0.25, 0, -1), (-1, 0, 0), 0.21, 0.05, 0.012, 'alu', 0.004)
    I.toggles(P, (0.632, 0, 0.603), (-0.45, 0, -1), 5, 0.035, up=(-1, 0, 0))
    for y in (-0.135, 0.135):
        I.tube(P, [V(0.53, y, 0.74), V(0.60, y, 0.62), V(0.585, y, 0.45), V(0.50, y * 0.82, 0.335)], 0.016, 'alu', closed=False, segs=10)
    # ---- tunnel, lever, handbrake, cup holders
    P.box((0.12, 0, 0.275), (1.12, 0.17, 0.12), 'plastic', chamfer=0.03)
    P.box((0.19, 0, 0.338), (0.20, 0.12, 0.012), 'alu', chamfer=0.004)
    I.lever(P, (0.19, 0, 0.342), (0.165, 0, 0.545), knob_r=0.026, boot=0.045, knob_m='alu', boot_m='leather')
    I.handbrake(P, (-0.33, 0.0, 0.35), 0.25, 13.0)
    for x in (0.39, 0.475):
        I.lathe(P, [(0.043, 0.0), (0.043, 0.004), (0.038, 0.004), (0.036, -0.05)], (x, 0, 0.335), (0, 0, 1), 20, 'alu')
    # ---- driver: column with the rev counter on top, pedals
    ax = I.axis_of(WHEEL_RAKE)
    I.column(P, WHEEL_C, ax, 0.24)
    rv_n = I.axis_of(15.0)
    rv_c = V(0.452, 0.36, 0.972)
    I.lathe(P, [(0.068, -0.06), (0.068, -0.010), (0.062, 0.0)], rv_c, rv_n, 32, 'soft')
    P.box((0.50, 0.36, 0.925), (0.09, 0.07, 0.07), 'soft', chamfer=0.02)
    rv_piv = I.dial(P, rv_c, rv_n, 0.054, 'dial_rpm', bezel='chrome', depth=0.014, lip=0.007)
    n_, u_, r_ = I.frame(rv_n)
    I.uv_quad(P, rv_c - n_ * 0.0125 - u_ * 0.026, rv_n, (0, 0, 1), 0.040, 0.017, 'display')
    I.pedals(P, 0.80, 0.36, 0.30, manual=True)
    P.box((0.84, 0, 0.42), (0.04, 1.36, 0.50), 'carpet')                                          # firewall
    # ---- seats and the back of the cabin
    for sy in (1, -1):
        I.seat(P, (HIP[0], sy * HIP[1], HIP[2]), recline=20, w=0.49, style='road', main='leather', insert='leather2')
    for sy in (0.31, -0.31):                                                                      # rear bench: two places
        I.seat(P, (-0.93, sy, 0.50), recline=17, w=0.56, style='road', main='leather', insert='leather2')
    P.box((-1.365, 0, 0.90), (0.27, 1.08, 0.02), 'carpet')                                        # parcel shelf, up to the seat backs
    # ---- roof: mirror, visors, lamp
    mir = I.mirror(P, (0.415, 0.0, 1.258), w=0.23, h=0.062, eye=EYE, aim=(-1.50, 0.0, 1.10), stalk_to=(0.480, 0, 1.322))
    for sy in (0.29, -0.29):
        I.visor(P, (0.335, sy, 1.326), w=0.32, d=0.15, pitch=10)
    P.box((0.02, 0, 1.372), (0.11, 0.07, 0.012), 'lining', chamfer=0.004)
    st = I.finish(P, 'st_tmp')
    if not lining:
        import bpy
        bpy.data.objects.remove(lin, do_unlink=True)
    ob = L.join([lin, st] if lining else [st], 'rc_%s_int' % ID)
    L.uv_metres(ob, mats=I.UV_MATS)
    Pw = L.Parts()
    I.wheel(Pw, R=0.185, tube_r=0.0165, style='two', rim='leather', spoke='alu', pad='plastic', buttons=False)
    wh = I.place(Pw, 'rc_%s_int_wheel' % ID, WHEEL_C, ax)
    L.uv_metres(wh, mats=I.UV_MATS)
    rad = math.radians
    ex = dict(eye=list(EYE), wheel=dict(pivot=list(WHEEL_C), axis=[round(c, 4) for c in ax], turns=1.25),
              needles=dict(speed=dict(pivot=[round(c, 4) for c in sp_piv], axis=[round(c, 4) for c in sp_n], a0=rad(135), a1=rad(-135), max=240, src='kmh'),
                           rpm=dict(pivot=[round(c, 4) for c in rv_piv], axis=[round(c, 4) for c in rv_n], a0=rad(135), a1=rad(-135), max=8000, src='rpm')),
              mirror=dict(c=mir[0], n=mir[1], w=0.23, h=0.062), light=1.15, style='urbano',
              tints=dict(leather2=0x3d4046), needle_color=0xff5a14,
              screens=dict(display=dict(kind='urbano', w=256, h=108), display2=dict(kind='radio', w=512, h=128)))
    return {'int': ob, 'int_wheel': wh,
            'int_needle_speed': I.needle(sp_piv, sp_n, 0.086, 'rc_%s_int_needle_speed' % ID),
            'int_needle_rpm': I.needle(rv_piv, rv_n, 0.047, 'rc_%s_int_needle_rpm' % ID, cap_r=0.008, w=0.0026),
            'extras': ex}
