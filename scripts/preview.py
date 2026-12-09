#!/usr/bin/env python3
"""Anteprima statica facoltativa. Il sito online funziona senza questo programma."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser
from build import build

root = Path(__file__).resolve().parents[1]
build(root, root / 'dist')
handler = partial(SimpleHTTPRequestHandler, directory=str(root / 'dist'))
with ThreadingHTTPServer(('127.0.0.1', 8000), handler) as server:
    print('Anteprima statica: http://127.0.0.1:8000/ — Ctrl+C per terminare', flush=True)
    webbrowser.open('http://127.0.0.1:8000/')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
