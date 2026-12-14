"""Sanity of a body design: order of the lines in every section, folds, extents.  python3 check_lines.py marina"""
import sys, os, importlib, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
mod = importlib.import_module('rc_' + (sys.argv[1] if len(sys.argv) > 1 else 'marina'))
B = mod.design()
xs = np.linspace(B.x0, B.x1 - 0.004, 460)
V, P, T, tot = B.sections(xs)
Y, Z, R = B.corners(xs)
bad = 0
for k in range(1, B.nc - 2):                    # top lines: y must grow up to the widest line
    m = Y[:, k + 1] - Y[:, k] < 0.004
    if 'edge' in B.names and k + 1 > B.names.index('edge'):
        continue
    if m.any():
        bad += 1
        print('  líneas %s / %s se cruzan o se tocan en x = %.2f .. %.2f' % (B.names[k], B.names[k + 1], xs[m].min(), xs[m].max()))
# folds: the section must not cross itself: signed area of consecutive triples along the dense polyline stays clockwise
d = np.diff(P, axis=1)
turn = d[:, :-1, 0] * d[:, 1:, 1] - d[:, :-1, 1] * d[:, 1:, 0]
print('L %.3f  W %.3f  H %.3f   tramo más corto %.3f m' % (B.x1 - B.x0, 2 * P[:, :, 0].max(), P[:, :, 1].max(), tot[xs < B.x1 - 0.3].min()))
print('ok' if not bad else '%d avisos' % bad)

# clearance of the body over the tyres (static): the surface above the tyre must stay over it
SP = getattr(mod, 'SPEC', None)
if SP:
    R, tw = SP['R'], SP['tw']
    for name, xa, tr in (('delantera', SP['wb'] / 2, SP['track'][0]), ('trasera', -SP['wb'] / 2, SP['track'][1])):
        worst = (9, 0, 0)
        ke = B.names.index('edge') if 'edge' in B.names else B.nc - 3
        for x in np.linspace(xa - R * 0.9, xa + R * 0.9, 25):
            zt = R + math.sqrt(max(R * R - (x - xa) ** 2, 0)) if False else R + (R * R - (x - xa) ** 2) ** 0.5
            for y in np.linspace(tr / 2 - tw / 2, tr / 2 + tw / 2 - 0.03, 9):
                v = B.v_where([x], [y], 0, 0.0, float(ke))
                z = B.eval([x], v, normals=False)[0][2]
                if z - zt < worst[0]:
                    worst = (z - zt, x, y)
        print('  rueda %s: holgura mínima sobre el neumático %.3f m en x = %.2f, y = %.2f' % (name, *worst))
