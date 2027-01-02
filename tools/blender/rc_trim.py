"""Meshing of an rc_body surface with everything that is cut in it: wheel arches, glass, panels of another material,
shut lines (panel gaps) and openings with their return flange.

Nothing is cut with booleans. The cuts are curves in the parameter plane of the surface (x, w), w = v unrolled in
metres, and the mesh is a constrained Delaunay triangulation of that plane (the regular grid of the surface plus the
curves as constraints), mapped back through S(x, v). Every vertex, including those on a cut, lies exactly on the
surface and carries its exact normal: the paint reflects as one continuous skin across gaps and next to openings.

    T = Trim(body, lod)
    c = T.side([(x, z), ...], 'crest', 'sill')         # a curve drawn in the side view, laid on the flank
    T.region(c, mat='glass')                           # everything inside becomes glass
    T.hole(c, wall=...)                                # ... or an opening
    T.gap(c)                                           # a shut line
    buf = T.mesh()                                     # rc_mesh.Buf of half a car

Needs Blender only for mathutils.geometry.delaunay_2d_cdt.
"""
import math
import numpy as np
from rc_body import ROWS, ROWS_LOW


def resample(P, step, closed=False):
    """Polyline [k, 2] -> points `step` apart along it (the corners are kept if `step` allows)."""
    P = np.asarray(P, float)
    if closed:
        P = np.vstack([P, P[:1]])
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    keep = np.concatenate([[True], seg > 1e-9])
    P = P[keep]
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    out = [P[:1]]
    for a, b, l in zip(P[:-1], P[1:], seg):
        n = max(1, int(math.ceil(l / step)))
        f = (np.arange(1, n + 1) / n)[:, None]
        out.append(a + (b - a) * f)
    Q = np.vstack(out)
    return Q[:-1] if closed else Q


def offset(P, d, closed=True):
    """Offset of a polyline in the plane by d to its left (closed counter-clockwise polygon: d > 0 shrinks it)."""
    P = np.asarray(P, float)
    if closed:
        a, b = np.roll(P, 1, 0), np.roll(P, -1, 0)
    else:
        a = np.vstack([2 * P[0] - P[1], P[:-1]])
        b = np.vstack([P[1:], 2 * P[-1] - P[-2]])
    t = b - a
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-12)
    return P + np.stack([-t[:, 1], t[:, 0]], 1) * d


def rounded(P, r, closed=True, n=7):
    """Polygon / polyline with its corners rounded (radius r in the plane, or one per corner)."""
    P = np.asarray(P, float)
    k = len(P)
    out = []
    for i in range(k):
        ri = r[i] if hasattr(r, '__len__') else r
        if (not closed and i in (0, k - 1)) or ri <= 0:
            out.append(P[i][None])
            continue
        a, c, b = P[i - 1], P[i], P[(i + 1) % k]
        la, lb = np.linalg.norm(a - c), np.linalg.norm(b - c)
        t = min(ri, 0.45 * la, 0.45 * lb)
        if t < 1e-6:
            out.append(c[None])
            continue
        A, Bq = c + (a - c) / la * t, c + (b - c) / lb * t
        u = np.linspace(0, 1, n)[:, None]
        out.append((1 - u) ** 2 * A + 2 * (1 - u) * u * c + u ** 2 * Bq)
    return np.vstack(out)


def area(P):
    x, y = P[:, 0], P[:, 1]
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def inside(P, Q):
    """Which points Q [n, 2] are inside the closed polygon P [k, 2] (even-odd)."""
    x, y = Q[:, 0], Q[:, 1]
    c = np.zeros(len(Q), bool)
    a = P
    b = np.roll(P, -1, 0)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 == y1:
            continue
        m = ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
        c ^= m
    return c


class Trim:
    def __init__(self, body, lod=0, step=None, rows=None, tail_open=True, tail=None, tail_len=0.2):
        self.B = body
        self.lod = lod
        self.step = step or (0.03 if lod == 0 else 0.085)
        if tail is not None and lod > 0:
            tail = tail * 2.5
        self.xs = body.stations(step=self.step, nose=0.004 if lod == 0 else 0.012, tail=tail, tail_len=tail_len)
        qs = rows or (ROWS if lod == 0 else ROWS_LOW)
        self.vrows = np.unique(np.concatenate([k + np.asarray(qs, float) for k in range(body.ns)] + [[float(body.ns)]]))
        # nominal length of every span: the parameter plane is roughly isometric to the surface
        _, _, _, tot = body.sections(np.linspace(body.x0, body.x1 - 0.3, 60))
        self.Ls = np.maximum(tot.mean(0), 0.02)
        self.Lc = np.concatenate([[0.0], np.cumsum(self.Ls)])
        self.W = float(self.Lc[-1])
        self.regions = []            # (polygon, tag)
        self.cons = []               # constraint polylines (closed flag)
        self.sunk = []               # polylines whose vertices sink below the surface (bottom of a gap): (pts, depth)
        self.walls = []              # (polyline in the plane, closed, spec)
        self.fine = 0.012 if lod == 0 else 0.03          # sampling of the curves
        self.smap = None                                 # see unroll()

    def unroll(self, weight=1.0):
        """Unroll the plane lengthways too: where the ends of a car fall steeply a few millimetres of x are many
        centimetres of panel, and a triangulation in (x, w) gives long crooked triangles there (they show as jagged
        reflections) and shut lines too wide. The cuts are still given in (x, w); gaps and mesh are made in (s, w), s =
        length along the centre line, and the stations are spread evenly along s."""
        x = np.unique(np.concatenate([np.linspace(self.B.x0, self.B.x1, 6000)]))
        z = self.B.eval(x, np.zeros(len(x)), normals=False)[:, 2]
        ds = np.sqrt(np.diff(x) ** 2 + (weight * np.diff(z)) ** 2)
        s = np.concatenate([[0.0], np.cumsum(ds)])
        self.smap = (x, s - s[-1] + self.B.x1)
        a, b = float(self._s(self.xs[-1])), float(self._s(self.xs[0]))
        n = int(math.ceil((b - a) / self.step))
        self.xs = np.concatenate([[self.xs[0]], self._x(np.linspace(b, a, n + 1)[1:-1]), [self.xs[-1]]])

    def _s(self, x):
        return x if self.smap is None else np.interp(x, self.smap[0], self.smap[1])

    def _x(self, s):
        return s if self.smap is None else np.interp(s, self.smap[1], self.smap[0])

    def _fwd(self, P):
        P = np.array(P, float)
        P[:, 0] = self._s(P[:, 0])
        return P

    def _back(self, P):
        P = np.array(P, float)
        P[:, 0] = self._x(P[:, 0])
        return P

    # ------------------------------------------------------------------------------------ parameter plane
    def w_of(self, v):
        """v -> w (metres along the nominal section). Values outside [0, ns] extrapolate: a region may reach beyond
        the centre lines so that its border does not run along them."""
        v = np.asarray(v, float)
        k = np.clip(np.floor(v).astype(int), 0, self.B.ns - 1)
        return self.Lc[k] + (v - k) * self.Ls[k]

    def v_of(self, w):
        w = np.clip(np.asarray(w, float), 0, self.W)
        k = np.clip(np.searchsorted(self.Lc, w, side='right') - 1, 0, self.B.ns - 1)
        return k + (w - self.Lc[k]) / self.Ls[k]

    def _v(self, name):
        return self.B.line(name) if isinstance(name, str) else float(name)

    def side(self, pts, top='crest', bottom='sill', step=None):
        """A polyline drawn in the side view [(x, z), ...] laid on the flank between two character lines."""
        P = resample(np.asarray(pts, float), step or self.fine)
        v = self.B.v_where(P[:, 0], P[:, 1], 1, self._v(top), self._v(bottom))
        return np.stack([P[:, 0], self.w_of(v)], 1)

    def plan(self, pts, inner='centre', outer='edge', step=None):
        """A polyline drawn in the plan view [(x, y), ...] laid on the top of the car."""
        P = resample(np.asarray(pts, float), step or self.fine)
        v = self.B.v_where(P[:, 0], P[:, 1], 0, self._v(inner), self._v(outer))
        return np.stack([P[:, 0], self.w_of(v)], 1)

    def face(self, pts, x_lo, x_hi, v0='centre', v1='edge', step=None, it=26):
        """A polyline drawn in the front or the rear view [(y, z), ...] laid on an end of the car: on the stretch of the
        body between x_lo and x_hi where, over a given y, the height of the surface changes steadily with x."""
        P = resample(np.asarray(pts, float), step or self.fine)
        P[:, 0] = np.abs(P[:, 0])
        a, b = self._v(v0), self._v(v1)
        B = self.B

        def zat(x):
            v = B.v_where(x, P[:, 0], 0, a, b)
            return B.eval(x, v, normals=False)[:, 2], v
        lo = np.full(len(P), float(x_lo))
        hi = np.full(len(P), float(x_hi))
        zlo, _ = zat(lo)
        zhi, _ = zat(hi)
        sg = np.sign(zlo - zhi)
        for _ in range(it):
            mid = 0.5 * (lo + hi)
            zm, _ = zat(mid)
            near_lo = (zm - P[:, 1]) * sg > 0
            lo = np.where(near_lo, mid, lo)
            hi = np.where(near_lo, hi, mid)
        x = 0.5 * (lo + hi)
        _, v = zat(x)
        return np.stack([x, self.w_of(v)], 1)

    def low(self, pts, x_a, x_b, v0='edge', v1='sill', step=None, it=26):
        """A polyline drawn in the front or the rear view [(y, z), ...] laid on the valance, the upright wall below
        the widest line: there the height gives v and the plan outline gives x. x_a = the end of the car (where the
        outline closes on the centre line), x_b = a station towards the wheels (the outline widens from x_a to x_b)."""
        P = resample(np.asarray(pts, float), step or self.fine)
        P[:, 0] = np.abs(P[:, 0])
        a, b = self._v(v0), self._v(v1)
        B = self.B

        def yat(x):
            v = B.v_where(x, P[:, 1], 1, a, b)
            return B.eval(x, v, normals=False)[:, 1], v
        lo = np.full(len(P), float(x_a))
        hi = np.full(len(P), float(x_b))
        for _ in range(it):
            mid = 0.5 * (lo + hi)
            ym, _ = yat(mid)
            small = ym <= P[:, 0]        # <=: on the centre line (with v1='floor') it finds where the keel passes that height
            lo = np.where(small, mid, lo)
            hi = np.where(small, hi, mid)
        x = 0.5 * (lo + hi)
        _, v = yat(x)
        return np.stack([x, self.w_of(v)], 1)

    def centred(self, P, **tag):
        """A region across the centre line: P is its left half, an open curve from the centre line to the centre line."""
        P = np.asarray(P, float)
        wmax = float(np.atleast_1d(self.w_of(np.array([len(self.B.names) - 1.0])))[0])
        # the outline ends on the centre line of the top (w = 0) or on the keel (w = wmax): close it beyond that one
        w = -0.4 if 0.5 * (P[0, 1] + P[-1, 1]) < 0.5 * wmax else wmax + 0.4
        return self.region(np.vstack([[[P[0, 0], w]], P, [[P[-1, 0], w]]]), **tag)

    def hole_c(self, P, wall=None):
        """An opening across the centre line (left half of its outline, from the centre line to the centre line)."""
        self.centred(P, hole=True)
        if wall is not None:
            self.walls.append((np.asarray(P, float), False, wall))
        return P

    def under(self, pts, outer='sill', inner='floor', step=None):
        """A polyline drawn in the plan view laid on the floor."""
        P = resample(np.asarray(pts, float), step or self.fine)
        v = self.B.v_where(P[:, 0], P[:, 1], 0, self._v(outer), self._v(inner))
        return np.stack([P[:, 0], self.w_of(v)], 1)

    def along(self, line, x0, x1, dv=0.0):
        """The character line `line` (plus dv) between two stations."""
        n = max(2, int(abs(x1 - x0) / self.fine) + 1)
        x = np.linspace(x0, x1, n)
        return np.stack([x, self.w_of(np.full(n, self._v(line) + dv))], 1)

    def across(self, x, v0, v1):
        """The section at the station x between two lines."""
        w0, w1 = float(self.w_of(self._v(v0))), float(self.w_of(self._v(v1)))
        n = max(2, int(abs(w1 - w0) / self.fine) + 1)
        return np.stack([np.full(n, x), np.linspace(w0, w1, n)], 1)

    def quad(self, pts, r=0.0, closed=True):
        """A polygon given by corners (x, v) (v = number or name of a line, or (name, dv)), with rounded corners."""
        Q = []
        for x, v in pts:
            if isinstance(v, tuple):
                v = self._v(v[0]) + v[1]
            Q.append((x, float(self.w_of(self._v(v)))))
        return rounded(np.array(Q), r, closed) if (hasattr(r, '__len__') or r > 0) else np.array(Q)

    def box(self, x0, x1, v0, v1, r=0.03):
        return self.quad([(x0, v0), (x1, v0), (x1, v1), (x0, v1)], r)

    def xyz(self, P, normals=True):
        P = np.asarray(P, float)
        return self.B.eval(np.clip(P[:, 0], self.B.x0, self.B.x1 - 1e-5), self.v_of(P[:, 1]), normals=normals)

    # --------------------------------------------------------------------------------------------- features
    def _poly(self, P):
        P = np.asarray(P, float)
        P = P[np.concatenate([[True], np.linalg.norm(np.diff(P, axis=0), axis=1) > 1e-7])]
        if np.linalg.norm(P[0] - P[-1]) < 1e-7:
            P = P[:-1]
        return P if area(P) > 0 else P[::-1]

    def region(self, P, **tag):
        """Closed curve in the plane: its inside gets the tag (mat=..., hole=True...). Later regions win."""
        P = self._poly(P)
        self.regions.append((P, tag))
        self.cons.append((P, True))
        return P

    def hole(self, P, wall=None, part=None):
        """An opening. wall = dict(dir=(dx, dy, dz) | None (against the normal), rows=[(distance, material), ...],
        lip=radius of the rolled edge, to_y=..., cap=material). part = slice of the curve that gets the wall."""
        P = self.region(P, hole=True)
        if wall is not None:
            Q = P if part is None else P[part]
            self.walls.append((Q, part is None, wall))
        return P

    def pocket(self, P, mat='lightglass', depth=0.05, wall='trim', floor='trim'):
        """A housing under a skin of another material (the lens of a lamp): walls and bottom `depth` below."""
        P = self.region(P, mat=mat, floor=dict(depth=depth, mat=floor))
        self.walls.append((P, True, dict(rows=[(depth, wall)], lip=0.0)))
        return P

    def band(self, P, width, **tag):
        """A band of `width` along the inside of the closed curve P (the black frit of a glass, a frame)."""
        P = self._poly(P)
        Q = offset(P, width)
        self.regions.append((P, tag))
        self.cons.append((Q, True))
        return Q

    def gap(self, P, width=0.0045, depth=0.004, closed=False, mat='trim'):
        """A shut line: a groove of the given width and depth along the curve."""
        P = np.asarray(P, float)
        if closed:
            P = self._poly(P)
        if self.lod > 0:
            return P
        if self.smap is None:
            a, b = offset(P, width / 2, closed), offset(P, -width / 2, closed)
        else:
            a, b = (self._back(offset(self._fwd(P), k * width / 2, closed)) for k in (1, -1))
        ring = np.vstack([a, b[::-1]]) if not closed else None
        if closed:
            # a ring: outside the inner offset and inside the outer one
            self.regions.append((b if area(b) > area(a) else a, dict(mat=mat, gapring=True)))
            self.regions.append((a if area(b) > area(a) else b, dict(restore=True)))
            self.cons += [(a, True), (b, True), (P, True)]
        else:
            self.regions.append((self._poly(ring), dict(mat=mat)))
            self.cons += [(a, False), (b, False), (P, False)]
        self.sunk.append((P, depth))
        return P

    # ------------------------------------------------------------------------------------------------- mesh
    def mesh(self, buf, mat='paint', x_from=None, x_to=None):
        from mathutils import Vector
        from mathutils.geometry import delaunay_2d_cdt
        B = self.B
        xs = self.xs
        ws = self.w_of(self.vrows)
        ends = (B.x0, B.x1 - 1e-5)
        regions = self.regions
        if self.smap is not None:
            # (the cuts end on the first and last rows of the mesh: past them, a gap that leaves the car there lost its lips)
            xs = self._s(xs)
            ends = (float(xs[-1]), float(xs[0]))

            def lay(P, closed):
                return resample(self._fwd(resample(P, self.fine, closed)), self.fine, closed)
            regions = [(lay(P, True), tag) for P, tag in regions]
        else:
            def lay(P, closed):
                return resample(P, self.fine, closed)
        GX, GW = np.meshgrid(xs, ws, indexing='ij')
        G = np.stack([GX.ravel(), GW.ravel()], 1)
        keep = np.ones(len(G), bool)
        # grid points too close to a cut would only make slivers
        clear = 0.4 * self.step if self.lod == 0 else 0.25 * self.step
        cons = [(lay(P, closed), closed) for P, closed in self.cons]
        for P, closed in cons:
            for p in resample(P, clear * 0.8, closed):
                i0 = np.searchsorted(-xs, -p[0])
                for i in range(max(0, i0 - 2), min(len(xs), i0 + 2)):
                    if abs(xs[i] - p[0]) < clear:
                        j0 = np.searchsorted(ws, p[1])
                        for j in range(max(0, j0 - 3), min(len(ws), j0 + 3)):
                            if abs(ws[j] - p[1]) < clear:
                                keep[i * len(ws) + j] = False
        # ... but never the border of the domain
        border = (GX.ravel() >= xs[0] - 1e-9) | (GX.ravel() <= xs[-1] + 1e-9) | (GW.ravel() <= 1e-9) | (GW.ravel() >= self.W - 1e-9)
        keep |= border
        pts = [G[keep]]
        edges = []
        n = len(pts[0])
        sunk_ids = {}
        for P, closed in cons:
            P = np.clip(P, [ends[0], 0.0], [ends[1], self.W])
            if closed:
                P = np.vstack([P, P[:1]])
            d = np.linalg.norm(np.diff(P, axis=0), axis=1)
            P = P[np.concatenate([[True], d > 1e-6])]
            k = len(P)
            if k < 2:
                continue
            pts.append(P)
            idx = np.arange(n, n + k)
            edges.append(np.stack([idx[:-1], idx[1:]], 1))
            n += k
        allp = np.vstack(pts)
        E = np.vstack(edges).tolist() if edges else []
        res = delaunay_2d_cdt([Vector(p) for p in allp], E, [], 0, 1e-6, True)
        V2 = np.array([tuple(v) for v in res[0]])
        F = np.array([tuple(f) for f in res[2]], int)
        # orientation: counter-clockwise in (x, w) is clockwise seen from outside -> flip
        a, b, c = V2[F[:, 0]], V2[F[:, 1]], V2[F[:, 2]]
        sgn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        F = np.where((sgn < 0)[:, None], F[:, ::-1], F)
        F = F[np.abs(sgn) > 1e-12]
        cen = (V2[F[:, 0]] + V2[F[:, 1]] + V2[F[:, 2]]) / 3.0
        tagm = np.full(len(F), mat, dtype=object)
        hole = np.zeros(len(F), bool)
        base = np.full(len(F), mat, dtype=object)
        rid = np.full(len(F), -1)
        for ri, (P, tag) in enumerate(regions):
            m = inside(P, cen)
            if tag.get('restore'):
                tagm[m] = base[m]
                continue
            if not tag.get('gapring'):
                rid[m] = ri
            if 'hole' in tag:
                hole[m] = bool(tag['hole'])
            if 'mat' in tag:
                tagm[m] = tag['mat']
                if not tag.get('gapring'):
                    base[m] = tag['mat']
        if x_from is not None:
            hole |= cen[:, 0] > self._s(x_from)
        if x_to is not None:
            hole |= cen[:, 0] < self._s(x_to)
        pos, nrm = self.xyz(V2 if self.smap is None else self._back(V2))
        # bottoms of the gaps
        for P, depth in self.sunk:
            Q = np.clip(lay(P, False), [ends[0], 0.0], [ends[1], self.W])
            near = np.zeros(len(V2), bool)
            for q in Q:
                near |= ((V2[:, 0] - q[0]) ** 2 + (V2[:, 1] - q[1]) ** 2) < 0.0008 ** 2
            pos[near] -= nrm[near] * depth
        # floors: the skin of a region repeated below the surface (the bottom of a lamp housing, of a vent)
        for ri, (P, tag) in enumerate(self.regions):
            fl = tag.get('floor')
            if fl and np.any(rid == ri):
                Ff = F[rid == ri]
                usedf = np.unique(Ff)
                rm = np.full(len(V2), -1)
                rm[usedf] = np.arange(len(usedf))
                buf.add(pos[usedf] - nrm[usedf] * fl['depth'], nrm[usedf], rm[Ff], fl.get('mat', 'trim'))
        F = F[~hole]
        tagm = tagm[~hole]
        used = np.unique(F)
        remap = np.full(len(V2), -1)
        remap[used] = np.arange(len(used))
        buf.add(pos[used], nrm[used], remap[F], list(tagm))
        self.V2, self.F = V2, F
        for Q, closed, spec in self.walls:
            self._wall(buf, Q, closed, spec)
        return buf

    def _wall(self, buf, Q, closed, spec):
        """The return flange of an opening: from the cut edge into the body."""
        Q = resample(Q, self.fine * (1.5 if self.lod == 0 else 2.5), closed)
        P, N = self.xyz(Q)
        k = len(P)
        d = spec.get('dir')
        if d is None:
            D = -N
        else:
            D = np.broadcast_to(np.asarray(d, float) / np.linalg.norm(d), P.shape)
        # the side of the wall that is seen: towards the inside of the opening
        nxt = np.roll(P, -1, 0) - np.roll(P, 1, 0)
        if not closed:
            nxt[0], nxt[-1] = P[1] - P[0], P[-1] - P[-2]
        wn = np.cross(nxt, D)
        wn /= np.maximum(np.linalg.norm(wn, axis=1, keepdims=True), 1e-12)
        # the polygons of the regions are counter-clockwise in (x, w): seen from outside they run clockwise, so the
        # inside of the opening is on the side of `nxt x N`... check with the centroid instead of trusting signs
        cen = P.mean(0)
        if np.sum(((cen - P) * wn).sum(1)) < 0:
            wn = -wn
        rows = [(0.0, None)] + list(spec.get('rows', [(0.03, 'trim')]))
        lip = spec.get('lip', 0.006)
        ring_p, ring_n, mats = [P], [N], []
        dist0 = 0.0
        for dist, m in rows[1:]:
            if 'to_y' in spec and m == rows[-1][1] and dist == rows[-1][0]:
                Pk = P.copy()
                Pk[:, 1] = spec['to_y']
            else:
                Pk = P + D * dist
            ring_p.append(Pk)
            ring_n.append(wn)
            mats.append(m)
        if lip > 0 and len(ring_p) > 1:
            # a first narrow row that turns the normal from the surface into the wall: reads as a rolled edge
            first = ring_p[1] - P
            fl = np.linalg.norm(first, axis=1, keepdims=True)
            Pl = P + first / np.maximum(fl, 1e-9) * np.minimum(lip, fl * 0.5)
            ring_p.insert(1, Pl)
            ring_n.insert(1, wn)
            mats.insert(0, mats[0])
        verts = np.vstack(ring_p)
        norms = np.vstack(ring_n)
        tris, tm = [], []
        m = k if closed else k - 1
        for r in range(len(ring_p) - 1):
            i = np.arange(m)
            j = (i + 1) % k
            a, b, c, e = r * k + i, r * k + j, (r + 1) * k + j, (r + 1) * k + i
            t = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, e], 1)])
            tris.append(t)
            tm += [mats[r]] * len(t)
        tris = np.vstack(tris)
        # the visible side of the wall is wn
        wall_n = np.vstack([wn] * len(ring_p))
        a, b, c = verts[tris[:, 0]], verts[tris[:, 1]], verts[tris[:, 2]]
        flip = (np.cross(b - a, c - a) * wall_n[tris[:, 0]]).sum(1) < 0
        tris = np.where(flip[:, None], tris[:, ::-1], tris)
        buf.add(verts, norms, tris, tm)
        cap = spec.get('cap')
        if cap:
            last = ring_p[-1]
            c0 = last.mean(0) if closed else 0.5 * (last[0] + last[-1])
            cn = -D.mean(0)
            cn /= np.linalg.norm(cn)
            vv = np.vstack([last, c0[None]])
            i = np.arange(m)
            j = (i + 1) % k
            t = np.stack([i, j, np.full(m, k)], 1)
            fn = np.cross(vv[t[:, 1]] - vv[t[:, 0]], vv[t[:, 2]] - vv[t[:, 0]])
            t = np.where(((fn * cn).sum(1) < 0)[:, None], t[:, ::-1], t)
            buf.add(vv, np.broadcast_to(cn, vv.shape), t, cap)

    # ------------------------------------------------------------------------------------- ready-made cuts
    def arch(self, xc, zc, ra, y_in, lip=0.022, liner='trim', paint='paint', flare=None):
        """A wheel arch: the circle of radius ra round (xc, zc) in the side view, open down to the floor, with its lip
        and a dark tub behind. flare = (width, material): a moulding round the arch (black plastic)."""
        def ring(rad):
            th = np.linspace(0.0, math.pi, 73)
            circ = np.stack([xc + rad * np.cos(th), zc + rad * np.sin(th)], 1)  # from the front (x +) over the top
            # only the part of the circle above the sill line is a cut in the flank
            vs = self.B.v_where(circ[:, 0], circ[:, 1], 1, self._v('crest'), self._v('sill'))
            P = np.stack([circ[:, 0], self.w_of(vs)], 1)
            xf, xr = xc + rad, xc - rad
            wf = float(self.w_of(self.B.v_where([xf], [y_in], 0, self._v('sill'), self._v('floor'))[0]))
            wr = float(self.w_of(self.B.v_where([xr], [y_in], 0, self._v('sill'), self._v('floor'))[0]))
            ws = float(self.w_of(self._v('sill')))
            return np.vstack([[[xf, wf]], [[xf, ws]], P, [[xr, ws]], [[xr, wr]]]), P
        if flare:
            self.region(ring(ra + flare[0])[0], mat=flare[1])
            paint = flare[1]
        poly, P = ring(ra)
        self.region(poly, hole=True)
        self.walls.append((P, False, dict(dir=(0, -1, 0), rows=[(lip, paint), (0.3, liner)], to_y=y_in, lip=0.008, cap=liner)))
        return P
