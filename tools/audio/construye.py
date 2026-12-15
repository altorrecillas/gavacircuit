#!/usr/bin/env python3
# Hace assets/audio a partir de las grabaciones libres de sounds/ (fuera de git: se bajan de freesound.org; la lista, con
# autor y licencia, está en README.md, «Sonidos»). Todo lo que suena a grabación en el juego sale de aquí, siempre igual
# (mismas grabaciones, misma semilla → mismos ficheros).
#
#   PYTHONPATH=/media/alejandro/WDBLACK4T/GavaNite/tools/pylibs nice python3 tools/audio/construye.py
#       [--solo urbano,rambla,garraf,marina,efectos]   rehace solo eso (lo demás se queda como estaba)
#       [--mide]                                       comprueba las vueltas medidas de las tomas de referencia
#       [--wav carpeta]                                deja además cada tira en WAV, para escucharla
#
# Necesita numpy y scipy, y los programas sox, lame y flac. Partes: senal.py (seguir las vueltas, recorrer una toma por
# vueltas, filtros), motores.py (qué grabación lleva cada coche) y efectos.py (derrapes, golpes, cristales).
#
# Sale, por coche, <coche>_carga.flac (a fondo, de abajo a la línea roja) y <coche>_retencion.flac (soltando gas, de la
# línea roja al ralentí), y por efecto <nombre>.flac, todos en mono; y sonidos.json, con la muestra donde empieza cada
# ciclo del motor (lo que permite al juego recorrer la grabación por vueltas) y las ganancias.
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import efectos                                               # noqa: E402
import motores                                               # noqa: E402
from senal import SR, paso_bajo, signal                      # noqa: E402

RAIZ = os.path.join(AQUI, '../..')
SAL = os.path.join(RAIZ, 'assets/audio')
COCHES = ['urbano', 'rambla', 'garraf', 'marina']
SR_SAL = 32000                                               # hasta 15 kHz: por encima, un motor grabado es todo soplido
BITS = 12                                                    # bits útiles (los demás a cero: FLAC no los guarda)


def escribe(nombre, x, bits=BITS):
    """Guarda x en assets/audio/<nombre>.flac a SR_SAL y devuelve la ganancia que lo devuelve a su nivel."""
    y = signal.resample_poly(paso_bajo(x, 14500, 4), SR_SAL // 1000, SR // 1000, window=('kaiser', 9.0))
    g = np.abs(y).max() / 0.985
    paso = 2 ** (16 - bits); r = np.random.default_rng(1)
    q = np.round(y / g * 32767 / paso + r.random(len(y)) + r.random(len(y)) - 1) * paso               # con tramado triangular
    crudo = np.clip(q, -32768, 32768 - paso).astype('<i2').tobytes()
    tmp = tempfile.NamedTemporaryFile(suffix='.flac', delete=False).name
    subprocess.run(['flac', '-s', '-f', '-8', '-e', '-p', '--no-padding', '--no-seektable', '--force-raw-format', '--endian=little', '--sign=signed', '--channels=1', '--bps=16', f'--sample-rate={SR_SAL}', '-o', tmp, '-'],
                   input=crudo, check=True)
    ruta = os.path.join(SAL, nombre + '.flac')
    with open(tmp, 'rb') as a, open(ruta, 'wb') as b:
        b.write(a.read())
    os.unlink(tmp)
    return round(float(g), 4), os.path.getsize(ruta)


def ciclos(t):
    """Dónde empieza cada ciclo de una tira, en cuartos de muestra de SR_SAL: la primera posición y las diferencias."""
    k = np.arange(np.ceil(t.ph[0]), np.floor(t.ph[-1]) + 1)
    p = np.round(np.interp(k, t.ph, np.arange(len(t.ph))) * SR_SAL / SR * 4).astype(int)
    return [int(p[0])] + [int(v) for v in np.diff(p)]


def wav(carpeta, nombre, x):
    os.makedirs(carpeta, exist_ok=True)
    subprocess.run(['sox', '-t', 'f32', '-r', str(SR), '-c', '1', '-', '-b', '16', os.path.join(carpeta, nombre + '.wav')], input=(0.9 * x / np.abs(x).max()).astype('<f4').tobytes(), check=True)


def mide():
    """Las tomas a vueltas fijas del 190E llevan las rpm en el nombre: se miden y se comparan."""
    for toma, rpm in [('162505__chippy569__19_500_distant', 1290), ('162508__chippy569__19_2500_distant', 2556), ('162511__chippy569__20_6500_distant', 6210), ('162514__chippy569__21_500_distant', 1036),
                      ('162517__chippy569__21_2500_distant', 2430)]:
        x = motores.lee(os.path.join(motores.SONIDOS, motores.MB + toma + '.wav'))
        x = paso_bajo(x, 1200)
        # autocorrelación de 1 s: el periodo del ciclo (dos vueltas) es uno de los picos altos entre 800 y 7500 rpm (a pocas
        # vueltas las dos mitades del ciclo se parecen tanto que el más alto puede ser el de una sola vuelta: vale el doble)
        n = 1 << 17; X = np.fft.rfft(x[:SR] - x[:SR].mean(), n); c = np.fft.irfft(np.abs(X) ** 2, n)
        k = np.arange(int(SR * 120 / 7500), int(SR * 120 / 800)); s = c[k] + 0.5 * c[2 * k]
        alto = k[s > 0.93 * s.max()]; alto = np.concatenate([alto, 2 * alto])
        cerca = alto[np.argmin(np.abs(alto - SR * 120 / rpm))]
        print(f'  {toma}: {SR * 120 / cerca:.0f} rpm por autocorrelación, {rpm} en motores.py')


def main():
    a = argparse.ArgumentParser(); a.add_argument('--solo'); a.add_argument('--mide', action='store_true'); a.add_argument('--wav'); a.add_argument('--sonidos', default=os.path.join(RAIZ, 'sounds'))
    a = a.parse_args()
    motores.SONIDOS = efectos.SONIDOS = os.path.abspath(a.sonidos) + '/'
    if a.mide:
        return mide()
    os.makedirs(SAL, exist_ok=True)
    cuales = a.solo.split(',') if a.solo else COCHES + ['efectos']
    ruta = os.path.join(SAL, 'sonidos.json')
    J = json.load(open(ruta)) if a.solo and os.path.exists(ruta) else {'motores': {}, 'efectos': {}}
    for c in cuales:
        t0 = time.time()
        if c == 'efectos':
            J['efectos'] = {}
            for n, x in efectos.efectos(np.random.default_rng(5)).items():
                g, peso = escribe(n, x)
                J['efectos'][n] = {'g': g}
                if n.startswith('derrape'):                  # de aquí a aquí se repite (s): el fichero sigue 0,12 s más
                    L = len(x) / SR - 0.12
                    J['efectos'][n]['bucle'] = [0.06, round(0.06 + L, 5)]
                print(f'  {n:18s} {len(x) / SR:5.2f} s  {peso / 1024:6.1f} KB')
                if a.wav:
                    wav(a.wav, n, x)
        else:
            J['motores'][c] = {}
            for t in getattr(motores, c)(np.random.default_rng(7)):
                g, peso = escribe(f'{c}_{t.nombre}', t.x)
                J['motores'][c][t.nombre] = {'sr': SR_SAL, 'g': g, 'ciclos': ciclos(t)}
                print(f'  {c}_{t.nombre:10s} {len(t.x) / SR:5.2f} s  {t.rpm.min():.0f}–{t.rpm.max():.0f} rpm  {len(t.rpm)} ciclos  {peso / 1024:6.1f} KB')
                if a.wav:
                    wav(a.wav, f'{c}_{t.nombre}', t.x)
        print(f'{c}: {time.time() - t0:.0f} s')
    # siempre en el mismo orden, para que el fichero no cambie si no cambia nada
    J['motores'] = {c: J['motores'][c] for c in COCHES if c in J['motores']}
    with open(ruta, 'w') as f:
        json.dump(J, f, separators=(',', ':'))
    total = sum(os.path.getsize(os.path.join(SAL, n)) for n in os.listdir(SAL))
    print(f'assets/audio: {len(os.listdir(SAL))} ficheros, {total / 1048576:.2f} MB')


if __name__ == '__main__':
    main()
