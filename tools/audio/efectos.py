# Los efectos de tools/audio/construye.py: derrapes en bucle, golpes, cristales y piezas, recortados de grabaciones.
import os

import numpy as np

from senal import SR, ecualiza, lee, lee_en, paso_alto, paso_bajo, satura

from scipy import ndimage

V2 = '37696__craigsmith__sse-vintage-vehicles-cars-2/'
D1 = '37728__craigsmith__sse-vintage-destruction-1/'
TRES = V2 + '675270__craigsmith__s07-02-3-cars-in-skid-sequentially.wav'
OPTICO = V2 + '675271__craigsmith__s07-01-big-optical-car-skids.wav'
TROZOS = V2 + '675276__craigsmith__s36-12-car-in-and-skids-several-connected-pieces.wav'
TIERRA = V2 + '675277__craigsmith__s36-17-car-skid-on-dirt-no-engine.wav'
TIERRA2 = V2 + '675282__craigsmith__s36-15-car-skids-dirt.wav'
PESADO = D1 + '675902__craigsmith__s38-24-big-heavy-car-crash.wav'
CADILLAC = D1 + '675903__craigsmith__s37-31-cadillac-in-skids-rear-ends-car-bright.wav'
CABINAS = D1 + '675911__craigsmith__s37-03-car-hits-two-phone-booths-metal-glass.wav'
METAL = D1 + '675912__craigsmith__s37-09-car-in-and-around-corner-with-skids-hits-metal.wav'
CUBO = D1 + '675913__craigsmith__s37-08-car-in-breaks-hits-trash-can.wav'
LARGO = D1 + '675915__craigsmith__s37-10-car-in-long-skid-pause-crashes.wav'
LOZA = D1 + '675897__craigsmith__s10-21-pottery-fall-and-breaks-several-takes.wav'

SONIDOS = None


def envolvente(x, s):
    m = len(x) // 64                                         # (valor eficaz con media lenta, calculado a 750 Hz)
    e = ndimage.gaussian_filter1d((x[:m * 64] ** 2).reshape(m, 64).mean(1), s * SR / 64, mode='nearest')
    return np.sqrt(np.interp(np.arange(len(x)), np.arange(m) * 64 + 32, e) + 1e-12)


# ---- bucles ------------------------------------------------------------------------------------------------------------
def bucle(trozos, dur, rnd, alto=250, eq=None, fundido=0.16, parejo=0.25, empuje=0.0):
    """Un bucle de `dur` s cosido con trozos [(fichero, a, b, velocidad)] barajados, cada uno con el nivel igualado, y
    fundidos a igual potencia; el final se funde con el principio. Devuelve el bucle y 0,12 s más de vuelta (el juego
    pone las marcas de repetición un poco adentro: así da igual lo que haga el decodificador en los extremos)."""
    P = []
    for f, a, b, v in trozos:
        x = paso_alto(lee(os.path.join(SONIDOS, f), a, b), alto, 3)
        if v != 1:
            x = lee_en(x, np.arange(2, len(x) - 3, v))
        P.append(x / np.maximum(envolvente(x, parejo), 0.25 * np.sqrt(np.mean(x ** 2))))
    nf = int(fundido * SR); L = int(dur * SR); y = np.zeros(L + nf + SR * 8); n, orden = 0, []
    u = np.linspace(0, np.pi / 2, nf)
    while n < L + nf:
        if not orden:
            orden = list(rnd.permutation(len(P)))
        x = P[orden.pop()].copy()
        x[:nf] *= np.sin(u) if n else 1; x[-nf:] *= np.cos(u)
        y[n:n + len(x)] += x; n += len(x) - nf
    y = y[:L + nf]
    y[:nf] = y[:nf] * np.sin(u) + y[L:L + nf] * np.cos(u)
    y = y[:L]
    z = np.concatenate([y[-SR // 2:], y, y[:SR // 2]])          # (los filtros, con el bucle ya cerrado)
    if eq:
        z = ecualiza(z, eq)
    z /= np.sqrt(np.mean(z ** 2))
    if empuje:
        z = satura(z, empuje); z /= np.sqrt(np.mean(z ** 2))
    return z[SR // 2:SR // 2 + L + int(0.12 * SR)]


# ---- golpes ------------------------------------------------------------------------------------------------------------
def golpe(fichero, a, b, v=1.0, alto=45, bajo=None, eq=None, cola=0.5, antes=0.002):
    """Un golpe suelto: desde el ataque (se busca en el trozo) hasta b, con la cola apagada y la fuerza igualada."""
    x = lee(os.path.join(SONIDOS, fichero), a, b)
    x = paso_alto(x, alto)
    if bajo:
        x = paso_bajo(x, bajo)
    if v != 1:
        x = lee_en(x, np.arange(2, len(x) - 3, v))
    if eq:
        x = ecualiza(x, eq)
    e = np.abs(x); m = ndimage.maximum_filter1d(e, 48)
    i = int(np.argmax(m > 0.3 * m[:int(0.25 * SR)].max()))      # el ataque: la primera vez que llega a un tercio del pico
    i = max(0, i - int(antes * SR))
    x = x[i:].copy(); n = len(x); k = int(0.001 * SR)
    x[:k] *= np.linspace(0, 1, k)
    c = int(cola * n); u = np.linspace(0, 1, c); x[-c:] *= (1 - u) ** 2 * (1 + 2 * u)
    # fuerza: valor eficaz de los 60 ms más fuertes
    r = np.sqrt(ndimage.uniform_filter1d(x ** 2, int(0.06 * SR)).max())
    return x / r


def efectos(rnd):
    """nombre → (audio, dB de pico del fichero, es bucle)"""
    E = {}
    # goma que chilla (tono) y goma que se arrastra (rugido ancho): el juego mezcla las dos según lo cruzado que va
    E['derrape_chilla'] = bucle([(OPTICO, 13.1, 15.1, 1), (OPTICO, 19.0, 21.2, 1), (TRES, 18.65, 19.75, 1.06), (OPTICO, 17.2, 19.2, .8), (TRES, 24.75, 25.55, 1.04)], 4.3, rnd, 380,
                                [(200, -10), (400, -3), (700, 0), (1400, 2), (3000, 3), (6000, 2), (11000, -2), (16000, -20)])
    E['derrape_arrastra'] = bucle([(OPTICO, 11.6, 13.2, 1), (TROZOS, 23.6, 24.9, 1), (TROZOS, 2.6, 3.9, 1), (TROZOS, 26.4, 28.0, 1)], 3.7, rnd, 150,
                                  [(100, -6), (200, 0), (500, 1), (1500, 0), (3000, 1), (6000, 1), (12000, -4), (16000, -20)])
    E['derrape_tierra'] = bucle([(TIERRA, 2.8, 5.2, 1), (TIERRA2, 1.9, 3.6, 1), (TIERRA2, 8.6, 11.2, 1), (TIERRA2, 42.0, 44.6, 1)], 3.9, rnd, 130,
                                [(100, -3), (250, 0), (700, -1), (2000, 2), (5000, 3), (10000, 1), (16000, -20)])
    # golpes: flojo, medio y fuerte, tres de cada
    E['golpe_flojo_1'] = golpe(PESADO, .14, .56, eq=[(60, 3), (200, 2), (1000, 0), (4000, 2), (12000, 0)])
    E['golpe_flojo_2'] = golpe(CABINAS, 3.64, 4.2, eq=[(60, 4), (200, 2), (1000, 0), (4000, 0), (12000, -4)])
    E['golpe_flojo_3'] = golpe(CUBO, 1.9, 2.5, eq=[(60, 0), (200, 1), (600, 2), (4000, 2), (12000, 0)])
    E['golpe_medio_1'] = golpe(CABINAS, 6.98, 7.75, eq=[(60, 4), (150, 3), (800, 0), (4000, 1), (12000, 0)])
    E['golpe_medio_2'] = golpe(LARGO, 13.15, 14.0, eq=[(60, 4), (150, 3), (800, 0), (4000, 2), (12000, 0)])
    E['golpe_medio_3'] = golpe(PESADO, .74, 1.31, eq=[(60, 2), (200, 1), (1000, 2), (4000, 5), (12000, 3)])
    E['golpe_fuerte_1'] = golpe(LARGO, 18.7, 19.65, eq=[(60, 5), (150, 4), (800, 0), (4000, 1), (12000, 0)], cola=.45)
    E['golpe_fuerte_2'] = golpe(PESADO, 1.3, 2.45, eq=[(60, 2), (200, 1), (1000, 2), (4000, 5), (12000, 3)], cola=.45)
    E['golpe_fuerte_3'] = golpe(CADILLAC, 11.1, 12.5, eq=[(60, 6), (150, 4), (800, 1), (4000, 0), (12000, -2)], cola=.6)
    E['metal_1'] = golpe(CABINAS, 2.78, 3.6, 1.08, 120)
    E['metal_2'] = golpe(METAL, 11.4, 11.95, 1, 150)
    # cristales: loza que se rompe, más deprisa y sin graves (la loza a 1,4 veces su velocidad suena a vidrio)
    agudo = [(300, -14), (900, -5), (2500, 1), (6000, 4), (11000, 3), (16000, -6)]
    E['cristal_1'] = golpe(LOZA, 3.92, 5.4, 1.42, 500, eq=agudo, cola=.6)
    E['cristal_2'] = golpe(LOZA, 7.15, 8.75, 1.5, 500, eq=agudo, cola=.6)
    E['cristal_3'] = golpe(LOZA, 12.5, 13.8, 1.45, 500, eq=agudo, cola=.6)
    E['faro_1'] = golpe(LOZA, 10.02, 10.5, 1.6, 700, eq=agudo, cola=.7)
    E['faro_2'] = golpe(LOZA, 1.55, 2.0, 1.6, 700, eq=agudo, cola=.7)
    # piezas de carrocería que rebotan en el asfalto
    E['pieza_1'] = golpe(LARGO, 15.55, 15.95, 1.1, 140)
    E['pieza_2'] = golpe(LARGO, 17.5, 18.35, 1.1, 180)
    E['pieza_3'] = golpe(CADILLAC, 14.05, 14.6, 1.0, 160)
    return E
