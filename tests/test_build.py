import importlib.util
import json
from html.parser import HTMLParser
from pathlib import Path
import tempfile
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('build', ROOT / 'scripts/build.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class BuildTests(unittest.TestCase):
    def test_build_only_public_files_and_configure_repository(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            original_config = (ROOT / 'site-config.json').read_text()
            builder.build(ROOT, output, repository='example/wiki', branch='main')
            config = json.loads((output / 'site-config.json').read_text())
            self.assertEqual(config, {'owner': 'example', 'repo': 'wiki', 'branch': 'main'})
            for private in ('contenuti', 'scripts', 'tests', '.private', '.history', '.env', 'wsgi.py'):
                self.assertFalse((output / private).exists(), private)
            self.assertTrue((output / '.nojekyll').is_file())
            self.assertTrue((output / 'app.mjs').is_file())
            self.assertTrue((output / 'admin/editor.mjs').is_file())
            self.assertNotIn('/api/', (output / 'admin/editor.mjs').read_text())
            self.assertEqual((ROOT / 'site-config.json').read_text(), original_config)

    def test_all_generated_local_links_and_assets_exist(self):
        class Links(HTMLParser):
            def __init__(self):
                super().__init__(); self.ids = []; self.links = []
            def handle_starttag(self, tag, attrs):
                attrs = dict(attrs)
                if 'id' in attrs: self.ids.append(attrs['id'])
                if tag in ('a', 'link', 'script'):
                    link = attrs.get('href') or attrs.get('src')
                    if link: self.links.append(link)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary).resolve()
            builder.build(ROOT, output)
            pages = {}
            for file in output.rglob('*.html'):
                parser = Links(); parser.feed(file.read_text())
                self.assertEqual(len(parser.ids), len(set(parser.ids)))
                pages[file] = parser
            self.assertEqual(len(pages), 5)
            for file, page in pages.items():
                for link in page.links:
                    url = urlsplit(link)
                    if url.scheme: continue
                    target = (file.parent / url.path).resolve() if url.path else file
                    self.assertTrue(target.exists(), (file, link))
                    if url.fragment: self.assertIn(url.fragment, pages[target].ids)

    def test_math_and_section_anchors_are_preserved(self):
        all_docs = builder.documents()
        original = next(d for d in all_docs if d['id'] == 'funzioni')
        rendered = builder.render_page(original, all_docs)
        self.assertIn(r'\frac{x+1}{x-2}', rendered)
        self.assertIn('href="esercizi.html">Esercizi', rendered)
        self.assertIn('src="../../app.mjs"', rendered)
        section = builder.section_document(original, 'dominio')
        merged = builder.merge_section(original, dict(section, body='## Nuovo titolo\n\nNuovo testo.'))
        self.assertIn('## Nuovo titolo {#dominio}', merged['body'])
        self.assertIn('## Immagine {#immagine}', merged['body'])
        for item in builder.sections(merged['body']):
            self.assertIn('id="' + item['anchor'] + '"', builder.render_markdown(merged['body']))

    def test_home_automatic_index(self):
        docs = builder.documents()
        page = builder.render_page(next(d for d in docs if d['kind'] == 'home'), docs)
        self.assertIn('articoli/funzioni/index.html', page)
        self.assertNotIn('{{articoli}}', page)
        self.assertIn('data-document-id="home"', page)

    def test_unsafe_markup_is_text(self):
        page = builder.render_markdown('<script>alert(1)</script>\n\n[bad](javascript:alert)\n\n**Nota**')
        self.assertNotIn('<script>', page)
        self.assertNotIn('href="javascript:', page)
        self.assertIn('<strong>Nota</strong>', page)

    def test_client_renderer_matches_published_math_fixtures(self):
        fixtures = json.loads((ROOT / 'tests/render-fixtures.json').read_text())
        for fixture in fixtures:
            self.assertEqual(builder.render_markdown(fixture['source']), fixture['html'])
            self.assertEqual(builder.sections(fixture['source']), fixture['sections'])


if __name__ == '__main__':
    unittest.main()
