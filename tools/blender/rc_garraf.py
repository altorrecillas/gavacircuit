"""Garraf RS: all-wheel-drive rally-bred coupé (invented, unbranded). Short and wide, blistered arches, vented bonnet,
round driving lamps in the bumper, a tall spoiler over a sloping tailgate, mud flaps and long-travel suspension."""
import numpy as np
from rc_body import Body, Spl, Nose

ID = 'garraf'
SPEC = dict(wb=2.55, track=(1.60, 1.60), R=0.335, tw=0.235, hl=2.13, hw=0.96, H=1.33, lock=36, bump=0.12)
XN, XT = 2.16, -2.09
XF, XR = 1.275, -1.275
ZT = 0.48


def design():
    S = Spl
    ye = S([(XN, 0.0), (2.15, 0.34), (2.09, 0.62), (1.96, 0.82), (1.75, 0.93), (XF, 0.96), (0.72, 0.915), (0.0, 0.90),
            (-0.7, 0.915), (XR, 0.96), (-1.75, 0.94), (-1.98, 0.88), (XT, 0.80)])
    ze = S([(XN, ZT), (1.9, 0.51), (XF, 0.62), (0.5, 0.62), (-0.5, 0.63), (XR, 0.66), (-1.9, 0.60), (XT, 0.54)])
    tail = [(-1.87, 0.88), (-1.94, 0.80), (-2.0, 0.70), (-2.05, 0.60), (XT, 0.55)]

    def T_(dz):
        return [(x, z + dz * (z - 0.50) / 0.38) for x, z in tail]
    zc = S([(XN, ZT), (2.15, 0.58), (2.11, 0.67), (2.03, 0.73), (1.80, 0.80), (XF, 0.875), (0.9, 0.925), (0.72, 0.955),
            (0.67, 0.98), (0.48, 1.11), (0.28, 1.225), (0.10, 1.295), (-0.10, 1.325), (-0.45, 1.332), (-0.95, 1.318),
            (-1.40, 1.29), (-1.48, 1.275), (-1.53, 1.24), (-1.63, 1.12), (-1.76, 0.98)] + tail)
    N = Nose(ye, ze, zc, 1.75, 0.36, p=0.5, free=(1.40, 2.10))
    y_rail = N.y([(XN, 0.3), (1.9, 0.40), (XF, 0.50), (0.95, 0.61), (0.72, 0.70), (0.5, 0.665), (0.3, 0.63), (0.1, 0.61),
                  (-0.5, 0.61), (XR, 0.61), (-1.5, 0.60), (-1.75, 0.60), (XT, 0.57)], 0.42)
    y_belt = N.y([(XN, 0.5), (1.9, 0.60), (XF, 0.69), (0.95, 0.76), (0.72, 0.80), (0.4, 0.81), (-0.6, 0.812), (XR, 0.80),
                  (-1.6, 0.78), (-1.85, 0.75), (-2.0, 0.72), (XT, 0.66)], 0.66)
    y_crest = N.y([(XN, 0.7), (1.9, 0.82), (XF, 0.875), (0.95, 0.87), (0.4, 0.865), (-0.6, 0.87), (XR, 0.90), (-1.6, 0.885),
                   (-1.9, 0.84), (XT, 0.74)], 0.90)
    y_sill = N.y([(XN, 0.74), (1.9, 0.84), (XF, 0.90), (0.0, 0.885), (XR, 0.90), (-1.8, 0.86), (XT, 0.72)], 0.93)
    corners = [
        ('centre', 0.0, zc,
         [(XN, 1.5), (1.7, 4.0), (0.8, 4.0), (0.3, 3.0), (-1.5, 3.0), (XT, 3.0)],
         [(XN, 0.0), (0.8, 0.0), (0.2, 0.01), (-1.3, 0.012), (-1.5, 0.004), (XT, 0.0)]),
        # 1 bonnet bulge, A-pillar, edge of the roof, corner of the tailgate glass
        ('rail', y_rail,
         N.z(y_rail, [(XN, 0.6), (1.9, 0.79), (XF, 0.868), (0.9, 0.915), (0.72, 0.945), (0.67, 0.968), (0.48, 1.095),
                      (0.28, 1.205), (0.10, 1.268), (-0.10, 1.293), (-0.45, 1.30), (-0.95, 1.287), (-1.40, 1.26),
                      (-1.48, 1.245), (-1.53, 1.21), (-1.63, 1.10), (-1.76, 0.972)] + T_(-0.005)),
         [(XN, 0.3), (1.3, 0.35), (0.85, 0.2), (0.70, 0.03), (0.3, 0.035), (0.05, 0.06), (-1.3, 0.065), (-1.5, 0.05), (XT, 0.05)],
         [(XN, 0.0), (0.8, 0.0), (0.4, 0.008), (-1.3, 0.008), (-1.5, 0.0), (XT, 0.0)]),
        # 2 side of the bonnet, foot of the glass, corner of the tail
        ('belt', y_belt,
         N.z(y_belt, [(XN, 0.6), (1.9, 0.80), (XF, 0.875), (0.95, 0.905), (0.72, 0.925), (0.4, 0.93), (0.0, 0.94),
                      (-0.6, 0.955), (XR, 0.97), (-1.6, 0.975), (-1.76, 0.965)] + T_(-0.012)),
         [(XN, 0.3), (1.3, 0.3), (0.85, 0.12), (0.70, 0.012), (-1.3, 0.012), (-1.6, 0.05), (XT, 0.06)]),
        # 3 top of the blistered wings, shoulder under the glass
        ('crest', y_crest,
         N.z(y_crest, [(XN, 0.6), (1.9, 0.78), (XF, 0.865), (0.95, 0.87), (0.4, 0.868), (0.0, 0.875), (-0.6, 0.89),
                       (XR, 0.915), (-1.6, 0.915), (-1.76, 0.90)] + T_(-0.02)),
         [(XN, 0.1), (1.3, 0.09), (0.8, 0.06), (-1.2, 0.06), (-1.6, 0.07), (XT, 0.06)],
         [(XN, 0.0), (1.2, 0.004), (-1.4, 0.004), (XT, 0.0)]),
        # 4 widest line of the body: it swells over the wheels
        ('edge', ye, ze,
         [(XN, 0.05), (1.8, 0.12), (XF, 0.26), (XR, 0.26), (-1.8, 0.14), (XT, 0.07)],
         0.004),
        # 5 sill
        ('sill', y_sill,
         [(XN, ZT), (2.153, 0.36), (2.10, 0.27), (1.9, 0.235), (XF, 0.22), (0.0, 0.21), (XR, 0.22), (-1.8, 0.26),
          (-2.0, 0.32), (XT, 0.36)],
         0.045),
        # 6 floor centre line
        ('floor', 0.0,
         [(XN, ZT), (2.153, 0.34), (2.10, 0.25), (1.9, 0.205), (0.0, 0.19), (-1.5, 0.20), (-1.9, 0.27), (XT, 0.355)],
         0.5),
    ]
    return Body(corners, XT, XN)


WHEEL = dict(R=SPEC['R'], tw=SPEC['tw'], rr=0.245, style='garraf')
RA = SPEC['R'] + 0.05
LAMP = [(2.03, 0.40), (2.015, 0.66), (1.89, 0.83), (1.78, 0.855), (1.80, 0.72), (1.91, 0.52), (1.94, 0.40)]
XB = -1.50                                                                     # the tail starts here (rear views)


def ellipse(c, a, b, rot=0.0, n=36):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    cr, sr = np.cos(np.radians(rot)), np.sin(np.radians(rot))
    x, y = a * np.cos(t), b * np.sin(t)
    Q = np.stack([c[0] + x * cr - y * sr, c[1] + x * sr + y * cr], 1)
    return np.vstack([Q, Q[:1]])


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
    front = dict(x_lo=1.75, x_hi=XN - 0.003)
    rear = dict(x_lo=XB, x_hi=XT + 0.002)
    lowf = dict(x_a=XN - 0.001, x_b=1.72)
    # ---- underbody, black sills and rear valance, arches with their black lips
    T.region(T.quad([(XN - 0.07, 5.35), (XT - 0.2, 5.35), (XT - 0.2, 7.0), (XN - 0.07, 7.0)]), mat='trim')
    T.region(T.quad([(XF, 4.82), (XR, 4.82), (XR, 5.4), (XF, 5.4)]), mat='trim')
    T.region(T.quad([(-1.76, 4.5), (XT - 0.2, 4.5), (XT - 0.2, 5.4), (-1.76, 5.4)], 0.03), mat='trim')
    T.arch(XF, SPEC['R'], RA, 0.64, flare=(0.035, 'trim'))
    T.arch(XR, SPEC['R'], RA, 0.64, flare=(0.035, 'trim'))
    # ---- glass, each pane in its black border; the roof and the pillars stay in body colour
    T.region(T.quad([(0.745, -0.5), (0.745, 0.86), (0.68, 0.975), (0.07, 0.975), (0.01, 0.86), (0.01, -0.5)], 0.035), mat='frit')
    T.region(T.quad([(0.715, -0.5), (0.715, 0.82), (0.66, 0.915), (0.10, 0.915), (0.045, 0.80), (0.045, -0.5)], 0.03), mat='glass')
    T.region(T.quad([(0.66, 1.985), (0.175, 1.06), (-1.27, 1.06), (-1.50, 1.985)], 0.03), mat='frit')
    T.region(T.quad([(0.60, 1.94), (0.165, 1.125), (-0.27, 1.125), (-0.27, 1.94)], 0.028), mat='glass')
    T.region(T.quad([(-0.345, 1.94), (-0.345, 1.125), (-1.225, 1.125), (-1.41, 1.94)], 0.028), mat='glass')
    T.centred(T.face(hrect(0.56, 1.0, 1.235, 0.05), v1='belt', **rear), mat='frit')
    T.centred(T.face(hrect(0.525, 1.03, 1.205, 0.04), v1='belt', **rear), mat='glass')
    # ---- bonnet vents, vent behind the front wheel
    T.hole(T.quad([(1.42, 0.30), (1.08, 0.30), (1.08, 0.80), (1.42, 0.66)], 0.03),
           wall=dict(dir=(0.0, 0.0, -1.0), rows=[(0.018, 'paint'), (0.05, 'trim')], cap='grille', lip=0.005))
    T.hole(T.quad([(0.86, 3.30), (0.74, 3.30), (0.74, 3.86), (0.86, 3.86)], 0.02),
           wall=dict(dir=(-0.35, -1.0, 0.0), rows=[(0.02, 'paint'), (0.08, 'trim')], cap='grille', lip=0.006))
    # ---- nose: slot between the lamps, big lower intake, round driving lamps, headlamps
    slot = rounded(np.array([(0.0, 0.705), (0.36, 0.705), (0.34, 0.655), (0.0, 0.655)]), 0.018, False)
    T.hole_c(T.face(slot, **front),
             wall=dict(dir=(-1, 0, 0), rows=[(0.012, 'paint'), (0.06, 'trim')], cap='grille', lip=0.004))
    mouth = rounded(np.array([(0.0, 0.44), (0.46, 0.44), (0.40, 0.275), (0.0, 0.275)]), 0.035, False)
    T.hole_c(T.low(mouth, v1='floor', **lowf),
             wall=dict(dir=(-1, 0, 0), rows=[(0.02, 'trim'), (0.12, 'trim')], cap='grille', lip=0.006))
    T.region(T.low(ellipse((0.665, 0.365), 0.082, 0.082), **lowf), mat='trim')
    T.pocket(T.low(ellipse((0.665, 0.365), 0.066, 0.066), **lowf), depth=0.035, wall='chrome', floor='headlight')
    T.pocket(T.plan(LAMP + LAMP[:1]), depth=0.06)
    # ---- tail: lamps joined by a strip of light, plate recess
    T.walls.append((T.across(XT + 1e-4, 0, 6), False, dict(dir=(1, 0, 0), rows=[(0.012, 'trim')], cap='trim', lip=0.006)))
    T.region(T.face(rrect(0.40, 0.80, 0.775, 0.868, 0.022), **rear), mat='frit')
    T.region(T.face(rrect(0.415, 0.785, 0.787, 0.856, 0.016), **rear), mat='taillight')
    T.region(T.face(rrect(0.56, 0.77, 0.80, 0.843, 0.012), **rear), mat='brakelight')
    T.region(T.face(rrect(0.50, 0.545, 0.80, 0.843, 0.01), **rear), mat='indicator')
    T.region(T.face(rrect(0.435, 0.485, 0.80, 0.843, 0.01), **rear), mat='reverselight')
    T.centred(T.face(hrect(0.40, 0.812, 0.832, 0.008), **rear), mat='taillight')
    T.centred(T.face(hrect(0.30, 0.61, 0.735, 0.02), **rear), mat='trim')
    if hi:
        # shut lines: door, bonnet, tailgate
        T.gap(T.quad([(0.665, 2.0), (0.66, 3.2), (0.67, 4.80), (-0.30, 4.80), (-0.30, 2.0)], 0.04, closed=False))
        T.gap(T.quad([(0.80, -0.3), (0.80, 1.72), (1.70, 1.72), (1.96, 0.9), (2.0, -0.3)], 0.06, closed=False))
        T.gap(T.face(rounded(np.array([(0.63, 1.25), (0.69, 0.99), (0.82, 0.90), (0.82, 0.62), (0.76, 0.585), (0.0, 0.585)]),
                             0.03, False), **rear))


def parts(B, T, lod):
    import rc_lib as L
    import rc_parts as K
    V = K.V
    hi = lod == 0
    S, M = L.Parts(), L.Parts()
    # ---- headlamps: LED rail and two projectors
    Q = T.plan([(2.005, 0.44), (1.985, 0.655), (1.865, 0.81)])
    pos, nrm = T.xyz(Q)
    L.rail(S, [V(p - n * 0.032) for p, n in zip(pos, nrm)], [V(n) for n in nrm], 0.016, 0.012, 'led')
    heads = []
    for x, y in ((1.945, 0.55), (1.885, 0.70)):
        p, n = K.on_top(B, x, y)
        ax = (V(n) + V((1.6, 0.0, 0.0))).normalized()
        if hi:
            K.projector(S, V(p - n * 0.024), ax, 0.024, 0.034)
        heads.append([round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3)])
    # ---- nose: blade, bars of the intake, plate
    K.splitter(M, B, 1.72, 0.20, out=-0.004, depth=0.13, n=26 if hi else 12)
    if hi:
        for z in (0.315, 0.355, 0.395):
            M.box((XN - 0.10, 0, z), (0.02, 0.80, 0.008), 'trim')
    K.plate(M, (XN - 0.002, 0, 0.545), 0.52, 0.11, normal=(1, 0, 0.1))
    # ---- tall spoiler over the tailgate (on two feet), roof vent, aerial
    K.roof_lip(S, B, -1.46, 0.27, v1=0.97, thick=0.03, drop=-0.035, mname='paint2', taper=0.0)
    if hi:
        M.box((-0.02, 0, 1.322), (0.22, 0.28, 0.03), 'paint2', chamfer=0.012)
        M.cyl((-1.20, 0, 1.31), (-1.36, 0, 1.52), 0.004, 0.002, 6, 'trim')
    # ---- mud flaps
    for x in (XF - RA - 0.035, XR - RA - 0.035):
        S.box((x, 0.80, 0.335), (0.012, 0.24, 0.27), 'trim')
    # ---- mirrors, handles, wipers
    if hi:
        K.mirror(S, (0.60, 0.815, 0.95), (0.575, 0.965, 1.0), size=(0.10, 0.19, 0.115), foot=(0.07, 0.022))
        p, n = B.eval([-0.14], [3.25])
        S.box(V(p[0]) + V(n[0]) * 0.012, (0.16, 0.02, 0.026), 'trim', chamfer=0.007)
        for y0, y1 in ((0.32, -0.28), (-0.36, -0.64)):
            a, na = K.on_top(B, 0.728, abs(y0))
            b, nb = K.on_top(B, 0.685, abs(y1))
            a[1], b[1] = y0, y1
            na = V((na[0], na[1] * np.sign(y0 or 1), na[2]))
            K.wiper(M, V(a), V(b), na)
    # ---- tail: plate, two big pipes
    K.plate(M, (XT + 0.062, 0, 0.672), 0.52, 0.11, normal=(-1, 0, 0.18))
    K.exhaust(S, (XT - 0.004, 0.50, 0.375), 0.16, 0.052, segs=18 if hi else 8)
    # ---- cabin
    K.cabin(M, B, -1.46, 0.70, 0.215, [(-0.08, 0.36), (-0.08, -0.36)], (0.42, 0.36, 0.80), dash_z=0.86, lod=lod, seat_w=0.45,
            recline=20)
    obs = [K.finish(S, 'side_tmp', mirror=True), K.finish(M, 'mid_tmp')]
    ex = dict(headlights=[heads[0], [heads[0][0], -heads[0][1], heads[0][2]]],
              taillights=[[XT + 0.08, 0.60, 0.82], [XT + 0.08, -0.60, 0.82]],
              exhausts=[[XT, 0.50, 0.375, -1, 0, 0], [XT, -0.50, 0.375, -1, 0, 0]])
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
# cockpit (first-person view): a rally car for the road. Roll cage in the colour of the body, two buckets, a flocked
# dashboard with a digital display behind a suede wheel, carbon switch panel, tall sequential lever and handbrake
# ======================================================================================================
HIP = (-0.08, 0.37, 0.445)
RECLINE = 18.0
WHEEL_C = (0.325, 0.37, 0.80)
WHEEL_RAKE = 20.0


def interior(lod=0, lining=True):
    import math
    import sys
    import rc_lib as L
    import rc_parts as K
    import rc_interior as I
    V = L.V
    EYE = I.eye_of(HIP, RECLINE)
    FL = 0.215
    XBK, XD = -1.42, 0.80
    B, lin, P = I.begin(sys.modules[__name__], lod, XBK, XD + 0.02, FL, lin_back=XB)
    kb, kr, kc = B.names.index('belt'), B.names.index('rail'), B.names.index('centre')

    def wall(x):
        return float(B.fy[kb](x)) - 0.055

    def rail(x, d=0.052):
        """A point inside the roof rail: d in from the skin towards the driver's eyes, so that from the seat the bar
        lies over the pillar and not beside it."""
        p = V(x, float(B.fy[kr](x)), float(B.fz[kr](x)))
        return p + (V(*EYE) - p).normalized() * d

    for sgn in (1, -1):
        I.door_card(P, B, -0.56, 0.62, FL, sgn, inset=0.055, top='carbon', panel='carbon', insert='carbon', pull='alu', arm_z=0.60,
                    speaker=False, pocket=False, switches=False)
    # ---- dashboard: flocked top, carbon band, lower panel
    HALF = 0.74

    def cowl(y):
        return XD - 0.14 * (y / HALF) ** 2

    def pad(y):
        x0 = cowl(y)
        return [(x0 + 0.03, 0.915), (x0 - 0.07, 0.928), (0.5 * (x0 - 0.07 + 0.60), 0.931), (0.60, 0.928), (0.565, 0.915), (0.55, 0.895), (0.546, 0.875)]

    def band(y):
        return [(0.546, 0.875), (0.540, 0.86), (0.537, 0.83), (0.537, 0.80), (0.540, 0.775), (0.548, 0.76)]

    def lower(y):
        return [(0.548, 0.76), (0.56, 0.735), (0.59, 0.68), (0.64, 0.62), (0.70, 0.59), (0.80, 0.58)]

    I.dash(P, pad, HALF, 'soft', n=21, want=(-0.3, 0, 1))
    I.dash(P, band, HALF, 'carbon', n=21, want=(-1, 0, 0))
    I.dash(P, lower, HALF, 'plastic', n=21, want=(-1, 0, -0.5))
    # ---- the display behind the wheel, under a small carbon hood, with the row of shift lights on top
    dn = I.axis_of(9.0)
    dc = V(0.530, 0.37, 0.812)
    n_, u_, r_ = I.frame(dn)
    I.slab(P, dc - dn * 0.002, dn, (0, 0, 1), 0.215, 0.118, 0.05, 'carbon', 0.008)
    I.display(P, dc + dn * 0.0012, dn, 0.176, 0.086, 'display', border=0.005, t=0.006)
    P.box(dc + u_ * 0.068 + dn * 0.016, (0.05, 0.225, 0.012), 'carbon', M=I.mat3(dn, r_, u_), chamfer=0.004)       # hood
    for q in range(11):
        P.box(dc + u_ * 0.0545 + r_ * (q - 5) * 0.0125 + dn * 0.004, (0.004, 0.008, 0.005), 'lit', M=I.mat3(dn, r_, u_))
    # ---- vents and the switch panel in the middle
    for y in (0.64, -0.64, -0.16):
        I.vent_round(P, (0.5355, y, 0.82), (-1, 0, 0.04), 0.036, bezel='alu')
    pn = V(-1, 0, 0.30).normalized()
    pc = V(0.495, 0.0, 0.705)                                                                       # it stands out of the dashboard
    pn_, pu_, pr_ = I.frame(pn)
    I.slab(P, pc, pn, (0, 0, 1), 0.25, 0.21, 0.13, 'carbon', 0.008)
    I.display(P, pc + pu_ * 0.066 + pn * 0.003, pn, 0.12, 0.04, 'display2', border=0.004, t=0.006)
    I.toggles(P, pc + pu_ * 0.012 + pn * 0.003, pn, 5, 0.04, up=pu_)
    for q, y in enumerate((-0.085, -0.03, 0.03)):
        I.knob(P, pc - pu_ * 0.058 + V(0, y, 0) + pn * 0.003, pn, 0.017, 0.018, 'alu' if q else 'plastic')
    I.lathe(P, [(0.021, 0.0), (0.021, 0.012), (0.016, 0.02), (0.0, 0.02)], pc - pu_ * 0.058 + V(0, 0.085, 0) + pn * 0.003, pn, 20, 'red')   # the kill switch
    # co-driver: the foot plate, a grab bar
    P.box((0.66, -0.37, 0.30), (0.012, 0.36, 0.26), 'alu', M=K.rot_y(-35), chamfer=0.003)
    I.tube(P, [V(0.552, -0.50, 0.80), V(0.525, -0.46, 0.80), V(0.525, -0.28, 0.80), V(0.552, -0.24, 0.80)], 0.010, 'alu', closed=False, segs=8)
    # ---- tunnel, the sequential lever beside the wheel, the hydraulic handbrake behind it
    P.box((0.02, 0, 0.29), (1.36, 0.17, 0.15), 'plastic', chamfer=0.03)
    P.box((0.20, 0.0, 0.368), (0.34, 0.15, 0.008), 'carbon', chamfer=0.003)
    I.lever(P, (0.25, 0.045, 0.37), (0.205, 0.075, 0.70), knob_r=0.026, boot=0.035, shaft='alu', knob_m='plastic', boot_m='rubber')
    P.cyl(V(0.07, 0.04, 0.37), V(0.035, 0.05, 0.60), 0.010, 0.010, 10, 'alu')
    P.cyl(V(0.035, 0.05, 0.60), V(0.018, 0.055, 0.715), 0.017, 0.017, 12, 'rubber')
    P.box((0.085, 0.04, 0.385), (0.09, 0.05, 0.035), 'alu', chamfer=0.006)
    # ---- driver: column, pedals with their plate
    ax = I.axis_of(WHEEL_RAKE)
    I.column(P, WHEEL_C, ax, 0.24, stalks=True)
    I.pedals(P, 0.78, 0.37, 0.30, manual=False)
    P.box((0.70, 0.37, 0.228), (0.30, 0.40, 0.006), 'alu', chamfer=0.002)
    P.box((0.84, 0, 0.42), (0.04, 1.42, 0.50), 'carpet')                                          # firewall
    # ---- two buckets, harness bar and the bare back of the cabin
    for sy in (1, -1):
        I.seat(P, (HIP[0], sy * HIP[1], HIP[2]), recline=RECLINE, w=0.46, style='bucket', main='soft', insert='leather2', shell='carbon')
        for q in (-0.055, 0.055):                                                                 # harness: two belts over the shoulders down to the bar
            P.box((-0.50, sy * (HIP[1] + q), 0.905), (0.36, 0.046, 0.004), 'red', M=K.rot_y(22))
    P.box((-0.95, 0, FL + 0.012), (0.90, 1.20, 0.006), 'alu')
    # ---- roll cage (in the colour of the body): main hoop behind the seats, bars along the roof rails and down the screen
    # pillars, a bar over the screen, door bars, stays to the rear turrets, a diagonal and the harness bar
    R_ = 0.021
    XH = -0.64
    top_h = rail(XH)
    for sgn in (1, -1):
        m = lambda p: V(p[0], sgn * p[1], p[2])
        hoop = [V(XH, wall(XH) - 0.05, FL), V(XH, wall(XH) - 0.05, 0.86), top_h, V(XH, 0.0, float(B.fz[kc](XH)) - 0.062)]
        I.tube(P, [m(p) for p in hoop], R_, 'paint', closed=False, segs=10)
        front = [top_h, rail(-0.30), rail(0.02), rail(0.30), rail(0.52), V(0.70, wall(0.70) - 0.045, 0.90), V(0.76, wall(0.76) - 0.045, FL)]
        I.tube(P, [m(p) for p in front], R_, 'paint', closed=False, segs=10)
        for za, zb_ in ((0.74, 0.42), (0.42, 0.74)):                                              # door bars: a cross
            I.tube(P, [m(V(XH, wall(XH) - 0.10, za)), m(V(0.72, wall(0.72) - 0.095, zb_))], R_ * 0.9, 'paint', closed=False, segs=8)
        I.tube(P, [m(top_h), m(V(-1.05, 0.50, 0.86)), m(V(-1.32, 0.47, 0.50))], R_, 'paint', closed=False, segs=10)   # rear stay
    hd = rail(0.02)
    I.tube(P, [hd, V(0.02, 0.0, float(B.fz[kc](0.02)) - 0.062), V(hd.x, -hd.y, hd.z)], R_, 'paint', closed=False, segs=10)        # over the screen
    I.tube(P, [V(XH, wall(XH) - 0.05, 0.86), V(XH, -(wall(XH) - 0.05), 0.86)], R_ * 0.9, 'paint', closed=False, segs=8)           # harness bar
    I.tube(P, [V(XH, wall(XH) - 0.05, FL + 0.02), V(XH, -top_h.y, top_h.z)], R_ * 0.9, 'paint', closed=False, segs=8)             # diagonal
    # ---- roof: mirror (no visors: the cage is where they would be)
    mir = I.mirror(P, (0.20, 0.0, 1.185), w=0.22, h=0.06, eye=EYE, aim=(-1.45, 0.0, 1.08), stalk_to=(0.215, 0, 1.222))
    Pw = L.Parts()
    I.wheel(Pw, R=0.175, tube_r=0.0165, style='three', rim='soft', spoke='alu', pad='carbon', paddles=True, buttons=True, marker='red', paddle_m='carbon')
    ob, wh = I.end(ID, P, lin, lining, Pw, WHEEL_C, ax)
    r4 = lambda v: [round(c, 4) for c in v]
    ex = dict(eye=list(EYE), wheel=dict(pivot=list(WHEEL_C), axis=r4(ax), turns=1.0), needles={},
              mirror=dict(c=mir[0], n=mir[1], w=0.22, h=0.06), light=1.35, style='garraf', tints=dict(leather2=0x8a1512),
              screens=dict(display=dict(kind='digital', w=704, h=344, style=dict(color='#eef4ff', acento='#ff5a1f')),
                           display2=dict(kind='tramo', w=480, h=160)))
    return {'int': ob, 'int_wheel': wh, 'extras': ex}
