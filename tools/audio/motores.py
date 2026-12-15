# Los motores de tools/audio/construye.py: de las grabaciones de sounds/ a una «tirada en banco» por coche, en carga y
# en retención, con la fase del ciclo conocida en cada muestra.
#
# Cómo se hace una tirada:
#   1. Cada trozo aprovechable de grabación se convierte en una Toma: audio + fase del ciclo, siguiendo las vueltas sobre
#      los armónicos (senal.sigue) y clavando la fase al armónico de las explosiones (senal.amarra).
#   2. Si el motor grabado no tiene los cilindros del coche, se cuenta por explosiones: una explosión es una explosión.
#      A igual frecuencia de explosión, un seis cilindros a 5800 rpm y un cinco a 7000 hacen los mismos pulsos; lo que
#      distingue al cinco es que se repiten de cinco en cinco, con colectores de distinto largo: eso lo pone `patron`.
#   3. Varias tomas (y varios micrófonos) se recorren juntas, en fase, a lo largo de una subida de vueltas que no existió
#      (senal.recorre), más lenta donde más se juega (arriba). De ahí sale una tira de 8–10 s sin repeticiones.
#   4. Se ecualiza, se satura un poco y se iguala el nivel (el nivel según las vueltas y el gas lo pone el juego).
import os

import numpy as np

from senal import SR, Toma, alinea, amarra, ecualiza, equilibra, fase, lee, lee_en, limpia_graves, limpia_medios, muescas, nivela, paso_alto, paso_bajo, quita_chasquidos, recorre, satura, sigue

MB = '9658__chippy569__the-dyno-sessions-190e/'
HR = '8904__ears68__engines-hot-rods/'
SUPRA = '496171__editboy23__import-car-revs-on-chassis-dyno-with-turbo.wav'
FERRARI = '241083__pritzproductions__ferrari-360-spider-engine-sound.wav'
MUSTANG = '205511__vacekh__mustang-9.wav'
F1 = HR + '181187__ears68__f-1racecar-idleandracestartdemo.wav'
HOLDEN = HR + '177184__ears68__dr015dynorunuplatemodelgmholdenv8supercharged951hp.mp3'
PULLS = HR + '213665__ears68__dynomometerpulls-1700hp-dr0000_0073-cutnamplified.mp3'

# armónicos del ciclo que se siguen en cada motor (múltiplo, peso): los que de verdad asoman en su espectro
CUATRO = ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16], [.4, .6, .9, 2, 1, .8, .7, 1.5, .6, .7, 1, .8])
PLANO = ([2, 4, 6, 8, 10, 12, 16, 20, 24, 28], [.5, 2, .6, 1.8, .5, 1.5, 1, .8, .6, .5])
SEIS = ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 18, 24], [.3, .4, .5, .6, .6, 2, .5, .5, 1, .6, 1.5, 1, .8])
OCHO = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20], [1, 1.2, .8, 1.2, .8, 1, 1.6, 1, .8, 1, .8, .6, .6, 1, .5, .5])

SONIDOS = None                                               # carpeta de las grabaciones (la pone construye.py)


def toma(ficheros, a, b, guia, armonicos, amarre, nombre, corte=35, zumbido=None, **k):
    """Una toma a partir de uno o varios micrófonos sincronizados: ficheros = [(ruta, ganancia, corte de agudos|None)].
    La guía va en segundos del fichero y rpm. amarre = armónico del ciclo al que se clava la fase."""
    X = []
    for f, g, lp in ficheros:
        x = paso_alto(lee(os.path.join(SONIDOS, f), a, b), corte)
        if zumbido:
            x = muescas(x, zumbido)
        if lp:
            x = paso_bajo(x, lp)
        X.append(x * g)
    n = min(len(x) for x in X)
    X = [x[:n] for x in X]
    # cada micrófono está a una distancia: se busca el retardo (± 12 ms) y el signo con los que los graves suman
    ref = X[0]
    for i in range(1, len(X)):
        u, v = paso_bajo(ref, 300), paso_bajo(X[i], 300)
        m = int(0.012 * SR)
        c = [float(np.dot(u[m:-m], v[m + d:len(v) - m + d])) for d in range(-m, m + 1, 8)]
        j = int(np.argmax(np.abs(c))); d = -m + 8 * j
        X[i] = np.roll(X[i], -d) * (1 if c[j] > 0 else -1)
    x = quita_chasquidos(np.sum(X, 0))
    t, f = sigue(x, [(p[0] - a, p[1]) for p in guia], *armonicos, **k)
    return limpia_medios(limpia_graves(Toma(x, amarra(x, fase(x, t, f), amarre), nombre)), ciclos=5, deja=0.4)


def curva_rpm(puntos, dur):
    """rpm de cada muestra para una tirada de `dur` s que pasa por puntos (fracción del tiempo, rpm), suave."""
    n = int(dur * SR); u = np.linspace(0, 1, n)
    r = np.exp(np.interp(u, [p[0] for p in puntos], np.log([p[1] for p in puntos])))
    w = int(0.15 * SR); w += 1 - w % 2
    r = np.convolve(np.pad(r, w // 2, mode='edge'), np.hanning(w) / np.hanning(w).sum(), 'valid')
    return r, np.concatenate([[0], np.cumsum(r / 120 / SR)[:-1]])


def casa(tomas):
    """Pone en fase unas tomas del mismo motor con la primera (allí donde coinciden en vueltas)."""
    out = [tomas[0]]
    for t in tomas[1:]:
        mejor = min(out, key=lambda q: abs(np.log(np.median(q.rpm) / np.median(t.rpm))) if q.rpm.min() * .95 < t.rpm.max() and t.rpm.min() < q.rpm.max() * 1.05 else 9)
        out.append(Toma(t.x, t.ph + alinea(mejor, t), t.nombre))
    return out


def cuenta(t, pulsos, cil):
    """La misma toma contada con el ciclo de un motor de `cil` cilindros (la grabada tenía `pulsos` por ciclo)."""
    return t.nuevos_ciclos(pulsos / cil)


def pulsos(x, ph, cil, deja=0.55):
    """Acerca unas explosiones a otras (media de cinco seguidas): quita el dibujo del motor grabado, que se repetía cada
    cuatro o cada seis, antes de darle el del coche."""
    return limpia_medios(Toma(x, ph * cil), 120, 5000, 5, deja).x


def acelera(t, k):
    """La toma leída k veces más deprisa: sus mismas explosiones, a más vueltas (y sus resonancias, k veces más arriba)."""
    p = np.arange(2, len(t.x) - 3, k)
    return Toma(lee_en(paso_bajo(t.x, 0.45 * SR / k, 4), p), np.interp(p, np.arange(len(t.ph)), t.ph), t.nombre + ' deprisa')


def patron(x, ph, cil, cada):
    """Da a cada cilindro su voz: cada = [(fuerza, retardo del colector en ms, agudos que pasan en Hz)] en orden de
    encendido. Los pulsos de entrada van a k / cil del ciclo. Cambia de un cilindro a otro donde menos suena."""
    # dónde cae la energía dentro del intervalo entre explosiones
    u = (ph * cil) % 1.0
    e, _ = np.histogram(u, 48, (0, 1), weights=paso_alto(x, 120) ** 2); e = np.convolve(np.r_[e, e, e], np.hanning(13), 'same')[48:96]
    corte = (np.argmin(e) + 0.5) / 48
    c = (ph * cil - corte) % cil                             # 0..cil: en qué cilindro estamos
    y, n = np.zeros(len(x)), np.arange(len(x))
    for k, (g, ms, lp) in enumerate(cada):
        d = np.abs((c - (k + 0.5) + cil / 2) % cil - cil / 2)                        # distancia al centro de su ventana
        w = np.clip((0.5 + 0.16 - d) / 0.32, 0, 1); w = w * w * (3 - 2 * w)
        z = paso_bajo(x, lp, 1) if lp else x
        # (la ventana viaja con el retardo: lo que se retrasa es el pulso entero)
        r = ms * 0.001 * SR
        y += lee_en(z * w * g, np.clip(n - r, 1, len(x) - 4))
    return y


def acaba(x, ph, nombre, bajo, alto, r0, r1, empuje=0.4, asim=0.2, fuerza=0.8, suelto=0.65):
    """La tira terminada: lo que no casa con las vueltas, a `suelto` veces su nivel; reparto por octavas, saturación y
    nivel parejo (valor eficaz 1 a todas las vueltas)."""
    t = limpia_medios(Toma(x, ph, nombre), 200, 7000, 5, suelto)
    t = nivela(equilibra(t, bajo, alto, r0, r1, fuerza))
    return nivela(t.con(paso_alto(satura(t.x, empuje, asim), 28)), 0.2)


# ---- Urbano Uno: cuatro cilindros turbo -------------------------------------------------------------------------------
# Mercedes 190E 2.3-16 en banco de potencia, con tres micrófonos: uno de escape (D6, del que se usan solo los graves),
# uno a distancia (el cuerpo) y uno en el vano motor (4062: admisión y mecánica).
def urbano(rnd):
    d6, di, vm = (lambda f: MB + f + '_d6.wav'), (lambda f: MB + f + '_distant.wav'), (lambda f: MB + f + '_4062.wav')
    exterior = lambda a, b: [(di(a), 1.0, None), (d6(b), 0.5, 260)]
    fijo = lambda r: [(0, r), (20, r)]
    sube = [(0, 1650), (.3, 2200), (.5, 2680), (.8, 3450), (1, 3950), (1.2, 4500), (1.4, 5050), (1.6, 5620), (1.8, 6150), (2, 6660), (2.2, 7050), (2.37, 7150)]
    A = casa([toma(exterior('162500__chippy569__17_shortsweep', '162501__chippy569__17_shortsweep'), 0, 2.36, sube, CUATRO, 4, 'barrido', N=3072),
              toma(exterior('162505__chippy569__19_500', '162506__chippy569__19_500'), 0, 1.84, fijo(1290), CUATRO, 4, '1300', N=6000, ancho=.05),
              toma(exterior('162508__chippy569__19_2500', '162509__chippy569__19_2500'), 0, 4.7, fijo(2556), CUATRO, 4, '2500', N=6000, ancho=.05),
              toma(exterior('162511__chippy569__20_6500', '162512__chippy569__20_6500'), 0, 1.6, fijo(6210), CUATRO, 4, '6500', N=6000, ancho=.05)])
    sube2 = [(.8, 1484), (1, 1762), (1.2, 2135), (1.4, 2534), (1.6, 3169), (1.8, 3480), (2, 3750), (2.2, 3990), (2.4, 4208), (2.6, 4576), (2.8, 4976), (3, 5368), (3.2, 5746), (3.4, 6124), (3.6, 6451), (3.8, 6767), (4, 7071), (4.26, 7150)]
    B = casa([toma([(MB + '162499__chippy569__acceleration-sweep-4062.wav', 1, None)], .8, 4.24, sube2, CUATRO, 4, 'vano', N=3072),
              toma([(vm('162507__chippy569__19_500'), 1, None)], 0, 1.84, fijo(1290), CUATRO, 4, 'vano 1300', N=6000, ancho=.05),
              toma([(vm('162510__chippy569__19_2500'), 1, None)], 0, 4.7, fijo(2556), CUATRO, 4, 'vano 2500', N=6000, ancho=.05),
              toma([(vm('162513__chippy569__20_6500'), 1, None)], 0, 1.6, fijo(6210), CUATRO, 4, 'vano 6500', N=6000, ancho=.05)])
    A, B = [nivela(t) for t in A], [nivela(t) for t in B]
    r, ph = curva_rpm([(0, 1150), (.24, 2900), (1, 7250)], 11.0)
    x = recorre(A, ph, r, rnd, (8, 20)) + 0.55 * recorre(B, ph + alinea(A[0], B[0]), r, rnd, (8, 20))
    carga = acaba(x, ph, 'carga', [-9, -4, -5, -8, -10, -11, -14, -21, -32], [-26, -12, -5, -6, -7, -8, -10, -16, -27], 1800, 7000, 0.45, 0.25)
    # retención: la misma tirada al soltar gas; ralentí aparte
    baja = [(0, 7060), (.2, 6900), (.6, 6490), (1, 6080), (1.5, 5560), (2, 5130), (2.5, 4690), (3, 4260), (3.5, 3900), (4, 3520), (4.5, 3170), (5, 2830), (5.5, 2500), (6, 2200), (6.5, 1930), (7, 1640), (7.5, 1360)]
    baja2 = [(0, 6811), (.3, 6420), (.6, 5946), (1, 5254), (1.4, 4606), (1.8, 4000), (2.2, 3455), (2.6, 2910), (3, 2400), (3.4, 1960), (3.8, 1586), (4.15, 1340), (5, 1320), (7, 1346), (8.6, 1300)]
    C = casa([toma(exterior('162503__chippy569__17_medsweep', '162504__chippy569__17_medsweep'), 0, 7.5, baja, CUATRO, 4, 'suelta'),
              toma(exterior('162514__chippy569__21_500', '162515__chippy569__21_500'), 0, 8.2, fijo(1036), CUATRO, 4, 'ralentí', N=6000, ancho=.06),
              toma(exterior('162517__chippy569__21_2500', '162518__chippy569__21_2500'), 0, 3.9, fijo(2430), CUATRO, 4, '2400 en vacío', N=6000, ancho=.05)])
    E = casa([toma([(MB + '162502__chippy569__18_medsweep_4062.wav', 1, None)], 0, 8.6, baja2, CUATRO, 4, 'vano suelta'),
              toma([(vm('162516__chippy569__21_500'), 1, None)], 0, 8.2, fijo(1036), CUATRO, 4, 'vano ralentí', N=6000, ancho=.06)])
    C, E = [nivela(t) for t in C], [nivela(t) for t in E]
    r, ph = curva_rpm([(0, 7250), (.54, 2300), (.68, 1040), (1, 940)], 10.0)
    x = recorre(C, ph, r, rnd, (8, 24)) + 0.5 * recorre(E, ph + alinea(C[0], E[0]), r, rnd, (8, 24))
    ret = acaba(x, ph, 'retencion', [-8, -4, -5, -9, -11, -12, -15, -22, -33], [-24, -9, -5, -7, -8, -9, -12, -18, -29], 1100, 6800, 0.3, 0.2)
    return carga, ret


# ---- Rambla GT: V8 de cigüeñal en cruz ---------------------------------------------------------------------------------
def rambla(rnd):
    ga = [(62.6, 2345), (63.1, 2560), (63.6, 3306), (64.1, 3567), (64.6, 4201), (65.1, 4568), (66.1, 4568), (66.6, 5150), (67.1, 5690), (67.6, 5851), (68.1, 6041), (68.6, 6138), (69.1, 6262), (69.6, 6414),
          (70.1, 6550), (70.6, 6760), (71.1, 6975), (71.6, 7230), (72.1, 7495), (72.5, 7640)]
    gb = [(94.6, 3373), (95.1, 3228), (95.6, 3668), (96.1, 3910), (96.6, 3957), (97.1, 4478), (97.6, 5150), (98.1, 5645), (98.6, 5828), (99.1, 6017), (99.6, 6138), (100.1, 6290), (100.6, 6414), (101.1, 6560),
          (101.6, 6783), (102.1, 6975), (102.6, 7230), (103.1, 7495), (103.45, 7630)]
    A = casa([toma([(HOLDEN, 1, None)], 66.0, 72.4, ga, OCHO, 8, 'tirada 1', corte=40), toma([(HOLDEN, 1, None)], 97.0, 103.4, gb, OCHO, 8, 'tirada 2', corte=40),
              toma([(HOLDEN, 1, None)], 62.6, 65.9, ga, OCHO, 8, 'marchas 1', corte=40), toma([(HOLDEN, 1, None)], 94.8, 97.2, gb, OCHO, 8, 'marchas 2', corte=40)])
    A = [nivela(t) for t in A]
    # por abajo, el borboteo limpio de un Mustang GT500 (no trae agudos: estos siguen siendo del Holden)
    gm = [(3.1, 1901), (3.6, 2239), (4.1, 2627), (4.6, 2985), (5.1, 3338), (5.6, 3616)]
    gn = [(7.7, 2380), (8.1, 2534), (8.6, 2712), (9.1, 2891), (9.6, 3045), (10.1, 3169), (10.6, 3338), (11.1, 3488), (11.6, 3630), (12, 3740)]
    go = [(14.1, 2455), (14.6, 2534), (15.1, 2627), (15.6, 2745), (16.1, 2845), (16.6, 2926), (17.1, 2997), (18.1, 3107), (19.1, 3169), (20, 3272), (21, 3352), (22, 3406)]
    B = casa([toma([(MUSTANG, 1, None)], 14.2, 21.9, go, OCHO, 8, 'mustang 1', corte=35), toma([(MUSTANG, 1, None)], 7.8, 12.0, gn, OCHO, 8, 'mustang 2', corte=35),
              toma([(MUSTANG, 1, None)], 3.15, 5.55, gm, OCHO, 8, 'mustang 3', corte=35)])
    B = [nivela(t) for t in B]
    r, ph = curva_rpm([(0, 1500), (.24, 3400), (1, 7500)], 11.5)
    x = recorre(A, ph, r, rnd, (6, 18)); y = recorre(B, ph + alinea(A[2], B[1]), r, rnd, (6, 18))
    w = np.clip((4600 - r) / 1400, 0, 1); w = w * w * (3 - 2 * w); g = paso_bajo(x, 450, 2)
    x = x - g * (1 - np.sqrt(1 - w)) + paso_bajo(y, 450, 2) * np.sqrt(w)
    carga = acaba(x, ph, 'carga', [-6, -3, -5, -8, -10, -12, -15, -22, -33], [-20, -9, -6, -5, -5, -6, -9, -15, -26], 1800, 7200, 0.55, 0.3, 0.9, 0.42)
    gc = [(13.5, 7000), (13.9, 6490), (14.4, 5921), (14.9, 5380), (15.4, 4869), (15.9, 4442), (16.4, 4036), (16.9, 3623), (17.4, 3279), (17.9, 2968), (18.4, 2707), (18.8, 2540)]
    gd = [(73.2, 5200), (73.6, 4812), (74.1, 4355), (74.6, 3988), (75.1, 3552), (75.6, 3126), (76.1, 2762), (76.6, 2430), (77.1, 2097), (77.6, 1795), (78.1, 1540)]
    C = casa([toma([(PULLS, 1, None)], 13.6, 18.8, gc, OCHO, 6, 'suelta 1', corte=45), toma([(HOLDEN, 1, None)], 73.2, 78.0, gd, OCHO, 6, 'suelta 2', corte=45)])
    # ralentí: el del Ferrari (limpio y regular), contado a ocho y con las dos bancadas en cruz (I D I D D I D I), cada
    # una con su tubo: de ahí sale el borboteo
    ral = ferrari_ralenti(8)
    ral = Toma(patron(ral.x, ral.ph, 8, [(1, 0, 5000), (.5, 2.1, 2600), (.82, .4, 4500), (.62, 2.6, 2200), (.9, 2.3, 3600), (.74, .2, 4500), (.55, 2.8, 2400), (.95, .5, 5000)]), ral.ph, 'ralentí')
    C = [nivela(t) for t in C] + [nivela(ral)]
    r, ph = curva_rpm([(0, 7500), (.54, 2500), (.69, 930), (1, 840)], 10.0)
    x = recorre(C, ph, r, rnd, (6, 18))
    ret = acaba(x, ph, 'retencion', [-5, -3, -6, -10, -13, -16, -20, -28, -40], [-14, -6, -4, -7, -9, -11, -15, -22, -34], 1000, 7000, 0.35, 0.25, suelto=0.5)
    return carga, ret


# ---- Garraf RS: cinco cilindros turbo ----------------------------------------------------------------------------------
# Toyota Supra (seis en línea turbo) a tope en el banco, contado de cinco en cinco y con colectores desiguales
def garraf(rnd):
    g1 = [(11.2, 3180), (12.1, 3228), (14.1, 3373), (16.1, 3497), (18.1, 3596), (19.1, 3727), (20.1, 4037), (21, 4443), (21.5, 4755), (22, 5049), (22.5, 5468), (23, 6164), (23.5, 6730), (24, 7231), (24.5, 7708), (25, 7920), (25.3, 7930)]
    g2 = [(1.6, 1968), (2.1, 2072), (2.6, 2441), (3.1, 2708), (3.6, 3483), (4.1, 4185)]
    g3 = [(5.1, 2741), (5.6, 3077), (6.1, 3469), (6.6, 3973), (7.1, 4390)]
    A = casa([toma([(SUPRA, 1, None)], 11.3, 25.2, g1, SEIS, 6, 'tirada', corte=45), toma([(SUPRA, 1, None)], 2.2, 4.0, g2, SEIS, 6, 'marcha 1', corte=45), toma([(SUPRA, 1, None)], 5.2, 7.0, g3, SEIS, 6, 'marcha 2', corte=45)])
    A = [nivela(cuenta(t, 6, 5)) for t in A]
    r, ph = curva_rpm([(0, 1350), (.24, 3100), (1, 7250)], 11.5)
    x = pulsos(recorre(A, ph, r, rnd, (6, 18)), ph, 5)
    x = patron(x, ph, 5, [(1, 0, None), (.76, .5, 9000), (.97, .15, None), (.7, .75, 7000), (.88, .3, 12000)])
    carga = acaba(x, ph, 'carga', [-9, -4, -4, -8, -10, -11, -14, -21, -32], [-26, -13, -5, -5, -6, -8, -10, -16, -27], 1800, 7000, 0.5, 0.3)
    # retención: el 190E al soltar gas (escape y vano motor), contado a cinco
    baja = [(0, 7060), (.2, 6900), (.6, 6490), (1, 6080), (1.5, 5560), (2, 5130), (2.5, 4690), (3, 4260), (3.5, 3900), (4, 3520), (4.5, 3170), (5, 2830), (5.5, 2500), (6, 2200), (6.5, 1930), (7, 1640), (7.5, 1360)]
    C = casa([toma([(MB + '162503__chippy569__17_medsweep_distant.wav', 1, None), (MB + '162504__chippy569__17_medsweep_d6.wav', .6, 260)], 0, 7.5, baja, CUATRO, 4, 'suelta'),
              toma([(MB + '162514__chippy569__21_500_distant.wav', 1, None), (MB + '162515__chippy569__21_500_d6.wav', .6, 260)], 0, 8.2, [(0, 1036), (20, 1036)], CUATRO, 4, 'ralentí', N=6000, ancho=.06)])
    C = [nivela(cuenta(t, 4, 5)) for t in C]
    r, ph = curva_rpm([(0, 7250), (.54, 2300), (.68, 1030), (1, 940)], 10.0)
    x = pulsos(recorre(C, ph, r, rnd, (8, 24)), ph, 5)
    x = patron(x, ph, 5, [(1, 0, None), (.7, .6, 7000), (.95, .15, None), (.62, .9, 5500), (.85, .35, 9000)])
    ret = acaba(x, ph, 'retencion', [-8, -4, -4, -9, -11, -13, -16, -23, -34], [-24, -11, -5, -6, -8, -10, -13, -19, -30], 1050, 6800, 0.35, 0.25)
    return carga, ret


# ---- Marina Hyper: V10 ---------------------------------------------------------------------------------------------------
# Ferrari 360 (V8 de cigüeñal plano). Cada bancada del V10 son cinco explosiones regulares por ciclo; las dos, a medio
# paso, hacen las diez. Arriba se suma el grito del F1 V8, pulso a pulso con las diez.
def ferrari_ralenti(cil):
    t = toma([(FERRARI, 1, None)], 18.6, 22.3, [(18.6, 2139), (22.3, 2139)], PLANO, 4, 'ralentí', corte=30, N=6000, ancho=.05)
    return cuenta(t, 4, cil)


def marina(rnd):
    g1 = [(10.6, 1684), (10.8, 1760), (11, 1976), (11.2, 2254), (11.4, 2471), (11.6, 2666), (11.8, 2819), (12, 2957), (12.4, 3190), (13, 3307), (13.8, 3255), (14, 3307), (14.2, 3582), (14.4, 3864), (14.6, 4202), (14.8, 4479), (15, 4643), (15.4, 4813), (15.75, 4900)]
    g2 = [(6.85, 3400), (7.0, 4038), (7.2, 5029), (7.4, 5383), (7.6, 5491), (7.8, 5513), (8.0, 5602), (8.2, 5738), (8.4, 7061), (8.6, 8725), (8.8, 7618), (9, 6442), (9.2, 5426), (9.4, 4643), (9.6, 3942), (9.8, 3268), (10, 2623), (10.2, 2132)]
    g3 = [(15.72, 4880), (15.8, 5300), (15.9, 6600), (16.0, 7900), (16.12, 8600), (16.2, 8400), (16.4, 7400), (16.6, 6200), (16.8, 5150), (17, 4200), (17.2, 3500)]
    k = dict(N=2048, ancho=.13)
    F = [toma([(FERRARI, 1, None)], 10.65, 15.72, g1, PLANO, 4, 'sube 1'), toma([(FERRARI, 1, None)], 6.9, 8.72, g2, PLANO, 4, 'sube 2', **k),
         toma([(FERRARI, 1, None)], 15.74, 16.24, g3, PLANO, 4, 'sube 3', **k)]
    # entre medias (4000–5000 rpm del V10) el Ferrari iba a medio gas y suena a soplido: mejor el final de la primera
    # subida, limpio y a fondo, leído un 35 % más deprisa
    F = [F[0], acelera(F[0].corta(3300, 9999), 1.35), F[1].corta(6300, 9999), F[2]]
    F = [nivela(cuenta(t, 4, 5), 0.08) for t in F]
    hz = lambda L: [(t, f * 30) for t, f in L]               # (la raya más fuerte del F1 son sus explosiones; aquí, cuatro por ciclo)
    G = ([4, 8, 12, 16, 20, 24, 28], [2, 2, 1.6, 1.4, 1.2, 1, .8]); k = dict(corte=150, N=3072, fmax=4500)
    U = [toma([(F1, 1, None)], 6.95, 10.25, hz([(6.95, 575), (7.1, 585), (7.3, 585), (7.5, 560), (7.8, 515), (8.2, 495), (8.6, 478), (8.9, 455), (9.2, 462), (9.6, 475), (10, 495), (10.25, 540)]), G, 4, 'f1 1', **k),
         toma([(F1, 1, None)], 10.75, 11.85, hz([(10.75, 520), (10.9, 550), (11.2, 540), (11.6, 532), (11.85, 530)]), G, 4, 'f1 2', **k),
         toma([(F1, 1, None)], 12.0, 13.15, hz([(12, 420), (12.3, 440), (12.7, 480), (13.15, 520)]), G, 4, 'f1 3', **k),
         toma([(F1, 1, None)], 13.35, 14.85, hz([(13.35, 438), (14, 465), (14.85, 500)]), G, 4, 'f1 4', **k)]
    U = [nivela(cuenta(t, 4, 10)) for t in U]
    r, ph = curva_rpm([(0, 1500), (.24, 3800), (1, 8500)], 12.0)
    b1 = pulsos(recorre(F, ph, r, rnd, (4, 12)), ph, 5, 0.4); b2 = pulsos(recorre(F, ph + 0.1, r, rnd, (4, 12)), ph, 5, 0.4)
    grito = recorre(U, ph, r, rnd, (8, 30)); w = np.clip((r - 4900) / 1800, 0, 1)
    x = b1 + 0.5 * b2 + 0.4 * w * w * (3 - 2 * w) * grito
    carga = acaba(x, ph, 'carga', [-14, -7, -5, -6, -7, -9, -12, -19, -30], [-34, -24, -9, -6, -5, -5, -8, -14, -25], 1800, 8000, 0.45, 0.2, suelto=0.35)
    g4 = [(16.25, 8200), (16.4, 7400), (16.6, 6200), (16.8, 5150), (17, 4200), (17.2, 3500), (17.3, 3250)]
    k = dict(N=2048, ancho=.13)
    C = [toma([(FERRARI, 1, None)], 8.66, 10.2, g2[10:], PLANO, 4, 'suelta 1', **k), toma([(FERRARI, 1, None)], 16.25, 17.1, g4, PLANO, 4, 'suelta 2', **k)]
    C = [nivela(cuenta(t, 4, 5), 0.08) for t in C]
    r, ph = curva_rpm([(0, 8500), (.54, 2300), (.69, 1040), (1, 940)], 10.0)
    b1 = pulsos(recorre(C, ph, r, rnd, (4, 12)), ph, 5); b2 = pulsos(recorre(C, ph + 0.1, r, rnd, (4, 12)), ph, 5); ral = recorre([nivela(ferrari_ralenti(10))], ph, r, rnd, (6, 18))
    w = np.clip((r - 1150) / 900, 0, 1); w = w * w * (3 - 2 * w)
    x = (b1 + 0.5 * b2) * np.sqrt(w) + ral * np.sqrt(1 - w)
    ret = acaba(x, ph, 'retencion', [-10, -4, -5, -8, -10, -12, -16, -24, -36], [-28, -18, -7, -6, -7, -8, -11, -17, -28], 1050, 8000, 0.3, 0.2, suelto=0.45)
    return carga, ret
