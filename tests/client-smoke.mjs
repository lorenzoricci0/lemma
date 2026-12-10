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
const originals = JSON.parse(await readFile(new URL('documents.json', import.meta.url), 'utf8'));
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
  if (options.method === 'DELETE') { const data = JSON.parse(options.body); if (files.get(id)?.sha !== data.sha) return response({}, 409); files.delete(id); return response({commit: {html_url: 'https://github.com/example/wiki/commit/deleted'}}); }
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
assert.equal((await client.list()).length, 2);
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
assert.equal(documentURL(exercises), 'articoli/limiti-esercizi/index.html');
assert.ok(client.preview(created, path => 'https://example.github.io/wiki/' + path).html.includes('>Limiti: esercizi</a>'));

await assert.rejects(client.save({id: 'home', title: 'Home', kind: 'home', body: 'Non modificare'}));
assert.throws(() => client.preview({id: 'home', title: 'Home', kind: 'home', body: 'Non modificare'}, x => x));
await assert.rejects(client.save({...updated, parent: 'funzioni--esercizi'}), /indirettamente/);
const integral = await client.save({title: 'Integrali', kind: 'article', body: 'Testo.', order: 200});
const moved = await client.move(created.id, 1);
assert.ok(moved.order > integral.order);
await assert.rejects(client.remove('limiti'), /sottopagine/);
const relocated = await client.save({...exercises, parent: 'funzioni'});
assert.equal(documentURL(relocated), documentURL(exercises));
await client.remove('limiti');
assert.ok(!client.snapshot.some(d => d.id === 'limiti'));
assert.equal(files.has('limiti'), false);

assert.ok(!requests.some(request => /\/api\//.test(request.url)));
assert.ok(!JSON.stringify(client).includes(testCredential));
assert.ok(!files.get(integral.id).text.includes('revision'));

class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.value = ''; this.textContent = ''; this.hidden = false; this.disabled = false;
    this.children = []; this.listeners = {}; this.attributes = {}; this.dataset = {}; this.selectionStart = 0; this.selectionEnd = 0;
    this.classList = {toggle() {}, add() {}}; this.style = {setProperty() {}};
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
  const ids = ['title', 'note', 'body', 'parent', 'save-status', 'article-list', 'connection-status', 'parent-field', 'fields', 'save', 'new-child', 'open-page', 'editor-title', 'preview', 'preview-status', 'new-article', 'article-form', 'return-to-page', 'scope', 'kind', 'group', 'group-field', 'group-options', 'order', 'move-up', 'move-down', 'delete-page', 'link-target'];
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
  assert.ok(storage.has('lemma-draft:example/wiki/main:funzioni:dominio'));
  await elements['article-form'].fire('submit');
  assert.ok(elements['save-status'].textContent.includes('Salvato su GitHub'));
  assert.ok(!storage.has('lemma-draft:example/wiki/main:funzioni:dominio'));
  elements.scope.value = ''; await elements.scope.fire('change');
  assert.ok(elements.body.value.includes('## Immagine'));
  assert.ok(elements.body.value.includes('Nuovo paragrafo.'));
  assert.equal(elements.title.disabled, false);
  elements.scope.value = '__intro'; await elements.scope.fire('change');
  assert.equal(elements.body.required, false);
  elements.body.value = 'Premessa.'; await elements.body.fire('input');
  await elements['article-form'].fire('submit');
  elements.scope.value = ''; await elements.scope.fire('change');
  assert.ok(elements.body.value.startsWith('Premessa.'));
  assert.ok(elements.body.value.includes('## Immagine'));
  await elements['new-article'].click();
  elements.title.value = 'Continuità'; elements.body.value = ''; await buttons[3].click();
  assert.ok(elements.body.value.includes('\\frac{a}{b}'));
  await elements['article-form'].fire('submit');
  assert.equal(elements['open-page'].href, 'https://example.github.io/wiki/articoli/continuita/index.html');
  elements.group.value = 'Analisi'; await elements.group.fire('input');
  assert.ok(Number(elements.order.value) > 100);
  elements.parent.value = 'funzioni'; await elements.parent.fire('input');
  assert.equal(elements['group-field'].hidden, true);
  await elements['article-form'].fire('submit');
  assert.equal(client.snapshot.find(d => d.id === 'continuita').parent, 'funzioni');
  assert.equal(elements['open-page'].href, 'https://example.github.io/wiki/articoli/continuita/index.html');
  // I comandi della barra non annidano delimitatori già presenti.
  elements.body.value = '\\(x^2\\)'; elements.body.selectionStart = 0; elements.body.selectionEnd = elements.body.value.length;
  await buttons[1].click(); assert.equal(elements.body.value, '\\(x^2\\)');
  elements.body.selectionStart = elements.body.selectionEnd = 2;
  await buttons[3].click();
  assert.equal(elements.body.value, '\\(\\frac{a}{b}x^2\\)');
  assert.ok([...storage.values()].every(value => !value.includes(testCredential)));
  controller.abort();

  // Lo stesso client resta in memoria passando dall’editor alla lettura.
  const main = new Element('main'), heading = new Element('h2'); heading.id = 'dominio'; heading.textContent = 'Dominio';
  globalThis.document = {body: {dataset: {documentId: 'funzioni'}}, createElement: tag => new Element(tag), querySelector: () => main, querySelectorAll: () => [heading]};
  mountReader({client, navigate, siteURL});
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Pagine', 'Nuova pagina', 'Modifica', 'Esci']);
  assert.equal(heading.children[0].href, siteURL('admin/?id=funzioni&section=dominio'));
  await main.children[0].children[3].click();
  assert.equal(client.authenticated, false); assert.equal(client.snapshot.length, 0);
  main.replaceChildren(); heading.replaceChildren();
  document.body.dataset.documentId = 'home';
  await client.login(testCredential);
  mountReader({client, navigate, siteURL});
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Pagine', 'Nuova pagina', 'Esci']);
  assert.equal(heading.children.length, 0);
  client.logout(); main.replaceChildren();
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
  console.log('Verificati: formule, pagina intera/introduzione/sezioni, home fissa, gruppi/ordine/sottopagine, spostamento e rimozione, URL stabili, bozze, conflitti, accesso e uscita. DOM/API GitHub simulati.');
} finally {
  controller.abort();
  for (const [key, value] of originalGlobals) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
}
