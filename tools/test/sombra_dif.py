from PIL import Image
import numpy as np, os
d0 = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'capturas')
L = lambda n: np.asarray(Image.open(os.path.join(d0, n)).convert('RGB')).astype(float)
a, b, c = L('sombra_on.png'), L('sombra_off.png'), L('sombra_on2.png')
d = (b - a).mean(2); n = np.abs(c - a).mean(2)
print('diferencia con/sin: media %.2f, máx %.1f, píxeles > 6: %d ; ruido entre dos iguales: media %.2f, máx %.1f' % (np.abs(d).mean(), np.abs(d).max(), int((np.abs(d) > 6).sum()), n.mean(), n.max()))
Image.fromarray(np.clip(128 + d * 3, 0, 255).astype(np.uint8)).save(os.path.join(d0, 'sombra_dif.png'))
Image.open(os.path.join(d0, 'sombra_on.png')).save(os.path.join(d0, 'sombra_on.jpg'), quality=88)
