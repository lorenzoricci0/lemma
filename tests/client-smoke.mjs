// DOM e API GitHub simulati. Nessun token reale e nessuna scrittura remota.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRepositoryClient} from '../github.mjs';
import {renderMarkdown, sections, sectionDocument, documentURL} from '../content.mjs';
import {mountEditor} from '../admin/editor.mjs';
import {mountReader} from '../wiki.mjs';
import {mountLogin} from '../accedi/accesso.mjs';

const fixtures = JSON.parse(await readFile(new URL('render-fixtures.json', import.meta.url), 'utf8'));
for (const fixture of fixtures) {
  assert.equal(renderMarkdown(fixture.source), fixture.html);
  assert.deepEqual(sections(fixture.source), fixture.sections);
}
const originals = await Promise.all(['funzioni', 'funzioni--esercizi', 'home'].map(async id => JSON.parse(await readFile(new URL('../contenuti/' + id + '.json', import.meta.url), 'utf8'))));
const files = new Map(originals.map(doc => [doc.id, {text: JSON.stringify(doc), sha: 'initial-' + doc.id}]));
const requests = [];
let sequence = 0, rejectNextWrite = false;
const testCredential = 'TEST_FIXTURE_NOT_A_REAL_GITHUB_TOKEN';
const response = (data, status = 200) => ({ok: status < 400, status, json: async () => structuredClone(data)});
async function githubFetch(url, options) {
  assert.equal(new URL(url).origin, 'https://api.github.com');
  assert.equal(options.credentials, 'omit');
  requests.push({url, method: options.method, body: options.body});
  if (options.headers.Authorization !== 'Bearer ' + testCredential) return response({}, 401);
  const path = new URL(url).pathname.replace('/repos/example/wiki', '');
  if (!path) return response({permissions: {push: true}});
  if (path === '/branches/main') return response({name: 'main'});
  if (path === '/contents/contenuti') return response([...files.keys()].map(id => ({name: id + '.json', type: 'file'})));
  const id = decodeURIComponent(path.split('/').at(-1)).replace(/\.json$/, '');
  if (options.method === 'GET') {
    const file = files.get(id);
    return file ? response({type: 'file', encoding: 'base64', content: Buffer.from(file.text).toString('base64'), sha: file.sha}) : response({}, 404);
  }
  if (options.method === 'PUT') {
    if (rejectNextWrite) { rejectNextWrite = false; return response({}, 403); }
    const data = JSON.parse(options.body), previous = files.get(id);
    assert.equal(data.branch, 'main');
    if (previous && data.sha !== previous.sha || !previous && data.sha) return response({}, 409);
    const text = Buffer.from(data.content, 'base64').toString('utf8');
    const sha = 'saved-' + (++sequence); files.set(id, {text, sha});
    return response({content: {sha}, commit: {html_url: 'https://github.com/example/wiki/commit/' + sha}});
  }
  throw Error(path);
}
const client = createRepositoryClient({owner: 'example', repo: 'wiki', branch: 'main'}, githubFetch);
assert.equal(client.authenticated, false);
await assert.rejects(client.list(), error => error.status === 401);
await assert.rejects(client.login('wrong-fixture'), error => error.status === 401);
await client.login(testCredential);
assert.equal(client.authenticated, true);
assert.equal((await client.list()).length, 3);
const original = client.snapshot.find(doc => doc.id === 'funzioni');
const selected = client.section('funzioni', 'dominio');
assert.ok(!selected.body.includes('## Immagine'));
const updated = await client.save({...selected, body: '## Dominio aggiornato\n\nUna frazione: \\[\\frac{x+1}{x-2}\\].'});
assert.ok(updated.body.includes('## Dominio aggiornato {#dominio}'));
assert.ok(updated.body.includes('## Immagine {#immagine}'));
assert.equal(updated.title, original.title);
await assert.rejects(client.save({...original, body: 'Versione obsoleta'}), error => error.status === 409);
const created = await client.save({title: 'Limiti', kind: 'article', body: '## Definizione\n\n\\[\\lim_{x\\to 0} x=0\\]'});
assert.equal(created.id, 'limiti');
await assert.rejects(client.save({title: 'Limiti', kind: 'article', body: 'Duplicato'}), error => error.status === 409);
const exercises = await client.save({title: 'Limiti: esercizi', kind: 'exercises', parent: 'limiti', body: '## Esercizio\n\nTesto.'});
assert.equal(documentURL(exercises), 'articoli/limiti/esercizi.html');
assert.ok(client.preview(created, path => 'https://example.github.io/wiki/' + path).html.includes('>Esercizi</a>'));
assert.ok(!requests.some(request => /\/api\//.test(request.url)));
assert.ok(!JSON.stringify(client).includes(testCredential));
assert.ok(!files.get('limiti').text.includes('revision'));

class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.value = ''; this.textContent = ''; this.hidden = false; this.disabled = false;
    this.children = []; this.listeners = {}; this.attributes = {}; this.dataset = {}; this.selectionStart = 0; this.selectionEnd = 0;
    this.classList = {toggle() {}, add() {}};
  }
  addEventListener(event, callback, options) {
    const entry = {callback, signal: options?.signal}; (this.listeners[event] ??= []).push(entry);
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  append(...elements) { this.children.push(...elements); }
  prepend(...elements) { this.children.unshift(...elements); }
  replaceChildren(...elements) { this.children = elements; }
  focus() {}
  querySelectorAll() { return []; }
  async fire(event = 'click') { await Promise.all((this.listeners[event] || []).filter(entry => !entry.signal?.aborted).map(entry => entry.callback({preventDefault() {}}))); }
  click() { return this.fire(); }
  requestSubmit() { return this.fire('submit'); }
  setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
}
const originalGlobals = new Map(['document', 'window', 'location', 'localStorage', 'DOMParser'].map(key => [key, globalThis[key]]));
const wait = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
const controller = new AbortController();
const siteURL = path => new URL(path, 'https://example.github.io/wiki/').href;
let redirected = '';
const navigate = url => { redirected = url; };
try {
  const ids = ['title', 'note', 'body', 'parent', 'save-status', 'article-list', 'connection-status', 'parent-field', 'fields', 'save', 'new-exercises', 'open-page', 'editor-title', 'preview', 'preview-status', 'new-article', 'article-form', 'return-to-page'];
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  const buttons = ['heading', 'inline', 'display', 'fraction', 'link'].map(key => { const button = new Element('button'); button.dataset.insert = key; return button; });
  const storage = new Map();
  globalThis.document = {getElementById: id => elements[id], createElement: tag => new Element(tag), querySelectorAll: () => buttons, addEventListener() {}};
  globalThis.window = {addEventListener() {}};
  globalThis.location = {origin: 'https://example.github.io', href: siteURL('admin/?id=funzioni&section=dominio'), pathname: '/wiki/admin/', search: '?id=funzioni&section=dominio'};
  globalThis.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)};
  globalThis.DOMParser = class { parseFromString() { return {querySelector: () => new Element('main')}; } };
  mountEditor({client, navigate, siteURL, signal: controller.signal}); await wait();
  assert.equal(elements.title.disabled, true);
  assert.ok(elements.body.value.includes('## Dominio aggiornato'));
  elements.body.value = '## Dominio aggiornato {#dominio}\n\nNuovo paragrafo.';
  await elements.body.fire('input');
  rejectNextWrite = true;
  await elements['article-form'].fire('submit');
  assert.ok(elements['save-status'].textContent.includes('rifiutato'));
  assert.ok(storage.has('mol-draft:example/wiki/main:funzioni:dominio'));
  await elements['article-form'].fire('submit');
  assert.ok(elements['save-status'].textContent.includes('Salvato su GitHub'));
  assert.ok(!storage.has('mol-draft:example/wiki/main:funzioni:dominio'));
  await elements['new-article'].click();
  elements.title.value = 'Continuità'; elements.body.value = ''; await buttons[3].click();
  assert.ok(elements.body.value.includes('\\frac{x+1}{x-2}'));
  await elements['article-form'].fire('submit');
  assert.equal(elements['open-page'].href, 'https://example.github.io/wiki/articoli/continuita/index.html');
  assert.ok([...storage.values()].every(value => !value.includes(testCredential)));
  controller.abort();

  // Lo stesso client resta in memoria passando dall’editor alla lettura.
  const main = new Element('main'), heading = new Element('h2'); heading.id = 'dominio'; heading.textContent = 'Dominio';
  globalThis.document = {body: {dataset: {documentId: 'funzioni'}}, createElement: tag => new Element(tag), querySelector: () => main, querySelectorAll: () => [heading]};
  mountReader({client, navigate, siteURL});
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Nuovo articolo', 'Modifica', 'Esci']);
  assert.equal(heading.children[0].href, siteURL('admin/?id=funzioni&section=dominio'));
  await main.children[0].children[2].click();
  assert.equal(client.authenticated, false); assert.equal(client.snapshot.length, 0);
  main.replaceChildren(); heading.replaceChildren();
  mountReader({client, navigate, siteURL});
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Accedi']);

  const login = Object.fromEntries(['key', 'login-form', 'login-status', 'login-button'].map(id => [id, new Element()]));
  globalThis.document = {getElementById: id => login[id]};
  globalThis.location = {search: '?next=' + encodeURIComponent(siteURL('admin/'))};
  mountLogin({client, navigate, siteURL, signal: new AbortController().signal, safeDestination: value => value});
  login.key.value = testCredential; await login['login-form'].fire('submit');
  assert.equal(redirected, siteURL('admin/')); assert.equal(login.key.value, '');
  assert.equal(createRepositoryClient({owner: 'example', repo: 'wiki', branch: 'main'}, githubFetch).authenticated, false);
  assert.equal(createRepositoryClient({owner: '', repo: '', branch: 'main'}, githubFetch).configured, false);
  console.log('Verificati: parità LaTeX con il generatore, accesso GitHub, Unicode, SHA e conflitti, nuovo articolo/esercizi, sezioni, bozze, errori di permesso, URL sotto /wiki/, token in sola memoria e uscita. DOM/API simulati.');
} finally {
  controller.abort();
  for (const [key, value] of originalGlobals) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
}
