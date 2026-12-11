import importlib.util
import json
from html.parser import HTMLParser
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('build', ROOT / 'scripts/build.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
FIXTURES = json.loads((ROOT / 'tests/documents.json').read_text())


class BuildTests(unittest.TestCase):
    def setUp(self):
        # I controlli del codice usano una raccolta isolata. I contenuti scritti
        # dal sito non devono cambiare il numero atteso di fixture dei test.
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name) / 'project'
        self.root.mkdir()
        for name in ('style.css', 'math-config.js', 'content.mjs', 'github.mjs', 'app.mjs', 'wiki.mjs', 'home.json', 'site-config.json'):
            shutil.copy2(ROOT / name, self.root / name)
        for name in ('admin', 'accedi'):
            shutil.copytree(ROOT / name, self.root / name)
        (self.root / 'contenuti').mkdir()
        for doc in FIXTURES:
            (self.root / 'contenuti' / (doc['id'] + '.json')).write_text(json.dumps(doc))

    def tearDown(self):
        self.temporary.cleanup()

    def test_build_only_public_files_and_configure_repository(self):
        for path in (self.root / 'contenuti').glob('*.json'):
            path.unlink()
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            original_config = (self.root / 'site-config.json').read_text()
            builder.build(self.root, output, repository='example/wiki', branch='main')
            self.assertEqual(json.loads((output / 'site-config.json').read_text()), {'owner': 'example', 'repo': 'wiki', 'branch': 'main'})
            for private in ('contenuti', 'scripts', 'tests', '.private', '.history', '.env', 'wsgi.py'):
                self.assertFalse((output / private).exists(), private)
            self.assertTrue((output / 'home.json').is_file())
            self.assertTrue((output / 'app.mjs').is_file())
            self.assertEqual((self.root / 'site-config.json').read_text(), original_config)
            self.assertFalse((output / 'articoli/funzioni/index.html').exists())
            self.assertIn('Non ci sono ancora articoli', (output / 'index.html').read_text())
            self.assertNotIn('dimostrativ', (output / 'index.html').read_text())
            # Una nuova compilazione non ripubblica le pagine eliminate.
            stale = output / 'articoli/vecchia/index.html'
            stale.parent.mkdir(parents=True); stale.write_text('Vecchia pagina')
            builder.build(self.root, output)
            self.assertFalse(stale.exists())

    def test_all_generated_local_links_and_assets_exist(self):
        class Links(HTMLParser):
            def __init__(self): super().__init__(); self.ids = []; self.links = []
            def handle_starttag(self, tag, attrs):
                attrs = dict(attrs)
                if 'id' in attrs: self.ids.append(attrs['id'])
                if tag in ('a', 'link', 'script'):
                    link = attrs.get('href') or attrs.get('src')
                    if link: self.links.append(link)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary).resolve(); builder.build(self.root, output)
            pages = {}
            for file in output.rglob('*.html'):
                parser = Links(); parser.feed(file.read_text())
                self.assertEqual(len(parser.ids), len(set(parser.ids))); pages[file] = parser
            self.assertEqual(len(pages), len(builder.documents(self.root)) + 3)
            for file, page in pages.items():
                for link in page.links:
                    url = urlsplit(link)
                    if url.scheme: continue
                    target = (file.parent / url.path).resolve() if url.path else file
                    self.assertTrue(target.exists(), (file, link))
                    if url.fragment: self.assertIn(url.fragment, pages[target].ids)

    def test_adding_pages_does_not_block_publication(self):
        # Regressione: il vecchio controllo confrontava il totale con una
        # costante, bloccando ogni pubblicazione successiva a una nuova voce.
        for count in (1, 4):
            for index in range(count):
                doc = dict(FIXTURES[0], id='nuova-' + str(index), title='Nuova ' + str(index), body='Testo originale.', parent='')
                (self.root / 'contenuti' / (doc['id'] + '.json')).write_text(json.dumps(doc))
            with tempfile.TemporaryDirectory() as temporary:
                output = Path(temporary)
                builder.build(self.root, output)
                pages = list(output.rglob('*.html'))
                self.assertEqual(len(pages), len(builder.documents(self.root)) + 3)
                self.assertTrue((output / 'articoli/nuova-0/index.html').is_file())
                self.assertIn('Nuova 0', (output / 'index.html').read_text())

    def test_every_section_including_intro_is_accessible(self):
        source = 'Testo introduttivo.\n\n## Definizione\nSenza riga vuota.\n\n\\[x^2\\]\n\n### Dettagli\nTesto.\n\n#### Osservazione\nAltro.\n\n## Finale\nFine.'
        doc = dict(FIXTURES[0], body=source)
        items = builder.sections(source)
        self.assertEqual([s['anchor'] for s in items], ['__intro', 'definizione', 'dettagli', 'osservazione', 'finale'])
        self.assertEqual(builder.section_document(doc, '__intro')['body'], 'Testo introduttivo.')
        selected = builder.section_document(doc, 'definizione')
        self.assertIn('Senza riga vuota.', selected['body'])
        self.assertIn('#### Osservazione', selected['body'])
        self.assertNotIn('## Finale', selected['body'])
        merged = builder.merge_section(doc, dict(selected, body='## Nuovo titolo\n\nTesto nuovo.'))
        self.assertIn('## Nuovo titolo {#definizione}', merged['body'])
        self.assertTrue(merged['body'].endswith('## Finale\nFine.'))
        self.assertTrue(merged['body'].startswith('Testo introduttivo.'))

    def test_grouped_hierarchy_and_stable_urls(self):
        pages = [dict(FIXTURES[0], group='Analisi', order=200), dict(FIXTURES[1], order=100), dict(FIXTURES[0], id='limiti', title='Limiti', group='Analisi', order=100)]
        listing = builder.article_listing(pages)
        self.assertLess(listing.index('>Limiti<'), listing.index('>Funzioni<'))
        self.assertIn('>Analisi<', listing)
        self.assertIn('articoli/funzioni--esercizi/index.html', listing)
        before = builder.document_url(pages[1]); pages[1]['parent'] = 'limiti'
        self.assertEqual(builder.document_url(pages[1]), before)
        rendered = builder.render_page(pages[1], pages)
        self.assertIn('>Limiti</a>', rendered)

    def test_reject_circular_or_missing_parents(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); (root / 'contenuti').mkdir()
            pages = [dict(FIXTURES[0], parent='funzioni--esercizi'), FIXTURES[1]]
            for doc in pages: (root / 'contenuti' / (doc['id'] + '.json')).write_text(json.dumps(doc))
            with self.assertRaises(ValueError): builder.documents(root)
            (root / 'contenuti/funzioni--esercizi.json').unlink()
            with self.assertRaises(ValueError): builder.documents(root)

    def test_tex_source_is_compiled_before_publishing(self):
        raw = dict(id='norme', tex=r'\title{Norme} Testo $x$.', filename='norme.tex', note='', kind='article', parent='', group='Analisi', order=100)
        (self.root / 'contenuti/norme.json').write_text(json.dumps(raw))
        for path in (self.root / 'contenuti').glob('*.json'):
            if path.stem != 'norme':
                path.unlink()
        result = SimpleNamespace(returncode=0, stdout=json.dumps([dict(raw, title='Norme', body='Testo $x$.')]), stderr='')
        with patch.object(builder.shutil, 'which', return_value='/test/node'), patch.object(builder.subprocess, 'run', return_value=result) as compile_tex:
            with tempfile.TemporaryDirectory() as temporary:
                builder.build(self.root, Path(temporary))
                compiled = (Path(temporary) / 'articoli/norme/index.html').read_text()
                self.assertIn('Testo $x$.', compiled)
                self.assertIn('<h1>Norme</h1>', compiled)
            self.assertEqual(json.loads(compile_tex.call_args.kwargs['input'])[0]['tex'], raw['tex'])
        self.assertNotIn('body', json.loads((self.root / 'contenuti/norme.json').read_text()))
        with patch.object(builder.shutil, 'which', return_value=None):
            with self.assertRaisesRegex(ValueError, 'Node.js'):
                builder.documents(self.root)

    def test_client_renderer_matches_published_math_fixtures(self):
        for fixture in json.loads((ROOT / 'tests/render-fixtures.json').read_text()):
            self.assertEqual(builder.render_markdown(fixture['source']), fixture['html'])
            self.assertEqual(builder.sections(fixture['source']), fixture['sections'])


if __name__ == '__main__': unittest.main()
