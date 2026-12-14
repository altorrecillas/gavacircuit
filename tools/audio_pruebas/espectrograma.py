#!/usr/bin/env python3
# Espectrograma de un WAV de las pruebas de sonido, para «ver» lo que no se puede escuchar aquí.
#   PYTHONPATH=../GavaNite/tools/pylibs python3 tools/audio_pruebas/espectrograma.py entrada.wav salida.png [fmax=8000] [desde] [hasta]
# Eje vertical logarítmico (40 Hz … fmax), 70 dB de margen; marcas en 100, 300, 1000 y 3000 Hz.
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw


def lee(ruta):
    with wave.open(ruta, 'rb') as w:
        sr, c, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype='<i2').astype(np.float64) / 32768
    return x.reshape(-1, c).mean(axis=1), sr


def main():
    ent, sal = sys.argv[1], sys.argv[2]
    fmax = float(sys.argv[3]) if len(sys.argv) > 3 else 8000
    x, sr = lee(ent)
    if len(sys.argv) > 5:
        x = x[int(float(sys.argv[4]) * sr):int(float(sys.argv[5]) * sr)]
    N, salto = 4096, 256
    v = np.hanning(N)
    cols = max(1, (len(x) - N) // salto)
    S = np.empty((N // 2 + 1, cols))
    for i in range(cols):
        S[:, i] = np.abs(np.fft.rfft(x[i * salto:i * salto + N] * v)) / (N / 4)
    db = 20 * np.log10(S + 1e-9)
    alto, fmin = 420, 40
    f = fmin * (fmax / fmin) ** (np.arange(alto) / (alto - 1))
    idx = np.clip(np.round(f / (sr / N)).astype(int), 1, N // 2)
    img = db[idx[::-1], :]
    k = np.clip((img + 75) / 70, 0, 1)
    rgb = np.stack([np.clip(k * 3 - 1, 0, 1), np.clip(k * 3 - 2, 0, 1) + np.clip(0.5 - np.abs(k - 0.35) * 3, 0, 0.5), np.clip(k * 3, 0, 1) * (1 - np.clip(k * 3 - 2, 0, 1) * 0.6)], axis=-1)
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8))
    ancho = min(1900, max(900, cols))
    im = im.resize((ancho, alto), Image.BILINEAR)
    d = ImageDraw.Draw(im)
    for hz in (100, 300, 1000, 3000):
        if hz < fmax:
            y = alto - 1 - int(np.log(hz / fmin) / np.log(fmax / fmin) * (alto - 1))
            d.line([(0, y), (14, y)], fill=(255, 255, 255))
            d.text((18, y - 6), f'{hz}', fill=(255, 255, 255))
    dur = len(x) / sr
    for s in range(0, int(dur) + 1):
        xx = int(s / dur * ancho)
        d.line([(xx, alto - 6), (xx, alto - 1)], fill=(255, 255, 255))
        if s % 2 == 0:
            d.text((xx + 2, alto - 18), str(s), fill=(255, 255, 255))
    im.save(sal)
    print(sal, im.size)


main()
