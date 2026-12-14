"""Rambla GT: front-engined grand tourer (invented, unbranded). Long bonnet between two raised wings, cabin set back,
fastback roof that falls to a ducktail, a wide mouth under the leading edge, slim swept lamps, a strip of light across
the tail and four pipes in a carbon diffuser."""
import numpy as np
from rc_body import Body, Spl, Nose

ID = 'rambla'
SPEC = dict(wb=2.70, track=(1.58, 1.60), R=0.335, tw=0.255, hl=2.26, hw=0.95, H=1.27, lock=34, bump=0.09)
XN, XT = 2.25, -2.215
XF, XR = 1.35, -1.35
ZT = 0.43                     # the leading edge of the nose


def design():
    S = Spl
    ye = S([(XN, 0.0), (2.24, 0.32), (2.19, 0.60), (2.07, 0.80), (1.85, 0.905), (XF, 0.945), (0.7, 0.93), (0.0, 0.925),
            (-0.7, 0.94), (XR, 0.955), (-1.8, 0.94), (-2.05, 0.885), (XT, 0.80)])
    ze = S([(XN, ZT), (2.0, 0.46), (XF, 0.60), (0.6, 0.63), (-0.6, 0.66), (XR, 0.70), (-1.9, 0.66), (-2.1, 0.58), (XT, 0.51)])
    tail = [(-2.10, 0.868), (-2.135, 0.84), (-2.16, 0.78), (-2.18, 0.69), (-2.20, 0.59), (XT, 0.53)]

    def T_(dz):
        return [(x, z + dz * (z - 0.50) / 0.37) for x, z in tail]
    zc = S([(XN, ZT), (2.24, 0.52), (2.20, 0.60), (2.10, 0.665), (1.85, 0.73), (XF, 0.80), (0.95, 0.855), (0.66, 0.895),
            (0.60, 0.92), (0.40, 1.03), (0.18, 1.14), (-0.02, 1.215), (-0.22, 1.255), (-0.50, 1.272), (-0.80, 1.258),
            (-1.15, 1.19), (-1.50, 1.07), (-1.85, 0.945), (-2.02, 0.885)] + tail)
    N = Nose(ye, ze, zc, 1.80, 0.40, p=0.5, free=(1.45, 2.20))
    y_rail = N.y([(XN, 0.3), (1.9, 0.42), (XF, 0.50), (0.95, 0.60), (0.66, 0.70), (0.45, 0.665), (0.2, 0.615), (-0.05, 0.585),
                  (-0.5, 0.575), (-0.9, 0.585), (-1.3, 0.62), (-1.7, 0.67), (-2.0, 0.70), (XT, 0.62)], 0.42)
    y_belt = N.y([(XN, 0.5), (1.9, 0.62), (XF, 0.70), (0.95, 0.77), (0.66, 0.815), (0.3, 0.825), (-0.5, 0.83), (-1.0, 0.83),
                  (XR, 0.82), (-1.8, 0.80), (-2.05, 0.775), (XT, 0.70)], 0.66)
    y_crest = N.y([(XN, 0.7), (1.9, 0.80), (XF, 0.865), (0.95, 0.88), (0.3, 0.885), (-0.5, 0.895), (XR, 0.915), (-1.8, 0.90),
                   (-2.05, 0.855), (XT, 0.765)], 0.90)
    y_sill = N.y([(XN, 0.74), (1.9, 0.82), (XF, 0.90), (0.0, 0.90), (XR, 0.90), (-1.9, 0.86), (XT, 0.74)], 0.93)
    corners = [
        ('centre', 0.0, zc,
         [(XN, 1.5), (1.8, 4.0), (0.7, 4.0), (0.2, 3.0), (-1.6, 3.0), (XT, 3.0)],
         [(XN, 0.0), (0.7, 0.0), (0.1, 0.01), (-1.0, 0.012), (-1.8, 0.006), (XT, 0.0)]),
        # 1 bonnet bulge, A-pillar, edge of the roof, edge of the rear window, corner of the deck
        ('rail', y_rail,
         N.z(y_rail, [(XN, 0.6), (1.9, 0.725), (XF, 0.81), (0.95, 0.862), (0.66, 0.898), (0.60, 0.915), (0.40, 1.02),
                      (0.18, 1.125), (-0.02, 1.195), (-0.22, 1.232), (-0.50, 1.245), (-0.80, 1.23), (-1.15, 1.165),
                      (-1.50, 1.05), (-1.85, 0.932), (-2.02, 0.878)] + T_(-0.006)),
         [(XN, 0.3), (1.4, 0.35), (0.8, 0.2), (0.62, 0.03), (0.2, 0.035), (-0.1, 0.06), (-1.2, 0.07), (-1.8, 0.10), (XT, 0.06)],
         [(XN, 0.0), (0.7, 0.0), (0.3, 0.008), (-1.3, 0.008), (-1.9, 0.0), (XT, 0.0)]),
        # 2 side of the bonnet, foot of the glass, shoulder of the tail
        ('belt', y_belt,
         N.z(y_belt, [(XN, 0.6), (1.9, 0.735), (XF, 0.825), (0.95, 0.862), (0.66, 0.885), (0.3, 0.892), (-0.3, 0.905),
                      (-0.9, 0.925), (XR, 0.93), (-1.8, 0.905), (-2.02, 0.868)] + T_(-0.018)),
         [(XN, 0.3), (1.4, 0.3), (0.8, 0.12), (0.62, 0.012), (-1.0, 0.012), (-1.6, 0.06), (XT, 0.06)]),
        # 3 top of the wing, shoulder under the glass, rear haunch
        ('crest', y_crest,
         N.z(y_crest, [(XN, 0.6), (1.9, 0.72), (XF, 0.84), (0.95, 0.845), (0.3, 0.83), (-0.4, 0.84), (-0.9, 0.875),
                       (XR, 0.90), (-1.8, 0.875), (-2.02, 0.84)] + T_(-0.045)),
         [(XN, 0.1), (1.5, 0.12), (0.8, 0.08), (-1.0, 0.08), (-1.8, 0.09), (XT, 0.05)],
         [(XN, 0.0), (1.3, 0.004), (-1.6, 0.004), (XT, 0.0)]),
        # 4 widest line of the body; round the nose the leading edge
        ('edge', ye, ze,
         [(XN, 0.05), (1.9, 0.12), (XF, 0.3), (XR, 0.3), (-1.9, 0.14), (XT, 0.07)],
         0.004),
        # 5 sill
        ('sill', y_sill,
         [(XN, ZT), (2.243, 0.30), (2.19, 0.20), (1.95, 0.165), (XF, 0.16), (0.0, 0.15), (XR, 0.16), (-1.8, 0.20),
          (-2.1, 0.30), (XT, 0.36)],
         0.045),
        # 6 floor centre line
        ('floor', 0.0,
         [(XN, ZT), (2.243, 0.28), (2.19, 0.18), (1.95, 0.14), (0.0, 0.125), (-1.5, 0.135), (-1.9, 0.22), (XT, 0.34)],
         0.5),
    ]
    return Body(corners, XT, XN)


WHEEL = dict(R=SPEC['R'], tw=SPEC['tw'], rr=0.262, style='rambla')
RA = SPEC['R'] + 0.04
LAMP = [(2.105, 0.50), (2.045, 0.735), (1.86, 0.868), (1.815, 0.80), (1.955, 0.665), (2.02, 0.475)]
XB = -2.07                                                                     # the tail face starts here (rear views)


def rrect(y0, y1, z0, z1, r=0.02, n=6):
    from rc_trim import rounded
    Q = rounded(np.array([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], float), r, True, n)
    return np.vstack([Q, Q[:1]])


def hrect(y1, z0, z1, r=0.02, n=6):
    from rc_trim import rounded
    return rounded(np.array([(0.0, z1), (y1, z1), (y1, z0), (0.0, z0)], float), r, False, n)


def trims(T, lod):
    from rc_trim import rounded
    hi = lod == 0
    rear = dict(x_lo=XB, x_hi=XT + 0.002)
    lowf = dict(x_a=XN - 0.001, x_b=1.76)
    # ---- underbody, carbon sill blade and diffuser, arches
    T.region(T.quad([(XN - 0.07, 5.35), (XT - 0.2, 5.35), (XT - 0.2, 7.0), (XN - 0.07, 7.0)]), mat='trim')
    T.region(T.quad([(-1.76, 5.15), (XT - 0.2, 5.15), (XT - 0.2, 7.0), (-1.76, 7.0)]), mat='carbon')
    T.region(T.quad([(XF - 0.40, 4.80), (XR + 0.40, 4.80), (XR + 0.40, 5.36), (XF - 0.40, 5.36)]), mat='carbon')
    T.arch(XF, SPEC['R'], RA, 0.66)
    T.arch(XR, SPEC['R'], RA, 0.64)
    # ---- glass, each pane in its black border: screen, side window that tapers with the roof, rear window
    T.region(T.quad([(0.672, -0.5), (0.672, 0.86), (0.60, 0.975), (-0.07, 0.975), (-0.13, 0.86), (-0.13, -0.5)], 0.035), mat='frit')
    T.region(T.quad([(0.642, -0.5), (0.642, 0.82), (0.58, 0.915), (-0.04, 0.915), (-0.095, 0.80), (-0.095, -0.5)], 0.03), mat='glass')
    T.region(T.quad([(0.575, 1.985), (0.045, 1.06), (-0.80, 1.06), (-1.34, 1.985)], 0.03), mat='frit')
    T.region(T.quad([(0.515, 1.94), (0.035, 1.125), (-0.755, 1.125), (-1.25, 1.94)], 0.028), mat='glass')
    T.region(T.quad([(-0.90, -0.5), (-0.90, 0.90), (-1.76, 0.90), (-1.76, -0.5)], 0.05), mat='frit')
    T.region(T.quad([(-0.94, -0.5), (-0.94, 0.82), (-1.72, 0.82), (-1.72, -0.5)], 0.04), mat='glass')
    # ---- bonnet vents, the vent behind the front wheel
    T.hole(T.quad([(1.30, 0.34), (0.98, 0.34), (0.98, 0.78), (1.30, 0.64)], 0.03),
           wall=dict(dir=(0.0, 0.0, -1.0), rows=[(0.018, 'paint'), (0.05, 'trim')], cap='grille', lip=0.005))
    T.hole(T.quad([(0.89, 3.22), (0.70, 3.30), (0.70, 3.86), (0.93, 3.86)], 0.022),
           wall=dict(dir=(-0.35, -1.0, 0.0), rows=[(0.02, 'paint'), (0.10, 'trim')], cap='grille', lip=0.006))
    # ---- nose: wide mouth and two side intakes under the leading edge, slim lamps on the wings
    mouth = rounded(np.array([(0.0, 0.395), (0.50, 0.395), (0.42, 0.215), (0.0, 0.215)]), 0.04, False)
    T.hole_c(T.low(mouth, v1='floor', **lowf),
             wall=dict(dir=(-1, 0, 0), rows=[(0.02, 'paint'), (0.12, 'trim')], cap='grille', lip=0.006))
    T.hole(T.low(rrect(0.60, 0.82, 0.24, 0.375, 0.035), **lowf),
           wall=dict(dir=(-1, 0, 0), rows=[(0.02, 'paint'), (0.10, 'trim')], cap='grille', lip=0.006))
    T.pocket(T.plan(LAMP + LAMP[:1]), depth=0.06)
    # ---- tail: dark band with the strip of light, plate recess, lower face
    T.walls.append((T.across(XT + 1e-4, 0, 6), False, dict(dir=(1, 0, 0), rows=[(0.012, 'trim')], cap='trim', lip=0.006)))
    T.centred(T.face(hrect(0.80, 0.70, 0.80, 0.03), **rear), mat='frit')
    T.centred(T.face(hrect(0.775, 0.752, 0.778, 0.012), **rear), mat='taillight')
    T.region(T.face(rrect(0.47, 0.775, 0.716, 0.742, 0.011), **rear), mat='brakelight')
    T.region(T.face(rrect(0.30, 0.44, 0.716, 0.742, 0.011), **rear), mat='indicator')
    T.region(T.face(rrect(0.15, 0.27, 0.716, 0.742, 0.011), **rear), mat='reverselight')
    T.centred(T.face(hrect(0.30, 0.555, 0.672, 0.018), **rear), mat='trim')
    if hi:
        # shut lines: door, bonnet, boot lid
        T.gap(T.quad([(0.585, 1.995), (0.56, 3.2), (0.52, 4.78), (-0.72, 4.78), (-0.75, 3.2), (-0.78, 1.995)], 0.05, closed=False))
        T.gap(T.quad([(0.76, -0.3), (0.76, 1.70), (1.78, 1.70), (2.04, 0.9), (2.085, -0.3)], 0.06, closed=False))
        T.gap(T.quad([(-1.80, -0.3), (-1.80, 1.0), (-2.06, 1.3)], 0.04, closed=False))


def parts(B, T, lod):
    import rc_lib as L
    import rc_parts as K
    V = K.V
    hi = lod == 0
    S, M = L.Parts(), L.Parts()
    # ---- lamps: a rail of LEDs along the inner edge, two projectors
    Q = T.plan([(2.085, 0.515), (2.02, 0.725), (1.87, 0.845)])
    pos, nrm = T.xyz(Q)
    L.rail(S, [V(p - n * 0.032) for p, n in zip(pos, nrm)], [V(n) for n in nrm], 0.016, 0.012, 'led')
    heads = []
    for x, y in ((2.015, 0.60), (1.93, 0.72)):
        p, n = K.on_top(B, x, y)
        ax = (V(n) + V((1.6, 0.0, 0.0))).normalized()
        if hi:
            K.projector(S, V(p - n * 0.024), ax, 0.023, 0.034)
        heads.append([round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3)])
    # ---- nose: blade, bars of the mouth, plate
    K.splitter(M, B, 1.78, 0.132, out=-0.006, depth=0.15, n=26 if hi else 12)
    if hi:
        for z in (0.262, 0.305, 0.348):
            M.box((XN - 0.11, 0, z), (0.02, 0.86, 0.008), 'trim')
    K.plate(M, (XN - 0.035, 0, 0.332), 0.52, 0.11, normal=(1, 0, -0.12))
    # ---- tail: four pipes, fins, plate
    for y in (0.40, 0.53):
        K.exhaust(S, (XT - 0.006, y, 0.43), 0.16, 0.046, segs=18 if hi else 8)
    K.diffuser_fins(S, B, [0.16, 0.30] if hi else [0.30], -1.82, XT + 0.012, 0.17, 0.33)
    K.plate(M, (XT + 0.008, 0, 0.613), 0.52, 0.11, normal=(-1, 0, 0.06))
    # ---- mirrors, flush handles, wipers
    if hi:
        p, n = K.on_top(B, 0.50, 0.835)
        K.mirror(S, V(p) - V(n) * 0.01, (0.47, 1.01, float(p[2]) + 0.085), size=(0.09, 0.19, 0.10), foot=(0.06, 0.016))
        p, n = B.eval([-0.52], [3.18])
        S.box(V(p[0]) + V(n[0]) * 0.004, (0.17, 0.012, 0.022), 'trim', chamfer=0.004)
        for y0, y1 in ((0.32, -0.28), (-0.36, -0.66)):
            a, na = K.on_top(B, 0.652, abs(y0))
            b, nb = K.on_top(B, 0.61, abs(y1))
            a[1], b[1] = y0, y1
            na = V((na[0], na[1] * np.sign(y0 or 1), na[2]))
            K.wiper(M, V(a), V(b), na)
    # ---- cabin
    K.cabin(M, B, -0.98, 0.63, 0.16, [(-0.34, 0.36), (-0.34, -0.36)], (0.26, 0.36, 0.72), dash_z=0.80, lod=lod, seat_w=0.44,
            recline=24)
    obs = [K.finish(S, 'side_tmp', mirror=True), K.finish(M, 'mid_tmp')]
    ex = dict(headlights=[heads[0], [heads[0][0], -heads[0][1], heads[0][2]]],
              taillights=[[XT + 0.04, 0.62, 0.765], [XT + 0.04, -0.62, 0.765]],
              brake_bar=[[XT + 0.04, 0.60, 0.73], [XT + 0.04, -0.60, 0.73]],
              exhausts=[[XT, 0.465, 0.43, -1, 0, 0], [XT, -0.465, 0.43, -1, 0, 0]])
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
# cockpit (first-person view): a grand tourer. Two instruments in pods of their own on top of the dashboard, dark
# leather over a band of tan leather, a console that falls from the dashboard to the tunnel with its screen
# ======================================================================================================
HIP = (-0.34, 0.37, 0.40)
RECLINE = 24.0
WHEEL_C = (0.05, 0.37, 0.745)
WHEEL_RAKE = 22.0


def interior(lod=0, lining=True):
    import math
    import sys
    import rc_lib as L
    import rc_parts as K
    import rc_interior as I
    V = L.V
    EYE = I.eye_of(HIP, RECLINE)
    FL = 0.16
    XB, XD = -1.02, 0.75
    B, lin, P = I.begin(sys.modules[__name__], lod, XB, XD + 0.02, FL, lin_back=-1.86, lining='lining2')        # dark headliner
    kb = B.names.index('belt')

    def wall(x):
        return float(B.fy[kb](x)) - 0.055

    for sgn in (1, -1):
        I.door_card(P, B, -0.92, 0.46, FL, sgn, inset=0.055, top='leather', insert='leather2', arm_z=0.57)
        # a bright line along the door, under the glass
        I.tube(P, [V(x, sgn * (wall(x) - 0.052), float(B.fz[kb](x)) - 0.036) for x in (-0.80, -0.5, -0.2, 0.1, 0.36)], 0.004, 'chrome', closed=False, segs=6)
    # ---- dashboard: dark leather over the top, a band of tan leather, the lower panel
    HALF = 0.76

    def cowl(y):
        return XD - 0.18 * (y / HALF) ** 2

    def pad(y):
        x0 = cowl(y)
        return [(x0 + 0.03, 0.872), (x0 - 0.07, 0.888), (0.5 * (x0 - 0.07 + 0.40), 0.893), (0.40, 0.888), (0.345, 0.872), (0.322, 0.848), (0.316, 0.83)]

    def band(y):
        return [(0.316, 0.83), (0.306, 0.815), (0.300, 0.79), (0.300, 0.765), (0.306, 0.74), (0.318, 0.725)]

    def lower(y):
        return [(0.318, 0.725), (0.335, 0.70), (0.37, 0.64), (0.43, 0.575), (0.50, 0.545), (0.62, 0.535)]

    I.dash(P, pad, HALF, 'leather', n=23, want=(-0.3, 0, 1))
    I.dash(P, band, HALF, 'leather2', n=23, want=(-1, 0, 0))
    I.dash(P, lower, HALF, 'plastic', n=23, want=(-1, 0, -0.5))
    for z in (0.829, 0.726):                                                                      # bright fillets above and under the band
        I.tube(P, [V(0.3145 if z > 0.8 else 0.3165, y, z) for y in (-HALF + 0.01, -0.4, 0.0, 0.4, HALF - 0.01)], 0.0035, 'chrome', closed=False, segs=6)
    # ---- the two instruments, each in its pod, over the steering column
    dn = I.axis_of(11.0)
    sp_c, rv_c = V(0.305, 0.37 + 0.072, 0.915), V(0.305, 0.37 - 0.072, 0.915)
    for c in (sp_c, rv_c):
        I.lathe(P, [(0.071, -0.115), (0.074, -0.05), (0.074, -0.012), (0.068, 0.0)], c, dn, 40, 'leather')
    sp_piv = I.dial(P, sp_c, dn, 0.060, 'dial_speed', bezel='chrome', depth=0.016, lip=0.007)
    rv_piv = I.dial(P, rv_c, dn, 0.060, 'dial_rpm', bezel='chrome', depth=0.016, lip=0.007)
    P.box((0.36, 0.37, 0.878), (0.13, 0.20, 0.05), 'leather', chamfer=0.02)                       # what joins the pods to the dashboard
    n_, u_, r_ = I.frame(dn)
    I.display(P, V(0.2925, 0.37, 0.874), dn, 0.056, 0.027, 'display', border=0.003, t=0.006)
    # ---- vents: round at both ends, two flat ones over the console
    for y in (0.665, -0.665):
        I.vent_round(P, (0.2985, y, 0.778), (-1, 0, 0.04), 0.036)
    for y in (0.105, -0.105):
        I.vent_rect(P, (0.2985, y, 0.778), (-1, 0, 0.04), 0.15, 0.05, bezel='chrome')
    # passenger: a line and the glovebox
    P.box((0.352, -0.44, 0.665), (0.012, 0.40, 0.005), 'trim', M=K.rot_y(-58))
    # ---- console: from the band down and back to the tunnel, facing up to the driver
    cn = V(-0.73, 0, 0.685).normalized()
    cu = V(0.685, 0, 0.73).normalized()
    cc = V(0.184, 0, 0.583)
    I.slab(P, cc, cn, (0, 0, 1), 0.27, 0.40, 0.11, 'leather', 0.012)
    I.slab(P, cc + cn * 0.001, cn, (0, 0, 1), 0.235, 0.37, 0.004, 'alu', 0.003)
    I.display(P, cc + cu * 0.095 + cn * 0.004, cn, 0.20, 0.105, 'display2', border=0.006, t=0.008)
    for y in (-0.075, 0.0, 0.075):
        I.knob(P, cc - cu * 0.005 + V(0, y, 0) + cn * 0.003, cn, 0.017, 0.016)
    for q in range(6):
        I.slab(P, cc - cu * 0.060 + V(0, (q - 2.5) * 0.034, 0) + cn * 0.004, cn, (0, 0, 1), 0.026, 0.018, 0.005, 'plastic', 0.002)
    I.toggles(P, cc - cu * 0.125 + cn * 0.004, cn, 4, 0.04, up=cu)
    # tunnel with its armrest, the lever, the brake switch, cup holders
    P.box((-0.33, 0, 0.30), (1.40, 0.25, 0.26), 'leather', chamfer=0.035)
    P.box((-0.62, 0, 0.455), (0.46, 0.21, 0.06), 'leather2', chamfer=0.025)                       # armrest
    P.box((-0.06, 0, 0.432), (0.30, 0.17, 0.006), 'alu', chamfer=0.003)
    I.lever(P, (-0.02, 0.0, 0.436), (-0.045, 0.0, 0.575), knob_r=0.027, boot=0.05, knob_m='alu', boot_m='leather')
    I.knob(P, (-0.16, 0.045, 0.436), (0, 0, 1), 0.024, 0.014)
    I.slab(P, (-0.16, -0.045, 0.436), (0, 0, 1), (1, 0, 0), 0.045, 0.03, 0.008, 'plastic', 0.003)
    for x in (-0.27, -0.36):
        I.lathe(P, [(0.043, 0.0), (0.043, 0.004), (0.038, 0.004), (0.036, -0.05)], (x, 0, 0.432), (0, 0, 1), 20, 'alu')
    # ---- driver: column, pedals
    ax = I.axis_of(WHEEL_RAKE)
    I.column(P, WHEEL_C, ax, 0.27)
    I.pedals(P, 0.56, 0.37, 0.245, manual=False)
    P.box((0.62, 0, 0.36), (0.04, 1.46, 0.50), 'carpet')                                          # firewall
    # ---- seats, and the shelf behind them under the long rear window
    for sy in (1, -1):
        I.seat(P, (HIP[0], sy * HIP[1], HIP[2]), recline=RECLINE, w=0.50, style='sport', main='leather', insert='leather2')
    I.shelf(P, B, XB, -1.86, inset=0.05, drop=0.03, mname='carpet')
    P.box((XB - 0.01, 0, 0.80), (0.05, 1.30, 0.09), 'leather', chamfer=0.02)                       # the roll at the front of the shelf
    # ---- roof: mirror, visors, lamp
    mir = I.mirror(P, (-0.03, 0.0, 1.148), w=0.23, h=0.06, eye=EYE, aim=(-1.55, 0.0, 1.0), stalk_to=(-0.085, 0, 1.20))
    for sy in (0.37, -0.37):
        I.visor(P, (-0.165, sy, 1.195), w=0.30, d=0.10, pitch=10, mname='lining2')     # behind the header, against the roof
    Pw = L.Parts()
    I.wheel(Pw, R=0.18, tube_r=0.017, style='three', rim='leather', spoke='alu', pad='leather', paddles=True, buttons=True)
    ob, wh = I.end(ID, P, lin, lining, Pw, WHEEL_C, ax)
    rad, r4 = math.radians, lambda v: [round(c, 4) for c in v]
    ex = dict(eye=list(EYE), wheel=dict(pivot=list(WHEEL_C), axis=r4(ax), turns=1.2),
              needles=dict(speed=dict(pivot=r4(sp_piv), axis=r4(dn), a0=rad(135), a1=rad(-135), max=320, step=20, every=2, src='kmh'),
                           rpm=dict(pivot=r4(rv_piv), axis=r4(dn), a0=rad(135), a1=rad(-135), max=8000, src='rpm')),
              mirror=dict(c=mir[0], n=mir[1], w=0.23, h=0.06), style='rambla', needle_color=0xff3b1a,
              dial=dict(fondo0='#1b1c1f', fondo1='#08090a', tinta='#f4f1e8'),
              screens=dict(display=dict(kind='marcha', w=200, h=96), display2=dict(kind='consola', w=640, h=336)))
    return {'int': ob, 'int_wheel': wh,
            'int_needle_speed': I.needle(sp_piv, dn, 0.053, 'rc_%s_int_needle_speed' % ID),
            'int_needle_rpm': I.needle(rv_piv, dn, 0.053, 'rc_%s_int_needle_rpm' % ID),
            'extras': ex}
