"""Marina Hyper: mid-engined hypercar (invented, unbranded). Low wedge nose between tall front wings, cab-forward
teardrop canopy, buttresses running to the tail over a sunken engine deck, wide rear haunches, cut tail."""
import numpy as np
from rc_body import Body, Spl, smin, sstep

ID = 'marina'
SPEC = dict(wb=2.68, track=(1.66, 1.64), R=0.345, tw=0.285, hl=2.30, hw=1.00, H=1.13, lock=34, bump=0.07)
XN, XT = 2.32, -2.28          # nose, tail
XF, XR = 1.34, -1.34          # axles
ZT = 0.345                    # height of the nose tip (the leading edge on the centre line)


def design():
    S = Spl
    # plan outline (widest line) and its height; round the nose it is the leading edge
    ye = S([(XN, 0.0), (2.312, 0.26), (2.245, 0.58), (2.10, 0.83), (1.88, 0.965), (1.58, 1.03), (1.34, 1.045), (0.95, 1.0),
            (0.5, 0.93), (0.0, 0.885), (-0.45, 0.875), (-0.75, 0.93), (-1.0, 1.02), (-1.34, 1.05), (-1.8, 1.035),
            (-2.1, 0.985), (XT, 0.935)])
    ze = S([(XN, ZT), (2.25, 0.35), (2.12, 0.385), (1.97, 0.445), (1.75, 0.52), (1.34, 0.57), (0.8, 0.52), (0.0, 0.50),
            (-0.6, 0.52), (-1.0, 0.60), (-1.34, 0.65), (-1.9, 0.70), (XT, 0.71)])
    # centre line over the top: bonnet, screen, roof, engine deck
    zc = S([(XN, ZT), (2.24, 0.395), (2.0, 0.47), (1.7, 0.555), (1.4, 0.63), (1.15, 0.685), (1.0, 0.728), (0.90, 0.775),
            (0.6, 0.955), (0.32, 1.085), (0.05, 1.142), (-0.25, 1.135), (-0.55, 1.085), (-0.9, 0.995), (-1.3, 0.93),
            (-1.8, 0.895), (XT, 0.875)])

    def lim(fa, k):
        """A line never leaves the outline: towards the nose it stays at the fraction k of the half width."""
        fa = S(fa)
        return lambda x: smin(fa(x), k * ye(x))

    def dome(fy, fz, p=0.75, x0=1.80, dx=0.34):
        """Height of a line: its own in the body; round the nose all lines lie on one dome from the leading edge to
        the centre line."""
        fz = S(fz)

        def f(x):
            x = np.asarray(x, float)
            sfrac = np.clip(fy(x) / np.maximum(ye(x), 1e-6), 0.0, 1.0)
            zn = ze(x) + (zc(x) - ze(x)) * (1 - sfrac ** 2) ** p
            l = sstep((x - x0) / dx)
            return fz(x) * (1 - l) + zn * l
        return f

    y_rail = lim([(XN, 0.20), (2.0, 0.22), (1.7, 0.30), (1.34, 0.42), (1.05, 0.61), (0.95, 0.655), (0.7, 0.615), (0.32, 0.55),
                  (0.0, 0.535), (-0.4, 0.52), (-0.7, 0.49), (-1.0, 0.47), (-1.34, 0.45), (-1.9, 0.43), (XT, 0.42)], 0.30)
    y_belt = lim([(XN, 0.36), (2.0, 0.38), (1.7, 0.45), (1.34, 0.535), (1.05, 0.69), (0.9, 0.735), (0.5, 0.735), (0.0, 0.715),
                  (-0.4, 0.685), (-0.7, 0.65), (-1.0, 0.63), (-1.34, 0.62), (-1.9, 0.60), (XT, 0.575)], 0.50)
    y_crest = lim([(XN, 0.80), (2.0, 0.80), (1.7, 0.83), (1.34, 0.845), (1.0, 0.885), (0.5, 0.93), (0.0, 0.94), (-0.5, 0.935),
                   (-0.9, 0.915), (-1.34, 0.88), (-1.8, 0.85), (XT, 0.79)], 0.84)
    y_sill = lim([(XN, 0.90), (1.85, 0.93), (1.34, 0.975), (0.5, 0.985), (-0.6, 0.99), (-1.34, 0.985), (-1.8, 0.955),
                  (XT, 0.875)], 0.90)
    corners = [
        ('centre', 0.0, zc,
         [(XN, 1.0), (2.0, 5.0), (1.0, 6.0), (0.5, 3.5), (-0.5, 3.5), (-1.0, 5.0), (XT, 5.0)]),
        # 1 edge of the keel of the nose, A-pillar, cant rail, buttress ridge
        ('rail', y_rail,
         dome(y_rail, [(XN, 0.40), (2.0, 0.465), (1.7, 0.55), (1.4, 0.625), (1.15, 0.682), (1.0, 0.728), (0.90, 0.772),
                       (0.6, 0.945), (0.32, 1.06), (0.05, 1.095), (-0.25, 1.09), (-0.55, 1.06), (-0.9, 1.025), (-1.3, 0.975),
                       (-1.8, 0.93), (XT, 0.895)]),
         [(XN, 0.08), (1.9, 0.10), (1.25, 0.2), (0.95, 0.035), (0.4, 0.045), (0.0, 0.055), (-0.6, 0.055), (-1.0, 0.045),
          (XT, 0.04)],
         [(XN, 0.0), (1.1, 0.0), (0.7, 0.012), (-0.5, 0.012), (-0.9, 0.0), (XT, 0.0)]),
        # 2 channel between the keel and the wing, belt line, valley outside the buttress
        ('belt', y_belt,
         dome(y_belt, [(XN, 0.40), (2.0, 0.44), (1.7, 0.57), (1.34, 0.72), (1.1, 0.74), (0.95, 0.755), (0.5, 0.80),
                       (0.0, 0.82), (-0.4, 0.845), (-0.7, 0.875), (-1.0, 0.895), (-1.34, 0.905), (-1.9, 0.885), (XT, 0.86)]),
         [(XN, 0.08), (1.9, 0.12), (1.2, 0.2), (0.9, 0.015), (-0.4, 0.015), (-0.9, 0.10), (XT, 0.08)]),
        # 3 front wing crest, shoulder of the door, rear haunch
        ('crest', y_crest,
         dome(y_crest, [(XN, 0.52), (2.05, 0.60), (1.85, 0.70), (1.6, 0.785), (1.34, 0.815), (1.0, 0.795), (0.5, 0.79),
                        (0.0, 0.795), (-0.5, 0.82), (-0.9, 0.875), (-1.34, 0.915), (-1.8, 0.90), (XT, 0.865)]),
         [(XN, 0.05), (2.0, 0.06), (1.5, 0.10), (0.8, 0.04), (-0.4, 0.04), (-1.0, 0.10), (-1.8, 0.07), (XT, 0.05)],
         [(XN, 0.0), (1.8, 0.02), (1.0, 0.02), (0.4, -0.012), (-0.5, -0.012), (-1.0, 0.02), (XT, 0.01)]),
        # 4 widest line of the wings; along the door the bottom of the scallop; round the nose the leading edge
        ('edge', ye, ze,
         [(XN, 0.015), (2.1, 0.03), (1.7, 0.28), (1.0, 0.35), (-1.0, 0.35), (-1.8, 0.25), (XT, 0.12)],
         0.01),
        # 5 sill: the blade under the door; the chin under the nose, the rising lower edge of the tail
        ('sill', y_sill,
         [(XN, ZT), (2.305, 0.27), (2.24, 0.19), (2.07, 0.16), (1.34, 0.15), (0.0, 0.16), (-1.2, 0.165), (-1.7, 0.30),
          (-2.0, 0.44), (XT, 0.52)],
         0.03),
        # 6 floor centre line
        ('floor', 0.0,
         [(XN, ZT), (2.305, 0.25), (2.24, 0.17), (2.07, 0.13), (1.5, 0.12), (-1.2, 0.12), (-1.6, 0.22), (-2.0, 0.42),
          (XT, 0.50)],
         0.5),
    ]
    return Body(corners, XT, XN)


WHEEL = dict(R=SPEC['R'], tw=SPEC['tw'], rr=0.270, style='marina')
RA = SPEC['R'] + 0.040


LAMP = [(2.085, 0.555), (1.95, 0.72), (1.83, 0.865), (1.855, 0.925), (2.0, 0.80), (2.135, 0.615)]     # plan view
WING_HINGE = (-2.07, 0.0, 1.045)


def trims(T, lod):
    hi = lod == 0
    # underbody, diffuser ramp, sill blade
    T.region(T.quad([(XN + 0.2, 5.35), (XT - 0.2, 5.35), (XT - 0.2, 7.0), (XN + 0.2, 7.0)]), mat='trim')
    T.region(T.quad([(-1.50, 5.2), (XT - 0.2, 5.2), (XT - 0.2, 7.0), (-1.50, 7.0)]), mat='carbon')
    T.region(T.quad([(0.92, 4.80), (-0.96, 4.80), (-0.96, 5.36), (0.92, 5.36)], 0.0), mat='carbon')
    # canopy: glossy black from the cowl to the engine deck, with the glass in it
    T.region(T.quad([(1.050, -0.5), (1.040, 0.35), (0.995, 0.75), (0.925, 0.97), (0.86, 1.96), (-0.66, 1.96), (-0.50, 1.0),
                     (-0.62, 0.5), (-0.64, -0.5)], 0.03), mat='frit')
    T.region(T.quad([(1.015, -0.5), (1.005, 0.35), (0.965, 0.70), (0.905, 0.86), (0.37, 0.86), (0.35, 0.5), (0.345, -0.5)],
                    0.035), mat='glass')
    T.region(T.quad([(0.80, 1.14), (-0.40, 1.14), (-0.585, 1.90), (0.76, 1.90)], 0.03), mat='glass')
    # engine cover: glass between the buttresses
    T.region(T.quad([(-0.74, -0.5), (-0.74, 0.80), (-1.82, 0.80), (-1.82, -0.5)], 0.05), mat='frit')
    T.region(T.quad([(-0.78, -0.5), (-0.78, 0.72), (-1.78, 0.72), (-1.78, -0.5)], 0.04), mat='glass')
    # wheel arches
    T.arch(XF, SPEC['R'], RA, 0.665)
    T.arch(XR, SPEC['R'], RA, 0.62)
    # side intake at the end of the scallop, ahead of the rear wheel
    T.hole(T.quad([(-0.46, 3.30), (-0.98, 3.30), (-0.98, 4.52), (-0.70, 4.52)], [0.03, 0.06, 0.06, 0.03]),
           wall=dict(dir=(-1.0, -0.35, 0.0), rows=[(0.025, 'paint'), (0.24, 'trim')], cap='grille', lip=0.008))
    # tail: the skin ends in a lip; a dark panel behind
    T.walls.append((T.across(XT + 1e-4, 0, 6), False,
                    dict(dir=(1, 0, 0), rows=[(0.022, 'paint'), (0.16, 'trim')], cap='grille', lip=0.008)))
    if hi:
        # shut lines: door, front lid
        T.gap(T.quad([(0.845, 1.97), (0.80, 3.3), (0.75, 4.82), (-0.60, 4.82), (-0.63, 3.3), (-0.665, 1.97)], 0.05, closed=False))
        T.gap(T.quad([(1.09, -0.3), (1.09, 1.72), (1.82, 1.72), (2.04, 0.9), (2.08, -0.3)], 0.06, closed=False))
    # lamps: slim clear covers on the front of the wings, just over the leading edge
    T.pocket(T.plan(LAMP + LAMP[:1]), depth=0.06)
    # mouth: one wide opening under the leading edge, from the keel to the corner
    T.hole(T.box(2.282, 1.95, 4.16, 4.88, 0.03),
           wall=dict(dir=(-1.0, 0.0, 0.0), rows=[(0.02, 'paint'), (0.14, 'trim')], cap='grille', lip=0.006))


def parts(B, T, lod):
    """Everything that is not the skin. Returns (objects to join with the body, wing object, extras)."""
    import rc_lib as L
    import rc_parts as K
    V = K.V
    hi = lod == 0
    S, M = L.Parts(), L.Parts()                    # left side (mirrored), middle
    # ---- tail: two strips of light under the lip, pipes, fins
    xt = XT + 1e-3
    K.light_bar(S, B, xt, 0.0, 3.80, 0.040, 0.055, 0.020, 0.05, 'taillight', n=44 if hi else 16)
    K.light_bar(S, B, xt, 0.0, 3.55, 0.078, 0.070, 0.011, 0.04, 'brakelight', n=40 if hi else 14)
    K.exhaust(S, (XT + 0.035, 0.135, 0.645), 0.15, 0.062, segs=20 if hi else 10)
    if hi:
        K.torus(S, (XT + 0.06, 0.135, 0.645), (1, 0, 0), 0.082, 0.010, 'carbon', 20, 6)
    K.diffuser_fins(S, B, [0.20, 0.47, 0.735] if hi else [0.47], -1.78, XT + 0.012, 0.19, 0.36)
    if hi:
        K.tail_slats(S, B, xt, [0.575, 0.625, 0.675, 0.725, 0.775], 0.27)
    # ---- wing on swan necks that stand on the buttresses
    K.swan_necks(S, [0.43], (-1.76, 0.935), WING_HINGE)
    # ---- nose: blade, lamps
    K.splitter(M, B, 1.74, 0.150, out=-0.008, depth=0.17, n=26 if hi else 12)
    Q = T.plan([(2.085, 0.582), (1.96, 0.737), (1.857, 0.874)])
    pos, nrm = T.xyz(Q)
    L.rail(S, [V(p - n * 0.032) for p, n in zip(pos, nrm)], [V(n) for n in nrm], 0.016, 0.012, 'led')
    heads = []
    for x, y in ((2.075, 0.640), (1.985, 0.752), (1.900, 0.852)):
        p, n = K.on_top(B, x, y)
        ax = (V(n) + V((1.6, 0.0, 0.0))).normalized()
        if hi:
            K.projector(S, V(p - n * 0.022), ax, 0.021, 0.034)
        heads.append([round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3)])
    # ---- mirrors
    if hi:
        p, n = K.on_top(B, 0.74, 0.86)
        K.mirror(S, V(p) - V(n) * 0.01, (0.71, 1.035, float(p[2]) + 0.085))
    # ---- engine under the glass
    M.quad([(-0.70, 0.47, 0.80), (-0.70, -0.47, 0.80), (-1.86, -0.47, 0.80), (-1.86, 0.47, 0.80)], 'trim', want=(0, 0, 1))
    if hi:
        M.box((-1.28, 0, 0.822), (1.02, 0.11, 0.04), 'carbon', chamfer=0.012)
        S.cyl((-0.92, 0.20, 0.835), (-1.62, 0.20, 0.835), 0.062, 0.062, 14, 'carbon')
        S.cyl((-0.90, 0.20, 0.835), (-0.92, 0.20, 0.835), 0.050, 0.062, 14, 'exhaust')
        for k in range(4):
            S.box((-1.02 - 0.17 * k, 0.20, 0.895), (0.05, 0.11, 0.012), 'exhaust', chamfer=0.004)
    # ---- cabin
    K.cabin(M, B, -0.60, 0.98, 0.165, [(-0.24, 0.0)], (0.50, 0.0, 0.69), dash_z=0.735, lod=lod,      # one seat, in the middle
            seat_w=0.42, recline=24)
    obs = [K.finish(S, 'side_tmp', mirror=True), K.finish(M, 'mid_tmp')]
    wing = K.wing_object('rc_%s_wing_lod0' % ID, WING_HINGE, 1.76, 0.34, thick=0.13, plates=(0.42, 0.20), lod=lod) if hi else None
    ex = dict(headlights=[heads[1], [heads[1][0], -heads[1][1], heads[1][2]]],
              taillights=[[XT + 0.02, 0.70, 0.84], [XT + 0.02, -0.70, 0.84]],
              brake_bar=[[XT + 0.02, 0.62, 0.80], [XT + 0.02, -0.62, 0.80]],
              exhausts=[[XT + 0.03, 0.135, 0.645, -1, 0, 0], [XT + 0.03, -0.135, 0.645, -1, 0, 0]],
              wing_hinge=list(WING_HINGE), wing_axis=[0, 1, 0], wing_max=24)
    return obs, wing, ex


def build(lod=0):
    import rc_lib as L
    import rc_wheels as Wh
    from rc_mesh import Buf
    from rc_trim import Trim
    B = design()
    T = Trim(B, lod)
    trims(T, lod)
    buf = Buf()
    T.mesh(buf)
    skin = buf.to_object('skin_tmp')
    obs, wing, ex = parts(B, T, lod)
    ob = L.join([skin] + obs, 'rc_%s_body_lod%d' % (ID, lod))
    L.uv_metres(ob)
    out = dict(body=ob, wheel=Wh.build_wheel(ID, WHEEL, lod))
    if wing is not None:
        L.uv_metres(wing)
        out['wing'] = wing
    if lod == 0:
        out['caliper'] = Wh.build_caliper(ID, WHEEL)
        v = buf.arrays()[0]
        e = L.base_extras(SPEC, [L.V(*p) for p in v[::7]])
        e.update(ex)
        out['extras'] = e
    return out


# ======================================================================================================
# cockpit (first-person view): one seat, in the middle. A carbon tub, a thin bucket lying back, a yoke with shift
# lights and a slim display standing on the dashboard; the switches on the two side consoles
# ======================================================================================================
HIP = (0.05, 0.0, 0.325)
RECLINE = 32.0
WHEEL_C = (0.35, 0.0, 0.70)
WHEEL_RAKE = 16.0


def interior(lod=0, lining=True):
    import math
    import sys
    import rc_lib as L
    import rc_parts as K
    import rc_interior as I
    V = L.V
    EYE = I.eye_of(HIP, RECLINE)
    FL = 0.13
    XBK, XD = -0.62, 0.95
    B, lin, P = I.begin(sys.modules[__name__], lod, XBK, XD + 0.02, FL, inset=0.05, lin_back=-0.74, trim_kw={}, wall='carbon', lining='soft', pillar='soft')    # black suede all over
    kb = B.names.index('belt')

    def wall(x):
        return float(B.fy[kb](x)) - 0.05

    for sgn in (1, -1):
        I.door_card(P, B, -0.56, 0.58, FL, sgn, inset=0.05, top='soft', panel='carbon', insert='soft', pull='alu', arm_z=0.60,
                    speaker=False, pocket=False, switches=False)
    # ---- dashboard: a low carbon shelf, a band of suede, the lower panel
    HALF = wall(0.60) - 0.005

    def cowl(y):
        return XD - 0.26 * (y / HALF) ** 2

    def pad(y):
        x0 = cowl(y)
        return [(x0 + 0.03, 0.765), (x0 - 0.07, 0.782), (0.5 * (x0 - 0.07 + 0.66), 0.788), (0.66, 0.785), (0.615, 0.772), (0.598, 0.752), (0.594, 0.735)]

    def band(y):
        return [(0.594, 0.735), (0.588, 0.72), (0.585, 0.70), (0.585, 0.68), (0.588, 0.66), (0.596, 0.648)]

    def lower(y):
        return [(0.596, 0.648), (0.61, 0.62), (0.65, 0.56), (0.72, 0.50), (0.80, 0.47), (0.92, 0.46)]

    I.dash(P, pad, HALF, 'carbon', n=17, want=(-0.3, 0, 1))
    I.dash(P, band, HALF, 'soft', n=17, want=(-1, 0, 0))
    I.dash(P, lower, HALF, 'carbon', n=17, want=(-1, 0, -0.5))
    # ---- the display: a slim screen standing on the dashboard, shift lights along its top
    dn = I.axis_of(12.0)
    dc = V(0.588, 0.0, 0.802)
    n_, u_, r_ = I.frame(dn)
    I.slab(P, dc - dn * 0.002, dn, (0, 0, 1), 0.268, 0.094, 0.022, 'carbon', 0.008)
    I.display(P, dc + dn * 0.0012, dn, 0.24, 0.072, 'display', border=0.004, t=0.006)
    for q in range(13):
        P.box(dc + u_ * 0.0425 + r_ * (q - 6) * 0.0135 + dn * 0.003, (0.004, 0.009, 0.004), 'lit', M=I.mat3(dn, r_, u_))
    P.box((0.615, 0.0, 0.762), (0.05, 0.10, 0.05), 'carbon', chamfer=0.012)                       # its foot
    for y in (0.25, -0.25):
        I.vent_rect(P, (0.5835, y, 0.692), (-1, 0, 0.04), 0.13, 0.042, bezel='alu')
    # ---- side consoles: a carbon box at each side of the seat, the switches on top
    for sgn in (1, -1):
        yc = sgn * 0.5 * (0.245 + wall(0.0))
        wc = wall(0.0) - 0.245
        P.box((0.0, yc, 0.325), (1.10, wc, 0.39), 'carbon', chamfer=0.03)
        P.box((0.13, yc, 0.521), (0.42, wc - 0.03, 0.006), 'alu', chamfer=0.003)
        if sgn < 0:                                                                               # right hand: toggles, a rotary selector and a small screen
            I.toggles(P, (0.25, yc, 0.524), (0, 0, 1), 4, 0.036, up=(1, 0, 0))
            I.knob(P, (0.12, yc, 0.524), (0, 0, 1), 0.026, 0.020)
            I.display(P, V(0.01, yc, 0.5245), (0, 0, 1), 0.09, 0.06, 'display2', up=(1, 0, 0), border=0.004, t=0.006)
        else:                                                                                     # left hand: start button, two selectors, the brake-balance wheel
            I.lathe(P, [(0.021, 0.0), (0.021, 0.010), (0.017, 0.016), (0.0, 0.016)], V(0.27, yc, 0.524), (0, 0, 1), 20, 'red')
            for x in (0.19, 0.12):
                I.knob(P, (x, yc, 0.524), (0, 0, 1), 0.019, 0.018)
            I.toggles(P, (0.02, yc, 0.524), (0, 0, 1), 3, 0.036, up=(1, 0, 0))
    # ---- driver: column, pedals, the footwell
    ax = I.axis_of(WHEEL_RAKE)
    I.column(P, WHEEL_C, ax, 0.25, mname='carbon', stalks=False)
    I.pedals(P, 0.94, 0.0, 0.215, manual=False)
    P.box((1.0, 0, 0.36), (0.04, 0.90, 0.50), 'carbon')                                           # firewall
    # ---- the seat (short: the roof is low) and the bulkhead with its window to the engine
    I.seat(P, HIP, recline=RECLINE, w=0.42, style='bucket', main='soft', insert='leather2', shell='carbon', tall=0.86)
    for q in (-0.05, 0.05):
        P.box((-0.47, q, 0.83), (0.30, 0.044, 0.004), 'red', M=K.rot_y(38))
    I.shelf(P, B, XBK - 0.14, XBK + 0.02, inset=0.045, drop=0.02, mname='carbon')
    # ---- roof: the mirror under the header
    # rear view: a screen on the header, above the glass (in the middle of this narrow screen a mirror would hide the road)
    mir = I.mirror(P, (0.245, 0.0, 1.050), w=0.20, h=0.045, eye=EYE, aim=(-1.6, 0.0, 0.98), stalk_to=(0.262, 0, 1.082))
    Pw = L.Parts()
    I.wheel(Pw, R=0.165, tube_r=0.016, style='two', shape='yoke', rim='soft', spoke='carbon', pad='carbon', paddles=True, buttons=True, lights=True, paddle_m='carbon')
    ob, wh = I.end(ID, P, lin, lining, Pw, WHEEL_C, ax)
    r4 = lambda v: [round(c, 4) for c in v]
    ex = dict(eye=list(EYE), wheel=dict(pivot=list(WHEEL_C), axis=r4(ax), turns=0.75), needles={},
              mirror=dict(c=mir[0], n=mir[1], w=0.20, h=0.045), light=1.7, style='marina', tints=dict(leather2=0x2a2c30),
              meter=[0.33, 0.37, 0.67, 0.60],          # the light meter looks through this window: the (small) windscreen
              rear_cam=[-2.24, 0.72],                  # looking back: the camera on the tail [x, z] (the seat hides the slot over the engine)
              screens=dict(display=dict(kind='digital', w=960, h=288, style=dict(color='#e6fbff', acento='#ffd21f', ancho=1)),
                           display2=dict(kind='ajustes', w=288, h=192)))
    return {'int': ob, 'int_wheel': wh, 'extras': ex}
