#!/usr/bin/env python3
"""Crea un'anteprima autonoma dell'admin con dati di prova, senza accesso a GitHub."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def review(output):
    page = (ROOT / 'admin/index.html').read_text()
    for link, css in [('href="../style.css"', 'style.css'), ('href="editor.css" data-editor-style', 'admin/editor.css')]:
        page = page.replace('<link rel="stylesheet" ' + link + '>', '<style>' + (ROOT / css).read_text() + '</style>')
    page = page.replace('<script defer src="../math-config.js"></script>', '<script>' + (ROOT / 'math-config.js').read_text() + '</script>')
    import re
    scripts = []
    for name in ['admin/tex-definitions.mjs', 'admin/tex.mjs', 'content.mjs', 'admin/editor.mjs']:
        text = (ROOT / name).read_text()
        text = re.sub(r'^import .*?;\n', '', text, flags=re.M).replace('export ', '')
        scripts.append(text)
    harness = (ROOT / 'tests/review.mjs').read_text()
    harness = re.sub(r'^import .*?;\n', '', harness, flags=re.M)
    start, end = harness.index('const tex = '), harness.index('\n', harness.index('const tex = '))
    harness = harness[:start] + 'const tex = ' + json.dumps((ROOT / 'examples/macro-e-ambienti.tex').read_text()) + ';' + harness[end:]
    harness = harness.replace("new URL('../' + path, location.href)", "new URL(path, location.href)")
    page = page.replace('href="../index.html"', 'href="index.html"')
    page = page.replace('<script type="module" src="../app.mjs"></script>', '<script type="module">\n' + '\n'.join(scripts) + '\n' + harness + '\n</script>')
    page = page.replace('<nav aria-label="Amministrazione">', '<nav aria-label="Amministrazione"><span>Anteprima locale · dati di prova</span>')
    page = page.replace('<title>Raccolta — Lemma</title>', '<title>Anteprima locale — Lemma</title>')
    Path(output).write_text(page)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'anteprima.html')
    review(parser.parse_args().output)
