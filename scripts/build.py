#!/usr/bin/env python3
"""Generatore statico per GitHub Pages. Nessun server applicativo."""
import argparse
import hashlib
import html
import json
import os
from pathlib import Path
import re
import tempfile
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ID = re.compile(r"[a-z0-9]+(?:-{1,2}[a-z0-9]+)*\Z")
MATH = re.compile(r'\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)[^\n$]+\$')
HEADING = re.compile(r'^(#{2,3})[ \t]+(.+?)(?:[ \t]+\{#([a-z0-9-]+)\})?[ \t]*$', re.M)


class Conflict(ValueError):
    pass


def slug(text):
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def atomic_write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as out:
        temporary = out.name
        out.write(text)
    os.replace(temporary, path)


def revision(raw):
    return hashlib.sha256(raw).hexdigest()


def documents(root=ROOT):
    result = []
    for path in sorted((root / 'contenuti').glob('*.json')):
        raw = path.read_bytes()
        doc = json.loads(raw)
        if (not isinstance(doc, dict)
                or not all(isinstance(doc.get(key), str) for key in ('id', 'title', 'note', 'kind', 'parent', 'body'))
                or not ID.fullmatch(doc['id']) or doc['id'] != path.stem
                or doc['kind'] not in ('article', 'exercises', 'home')
                or ((doc['kind'] == 'home') != (doc['id'] == 'home'))
                or (doc['kind'] in ('article', 'home') and doc['parent'])
                or (doc['kind'] == 'exercises' and (not ID.fullmatch(doc['parent']) or doc['id'] != doc['parent'] + '--esercizi'))):
            raise ValueError('Sorgente non valido: ' + path.name)
        doc['revision'] = revision(raw)
        result.append(doc)
    for doc in result:
        if doc['kind'] == 'exercises' and not any(d['id'] == doc['parent'] and d['kind'] == 'article' for d in result):
            raise ValueError('Articolo di appartenenza mancante: ' + doc['id'])
    return result


def document_url(doc):
    if doc['kind'] == 'home':
        return '/index.html'
    if doc['kind'] == 'exercises':
        return '/articoli/{}/esercizi.html'.format(doc['parent'])
    return '/articoli/{}/index.html'.format(doc['id'])


def render_markdown(source):
    """Paragrafi, titoli, liste, link ed enfasi; LaTeX preservato integralmente."""
    formulas = []

    def protect(match):
        formulas.append(html.escape(match.group()))
        return '\x00M{}\x00'.format(len(formulas) - 1)

    source = source.replace('\x00', '')
    source = MATH.sub(protect, source)

    def inline(text):
        text = html.escape(text)

        def link(match):
            label, url = match.groups()
            decoded = html.unescape(url)
            parsed = urlsplit(decoded)
            if (parsed.scheme and parsed.scheme not in ('http', 'https')) or decoded.startswith('//') or '\\' in decoded or any(ord(c) < 32 for c in decoded):
                return label
            return '<a href="{}">{}</a>'.format(url, label)

        text = re.sub(r'\[([^\]\n]+)\]\(([^\s)]+)\)', link, text)
        text = re.sub(r'\*\*([^*\n]+)\*\*', r'<strong>\1</strong>', text)
        return re.sub(r'(?<!\*)\*([^*\n]+)\*(?!\*)', r'<em>\1</em>', text)

    output, paragraph, items = [], [], []
    list_type = None
    used_ids = set()

    def flush_paragraph():
        if paragraph:
            output.append('<p>' + inline(' '.join(paragraph)) + '</p>')
            paragraph.clear()

    def flush_list():
        if items:
            output.append('<{0}>\n{1}\n</{0}>'.format(list_type, '\n'.join('<li>' + inline(item) + '</li>' for item in items)))
            items.clear()

    for line in source.splitlines():
        heading = re.match(r'^(#{2,3})\s+(.+?)(?:\s+\{#([a-z0-9-]+)\})?$', line)
        item = re.match(r'^\s*(?:([-*])|\d+\.)\s+(.+)', line)
        if not line.strip():
            flush_paragraph()
            flush_list()
        elif heading:
            flush_paragraph()
            flush_list()
            level, title, explicit = heading.groups()
            plain_title = re.sub('\x00M(\d+)\x00', lambda m: html.unescape(formulas[int(m[1])]), title)
            anchor = explicit or slug(plain_title) or 'sezione'
            base, count = anchor, 2
            while anchor in used_ids:
                anchor = '{}-{}'.format(base, count)
                count += 1
            used_ids.add(anchor)
            output.append('<h{0} id="{1}">{2}</h{0}>'.format(len(level), anchor, inline(title)))
        elif item:
            flush_paragraph()
            kind = 'ul' if item[1] else 'ol'
            if list_type != kind:
                flush_list()
                list_type = kind
            items.append(item[2])
        else:
            flush_list()
            paragraph.append(line.strip())
    flush_paragraph()
    flush_list()
    result = '\n'.join(output)
    return re.sub('\x00M(\d+)\x00', lambda m: formulas[int(m[1])], result)


def article_listing(all_docs):
    articles = [d for d in all_docs if d['kind'] == 'article']
    links = ['<li><a href="{}">{}</a></li>'.format(document_url(d).lstrip('/'), html.escape(d['title'])) for d in articles]
    for key, title in [('limiti', 'Limiti e continuità'), ('derivate', 'Derivate e studio di funzione'), ('integrali', 'Integrali')]:
        if not any(d['id'] == key for d in articles):
            links.append('<li>{} <span class="muted">(da sviluppare)</span></li>'.format(title))
    return '<ul class="article-list">\n' + '\n'.join(links) + '\n</ul>'


def sections(source):
    math_spans = [(m.start(), m.end()) for m in MATH.finditer(source)]
    matches = [m for m in HEADING.finditer(source) if not any(start <= m.start() < end for start, end in math_spans)]
    used, result = set(), []
    for index, match in enumerate(matches):
        level, title, explicit = match.groups()
        anchor = explicit or slug(title) or 'sezione'
        base, count = anchor, 2
        while anchor in used:
            anchor = '{}-{}'.format(base, count)
            count += 1
        used.add(anchor)
        end = next((m.start() for m in matches[index + 1:] if len(m[1]) <= len(level)), len(source))
        result.append({'anchor': anchor, 'title': title, 'start': match.start(), 'end': end, 'level': len(level)})
    return result


def section_document(doc, anchor):
    section = next((s for s in sections(doc['body']) if s['anchor'] == anchor), None)
    if not section:
        raise ValueError('Sezione non trovata. Riapri la pagina aggiornata.')
    return dict(doc, section=anchor, section_title=section['title'], body=doc['body'][section['start']:section['end']].rstrip())


def merge_section(original, payload):
    section = next((s for s in sections(original['body']) if s['anchor'] == payload['section']), None)
    if not section:
        raise ValueError('Sezione non trovata.')
    text = payload['body'].strip()
    heading = HEADING.match(text)
    if not heading or len(heading[1]) != section['level']:
        raise ValueError('Conserva il titolo iniziale della sezione con lo stesso livello di ##.')
    # L’ancora resta stabile anche quando viene cambiato il titolo della sezione.
    replacement = heading[1] + ' ' + heading[2] + ' {#' + section['anchor'] + '}' + text[heading.end():]
    return dict(original, body=original['body'][:section['start']] + replacement + '\n\n' + original['body'][section['end']:])


def render_page(doc, all_docs):
    title = html.escape(doc['title'])
    page_title = title if doc['kind'] == 'home' else title + ' — Lemma'
    prefix = '' if doc['kind'] == 'home' else '../../'
    if doc['kind'] == 'exercises':
        parent = next(d for d in all_docs if d['id'] == doc['parent'])
        related = '<a href="index.html">{}</a>'.format(html.escape(parent['title']))
    elif any(d['kind'] == 'exercises' and d['parent'] == doc['id'] for d in all_docs):
        related = '<a href="esercizi.html">Esercizi</a>'
    else:
        related = ''
    note = '<p class="post-date muted">{}</p>'.format(html.escape(doc['note'])) if doc['note'] else ''
    body = render_markdown(doc['body'])
    if doc['kind'] == 'home':
        body = body.replace('<p>{{articoli}}</p>', article_listing(all_docs))
    return '''<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>{page_title}</title>
<link rel="stylesheet" href="{prefix}style.css">
<script type="module" src="{prefix}app.mjs"></script>
<script defer src="{prefix}math-config.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@4.0.0/tex-chtml.js"></script>
</head>
<body data-document-id="{identifier}">
<main class="content">
<header class="article-header">
<nav class="article-nav" aria-label="Navigazione dell’articolo">
<a class="back" href="{back}" aria-label="Pagina principale">∞</a>
{related}
</nav>
<h1>{title}</h1>
{note}
</header>
<article>
{body}
</article>
</main>
</body>
</html>
'''.format(title=title, page_title=page_title, related=related, note=note, body=body, prefix=prefix, identifier=doc['id'], back='#argomenti' if doc['kind'] == 'home' else '../../index.html')


def build(root=ROOT, output=None, repository=None, branch=None):
    import shutil
    root = Path(root)
    output = Path(output) if output else root
    if output != root:
        output.mkdir(parents=True, exist_ok=True)
        public_files = ('style.css', 'math-config.js', 'content.mjs', 'github.mjs', 'app.mjs', 'wiki.mjs')
        for name in public_files:
            shutil.copy2(root / name, output / name)
        for name in ('admin', 'accedi'):
            shutil.copytree(root / name, output / name, dirs_exist_ok=True)
    config = json.loads((root / 'site-config.json').read_text())
    if repository:
        owner, repo = repository.split('/')
        config.update(owner=owner, repo=repo)
    if branch:
        config['branch'] = branch
    atomic_write(output / 'site-config.json', json.dumps(config, ensure_ascii=False, indent=2) + '\n')
    atomic_write(output / '.nojekyll', '')
    all_docs = documents(root)
    for doc in all_docs:
        atomic_write(output / document_url(doc).lstrip('/'), render_page(doc, all_docs))


def validate(payload, root=ROOT):
    if not isinstance(payload, dict):
        raise ValueError('Documento non valido.')
    doc = {key: payload.get(key, '') for key in ('id', 'title', 'note', 'kind', 'parent', 'body')}
    if not all(isinstance(value, str) for value in doc.values()):
        raise ValueError('I campi devono essere testo.')
    doc['title'] = doc['title'].strip()
    doc['note'] = doc['note'].strip()
    if not doc['title'] or len(doc['title']) > 200 or len(doc['note']) > 500:
        raise ValueError('Inserisci un titolo (massimo 200 caratteri). Nota: massimo 500 caratteri.')
    if not doc['body'].strip():
        raise ValueError('Il testo è vuoto.')
    if doc['kind'] not in ('article', 'exercises', 'home'):
        raise ValueError('Tipo di pagina non valido.')
    all_docs = documents(root)
    if doc['kind'] == 'exercises':
        if not any(d['id'] == doc['parent'] and d['kind'] == 'article' for d in all_docs):
            raise ValueError('Scegli l’articolo a cui collegare gli esercizi.')
        expected = doc['parent'] + '--esercizi'
        if doc['id'] and doc['id'] != expected:
            raise ValueError('La pagina di esercizi non può cambiare articolo di appartenenza.')
        doc['id'] = expected
    else:
        doc['parent'] = ''
        doc['id'] = doc['id'] or slug(doc['title'])
    if (doc['kind'] == 'home') != (doc['id'] == 'home'):
        raise ValueError('L’identificativo home è riservato alla pagina principale.')
    if not doc['id'] or len(doc['id']) > 160 or not ID.fullmatch(doc['id']):
        raise ValueError('Titolo o identificativo non valido.')
    return doc




if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='Cartella con soli file pubblici, ad esempio dist.')
    parser.add_argument('--repository', default=os.environ.get('GITHUB_REPOSITORY'))
    parser.add_argument('--branch', default=os.environ.get('MOL_BRANCH'))
    args = parser.parse_args()
    build(output=args.output, repository=args.repository, branch=args.branch)
