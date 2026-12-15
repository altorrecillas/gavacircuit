# Herramientas de señal de tools/audio/construye.py: leer grabaciones, seguir las vueltas del motor, pasar a ángulo de
# cigüeñal, recorrer una toma por vueltas (granular, lo mismo que hace el juego) y medir.
#
# En todo este código la unidad es el CICLO: dos vueltas de cigüeñal (rpm / 120 ciclos por segundo), que es lo que tarda
# en repetirse un motor de cuatro tiempos. El orden k del ciclo es el orden k/2 del cigüeñal.
import os
import subprocess
import sys
import tempfile
import warnings

import numpy as np

try:
    from scipy import ndimage, signal
except ImportError:
    sys.path.insert(0, '/media/alejandro/WDBLACK4T/GavaNite/tools/pylibs')
    from scipy import ndimage, signal

SR = 48000                                                   # frecuencia de trabajo


def lee(ruta, a=0.0, b=None, sr=SR):
    """Un trozo [a, b] s de una grabación, en mono y en coma flotante. WAV con sox; MP3 pasando antes por lame."""
    tmp = None
    if ruta.lower().endswith('.mp3'):
        tmp = tempfile.NamedTemporaryFile(suffix='.wav', delete=False).name
        subprocess.run(['lame', '--quiet', '--decode', ruta, tmp], check=True, stderr=subprocess.DEVNULL)
        ruta = tmp
    try:
        orden = ['sox', ruta, '-t', 'f32', '-r', str(sr), '-', 'remix', '-']
        if a or b is not None:
            orden += ['trim', str(a)] + ([str(b - a)] if b is not None else [])
        crudo = subprocess.run(orden, capture_output=True, check=True).stdout
    finally:
        if tmp:
            os.unlink(tmp)
    return np.frombuffer(crudo, dtype='<f4').astype(np.float64)


# ---- filtros -----------------------------------------------------------------------------------------------------------
def paso_alto(x, f, orden=2, sr=SR):
    return signal.sosfiltfilt(signal.butter(orden, f, 'high', fs=sr, output='sos'), x)


def paso_bajo(x, f, orden=2, sr=SR):
    return signal.sosfiltfilt(signal.butter(orden, f, 'low', fs=sr, output='sos'), x)


def muescas(x, frecuencias, q=30, sr=SR):
    """Quita zumbidos de red (50/60 Hz y armónicos) con muescas estrechas."""
    for f in frecuencias:
        b, a = signal.iirnotch(f, q, fs=sr)
        x = signal.filtfilt(b, a, x)
    return x


def ecualiza(x, puntos, sr=SR, n=2049):
    """Filtro de fase lineal con la respuesta dada por puntos (Hz, dB), interpolada en logaritmo de frecuencia."""
    f = np.fft.rfftfreq(n - 1, 1 / sr)
    pf, pd = np.log([p[0] for p in puntos]), [p[1] for p in puntos]
    db = np.interp(np.log(np.maximum(f, 1)), pf, pd)
    h = np.fft.irfft(10 ** (db / 20))
    h = np.roll(h, (n - 1) // 2) * np.hanning(n - 1)
    return signal.fftconvolve(x, h, 'same')


def quita_ruido(x, ruido, fuerza=1.0, suelo=0.12, N=2048, sr=SR):
    """Resta espectral suave: baja lo que en cada banda no sobresale del ruido de fondo (un trozo sin motor)."""
    v = np.sqrt(signal.get_window('hann', N))
    _, _, R = signal.stft(ruido, sr, v, N, N * 3 // 4)
    perfil = np.sqrt((np.abs(R) ** 2).mean(1))[:, None]
    _, _, X = signal.stft(x, sr, v, N, N * 3 // 4)
    g = np.maximum(suelo, 1 - fuerza * (perfil / np.maximum(np.abs(X), 1e-12)) ** 2)
    g = ndimage.uniform_filter(np.sqrt(np.maximum(g, suelo ** 2)), (5, 5))
    _, y = signal.istft(X * g, sr, v, N, N * 3 // 4)
    return y[:len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)))


def satura(x, empuje, asim=0.0):
    """Saturación suave (tanh) a cuatro veces la frecuencia de muestreo, sin plegado. x con valor eficaz ~ 1."""
    y = signal.resample_poly(x, 4, 1)
    y = np.tanh(y * empuje * np.where(y > 0, 1 + asim, 1 - asim)) / empuje
    return paso_alto(signal.resample_poly(y, 1, 4)[:len(x)], 25)


# ---- seguir las vueltas ------------------------------------------------------------------------------------------------
def sigue(x, guia, ordenes, pesos, N=4096, salto=256, ancho=0.10, firmeza=2.0, sr=SR, fmax=2000.0):
    """Frecuencia de ciclo (Hz) a lo largo de x. `guia` = [(s, rpm), …] a ojo sobre el espectrograma; alrededor de ella
    (± ancho, en logaritmo) se busca, con programación dinámica, el camino cuyos armónicos `ordenes` (múltiplos del
    ciclo) más destacan sobre el resto del espectro. Devuelve instantes y frecuencias."""
    dz = 4 if sr >= 44100 else 2
    z = signal.resample_poly(x, 1, dz)
    sz, N, salto = sr / dz, N // dz, max(1, salto // dz)
    z = np.pad(z, (N // 2, N // 2 + salto))
    v, nt = np.hanning(N), (len(z) - N) // salto + 1
    L = np.log(np.abs(np.stack([np.fft.rfft(z[i * salto:i * salto + N] * v, 2 * N) for i in range(nt)], 1)) + 1e-9)
    W = np.clip(L - ndimage.gaussian_filter1d(L, 26, axis=0), -1, 3)
    hz, t = sz / (2 * N), np.arange(nt) * salto / sz
    g = np.interp(t, [p[0] for p in guia], [p[1] / 120 for p in guia])
    r = np.arange(-ancho, ancho + 1e-9, 0.0025)              # desvíos respecto a la guía, en logaritmo
    E = np.zeros((len(r), nt)); tot = np.zeros((len(r), nt)); col = np.arange(nt)[None, :]
    F = g[None, :] * np.exp(r)[:, None]
    for o, p in zip(ordenes, pesos):
        f = F * o; i = np.clip((f / hz).astype(int), 0, W.shape[0] - 2); a = f / hz - i; ok = f < fmax
        E += np.where(ok, ((1 - a) * W[i, col] + a * W[i + 1, col]) * p, 0); tot += ok * p
    E = E / np.sqrt(np.maximum(tot, 1e-9)) - (r[:, None] / ancho) ** 2 * 0.3
    K = 4; coste = firmeza * (np.arange(-K, K + 1) / 2.0) ** 2
    D, B = E[:, 0].copy(), np.zeros((len(r), nt), int)
    for k in range(1, nt):
        M = np.full((2 * K + 1, len(r)), -1e9)
        for j, d in enumerate(range(-K, K + 1)):
            i = np.arange(len(r)) + d; ok = (i >= 0) & (i < len(r)); M[j, ok] = D[i[ok]] - coste[j]
        b = M.argmax(0); D = M[b, np.arange(len(r))] + E[:, k]; B[:, k] = np.arange(len(r)) + b - K
    c = np.zeros(nt, int); c[-1] = D.argmax()
    for k in range(nt - 1, 0, -1):
        c[k - 1] = np.clip(B[c[k], k], 0, len(r) - 1)
    f = g * np.exp(r[c])
    return t, np.exp(ndimage.gaussian_filter1d(np.log(f), 0.045 * sz / salto, mode='nearest'))


def fase(x, t, f, sr=SR):
    """Fase del ciclo (en ciclos, acumulada) en cada muestra."""
    fi = np.interp(np.arange(len(x)) / sr, t, f)
    return np.concatenate([[0.0], np.cumsum(fi)[:-1] / sr])


def lee_en(x, pos):
    """x en posiciones fraccionarias (Hermite cúbica)."""
    i = np.clip(np.floor(pos).astype(int), 1, len(x) - 3); a = pos - i
    xm, x0, x1, x2 = x[i - 1], x[i], x[i + 1], x[i + 2]
    return (((-xm + 3 * x0 - 3 * x1 + x2) * a + (2 * xm - 5 * x0 + 4 * x1 - x2)) * a + (x1 - xm)) * a / 2 + x0


def amarra(x, ph, orden, ciclos=5.0, vueltas=3, sr=SR):
    """Clava la fase: corrige ph para que el armónico `orden` del ciclo tenga fase constante en toda la toma (la
    frecuencia seguida deja una deriva lenta; sin esto, dos ciclos de sitios distintos no casan al fundirlos)."""
    n = np.arange(len(x))
    for _ in range(vueltas):
        f = np.gradient(ph) * sr
        z = x * np.exp(-2j * np.pi * orden * ph)
        # media móvil de `ciclos` ciclos en el dominio de la fase
        c = np.concatenate([[0], np.cumsum(z * f)])
        a = np.clip(np.interp(ph - ciclos / 2, ph, n), 0, len(x) - 1).astype(int); b = np.clip(np.interp(ph + ciclos / 2, ph, n), 0, len(x) - 1).astype(int)
        m = c[b + 1] - c[a]
        ang = np.unwrap(np.angle(m[::64])) / (2 * np.pi * orden)
        d = np.interp(n, n[::64], ndimage.gaussian_filter1d(ang, 6, mode='nearest'))
        ph = np.maximum.accumulate(ph + d)
    return ph


# ---- una toma: audio + fase de ciclo -----------------------------------------------------------------------------------
class Toma:
    """Un trozo de grabación con la fase del ciclo en cada muestra. `x` a SR; `ph` crece un entero por ciclo."""

    def __init__(self, x, ph, nombre=''):
        self.x, self.ph, self.nombre = x, ph, nombre
        self._rehaz()

    def _rehaz(self):
        self.k0, self.k1 = int(np.ceil(self.ph[0])), int(np.floor(self.ph[-1]))
        self.pos = np.interp(np.arange(self.k0, self.k1 + 1), self.ph, np.arange(len(self.ph)))      # muestra en que empieza cada ciclo
        largo = np.diff(self.pos)
        self.rpm = 120 * SR / ndimage.gaussian_filter1d(largo, 1.5, mode='nearest')                  # de cada ciclo

    def corta(self, rpm0=None, rpm1=None, a=None, b=None):
        """Se queda con el tramo [a, b] (s) o con el que va de rpm0 a rpm1."""
        i0, i1 = 0, len(self.x)
        if a is not None:
            i0 = int(a * SR)
        if b is not None:
            i1 = int(b * SR)
        if rpm0 is not None:
            f = np.gradient(self.ph) * SR * 120
            ok = np.where((f[i0:i1] >= min(rpm0, rpm1)) & (f[i0:i1] <= max(rpm0, rpm1)))[0]
            i0, i1 = i0 + ok[0], i0 + ok[-1]
        return Toma(self.x[i0:i1], self.ph[i0:i1], self.nombre)

    def nuevos_ciclos(self, razon, desfase=0.0):
        """La misma señal contada con otro ciclo: razon = ciclos nuevos por ciclo viejo (p. ej. 4/5 para oír a cinco
        cilindros lo que grabó uno de cuatro)."""
        return Toma(self.x, self.ph * razon + desfase, self.nombre)

    def con(self, x):
        return Toma(x, self.ph, self.nombre)


def recorre(tomas, ph, rpm, rnd, tramo=(6, 14), fundido=1.0, tol=0.05, exponente=1.4):
    """Recorre unas tomas por vueltas, como el juego (src/game/audio/granoWorklet.js): en cada instante suena el ciclo
    grabado a las rpm que tocan, en fase; cada pocos ciclos (o si las vueltas se alejan más de `tol`) salta a otro
    ciclo parecido con un fundido. ph y rpm: una por muestra de salida."""
    P = [(i, j, r) for i, t in enumerate(tomas) for j, r in enumerate(t.rpm)]
    iT = np.array([p[0] for p in P]); iC = np.array([p[1] for p in P]); R = np.array([p[2] for p in P])
    n, y = len(ph), np.zeros(len(ph))
    i, ant = 0, None
    f = rpm / 120 / SR
    while i < n:
        obj = rpm[i]
        d = np.abs(np.log(R / obj)); fin = np.array([len(tomas[a].rpm) for a in iT]) - iC
        cand = np.where((d < tol) & (fin > 3))[0]
        if len(cand) < 3:
            cand = np.argsort(d + (fin <= 3) * 9)[:6]
        if ant is not None and len(cand) > 4:
            lejos = cand[(iT[cand] != ant[0]) | (np.abs(iC[cand] - ant[1]) > 2)]
            cand = lejos if len(lejos) else cand
        c = cand[rnd.integers(len(cand))]; t = tomas[iT[c]]; j0 = iC[c]
        largo = min(rnd.integers(tramo[0], tramo[1] + 1), len(t.rpm) - 1 - j0)
        base = np.floor(ph[i]); p1 = base + largo
        # cuándo deja de servir: se acaba el tramo o las vueltas se van
        j = np.searchsorted(ph, p1); j = min(j, n)
        kk = np.clip(j0 + (ph[i:j:256] - base).astype(int), 0, len(t.rpm) - 1)
        mal = np.where(np.abs(np.log(t.rpm[kk] / rpm[i:j:256])) > tol * 1.6)[0]
        if len(mal) and mal[0] * 256 > SR * 0.03:
            j = i + mal[0] * 256
        cf = int(fundido / f[min(i, n - 1)]); cf = min(max(cf, int(0.012 * SR)), int(0.05 * SR))
        j2 = min(n, j + cf)
        pos = np.interp(j0 + ph[i:j2] - base, np.arange(len(t.pos)), t.pos)
        s = lee_en(t.x, np.clip(pos, 1, len(t.x) - 4))
        w = np.ones(j2 - i)
        if i > 0:
            m = min(cf, j2 - i); w[:m] *= np.sin(np.arange(m) / cf * np.pi / 2) ** exponente
        if j2 > j:
            w[j - i:] *= np.cos(np.arange(j2 - j) / cf * np.pi / 2) ** exponente
        y[i:j2] += s * w
        ant = (iT[c], j0 + int(ph[min(j, n - 1)] - base)); i = j
    return y


def alinea(a, b, orden_max=10, ppc=256):
    """Desfase (fracción de ciclo) que hay que sumar a la fase de `b` para que case con `a` a vueltas parecidas."""
    k = np.arange(1, orden_max + 1)
    def firma(t, i):
        i0 = max(0, i - 3); i1 = min(len(t.rpm), i + 4)
        th = np.arange(i0 * ppc, i1 * ppc) / ppc
        s = lee_en(t.x, np.interp(th, np.arange(len(t.pos)), t.pos)).reshape(-1, ppc).mean(0)
        return np.fft.rfft(s)[k]
    C = np.zeros(len(k), complex)
    for i in range(0, len(b.rpm), 4):
        j = np.abs(np.log(a.rpm / b.rpm[i])).argmin()
        if abs(np.log(a.rpm[j] / b.rpm[i])) < 0.06:
            A, B = firma(a, j), firma(b, i); C += A * np.conj(B) / (np.abs(A) * np.abs(B) + 1e-9) * np.sqrt(np.abs(A * B))
    if not np.abs(C).sum():
        return 0.0
    d = np.arange(0, 1, 1 / 512)
    return float(d[np.real(np.exp(2j * np.pi * np.outer(d, k)) @ C).argmax()])


def nivela(t, ventana=0.12):
    """Iguala el nivel a lo largo de la toma: valor eficaz 1 con una media lenta (respeta lo que pasa dentro del ciclo)."""
    m = len(t.x) // 64
    e = ndimage.gaussian_filter1d((t.x[:m * 64] ** 2).reshape(m, 64).mean(1), ventana * SR / 64, mode='nearest')
    return t.con(t.x / np.sqrt(np.interp(np.arange(len(t.x)), np.arange(m) * 64 + 32, e) + 1e-12))


def quita_chasquidos(x, veces=11, sr=SR):
    """Chasquidos sueltos de la grabación (un pico en la segunda diferencia muy por encima de lo de alrededor): ahí se
    deja solo lo que hay por debajo de 1500 Hz, un milisegundo."""
    B = 64; d = np.abs(np.diff(x, 2)); n = len(d) // B; d = d[:n * B].reshape(n, B)
    k = np.array([1] * 6 + [0] * 3 + [1] * 6) / 12
    malos = np.where(d.max(1) > veces * np.sqrt(np.convolve((d ** 2).mean(1), k, 'same') + 1e-14))[0]
    malos = malos[(malos > 12) & (malos < n - 12)]
    if not len(malos):
        return x
    w = np.zeros(len(x)); v = np.hanning(int(0.0024 * sr)) ** 0.5
    for b in malos:
        i = b * B + int(np.argmax(d[b])) + 1 - len(v) // 2
        w[i:i + len(v)] = np.maximum(w[i:i + len(v)], v)
    return x - w * (x - paso_bajo(x, 1500))


def limpia_graves(t, hasta=220.0, ciclos=7, deja=0.2):
    """Por debajo de `hasta` Hz se queda con lo que se repite de un ciclo a otro (media de unos cuantos ciclos en fase)
    y tira el retumbe del viento y de la sala, que no casa con las vueltas. `deja` = cuánto de lo suelto se respeta."""
    g = paso_bajo(t.x, hasta, 3)
    m = ciclos // 2; w = np.hanning(2 * m + 3)[1:-1]
    k = np.arange(len(t.ph)); y, p = np.zeros(len(g)), np.zeros(len(g))
    for d in range(-m, m + 1):
        i = np.interp(t.ph + d, t.ph, k, left=-1, right=-1); ok = i > 1
        y[ok] += w[d + m] * lee_en(g, i[ok]); p[ok] += w[d + m]
    per = y / p
    return t.con(t.x - g + per + deja * (g - per))


def limpia_medios(t, desde=220.0, hasta=3500.0, ciclos=3, deja=0.5):
    """Lo mismo entre `desde` y `hasta` Hz, con menos ciclos y dejando buena parte de lo suelto: baja el ventilador del
    banco, los rodillos y el eco de la nave sin planchar lo que cambia de una explosión a otra."""
    g = paso_bajo(paso_alto(t.x, desde, 2), hasta, 2)
    m = ciclos // 2; w = np.hanning(2 * m + 3)[1:-1]
    k = np.arange(len(t.ph)); y, p = np.zeros(len(g)), np.zeros(len(g))
    for d in range(-m, m + 1):
        i = np.interp(t.ph + d, t.ph, k, left=-1, right=-1); ok = i > 1
        y[ok] += w[d + m] * lee_en(g, i[ok]); p[ok] += w[d + m]
    return t.con(t.x - (1 - deja) * (g - y / p))


CENTROS = np.array([63., 125, 250, 500, 1000, 2000, 4000, 8000, 14000])


def equilibra(t, bajo, alto, r0, r1, fuerza=0.8, tope=16.0, lento=0.22):
    """Reparto por octavas (63 Hz … 14 kHz, dB) que se quiere a r0 y a r1 rpm, interpolado con las vueltas: mide el de la
    tira con una media lenta y lo acerca. Quita los saltos de timbre de una grabación a otra y deja que el brillo suba
    con las vueltas de forma seguida."""
    N, salto = 2048, 512
    v = np.sqrt(signal.get_window('hann', N))
    x = np.pad(t.x, (N, N))
    f, tt, X = signal.stft(x, SR, v, N, N - salto, boundary=None, padded=False)
    lf = np.log2(np.maximum(f, 20)); lc = np.log2(CENTROS)
    W = np.clip(1 - np.abs(lf[None, :] - lc[:, None]), 0, 1); W[0, f < CENTROS[0]] = 1; W[-1, f > CENTROS[-1]] = 1
    P = ndimage.gaussian_filter1d((W ** 2) @ (np.abs(X) ** 2), lento * SR / salto, axis=1, mode='nearest') + 1e-12
    L = 10 * np.log10(P / P.sum(0))
    rpm = np.gradient(t.ph) * SR * 120
    r = np.interp(tt * SR - N, np.arange(len(rpm)), rpm)
    u = np.clip(np.log(r / r0) / np.log(r1 / r0), 0, 1)
    obj = np.array(bajo, float)[:, None] * (1 - u) + np.array(alto, float)[:, None] * u
    obj -= 10 * np.log10((10 ** (obj / 10)).sum(0))
    G = np.clip((obj - L) * fuerza, -tope, tope)
    G = np.stack([np.interp(lf, lc, G[:, i]) for i in range(G.shape[1])], 1)
    with warnings.catch_warnings():                          # (avisa de los extremos, que son relleno y se tiran)
        warnings.simplefilter('ignore')
        _, y = signal.istft(X * 10 ** (G / 20), SR, v, N, N - salto, boundary=False)
    y = np.pad(y, (0, max(0, len(x) - len(y))))[N:N + len(t.x)]
    return t.con(y)


# ---- medir -------------------------------------------------------------------------------------------------------------
BANDAS = [(40, 150), (150, 400), (400, 1000), (1000, 2500), (2500, 6000), (6000, 12000)]


def bandas(x, sr=SR):
    f, P = signal.welch(x, sr, nperseg=8192)
    tot = P[(f > 40) & (f < 12000)].sum()
    return [round(float(10 * np.log10(P[(f >= a) & (f < b)].sum() / tot + 1e-12)), 1) for a, b in BANDAS]
