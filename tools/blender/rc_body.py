"""Character-line surfacing for the cars of Gavá Circuit.

The body of a car is ONE analytic surface S(x, v), evaluated at any resolution:

  * a section of the car at the station x is a polygon of "theoretical corners" (the way a car designer draws a
    section: roof centre, cant rail, belt line, shoulder, widest point, sill, floor centre...) rounded by a fillet of
    its own radius at every corner. A big radius gives a crowned panel, a small one a crisp character line;
  * the position (y, z) and the radius of every corner are smooth functions of x (class Spl: a clamped cubic B-spline
    through a control polygon, C2 and without overshoot), so the surface is fair along the car by construction: no
    point is typed by hand, only lines;
  * v runs along the section from the top centre line (v = 0) to the floor centre line (v = number of corners - 1);
    the integer values of v are the apexes of the fillets (the character lines) and inside every span v is the
    fraction of arc length, so the lines of constant v flow with the shape.

Everything here is plain numpy (no bpy): blueprint.py draws the lines without opening Blender. rc_trim.py meshes the
surface with its panels, glass, gaps and openings.

Car frame: +X forward, +Y left, +Z up, origin on the ground at the centre of the wheelbase. Half a car (y >= 0).
"""
import math
import numpy as np

DENSE = 13          # samples of every half fillet in the dense section polyline
MID = 10            # samples of the stretch between two fillets


class Spl:
    """v(x) as a clamped uniform cubic B-spline through the control polygon [(x, v), ...] (x monotone, any direction).
    The curve starts and ends on the end points and stays inside the polygon: move a point and the line follows
    smoothly. Repeat a point to pull the curve to it (twice = tight bend). A number is a constant."""

    def __init__(self, pts):
        self.const = None
        if isinstance(pts, Spl):
            self.__dict__.update(pts.__dict__)
            return
        if isinstance(pts, (int, float)):
            self.const = float(pts)
            return
        P = np.array(pts, float)
        if P[0, 0] > P[-1, 0]:
            P = P[::-1]
        if np.any(np.diff(P[:, 0]) < -1e-9):
            raise ValueError('Spl: x must be monotone: %r' % (pts,))
        self.C = np.vstack([P[0], P[0], P, P[-1], P[-1]])
        self.n = len(self.C) - 3
        self.x0, self.x1 = P[0, 0], P[-1, 0]

    def _at(self, t):
        j = np.clip(np.floor(t).astype(int), 0, self.n - 1)
        s = (t - j)[:, None]
        C = self.C
        return ((1 - s) ** 3 * C[j] + (3 * s ** 3 - 6 * s ** 2 + 4) * C[j + 1]
                + (-3 * s ** 3 + 3 * s ** 2 + 3 * s + 1) * C[j + 2] + s ** 3 * C[j + 3]) / 6.0

    def __call__(self, x):
        x = np.asarray(x, float)
        if self.const is not None:
            return np.full(x.shape, self.const)
        xc = np.clip(x.ravel(), self.x0, self.x1)
        lo = np.zeros(len(xc))
        hi = np.full(len(xc), float(self.n))
        for _ in range(46):
            mid = 0.5 * (lo + hi)
            below = self._at(mid)[:, 0] < xc
            lo = np.where(below, mid, lo)
            hi = np.where(below, hi, mid)
        return self._at(0.5 * (lo + hi))[:, 1].reshape(x.shape)


def smin(a, b, beta=45.0):
    """Smooth minimum (rounds the hand-over between two lines over a couple of centimetres)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    m = np.minimum(a, b)
    return m - np.log(np.exp(-(a - m) * beta) + np.exp(-(b - m) * beta)) / beta


def sstep(t):
    t = np.clip(np.asarray(t, float), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Nose:
    """How the lines of a body meet at the nose. In plan no line leaves the outline (towards the tip each one stays at
    a fraction of the half width); in height, ahead of x0 every line lies on one dome that spans from the leading edge
    (ze) up to the centre line (zc): z = ze + (zc - ze) (1 - s^2)^p with s = y / half width."""

    def __init__(self, ye, ze, zc, x0, dx, p=0.75, free=None):
        """free = (x_a, x_b): behind x_a the lines run where they are drawn (inside the outline); ahead of x_b they keep
        their fraction of the half width; in between, one hands over to the other. None = the fraction holds along the
        whole car (a narrow cabin on wide shoulders)."""
        self.ye, self.ze, self.zc = spl(ye), spl(ze), spl(zc)
        self.x0, self.dx, self.p = x0, dx, p
        self.free = free

    def y(self, pts, k):
        fa = spl(pts)
        if self.free is None:
            return lambda x: smin(fa(x), k * self.ye(x))
        xa, xb = self.free

        def f(x):
            x = np.asarray(x, float)
            frac = 1.0 + (k - 1.0) * sstep((x - xa) / (xb - xa))
            return smin(fa(x), frac * self.ye(x))
        return f

    def z(self, fy, pts, p=None):
        fz = spl(pts)
        p = self.p if p is None else p

        def f(x):
            x = np.asarray(x, float)
            sfrac = np.clip(fy(x) / np.maximum(self.ye(x), 1e-6), 0.0, 1.0)
            zn = self.ze(x) + (self.zc(x) - self.ze(x)) * (1 - sfrac ** 2) ** p
            l = sstep((x - self.x0) / self.dx)
            return fz(x) * (1 - l) + zn * l
        return f


def spl(v):
    return v if isinstance(v, Spl) or callable(v) else Spl(v)


class Body:
    """corners = [(name, y(x), z(x), r(x)), ...] from the top centre line to the floor centre line (y = 0 at both
    ends). x0 < x1 = the ends of the car (tail, nose)."""

    def __init__(self, corners, x0, x1, shape=1.0):
        self.names = [c[0] for c in corners]
        self.fy = [spl(c[1]) for c in corners]
        self.fz = [spl(c[2]) for c in corners]
        self.fr = [spl(c[3]) for c in corners]
        # crown of the span that starts at the corner: how far (m) the panel bows out between two character lines
        # (negative = hollow). The last corner has no span.
        self.fc = [spl(c[4] if len(c) > 4 else 0.0) for c in corners[:-1]]
        self.nc = len(corners)
        self.ns = self.nc - 1                      # spans; v in [0, ns]
        self.x0, self.x1 = x0, x1
        self.shape = shape

    def line(self, name):
        return float(self.names.index(name))

    # ---------------------------------------------------------------------------------------------- sections
    def corners(self, xs):
        xs = np.asarray(xs, float)
        Y = np.stack([f(xs) for f in self.fy], 1)
        Z = np.stack([f(xs) for f in self.fz], 1)
        R = np.stack([f(xs) for f in self.fr], 1)
        Y[:, 0] = 0.0
        Y[:, -1] = 0.0
        return Y, Z, np.maximum(R, 1e-4)

    def sections(self, xs):
        """Dense polylines of the sections at xs: V [nx, M] (increasing), P [nx, M, 2] = (y, z), T [nx, M, 2] (unit
        tangents), and the length of every span [nx, ns]."""
        xs = np.asarray(xs, float).ravel()
        Y, Z, R = self.corners(xs)
        nx, nc = Y.shape
        C = np.stack([Y, Z], 2)                                            # [nx, nc, 2]
        prev = np.concatenate([np.stack([-Y[:, 1], Z[:, 1]], 1)[:, None], C[:, :-1]], 1)
        nxt = np.concatenate([C[:, 1:], np.stack([-Y[:, -2], Z[:, -2]], 1)[:, None]], 1)
        din, dout = C - prev, nxt - C
        lin = np.linalg.norm(din, axis=2) + 1e-9
        lout = np.linalg.norm(dout, axis=2) + 1e-9
        ein, eout = din / lin[..., None], dout / lout[..., None]
        cosphi = np.clip((ein * eout).sum(2), -1.0, 1.0)
        phi = np.maximum(np.arccos(cosphi), 1e-5)                          # turning angle of the corner
        t = R * np.tan(phi / 2)
        # two fillets share the edge between their corners: the small one keeps its length, the big one takes the rest
        L = 0.985 * lout[:, :-1]
        a, b = t[:, :-1], t[:, 1:]
        over = a + b > L
        a2 = np.where(over, np.where(a <= L / 2, a, np.where(b <= L / 2, L - b, L / 2)), a)
        b2 = np.where(over, np.where(b <= L / 2, b, np.where(a <= L / 2, L - a, L / 2)), b)
        tout = np.concatenate([a2, a2[:, -1:]], 1)                         # along the edge leaving the corner
        tin = np.concatenate([b2[:, :1], b2], 1)                           # along the edge arriving at the corner
        tout[:, -1] = tin[:, -1]                                           # the two ends are symmetric (mirror)
        tin[:, 0] = tout[:, 0]
        kappa = ((4.0 / 3.0) * np.tan(phi / 4) / np.tan(phi / 2) * self.shape)[..., None]
        A = C - ein * tin[..., None]
        Bp = C + eout * tout[..., None]
        H1 = A + ein * kappa * tin[..., None]
        H2 = Bp - eout * kappa * tout[..., None]

        def bez(u):                                                        # u [m] -> points [nx, nc, m, 2]
            u = u[None, None, :, None]
            a_, b_, c_, d_ = A[:, :, None], H1[:, :, None], H2[:, :, None], Bp[:, :, None]
            return (1 - u) ** 3 * a_ + 3 * (1 - u) ** 2 * u * b_ + 3 * (1 - u) * u ** 2 * c_ + u ** 3 * d_

        Po = bez(np.linspace(0.5, 1.0, DENSE))[:, :-1]                     # second half of the fillet of corner k
        Pi = bez(np.linspace(0.0, 0.5, DENSE))[:, 1:]                      # first half of the fillet of corner k + 1
        f = (np.arange(1, MID + 1) / (MID + 1.0))[None, None, :, None]
        Pm = Po[:, :, -1:, :] * (1 - f) + Pi[:, :, :1, :] * f              # the straight part between them
        P = np.concatenate([Po, Pm, Pi], 2)                                # [nx, ns, m, 2]
        m = P.shape[2]

        def arclen(Q):
            seg = np.linalg.norm(np.diff(Q, axis=2), axis=3)
            cum = np.concatenate([np.zeros(seg.shape[:2] + (1,)), np.cumsum(seg, 2)], 2)
            tot = cum[:, :, -1:]
            return np.where(tot > 1e-9, cum / np.maximum(tot, 1e-12), np.linspace(0, 1, m)[None, None, :]), tot

        q, _ = arclen(P)
        # crown: the span bows out along the normal of its chord (zero slope at both character lines)
        crown = np.stack([fc(xs) for fc in self.fc], 1)                    # [nx, ns]
        chord = P[:, :, -1] - P[:, :, 0]
        cl = np.linalg.norm(chord, axis=2, keepdims=True)
        en = np.where(cl > 1e-9, chord / np.maximum(cl, 1e-12), eout[:, :-1])
        outw = np.stack([-en[..., 1], en[..., 0]], 2)                      # left of the way = outside
        bump = 16.0 * q ** 2 * (1 - q) ** 2
        P = P + outw[:, :, None, :] * (crown[:, :, None] * bump)[..., None]
        q, tot = arclen(P)
        V = (q + np.arange(self.ns)[None, :, None]).reshape(nx, self.ns * m)
        P = P.reshape(nx, self.ns * m, 2)
        # tangents by central differences along the dense polyline (double points at the joints of the spans)
        d = np.empty_like(P)
        d[:, 1:-1] = P[:, 2:] - P[:, :-2]
        d[:, 0] = P[:, 1] - P[:, 0]
        d[:, -1] = P[:, -1] - P[:, -2]
        j = np.arange(1, self.ns) * m                                      # first point of spans 1.. = last of the previous
        d[:, j] = P[:, j + 1] - P[:, j - 2]
        d[:, j - 1] = d[:, j]
        dl = np.linalg.norm(d, axis=2, keepdims=True)
        T = np.where(dl > 1e-10, d / np.maximum(dl, 1e-12), np.array([[[1.0, 0.0]]]))
        return V, P, T, tot[:, :, 0]

    def _interp(self, xs, vs):
        """Per point: position (y, z) and unit tangent of the section at x, at the parameter v."""
        V, P, T, _ = self.sections(xs)
        n = len(xs)
        out = np.empty((n, 4))
        for i in range(n):
            out[i, 0] = np.interp(vs[i], V[i], P[i, :, 0])
            out[i, 1] = np.interp(vs[i], V[i], P[i, :, 1])
            out[i, 2] = np.interp(vs[i], V[i], T[i, :, 0])
            out[i, 3] = np.interp(vs[i], V[i], T[i, :, 1])
        return out

    def eval(self, xs, vs, normals=True, h=0.002):
        """Points [n, 3] (and outward unit normals [n, 3]) of the surface at the parameters (x, v)."""
        xs = np.asarray(xs, float).ravel()
        vs = np.asarray(vs, float).ravel()
        c = self._interp(xs, vs)
        pos = np.stack([xs, c[:, 0], c[:, 1]], 1)
        if not normals:
            return pos
        xa = np.clip(xs + h, self.x0, self.x1 - 1e-6)
        xb = np.clip(xs - h, self.x0, self.x1 - 1e-6)
        ca, cb = self._interp(xa, vs), self._interp(xb, vs)
        dx = (xa - xb)[:, None]
        Sx = np.concatenate([np.ones((len(xs), 1)), (ca[:, :2] - cb[:, :2]) / np.maximum(dx, 1e-9)], 1)
        Sv = np.stack([np.zeros(len(xs)), c[:, 2], c[:, 3]], 1)
        nrm = np.cross(Sx, Sv)
        ln = np.linalg.norm(nrm, axis=1, keepdims=True)
        nrm = np.where(ln > 1e-9, nrm / np.maximum(ln, 1e-12), np.array([[0.0, 0.0, 1.0]]))
        return pos, nrm

    def grid(self, xs, qs):
        """Rows of the regular grid: the values of v for the fractions qs in every span. Returns (X, V) meshgrids."""
        vs = np.unique(np.concatenate([k + np.asarray(qs, float) for k in range(self.ns)]))
        return np.meshgrid(np.asarray(xs, float), vs, indexing='ij')

    # ------------------------------------------------------------------------------------------- projections
    def v_where(self, xs, target, axis, vlo, vhi):
        """v (within [vlo, vhi], where the coordinate is monotone) at which the section at x has y (axis 0) or z (axis 1)
        equal to target. Values outside the range clamp to its ends."""
        xs = np.asarray(xs, float).ravel()
        target = np.broadcast_to(np.asarray(target, float), xs.shape)
        V, P, _, _ = self.sections(xs)
        out = np.empty(len(xs))
        for i in range(len(xs)):
            m = (V[i] >= vlo - 1e-9) & (V[i] <= vhi + 1e-9)
            c, v = P[i, m, axis], V[i, m]
            if c[0] > c[-1]:
                c, v = c[::-1], v[::-1]
            out[i] = np.interp(target[i], c, v)
        return out

    def stations(self, step=0.03, nose=0.004, nose_len=0.35, tail=None, tail_len=0.2):
        """x of the stations from the nose to the tail: `step` apart, finer towards the nose (and the tail)."""
        xs = [self.x1 - 1e-4]
        x = self.x1
        while x > self.x0 + 1e-6:
            d = self.x1 - x
            st = nose + (step - nose) * min(1.0, d / nose_len) ** 1.5
            if tail is not None:
                e = max(0.0, x - self.x0)
                st = min(st, tail + (step - tail) * min(1.0, e / tail_len))
            x = max(self.x0, x - st)
            xs.append(x)
        return np.array(xs)


ROWS = (0.0, 0.03, 0.07, 0.13, 0.21, 0.31, 0.43, 0.57, 0.69, 0.79, 0.87, 0.93, 0.97)
ROWS_LOW = (0.0, 0.07, 0.2, 0.4, 0.6, 0.8, 0.93)
