"""Blueprint of a car body (side, top, sections): the lines of rc_body drawn without opening Blender.
    python3 blueprint.py marina [out.png]
Side and top: the character lines (apexes of the fillets) in colour, the theoretical corners in grey, wheels.
Sections: at the listed stations, looking from the front (left half mirrored)."""
import sys, os, importlib
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
cid = sys.argv[1] if len(sys.argv) > 1 else 'marina'
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'cache', 'it', 'bp_%s.png' % cid)
mod = importlib.import_module('rc_' + cid)
B = mod.design()
SP = mod.SPEC
S = 300                      # pixels per metre
W, H = 1600, 1560
im = Image.new('RGB', (W, H), (250, 250, 248))
d = ImageDraw.Draw(im)
COL = [(200, 30, 30), (220, 120, 0), (30, 140, 30), (20, 110, 200), (120, 40, 180), (90, 90, 90), (0, 0, 0)]
xs = np.linspace(B.x0, B.x1 - 1e-4, 500)
V, P, T, _ = B.sections(xs)
Yc, Zc, Rc = B.corners(xs)


def side(x, z):
    return (W / 2 - x * S, 470 - z * S)


def top(x, y):
    return (W / 2 - x * S, 800 + y * S)


def poly(pts, col, w=2):
    d.line([tuple(p) for p in pts], fill=col, width=w)


# grids
for g in np.arange(-2.5, 2.51, 0.5):
    d.line([side(g, 0), side(g, 1.3)], fill=(225, 225, 225))
    d.line([top(g, -0.1), top(g, 1.1)], fill=(225, 225, 225))
for g in np.arange(0, 1.31, 0.1):
    d.line([side(-2.5, g), side(2.5, g)], fill=(232, 232, 232) if round(g * 10) % 5 else (205, 205, 205))
for g in np.arange(0, 1.11, 0.1):
    d.line([top(-2.5, g), top(2.5, g)], fill=(232, 232, 232) if round(g * 10) % 5 else (205, 205, 205))
# silhouette (side): max and min z of every section; (top): max y
zmax, zmin, ymax = P[:, :, 1].max(1), P[:, :, 1].min(1), P[:, :, 0].max(1)
poly([side(x, z) for x, z in zip(xs, zmax)], (0, 0, 0), 4)
poly([side(x, z) for x, z in zip(xs, zmin)], (0, 0, 0), 4)
poly([top(x, y) for x, y in zip(xs, ymax)], (0, 0, 0), 4)
for k in range(B.nc):
    j = np.argmin(np.abs(V - k), axis=1)
    py, pz = P[np.arange(len(xs)), j, 0], P[np.arange(len(xs)), j, 1]
    poly([side(x, z) for x, z in zip(xs, Zc[:, k])], (190, 190, 190), 1)
    poly([top(x, y) for x, y in zip(xs, Yc[:, k])], (190, 190, 190), 1)
    poly([side(x, z) for x, z in zip(xs, pz)], COL[k % len(COL)], 2)
    poly([top(x, y) for x, y in zip(xs, py)], COL[k % len(COL)], 2)
    d.text((10, 10 + 14 * k), '%d %s' % (k, B.names[k]), fill=COL[k % len(COL)])
# wheels
R = SP['R']
for xa, tr in ((SP['wb'] / 2, SP['track'][0]), (-SP['wb'] / 2, SP['track'][1])):
    c = side(xa, R)
    d.ellipse([c[0] - R * S, c[1] - R * S, c[0] + R * S, c[1] + R * S], outline=(60, 60, 60), width=2)
    ra = (R + 0.04) * S
    d.arc([c[0] - ra, c[1] - ra, c[0] + ra, c[1] + ra], 180, 360, fill=(160, 0, 0), width=1)
    y0, y1 = tr / 2 - SP['tw'] / 2, tr / 2 + SP['tw'] / 2
    a, b = top(xa + R, y0), top(xa - R, y1)
    d.rectangle([a[0], a[1], b[0], b[1]], outline=(60, 60, 60), width=2)
d.line([side(-2.5, 0), side(2.5, 0)], fill=(0, 0, 0), width=1)
d.text((W - 330, 10), 'L %.3f  W %.3f  H %.3f' % (B.x1 - B.x0, 2 * ymax.max(), zmax.max()), fill=(0, 0, 0))
# sections
ST = getattr(mod, 'BP_SECTIONS', [2.25, 2.1, 1.8, 1.34, 1.0, 0.6, 0.0, -0.6, -1.0, -1.34, -1.8, -2.25])
Vs, Ps, _, _ = B.sections(np.array(ST))
Ys, Zs, _ = B.corners(np.array(ST))
S2 = 118
for i, x in enumerate(ST):
    cx, cy = 135 + (i % 6) * 266, 1150 + (i // 6) * 200 + 160
    d.line([(cx - 125, cy), (cx + 125, cy)], fill=(0, 0, 0))
    d.line([(cx, cy), (cx, cy - 1.2 * S2)], fill=(215, 215, 215))
    for g in (0.5, 1.0):
        d.line([(cx - 125, cy - g * S2), (cx + 125, cy - g * S2)], fill=(225, 225, 225))
    poly([(cx + y * S2, cy - z * S2) for y, z in zip(Ys[i], Zs[i])], (170, 170, 170), 1)
    for sgn in (1, -1):
        poly([(cx + sgn * p[0] * S2, cy - p[1] * S2) for p in Ps[i]], (0, 0, 0), 2)
    for k in range(B.nc):
        j = int(np.argmin(np.abs(Vs[i] - k)))
        p = Ps[i, j]
        d.ellipse([cx + p[0] * S2 - 3, cy - p[1] * S2 - 3, cx + p[0] * S2 + 3, cy - p[1] * S2 + 3], fill=COL[k % len(COL)])
    d.text((cx - 120, cy - 1.2 * S2 - 14), 'x = %.2f' % x, fill=(0, 0, 0))
os.makedirs(os.path.dirname(out), exist_ok=True)
im.save(out)
print(out, 'L %.3f W %.3f H %.3f' % (B.x1 - B.x0, 2 * ymax.max(), zmax.max()))
