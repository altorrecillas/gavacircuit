#!/usr/bin/env python3
# Pruebas de sonido de Gava Circuit en WebKit (el motor de Safari), con WebKitGTK y sin abrir ninguna ventana:
# carga tools/audio_pruebas/pagina.html y corre las pruebas que se le pidan (por defecto compat y enVivo).
#   python3 tools/audio_pruebas/webkit.py [--puerto=8143] [prueba ...]
# Necesita el servidor ya en marcha (node tools/dev_server.mjs 8143) y los enlaces de WebKitGTK 6 para Python.
# Las pruebas que simulan fotogramas (barrido, nodos, musica...) también corren aquí: WebKit sí tiene
# OfflineAudioContext.suspend. Devuelve 1 si algo falla.
import json
import sys

import gi

gi.require_version('Gtk', '4.0')
gi.require_version('WebKit', '6.0')
from gi.repository import GLib, Gtk, WebKit  # noqa: E402

puerto = 8143
pruebas = []
for a in sys.argv[1:]:
    if a.startswith('--puerto='):
        puerto = int(a.split('=')[1])
    else:
        pruebas.append(a)
if not pruebas:
    pruebas = ['compat', 'enVivo']

Gtk.init()
lazo = GLib.MainLoop()
vista = WebKit.WebView()
aj = vista.get_settings()
aj.set_enable_webaudio(True)
aj.set_media_playback_requires_user_gesture(False)
aj.set_enable_write_console_messages_to_stdout(True)
vista.set_is_muted(True)                 # la prueba en vivo usa un AudioContext de verdad: que no suene por los altavoces
estado = {'i': 0, 'mal': 0, 'intentos': 0}


def corre(cuerpo, hecho):
    def fin(v, res):
        try:
            hecho(v.call_async_javascript_function_finish(res).to_string(), None)
        except GLib.Error as e:
            hecho(None, e.message)
    vista.call_async_javascript_function(cuerpo, -1, None, None, None, None, fin)


def siguiente():
    if estado['i'] >= len(pruebas):
        lazo.quit()
        return
    nombre = pruebas[estado['i']]
    estado['i'] += 1
    partes = nombre.split(':')            # prueba:arg1:arg2 (los argumentos numéricos, como números)
    args = [json.dumps(float(x) if x.replace('.', '', 1).isdigit() else x) for x in partes[1:]]

    def hecho(texto, error):
        print(f'== {nombre}')
        if error:
            print('   ERROR:', error)
            estado['mal'] += 1
        else:
            print(json.dumps(json.loads(texto), indent=1, ensure_ascii=False))
        siguiente()
    corre(f'return JSON.stringify(await window.P.{partes[0]}({", ".join(args)}));', hecho)


def espera_lista():
    def hecho(texto, error):
        if texto == 'true':
            siguiente()
            return
        estado['intentos'] += 1
        if estado['intentos'] > 60:
            print('La página no llega a estar lista:', error or texto)
            estado['mal'] += 1
            lazo.quit()
            return
        GLib.timeout_add(250, lambda: (espera_lista(), False)[1])
    corre('return String(window.listo === true);', hecho)


def cargada(v, ev):
    if ev == WebKit.LoadEvent.FINISHED:
        espera_lista()


def fallo(v, ev, uri, err):
    print('No se pudo cargar', uri, err.message)
    estado['mal'] += 1
    lazo.quit()
    return True


vista.connect('load-changed', cargada)
vista.connect('load-failed', fallo)
vista.load_uri(f'http://127.0.0.1:{puerto}/tools/audio_pruebas/pagina.html')
GLib.timeout_add_seconds(600, lazo.quit)
lazo.run()
sys.exit(1 if estado['mal'] else 0)
