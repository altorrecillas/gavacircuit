"""Urbano Uno: three-door city hatchback (invented, unbranded) in the spirit of the small British hatchbacks of the
early 2000s: wheels at the corners, clamshell bonnet with big oval lamps, a grille of chrome slats, chrome bumper
strips, upright screen, glass all round under a floating roof, black arch mouldings, upright tail lamps.
Black with tinted glass and silver five-spoke wheels by default."""
import numpy as np
from rc_body import Body, Spl, Nose

ID = 'urbano'
SPEC = dict(wb=2.47, track=(1.46, 1.47), R=0.305, tw=0.185, hl=1.82, hw=0.845, H=1.416, lock=36, bump=0.09)
XN, XTO = 1.86, -1.865        # XTO: the tail as first drawn; the overhang was shortened afterwards (see sh)
XF, XR = 1.235, -1.235
ZT = 0.50                     # the leading edge: the most forward line of the bumper
CUT = 0.093                   # how much shorter the rear overhang is than first drawn


def sh(x):
    """Rear overhang shortened: everything behind the rear axle moves forward, fully from 0.2 m behind it."""
    t = min(max((-1.25 - x) / 0.2, 0.0), 1.0)
    return x + CUT * t * t * (3 - 2 * t)


XT = sh(XTO)


def P(pts):
    return [(sh(x), v) for x, v in pts]


def design():
    def S(pts):
        return Spl(P(pts))
    ye = S([(XN, 0.0), (1.853, 0.30), (1.80, 0.56), (1.68, 0.74), (1.50, 0.82), (XF, 0.845), (0.8, 0.84), (0.0, 0.838),
            (-0.8, 0.84), (XR, 0.845), (-1.55, 0.835), (-1.75, 0.80), (XTO, 0.74)])
    ze = S([(XN, ZT), (1.6, 0.52), (XF, 0.56), (0.5, 0.58), (-0.5, 0.58), (XR, 0.57), (-1.7, 0.54), (XTO, 0.50)])
    zc = S([(XN, ZT), (1.85, 0.60), (1.82, 0.70), (1.76, 0.755), (1.60, 0.805), (1.30, 0.865), (1.0, 0.915), (0.80, 0.948),
            (0.755, 0.975), (0.60, 1.125), (0.45, 1.265), (0.34, 1.345), (0.20, 1.392), (-0.2, 1.416), (-0.8, 1.41),
            (-1.25, 1.395), (-1.52, 1.376), (-1.565, 1.33), (-1.62, 1.22), (-1.70, 1.06), (-1.765, 0.93), (-1.80, 0.80),
            (-1.825, 0.66), (-1.85, 0.57), (XTO, 0.52)])
    N = Nose(ye, ze, zc, 1.40, 0.36, p=0.5, free=(1.25, 1.80))
    y_rail = N.y(P([(XN, 0.3), (1.6, 0.36), (1.3, 0.46), (1.0, 0.585), (0.80, 0.685), (0.55, 0.655), (0.34, 0.625),
                    (0.15, 0.61), (-0.5, 0.615), (XR, 0.61), (-1.5, 0.60), (-1.62, 0.595), (XTO, 0.56)]), 0.42)
    y_belt = N.y(P([(XN, 0.5), (1.6, 0.55), (1.3, 0.64), (1.0, 0.72), (0.80, 0.757), (0.5, 0.765), (-0.6, 0.766),
                    (XR, 0.76), (-1.45, 0.75), (-1.6, 0.735), (-1.75, 0.70), (XTO, 0.64)]), 0.66)
    y_crest = N.y(P([(XN, 0.7), (1.6, 0.735), (1.3, 0.79), (1.0, 0.805), (0.5, 0.818), (-0.6, 0.82), (XR, 0.822),
                     (-1.5, 0.812), (-1.7, 0.79), (XTO, 0.715)]), 0.90)
    y_sill = N.y(P([(XN, 0.74), (1.6, 0.76), (XF, 0.80), (0.0, 0.805), (XR, 0.80), (-1.6, 0.78), (XTO, 0.70)]), 0.93)
    corners = [
        ('centre', 0.0, zc,
         P([(XN, 1.5), (1.5, 4.0), (0.8, 4.0), (0.3, 3.0), (-1.4, 3.0), (XTO, 3.0)]),
         P([(XN, 0.0), (0.8, 0.0), (0.2, 0.01), (-1.3, 0.012), (-1.5, 0.004), (XTO, 0.0)])),
        # 1 bonnet bulge, A-pillar, edge of the roof, corner of the tailgate glass
        ('rail', y_rail,
         N.z(y_rail, P([(XN, 0.6), (1.6, 0.795), (1.3, 0.858), (1.0, 0.905), (0.80, 0.938), (0.755, 0.965), (0.60, 1.112),
                        (0.45, 1.248), (0.34, 1.322), (0.20, 1.362), (-0.2, 1.382), (-0.8, 1.378), (XR, 1.364),
                        (-1.52, 1.345), (-1.565, 1.30), (-1.62, 1.20), (-1.70, 1.05), (-1.765, 0.925), (-1.80, 0.797),
                        (-1.825, 0.658), (-1.85, 0.568), (XTO, 0.518)])),
         P([(XN, 0.3), (1.2, 0.35), (0.85, 0.2), (0.74, 0.03), (0.35, 0.035), (0.15, 0.06), (-1.3, 0.065), (-1.5, 0.05),
            (XTO, 0.05)]),
         P([(XN, 0.0), (0.8, 0.0), (0.4, 0.008), (-1.3, 0.008), (-1.5, 0.0), (XTO, 0.0)])),
        # 2 bonnet side, foot of the glass (belt line), corner of the tail
        ('belt', y_belt,
         N.z(y_belt, P([(XN, 0.6), (1.6, 0.775), (1.3, 0.842), (1.0, 0.888), (0.80, 0.915), (0.5, 0.917), (0.0, 0.925),
                        (-0.6, 0.935), (XR, 0.945), (-1.55, 0.95), (-1.70, 0.945), (-1.765, 0.915), (-1.80, 0.793),
                        (-1.825, 0.655), (-1.85, 0.565), (XTO, 0.516)])),
         P([(XN, 0.3), (1.2, 0.3), (0.85, 0.12), (0.72, 0.012), (-1.3, 0.012), (-1.55, 0.05), (XTO, 0.06)])),
        # 3 wing top, shoulder under the glass
        ('crest', y_crest,
         N.z(y_crest, P([(XN, 0.6), (1.6, 0.72), (1.3, 0.80), (1.0, 0.835), (0.8, 0.85), (0.5, 0.855), (0.0, 0.865),
                         (-0.6, 0.875), (XR, 0.885), (-1.55, 0.89), (-1.70, 0.885), (-1.765, 0.87), (-1.80, 0.782),
                         (-1.825, 0.65), (-1.85, 0.56), (XTO, 0.512)])),
         P([(XN, 0.1), (1.3, 0.11), (0.8, 0.07), (-1.2, 0.07), (-1.6, 0.08), (XTO, 0.06)]),
         P([(XN, 0.0), (1.2, 0.004), (-1.4, 0.004), (XTO, 0.0)])),
        # 4 widest line of the body; round the nose the leading edge of the bumper
        ('edge', ye, ze,
         P([(XN, 0.05), (1.7, 0.12), (1.3, 0.3), (-1.3, 0.3), (-1.7, 0.14), (XTO, 0.07)]),
         0.004),
        # 5 sill
        ('sill', y_sill,
         P([(XN, ZT), (1.853, 0.36), (1.80, 0.245), (1.6, 0.21), (XF, 0.20), (0.0, 0.19), (XR, 0.20), (-1.6, 0.235),
            (-1.8, 0.30), (XTO, 0.335)]),
         0.045),
        # 6 floor centre line
        ('floor', 0.0,
         P([(XN, ZT), (1.853, 0.34), (1.80, 0.225), (1.6, 0.18), (0.0, 0.16), (-1.4, 0.17), (-1.7, 0.24), (XTO, 0.33)]),
         0.5),
    ]
    return Body(corners, XT, XN)


WHEEL = dict(R=SPEC['R'], tw=SPEC['tw'], rr=0.200, style='urbano')
RA = SPEC['R'] + 0.045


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


LAMP_C, LAMP_A, LAMP_B, LAMP_ROT = (1.555, 0.585), 0.152, 0.114, -14.0          # headlamp in plan
XB = sh(-1.50)                                                                 # the tail starts here (rear views)
G_TOP, G_BOT = 0.735, 0.602                                                    # upper grille, front view
TURN = (0.632, 0.557, 0.033)                                                   # round front indicator (y, z, r)
HANDLE = (-0.105, 3.30)                                                        # door handle (x, v)


def trims(T, lod):
    from rc_trim import rounded
    hi = lod == 0
    front = dict(x_lo=1.45, x_hi=XN - 0.003)
    rear = dict(x_lo=XB, x_hi=XT + 0.002)
    lowf = dict(x_a=XN - 0.001, x_b=1.45)
    # ---- underbody, sills, wheel arches with their black mouldings
    T.region(T.quad([(1.79, 5.35), (XT - 0.2, 5.35), (XT - 0.2, 7.0), (1.79, 7.0)]), mat='trim')
    T.region(T.quad([(XF, 4.84), (XR, 4.84), (XR, 5.4), (XF, 5.4)]), mat='trim')
    T.region(T.quad([(sh(-1.56), 4.55), (XT - 0.2, 4.55), (XT - 0.2, 5.4), (sh(-1.56), 5.4)], 0.03), mat='trim')
    T.arch(XF, SPEC['R'], RA, 0.60, flare=(0.058, 'trim'))
    T.arch(XR, SPEC['R'], RA, 0.60, flare=(0.058, 'trim'))
    # ---- glasshouse: black all round from the belt line up, the roof panel floats on it
    xe = sh(-1.757)
    T.region(T.quad([(0.79, -0.5), (0.79, 1.0), (0.705, 1.985), (xe, 1.985), (xe, -0.5)], 0.03), mat='frit')
    T.region(T.quad([(0.30, -0.5), (0.30, 0.78), (0.21, 0.93), (sh(-1.50), 0.93), (sh(-1.54), 0.78), (sh(-1.54), -0.5)], 0.04),
             mat='paint2')
    T.region(T.quad([(0.757, -0.5), (0.757, 0.80), (0.70, 0.91), (0.40, 0.91), (0.335, 0.78), (0.335, -0.5)], 0.035), mat='glass')
    T.region(T.quad([(0.645, 1.94), (0.405, 1.10), (-0.165, 1.10), (-0.165, 1.94)], 0.03), mat='glass')
    T.region(T.quad([(-0.245, 1.94), (-0.245, 1.10), (sh(-1.30), 1.10), (sh(-1.40), 1.94)], 0.035), mat='glass')
    T.centred(T.face(hrect(0.555, 0.995, 1.285, 0.05), v1='belt', **rear), mat='glass')
    # ---- chrome strip under the glass, all round
    T.region(T.quad([(0.70, 2.0), (sh(-1.72), 2.0), (sh(-1.72), 2.07), (0.70, 2.07)]), mat='chrome')
    T.centred(T.face(hrect(0.665, 0.955, 0.975, 0.008), v1='belt', **rear), mat='chrome')
    # ---- flank: the black slatted piece behind the wing with the orange repeater, the cup of the door handle
    T.region(T.side(rrect(0.838, 0.952, 0.757, 0.795, 0.012)), mat='trim')
    T.region(T.side(ellipse((0.995, 0.776), 0.042, 0.022)), mat='indicator')
    hx, hv = HANDLE
    T.region(T.quad([(hx + 0.09, hv - 0.12), (hx - 0.09, hv - 0.12), (hx - 0.09, hv + 0.12), (hx + 0.09, hv + 0.12)], 0.022),
             mat='trim')
    # ---- nose: grille of chrome slats in the bonnet, chrome bumper strips, round indicators, lower intake, lamps
    g_out = rounded(np.array([(0.0, G_TOP), (0.345, G_TOP), (0.297, G_BOT), (0.0, G_BOT)]), 0.04, False)
    g_in = rounded(np.array([(0.0, G_TOP - 0.016), (0.326, G_TOP - 0.016), (0.283, G_BOT + 0.016), (0.0, G_BOT + 0.016)]),
                   0.028, False)
    T.centred(T.face(g_out, **front), mat='chrome')
    T.hole_c(T.face(g_in, **front),
             wall=dict(dir=(-1, 0, 0), rows=[(0.012, 'chrome'), (0.06, 'trim')], cap='grille', lip=0.004))
    low = rounded(np.array([(0.0, 0.385), (0.33, 0.385), (0.30, 0.285), (0.0, 0.285)]), 0.03, False)
    T.hole_c(T.low(low, v1='floor', **lowf),
             wall=dict(dir=(-1, 0, 0), rows=[(0.01, 'trim'), (0.07, 'trim')], cap='grille', lip=0.004))
    T.region(T.low(rrect(0.345, 0.665, 0.398, 0.438, 0.016), **lowf), mat='chrome')
    ty, tz, tr = TURN
    T.region(T.face(ellipse((ty, tz), tr + 0.012, tr + 0.012), **front), mat='trim')
    T.pocket(T.face(ellipse((ty, tz), tr, tr), **front), depth=0.028, wall='chrome', floor='indicator')
    T.region(T.plan(ellipse(LAMP_C, LAMP_A + 0.016, LAMP_B + 0.016, LAMP_ROT)), mat='chrome')
    T.pocket(T.plan(ellipse(LAMP_C, LAMP_A, LAMP_B, LAMP_ROT)), depth=0.075, wall='chrome', floor='chrome')
    # ---- tail: flat bumper face, lamps in chrome frames, plate recess with its handle strip
    T.walls.append((T.across(XT + 1e-4, 0, 6), False, dict(dir=(1, 0, 0), rows=[(0.012, 'paint')], cap='paint', lip=0.006)))
    T.region(T.face(rrect(0.60, 0.775, 0.70, 0.94, 0.035), **rear), mat='chrome')
    T.region(T.face(rrect(0.614, 0.761, 0.714, 0.926, 0.028), **rear), mat='taillight')
    T.region(T.face(rrect(0.635, 0.742, 0.835, 0.908, 0.02), **rear), mat='brakelight')
    T.region(T.face(rrect(0.640, 0.737, 0.732, 0.772, 0.012), **rear), mat='reverselight')
    T.region(T.face(rrect(0.640, 0.737, 0.784, 0.822, 0.012), **rear), mat='indicator')
    T.centred(T.face(hrect(0.30, 0.588, 0.715, 0.02), **rear), mat='trim')
    T.centred(T.face(hrect(0.33, 0.735, 0.765, 0.01), **rear), mat='chrome')
    if hi:
        # shut lines: door; clamshell bonnet (across the scuttle, down the wing to the arch, round the nose under the
        # lamps and the grille); tailgate
        T.gap(T.quad([(0.705, 2.08), (0.72, 3.2), (0.735, 4.82), (-0.24, 4.82), (-0.24, 2.08)], 0.04, closed=False))
        T.gap(T.quad([(0.815, -0.3), (0.815, 2.02), (1.075, 3.5)], 0.05, closed=False))
        T.gap(T.face(np.array([(0.0, 0.588), (0.33, 0.590), (0.50, 0.613), (0.76, 0.628)]), **front))
        T.gap(T.face(rounded(np.array([(0.655, 1.30), (0.70, 0.99), (0.70, 0.60), (0.64, 0.565), (0.0, 0.565)]), 0.03, False),
                     **rear))


def parts(B, T, lod):
    import rc_lib as L
    import rc_parts as K
    V = K.V
    hi = lod == 0
    S, M = L.Parts(), L.Parts()
    # ---- headlamps: a chrome bowl with the main beam, the side lamp behind it
    c, n = K.on_top(B, LAMP_C[0] + 0.02, LAMP_C[1] - 0.005)
    ax = (V(n) + V((1.3, 0.0, 0.0))).normalized()
    c0 = V(c) - V(n) * 0.06
    S.revolve([(0.0, -0.035), (0.045, -0.03), (0.078, 0.0), (0.086, 0.028)], c0, ax, 20 if hi else 10, 'chrome')
    S.cyl(c0 + ax * -0.02, c0 + ax * 0.012, 0.047, 0.047, 16 if hi else 8, 'headlight', caps=(False, True))
    c2, n2 = K.on_top(B, LAMP_C[0] - 0.098, LAMP_C[1] + 0.03)
    S.cyl(V(c2) - V(n2) * 0.06, V(c2) - V(n2) * 0.035, 0.03, 0.03, 12 if hi else 6, 'headlight', caps=(False, True))
    heads = [[round(float(c[0]), 3), round(float(c[1]), 3), round(float(c[2]), 3)]]
    # ---- grille slats (they follow the slope of the nose), bars of the lower intake, plates
    if hi:
        for i in range(4):
            z = G_BOT + 0.03 + i * 0.0245
            x = XN - 0.036 - (z - G_BOT) * 0.36
            w = 0.57 + (z - G_BOT) / (G_TOP - G_BOT) * 0.085
            M.box((x, 0, z), (0.026, w, 0.013), 'chrome', chamfer=0.004)
        for z in (0.312, 0.336, 0.360):
            M.box((XN - 0.075, 0, z), (0.02, 0.60, 0.009), 'trim')
    K.plate(M, (XN + 0.002, 0, 0.452), 0.52, 0.11, normal=(1, 0, 0))
    K.plate(M, (XT + 0.027, 0, 0.652), 0.52, 0.11, normal=(-1, 0, 0.12))
    # ---- lip over the rear window, aerial
    K.roof_lip(S, B, sh(-1.535), 0.07)
    if hi:
        M.cyl((sh(-1.32), 0, 1.395), (sh(-1.47), 0, 1.57), 0.004, 0.002, 6, 'trim')
        M.cyl((sh(-1.31), 0, 1.39), (sh(-1.335), 0, 1.42), 0.014, 0.008, 8, 'trim')
    # ---- mirrors, door handles
    if hi:
        K.mirror(S, (0.665, 0.765, 0.94), (0.645, 0.878, 0.985), size=(0.10, 0.18, 0.125), body='paint2', stalk='paint2',
                 foot=(0.085, 0.034))
        p, n = B.eval([HANDLE[0]], [HANDLE[1] - 0.02])
        S.box(V(p[0]) + V(n[0]) * 0.014, (0.155, 0.022, 0.026), 'chrome', chamfer=0.008)
    # ---- wipers: two on the screen, one on the rear window
    if hi:
        for y0, y1 in ((0.30, -0.28), (-0.34, -0.60)):
            a, na = K.on_top(B, 0.775, abs(y0))
            b, nb = K.on_top(B, 0.725, abs(y1))
            a[1], b[1] = y0, y1
            na = V((na[0], na[1] * np.sign(y0 or 1), na[2]))
            K.wiper(M, V(a), V(b), na)
        xs = np.linspace(XB, XT, 240)
        pc, nc = B.eval(xs, np.zeros(len(xs)))
        i = int(np.argmin(np.abs(pc[:, 2] - 1.012)))
        a, nr = V(pc[i]), V(nc[i])
        K.wiper(M, a, a + V((0.004, 0.33, 0.012)), nr)
    # ---- exhaust (one, to the right), cabin
    ey = -0.40
    K.exhaust(M, (XT + 0.012, ey, 0.30), 0.14, 0.034, segs=14 if hi else 8)
    K.cabin(M, B, sh(-1.58), 0.74, 0.215, [(-0.05, 0.36), (-0.05, -0.36)], (0.42, 0.36, 0.82), dash_z=0.87, lod=lod, seat_w=0.46,
            recline=18)
    M.box((-1.02, 0, 0.44), (0.50, 1.24, 0.16), 'interior', chamfer=0.04)                        # rear bench
    M.box((-1.28, 0, 0.72), (0.12, 1.24, 0.52), 'interior', M=K.rot_y(-16), chamfer=0.04)
    obs = [K.finish(S, 'side_tmp', mirror=True), K.finish(M, 'mid_tmp')]
    ex = dict(headlights=[heads[0], [heads[0][0], -heads[0][1], heads[0][2]]],
              taillights=[[XT + 0.06, 0.69, 0.87], [XT + 0.06, -0.69, 0.87]],
              exhausts=[[XT + 0.01, ey, 0.30, -1, 0, 0]])
    return obs, None, ex


def build(lod=0):
    import rc_lib as L
    import rc_wheels as Wh
    from rc_mesh import Buf
    from rc_trim import Trim
    B = design()
    T = Trim(B, lod, tail=0.006, tail_len=0.5)
    trims(T, lod)
    buf = Buf()
    T.mesh(buf)
    skin = buf.to_object('skin_tmp')
    obs, wing, ex = parts(B, T, lod)
    ob = L.join([skin] + obs, 'rc_%s_body_lod%d' % (ID, lod))
    L.uv_metres(ob, plate=None)
    out = dict(body=ob, wheel=Wh.build_wheel(ID, WHEEL, lod))
    if lod == 0:
        out['caliper'] = Wh.build_caliper(ID, WHEEL)
        v = buf.arrays()[0]
        e = L.base_extras(SPEC, [L.V(*p) for p in v[::7]])
        e.update(ex)
        out['extras'] = e
    return out


# ======================================================================================================
# cockpit (first-person view): a big speedometer in the middle of the dashboard, the rev counter on the steering
# column, round vents, a silver band across, a row of toggle switches and two silver struts down to the tunnel
# ======================================================================================================
HIP = (-0.05, 0.36, 0.47)
EYE = (-0.11, 0.36, 1.105)
WHEEL_C = (0.345, 0.36, 0.865)
WHEEL_RAKE = 24.0


def interior(lod=0, lining=True):
    import math
    import rc_lib as L
    import rc_parts as K
    import rc_interior as I
    from rc_mesh import Buf
    from rc_trim import Trim
    V = L.V
    B = design()

    def make():
        T = Trim(B, lod, tail=0.006, tail_len=0.5)
        trims(T, lod)
        b = Buf()
        T.mesh(b)
        return b

    buf = I.skin(ID, lod, make)
    FL = 0.215
    XB, XD = sh(-1.50), 0.80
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
    # ---- dashboard: pad under the screen, silver band, lower panel
    HALF = 0.70

    def cowl(y):
        return XD - 0.11 * (y / HALF) ** 2

    def pad(y):
        x0 = cowl(y)
        return [(x0 + 0.03, 0.905), (x0 - 0.06, 0.94), (0.60, 0.95), (0.545, 0.945), (0.515, 0.925), (0.502, 0.895), (0.50, 0.878)]

    def band(y):
        return [(0.50, 0.878), (0.487, 0.86), (0.481, 0.832), (0.481, 0.812), (0.487, 0.786), (0.50, 0.768)]

    def lower(y):
        return [(0.50, 0.768), (0.512, 0.745), (0.535, 0.70), (0.575, 0.645), (0.63, 0.61), (0.74, 0.60)]

    I.dash(P, pad, HALF, 'soft', n=21, want=(-0.3, 0, 1))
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
        I.seat(P, (-1.02, sy, 0.50), recline=17, w=0.58, style='road', main='leather', insert='leather2')
    P.box((-1.55, 0, 0.90), (0.36, 1.22, 0.02), 'carpet')                                         # parcel shelf
    # ---- roof: mirror, visors, lamp
    mir = I.mirror(P, (0.335, 0.0, 1.262), w=0.23, h=0.062, eye=EYE, aim=(-1.62, 0.0, 1.10), stalk_to=(0.385, 0, 1.318))
    for sy in (0.37, -0.37):
        I.visor(P, (0.275, sy, 1.332), w=0.36, d=0.15, pitch=10)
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
