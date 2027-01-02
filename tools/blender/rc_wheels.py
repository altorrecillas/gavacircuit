"""Wheels of the player cars: low-profile tyre (rounded shoulder, ribs on the wall, grooves on the tread, UVs),
forged rim with thin spokes on a deep concave face, big slotted disc; and the caliper as a separate piece.

Wheel frame: origin at the hub centre, axle along Y, outer face toward +Y (it is the LEFT wheel).
Tyre UVs: u = once round the wheel (0..1), v = inner wall 0 .. tread 0.3-0.7 .. outer wall 1.
"""
import math
import bpy, bmesh
from mathutils import Vector
import rc_lib as L
from rc_lib import MI
from mathutils import Matrix

TAU = 2 * math.pi


def ring(bm, r, y, segs):
    return [bm.verts.new((math.cos(TAU * k / segs) * r, y, math.sin(TAU * k / segs) * r)) for k in range(segs)]


def revolve(bm, prof, segs, mname, uv=None, vs=None, flip=False, smooth=True):
    """prof = [(r, y), ...]; the faces look to the right of the profile as it is drawn (r across, y up): away from the
    axis when it runs from -y to +y, towards +y (the outside of the wheel) when it runs towards the axis.
    uv = layer, vs = v coordinate per profile point (tyre)."""
    rings = [ring(bm, r, y, segs) if r > 1e-6 else [bm.verts.new((0, y, 0))] * segs for r, y in prof]
    out = []
    for i in range(len(prof) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(segs):
            k2 = (k + 1) % segs
            vs4 = [a[k], a[k2], b[k2], b[k]]
            us4 = [k / segs, (k + 1) / segs, (k + 1) / segs, k / segs]
            ws4 = [i, i, i + 1, i + 1]
            # drop repeated verts (profile points on the axis)
            keep = [j for j in range(4) if vs4[j] is not vs4[j - 1]]
            if len(keep) < 3:
                continue
            vv = [vs4[j] for j in keep]
            uu = [us4[j] for j in keep]
            ww = [ws4[j] for j in keep]
            if not flip:
                vv.reverse(); uu.reverse(); ww.reverse()
            try:
                f = bm.faces.new(vv)
            except ValueError:
                continue
            f.material_index = MI[mname]
            f.smooth = smooth
            if uv is not None and vs is not None:
                for l, u_, w_ in zip(f.loops, uu, ww):
                    l[uv].uv = (u_, vs[w_])
            out.append(f)
    return out


def face(bm, pts, mname, want=None, smooth=False):
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    if want is not None:
        f.normal_update()
        if f.normal.dot(Vector(want)) < 0:
            f.normal_flip()
    f.material_index = MI[mname]
    f.smooth = smooth
    return f


def spoke(bm, path, yface, w0, w1, thick, mname='rim', back=True):
    """A bar along `path` ([(x, z), ...] in the wheel plane) whose front face follows yface(radius): flat front,
    two chamfers, two walls."""
    n = len(path)
    secs = []
    for i, (x, z) in enumerate(path):
        p0 = Vector(path[max(i - 1, 0)])
        p1 = Vector(path[min(i + 1, n - 1)])
        t = (p1 - p0).normalized()
        perp = Vector((-t.y, t.x))
        w = w0 + (w1 - w0) * i / (n - 1)
        c = min(w * 0.3, 0.007)
        y = yface(math.hypot(x, z))
        sec = []
        for s, dy in ((-w / 2, -thick), (-w / 2, -c), (-w / 2 + c, 0.0), (w / 2 - c, 0.0), (w / 2, -c), (w / 2, -thick)):
            sec.append(bm.verts.new((x + perp.x * s, y + dy, z + perp.y * s)))
        secs.append(sec)
    for i in range(n - 1):
        a, b = secs[i], secs[i + 1]
        for j in range(5):
            f = bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
            f.material_index = MI[mname]
            f.smooth = False
    return secs


def fix_normals(bm, faces, centre_fn):
    """Flip faces that look toward the reference point given by centre_fn(face centre)."""
    for f in faces:
        f.normal_update()
        c = f.calc_center_median()
        if f.normal.dot(c - centre_fn(c)) < 0:
            f.normal_flip()


def tyre_profile(R, h, rr, grooves=4):
    """Outer skin of the tyre from the inner bead to the outer bead: [(r, y, v)]."""
    sw = R - rr
    crown = 0.004
    te = h - 0.040                                   # half width of the tread
    half = [                                         # outer half, from the tread edge down to the bead
        (R - crown, te), (R - crown - 0.004, te + 0.013), (R - 0.016, h - 0.014), (R - 0.030, h - 0.005),
        (rr + 0.62 * sw, h - 0.001), (rr + 0.56 * sw, h + 0.0015), (rr + 0.50 * sw, h + 0.0015), (rr + 0.44 * sw, h),
        (rr + 0.26 * sw, h - 0.003), (rr + 0.20 * sw, h + 0.001), (rr + 0.10 * sw, h + 0.0015), (rr + 0.02, h - 0.004), (rr - 0.004, h - 0.015)]
    tread = []
    if grooves:
        gw, gd = 0.011, 0.0075
        ys = [te * (-1 + 2 * (g + 1) / (grooves + 1)) for g in range(grooves)]
        last = -te
        for yg in ys:
            rz = R - crown * (yg / te) ** 2
            tread += [(rz, yg - gw / 2), (rz - gd, yg - gw / 2 + 0.002), (rz - gd, yg + gw / 2 - 0.002), (rz, yg + gw / 2)]
    inner = [(r, -y) for r, y in reversed(half)]
    outer = half
    prof = inner + tread + outer
    # v: 0..0.3 inner wall and shoulder, 0.3..0.7 tread, 0.7..1 outer wall
    vs = []
    def arc(pts):
        d = [0.0]
        for i in range(1, len(pts)):
            d.append(d[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
        return [x / d[-1] for x in d] if d[-1] > 0 else d
    ai = arc(inner)
    vs += [0.3 * a for a in ai]
    vs += [0.3 + 0.4 * (y + te) / (2 * te) for r, y in tread]
    ao = arc(outer)
    vs += [0.7 + 0.3 * a for a in ao]
    return prof, vs


STYLES = {
    # n = repeats; bars: list of (r0 frac, a0 deg, r1 frac, a1 deg, w0, w1) in fractions of the spoke span
    'marina': dict(n=5, conc=0.075, p=1.7, thick=0.030, lock=True,
                   bars=[(0.0, 0, 0.42, 0, 0.022, 0.016), (0.38, 0, 1.0, -15.5, 0.013, 0.010), (0.38, 0, 1.0, 15.5, 0.013, 0.010),
                         (0.62, -9.4, 0.62, 9.4, 0.007, 0.007)]),
    'rambla': dict(n=10, conc=0.055, p=1.6, thick=0.026, lock=False,
                   bars=[(0.0, -5.5, 1.0, -3.6, 0.0085, 0.0075), (0.0, 5.5, 1.0, 3.6, 0.0085, 0.0075)]),
    'garraf': dict(n=6, conc=0.032, p=1.3, thick=0.028, lock=False,
                   bars=[(0.0, -9, 1.0, -11.5, 0.016, 0.014), (0.0, 9, 1.0, 11.5, 0.016, 0.014)]),
    # a five-pointed star: a plate with five rounded windows and a bulging petal along each arm, over a deep painted rim
    'urbano': dict(n=5, conc=0.024, p=1.0, thick=0.026, lock=False, lod_w=0.026, star=True, bars=[]),
}


def star(bm, n, r_hub, r_end, yface, y_lip, lod):
    """The face of a star wheel: the plate between the hub and the rim with its round windows, the walls of the windows
    and a petal (half an ellipsoid) along every arm that runs over the edge of the rim."""
    half = math.pi / n
    rm, we = r_hub + 0.036, 0.0235                        # bottom of a window, half width of an arm at the rim
    M = Vector((math.cos(half) * rm, math.sin(half) * rm))
    d = Vector((math.sin(half), -math.cos(half)))
    E = Vector((r_end, we + 0.004))
    C = M + d * ((M.y - we) / -d.y)
    nt, nk, thick = (9, 3, 0.030) if lod == 0 else (4, 1, 0.026)
    edge = [M * (1 - t) ** 2 + C * (2 * t * (1 - t)) + E * (t * t) for t in (i / nt for i in range(nt + 1))]
    # the inner curve: along the circle of the hub up to the arm, then along the arm
    inner = []
    for i in range(nt + 1):
        t = i / nt
        if t < 0.4:
            a = half * (1 - t / 0.4)
            inner.append(Vector((math.cos(a) * r_hub, math.sin(a) * r_hub)))
        else:
            inner.append(Vector((r_hub + (r_end - r_hub) * (t - 0.4) / 0.6, 0.0)))
    for k in range(n):
        ang = math.pi / 2 + k * TAU / n
        ca, sa = math.cos(ang), math.sin(ang)

        def at(u, w, y):
            return Vector((ca * u - sa * w, y, sa * u + ca * w))
        for sg in (1, -1):
            rows = []
            for p, q in zip(inner, edge):
                row = []
                for j in range(nk + 1):
                    f = j / nk
                    c = p + (q - p) * f
                    row.append(at(c.x, sg * c.y, yface(c.length)))
                # rolled edge and wall of the window
                o = (q - p).normalized()
                e = q + o * 0.0030
                row.append(at(e.x, sg * e.y, yface(q.length) - 0.0035))
                row.append(at(e.x, sg * e.y, yface(q.length) - thick))
                rows.append([bm.verts.new(v) for v in row])
            for a, b in zip(rows, rows[1:]):
                for j in range(len(a) - 1):
                    vv = [a[j], a[j + 1], b[j + 1], b[j]]
                    f = bm.faces.new(vv)
                    f.normal_update()
                    out = Vector((0, 1, 0)) if j < nk else at(0, 0, 0) + (a[j + 1].co - a[0].co) + Vector((0, 0.002, 0))
                    if j > nk:                            # the wall looks into the window
                        m = at(M.x, sg * M.y, 0) * 1.55
                        out = Vector((m.x - a[j].co.x, 0, m.z - a[j].co.z))
                    if f.normal.dot(out) < 0:
                        f.normal_flip()
                    f.material_index = MI['rim']
                    f.smooth = True
        # the petal
        ns, nc = (9, 8) if lod == 0 else (4, 4)
        u0, u1 = r_hub + 0.004, r_end + 0.003
        secs = []
        for i in range(ns + 1):
            t = i / ns
            u = u0 + (u1 - u0) * (0.5 - 0.5 * math.cos(math.pi * t))
            x = 2 * (u - u0) / (u1 - u0) - 1
            s_ = max(1 - abs(x) ** 2.4, 0.0) ** 0.5
            wd, hg = 0.0205 * max(s_, 0.02), 0.0140 * s_
            y0 = yface(min(u, r_end)) - 0.002
            secs.append([bm.verts.new(at(u, wd * math.cos(a), y0 + hg * math.sin(a))) for a in (math.pi * j / nc for j in range(nc + 1))])
        for a, b in zip(secs, secs[1:]):
            for j in range(nc):
                f = bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
                f.normal_update()
                if f.normal.y < 0:
                    f.normal_flip()
                f.material_index = MI['rim']
                f.smooth = True


def build_wheel(cid, W, lod):
    """W: R, tw, rr (rim radius), rim colour..."""
    R, tw, rr = W['R'], W['tw'], W['rr']
    h = tw / 2
    St = STYLES[W.get('style', cid)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    y_lip = h - 0.014                                  # outer rim flange
    y_hub = y_lip - St['conc']
    r0, r1 = 0.058, rr - 0.016
    p = St['p']

    def yface(rad):
        t = min(max((rad - r0) / (r1 - r0), 0.0), 1.0)
        return y_hub + (y_lip - 0.006 - y_hub) * t ** p

    if lod == 0:
        segs = 56
        prof, vs = tyre_profile(R, h, rr)
        revolve(bm, prof, segs, 'tyre', uv, vs)
        # rim: outer flange, lip, barrel (seen through the spokes), closed at the back
        star_rim = [(rr + 0.004, y_lip - 0.010), (rr + 0.0065, y_lip - 0.002), (rr + 0.004, y_lip + 0.003), (rr - 0.002, y_lip + 0.003),
                    (rr - 0.007, y_lip - 0.002), (rr - 0.016, y_lip - 0.012), (rr - 0.027, y_lip - 0.021), (rr - 0.033, y_lip - 0.032),
                    (rr - 0.036, -h * 0.70), (rr - 0.055, -h * 0.74), (0.11, -h * 0.74)]
        revolve(bm, star_rim if St.get('star') else [(rr + 0.004, y_lip - 0.010), (rr + 0.006, y_lip), (rr - 0.002, y_lip + 0.004), (rr - 0.010, y_lip + 0.002),
                     (rr - 0.016, y_lip - 0.008), (rr - 0.020, y_lip - 0.030), (rr - 0.026, -h * 0.70), (rr - 0.050, -h * 0.74), (0.11, -h * 0.74)],
                40, 'rim')
        # spokes
        for k in range(St['n']):
            a = math.pi / 2 + k * TAU / St['n']
            for (f0, a0, f1, a1, w0, w1) in St['bars']:
                ra, rb = r0 + (r1 - r0) * f0, r0 + (r1 - r0) * f1
                aa, ab = a + math.radians(a0), a + math.radians(a1)
                A = Vector((math.cos(aa) * ra, math.sin(aa) * ra))
                B = Vector((math.cos(ab) * rb, math.sin(ab) * rb))
                nseg = 5 if abs(f1 - f0) > 0.3 else 2
                path = [tuple(A + (B - A) * (j / nseg)) for j in range(nseg + 1)]
                spoke(bm, path, yface, w0, w1, St['thick'])
        if St.get('star'):
            star(bm, St['n'], 0.066, rr - 0.0115, yface, y_lip, lod)
            # hub: a flat disc with a raised ring, a dozen small bolts round it and a dark centre cap
            yh = y_hub + 0.001
            revolve(bm, [(0.073, yh - 0.004), (0.0705, yh + 0.0035), (0.052, yh + 0.0040), (0.050, yh + 0.0095), (0.047, yh + 0.0110),
                         (0.040, yh + 0.0100), (0.029, yh + 0.0085), (0.0275, yh + 0.0055)], 40, 'rim')
            revolve(bm, [(0.0275, yh + 0.0055), (0.024, yh + 0.0085), (0.012, yh + 0.0100), (0.0, yh + 0.0103)], 20, 'trim')
            for k in range(12):
                a = (k + 0.5) * TAU / 12
                c = Vector((math.cos(a) * 0.0615, yh + 0.0046, math.sin(a) * 0.0615))
                face(bm, [c + Vector((math.cos(b) * 0.0021, 0, math.sin(b) * 0.0021)) for b in (TAU * j / 5 for j in range(5))], 'trim', want=(0, 1, 0))
        # hub
        if not St.get('star'):
            revolve(bm, [(0.118, y_hub - 0.030), (0.074, y_hub - 0.012), (0.066, y_hub + 0.002), (0.040, y_hub + 0.004)], 24, 'rim')
        if St.get('star'):
            pass
        elif St['lock']:                                # centre lock nut
            revolve(bm, [(0.040, y_hub + 0.004), (0.036, y_hub + 0.006), (0.036, y_hub + 0.030), (0.031, y_hub + 0.036), (0.020, y_hub + 0.036),
                         (0.018, y_hub + 0.030), (0.0, y_hub + 0.030)], 12, 'chrome', smooth=False)
        else:
            revolve(bm, [(0.040, y_hub + 0.004), (0.030, y_hub + 0.006), (0.028, y_hub + 0.014), (0.0, y_hub + 0.016)], 16, 'rim')
            for k in range(5):
                a = math.pi / 2 + (k + 0.5) * TAU / 5
                cx, cz = math.cos(a) * 0.050, math.sin(a) * 0.050
                r0_ = [Vector((cx + math.cos(b) * 0.0085, y_hub + 0.002, cz + math.sin(b) * 0.0085)) for b in (TAU * j / 6 for j in range(6))]
                r1_ = [q + Vector((0, 0.012, 0)) for q in r0_]
                for j in range(6):
                    face(bm, (r0_[j], r0_[(j + 1) % 6], r1_[(j + 1) % 6], r1_[j]), 'chrome', want=(r0_[j] + r0_[(j + 1) % 6]) / 2 - Vector((cx, y_hub, cz)))
                face(bm, r1_, 'chrome', want=(0, 1, 0))
        # brake disc: hat and friction ring with slots
        rd = rr - 0.036
        yd = min(y_hub - 0.040, h - 0.105)
        revolve(bm, [(rd, yd - 0.030), (rd, yd), (rd - 0.004, yd + 0.002), (rd * 0.58, yd + 0.002), (rd * 0.55, yd + 0.012), (0.095, yd + 0.016),
                     (0.090, y_hub - 0.012)], 36, 'disc')
        nsl = 12
        for k in range(nsl):                          # slots: thin dark strips just over the friction face
            a = k * TAU / nsl
            pts = []
            for j in range(4):
                t = j / 3
                rad = rd * 0.63 + (rd * 0.96 - rd * 0.63) * t
                ang = a + 0.42 * t
                pts.append((rad, ang))
            for j in range(3):
                (ra, aa), (rb, ab) = pts[j], pts[j + 1]
                wdt = 0.0045 / ((ra + rb) / 2)
                q = [(math.cos(aa - wdt) * ra, yd + 0.0028, math.sin(aa - wdt) * ra), (math.cos(aa + wdt) * ra, yd + 0.0028, math.sin(aa + wdt) * ra),
                     (math.cos(ab + wdt) * rb, yd + 0.0028, math.sin(ab + wdt) * rb), (math.cos(ab - wdt) * rb, yd + 0.0028, math.sin(ab - wdt) * rb)]
                face(bm, q, 'trim', want=(0, 1, 0))
        # inner side: dark cover so the wheel is never see-through
        revolve(bm, [(rr + 0.004, -(h - 0.012)), (rr - 0.03, -(h - 0.018)), (0.0, -(h - 0.018))], 20, 'trim', flip=False)
    else:
        segs = 14
        te = h - 0.040
        prof = [(rr, -(h - 0.012)), (rr + 0.5 * (R - rr), -h), (R - 0.004, -te), (R - 0.004, te), (rr + 0.5 * (R - rr), h), (rr, h - 0.012)]
        vs = [0.0, 0.15, 0.3, 0.7, 0.85, 1.0]
        revolve(bm, prof, segs, 'tyre', uv, vs)
        revolve(bm, [(rr + 0.004, y_lip - 0.008), (rr - 0.006, y_lip + 0.003), (rr - 0.018, y_lip - 0.012), (rr - 0.024, y_hub - 0.03), (0.0, y_hub - 0.03)],
                segs, 'trim')
        for f in bm.faces:                            # the flange ring is rim-coloured, the dish behind the spokes dark
            pass
        ns = St['n']
        if St.get('star'):
            star(bm, ns, 0.064, rr - 0.0115, yface, y_lip, lod)
        for k in range(0 if St.get('star') else ns):
            a = math.pi / 2 + k * TAU / ns
            d = Vector((math.cos(a), 0, math.sin(a)))
            pp = Vector((-d.z, 0, d.x))
            wd = St.get('lod_w') or (0.5 * (r1 * math.radians(max(abs(b[3]) for b in St['bars'])) + 0.012) if ns <= 6 else 0.016)
            wd0 = 0.022
            face(bm, (d * 0.03 - pp * wd0 + Vector((0, y_hub, 0)), d * 0.03 + pp * wd0 + Vector((0, y_hub, 0)),
                      d * r1 + pp * wd + Vector((0, y_lip - 0.006, 0)), d * r1 - pp * wd + Vector((0, y_lip - 0.006, 0))), 'rim', want=(0, 1, 0))
        revolve(bm, [(0.066, y_hub - 0.004), (0.05, y_hub + 0.004), (0.0, y_hub + 0.004)], 8, 'rim')
        revolve(bm, [(rr + 0.006, y_lip - 0.012), (rr + 0.005, y_lip + 0.001), (rr - 0.008, y_lip + 0.003)], segs, 'rim')
        revolve(bm, [(rr + 0.004, -(h - 0.012)), (0.0, -(h - 0.014))], segs, 'trim', flip=False)
    ob = L.new_object('rc_%s_wheel_lod%d' % (cid, lod), bm)
    me = ob.data
    me.set_sharp_from_angle(angle=math.radians(38))
    rimc = W.get('rim_color')
    return ob


def build_caliper(cid, W):
    """The caliper of the LEFT wheel, origin at the hub: a block that straddles the top-rear of the disc."""
    R, tw, rr = W['R'], W['tw'], W['rr']
    h = tw / 2
    St = STYLES[W.get('style', cid)]
    y_lip = h - 0.014
    y_hub = y_lip - St['conc']
    rd = rr - 0.036
    yd = min(y_hub - 0.040, h - 0.105)
    P = L.Parts()
    a0, a1 = math.radians(W.get('cal_a0', 143)), math.radians(W.get('cal_a1', 217))
    ri, ro = rd * 0.60, rd + 0.018
    yo, yi = yd + 0.036, yd - 0.050                   # outer and inner faces
    ch = 0.008

    def cp(a, rad, y):
        return Vector((math.cos(a) * rad, y, math.sin(a) * rad))

    sec = [(ri, yo - ch), (ri + ch, yo), (ro - ch * 1.8, yo), (ro, yo - ch * 1.8), (ro, yi + ch), (ro - ch, yi), (ri + 0.03, yi), (ri, yi + 0.03)]
    cr = sum(r_ for r_, _ in sec) / len(sec)
    cy = sum(y_ for _, y_ in sec) / len(sec)
    n = 8
    secs = []
    for k in range(n + 1):
        a = a0 + (a1 - a0) * k / n
        secs.append([cp(a, r_, y_) for r_, y_ in sec])
    da = math.radians(2.2)
    e0 = [cp(a0 - da, cr + (r_ - cr) * 0.8, cy + (y_ - cy) * 0.8) for r_, y_ in sec]
    e1 = [cp(a1 + da, cr + (r_ - cr) * 0.8, cy + (y_ - cy) * 0.8) for r_, y_ in sec]
    P.loft([e0] + secs + [e1], 'caliper', smooth=True)
    # ribs across the outer face and the bolts of the bridge
    for t in (0.18, 0.5, 0.82):
        a = a0 + (a1 - a0) * t
        d = 0.5 * (ro - ri) - 0.016
        c = cp(a, (ri + ro) / 2 - 0.003, yo + 0.002)
        ex = Vector((math.cos(a), 0, math.sin(a)))
        ez = Vector((-math.sin(a), 0, math.cos(a)))
        M = Matrix((ex, Vector((0, 1, 0)), ez)).transposed()
        P.box(c, (2 * d, 0.008, 0.05), 'caliper', M=M, chamfer=0.003)
    for t in (0.06, 0.34, 0.66, 0.94):
        a = a0 + (a1 - a0) * t
        c = cp(a, ro - 0.014, yo)
        P.cyl(c, c + Vector((0, 0.006, 0)), 0.0065, segs=6, mname='chrome', smooth=False)
    ob = P.to_object('rc_%s_caliper_lod0' % cid, 30)
    return ob
