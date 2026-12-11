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
  constructor() { this.value = ''; this.textContent = ''; this.children = []; this.listeners = {}; this.attributes = {}; this.classList = {toggle() {}, add() {}, remove() {}}; this.style = {setProperty() {}}; }
  addEventListener(event, callback, options) { (this.listeners[event] ??= []).push({callback, signal: options?.signal}); }
  setAttribute(key, value) { this.attributes[key] = value; }
  append(...items) { this.children.push(...items); }
  prepend(...items) { this.children.unshift(...items); }
  replaceChildren(...items) { this.children = items; }
  focus() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  async fire(event = 'click', details = {}) { await Promise.all((this.listeners[event] || []).filter(entry => !entry.signal?.aborted).map(entry => entry.callback({preventDefault() {}, stopPropagation() {}, ...details}))); }
  click() { return this.fire(); }
}
const originalGlobals = new Map(['document', 'window', 'location', 'localStorage', 'DOMParser'].map(key => [key, globalThis[key]]));
const wait = () => new Promise(resolve => setTimeout(resolve, 25));
const controller = new AbortController();
const siteURL = path => new URL(path, 'https://example.github.io/wiki/').href;
let redirected = '';
const navigate = url => { redirected = url; };
try {
  const fields = new Map();
  const elements = new Proxy({}, {get(_, id) { if (!fields.has(id)) fields.set(id, new Element()); return fields.get(id); }});
  const storage = new Map();
  globalThis.document = {getElementById: id => elements[id], createElement: () => new Element(), addEventListener() {}};
  globalThis.window = {addEventListener() {}, confirm: () => true};
  globalThis.location = {search: '?id=funzioni'};
  globalThis.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)};
  globalThis.DOMParser = class { parseFromString() { return {querySelector: () => new Element()}; } };
  mountEditor({client, navigate, siteURL, signal: controller.signal}); await wait();
  assert.equal(elements['document-title'].textContent, 'Funzioni');
  assert.equal(elements.publish.disabled, true);
  await elements['new-folder'].click(); elements['folder-name'].value = 'Analisi/Norme';
  await elements['folder-form'].fire('submit');
  assert.ok(client.folders.includes('Analisi/Norme'));
  assert.ok(files.has('.folders'));
  const tex = String.raw`\title{Norme}\newcommand{\R}{\mathbb{R}}\newenvironment{sistema}{\begin{equation}}{\end{equation}}\begin{document}Sia $x\in\R$.\begin{sistema}x=1\end{sistema}\end{document}`;
  const upload = (name, source) => elements['tex-file'].fire('change', {target: {files: [{name, size: source.length, text: async () => source}]}});
  await elements.upload.click(); await upload('norme.tex', tex); await wait();
  assert.equal(elements['document-title'].textContent, 'Norme');
  assert.equal(elements.publish.disabled, false);
  assert.equal(elements['file-name'].textContent, 'norme.tex');
  assert.ok(!client.snapshot.some(doc => doc.id === 'norme'));
  assert.ok(JSON.parse(storage.get('lemma-files:example/wiki/main'))[0].tex === tex);
  rejectNextWrite = true; await elements.publish.click();
  assert.ok(elements['save-status'].textContent.includes('rifiutato'));
  assert.equal(elements.publish.disabled, false);
  await elements.publish.click(); await wait();
  const saved = client.snapshot.find(doc => doc.id === 'norme');
  assert.equal(saved.tex, tex); assert.equal(saved.group, 'Analisi/Norme');
  assert.equal(JSON.parse(files.get('norme').text).tex, tex);
  assert.ok(!('body' in JSON.parse(files.get('norme').text)));
  assert.ok(!('title' in JSON.parse(files.get('norme').text)));
  assert.ok(saved.body.includes(String.raw`\newcommand{\R}{\mathbb{R}}`));
  assert.ok(saved.body.includes(String.raw`x\in\R`));
  assert.equal(elements.publish.disabled, true);
  await elements['replace-file'].click(); await upload('norme-riviste.tex', tex.replace('x=1', 'x=2')); await wait();
  await elements.publish.click(); await wait();
  assert.equal(client.snapshot.filter(doc => doc.id === 'norme').length, 1);
  assert.equal(elements['open-page'].href, siteURL('articoli/norme/index.html'));
  assert.ok(client.snapshot.find(doc => doc.id === 'norme').tex.includes('x=2'));
  await elements['move-file'].click(); elements.destination.value = 'Geometria'; await elements['confirm-move'].click(); await wait();
  assert.equal(client.snapshot.find(doc => doc.id === 'norme').group, 'Analisi/Norme');
  await elements.publish.click(); await wait();
  assert.equal(client.snapshot.find(doc => doc.id === 'norme').group, 'Geometria');
  assert.equal(elements['open-page'].href, siteURL('articoli/norme/index.html'));
  elements['page-search'].value = 'norme.tex'; await elements['page-search'].fire('input');
  assert.ok(!elements['article-list'].children.some(li => li.children.some(button => button.textContent === 'Funzioni')));
  // Un nuovo caricamento con lo stesso nome non sovrascrive una pagina pubblicata.
  await elements.upload.click(); await upload('norme.tex', tex); await wait();
  await elements.publish.click(); await wait();
  assert.ok(client.snapshot.some(doc => doc.id === 'norme-2'));
  await elements['delete-file'].click(); await wait();
  assert.ok(!client.snapshot.some(doc => doc.id === 'norme-2'));
  assert.ok([...storage.values()].every(value => !value.includes(testCredential)));
  // Cartelle: blocco dei contenuti, cancellazione annullata, errori e persistenza.
  const selectFolder = async name => {
    const row = elements['article-list'].children.find(li => li.children.some(button => button.textContent === name));
    assert.ok(row, 'Cartella visibile: ' + name);
    await row.children.find(button => button.textContent === name).click();
  };
  elements['page-search'].value = ''; await elements['page-search'].fire('input');
  await elements['new-folder'].click(); elements['folder-name'].value = 'Temporanea/Figlia'; await elements['folder-form'].fire('submit');
  await assert.rejects(client.removeFolder(''), /principale/);
  await assert.rejects(client.removeFolder('Temporanea'), /sottocartelle/);
  await selectFolder('Temporanea'); await elements['delete-folder'].click();
  assert.ok(elements['save-status'].textContent.includes('sottocartelle'));
  await selectFolder('Figlia');
  assert.equal(elements['folder-actions'].hidden, false);
  window.confirm = () => false; const beforeCancel = requests.length;
  await elements['delete-folder'].click(); assert.equal(requests.length, beforeCancel);
  assert.ok(client.folders.includes('Temporanea/Figlia'));
  window.confirm = () => true; rejectNextWrite = true;
  await elements['delete-folder'].click();
  assert.ok(elements['save-status'].textContent.includes('rifiutato'));
  assert.ok(client.folders.includes('Temporanea/Figlia'));
  await elements['delete-folder'].click();
  assert.ok(!client.folders.includes('Temporanea/Figlia'));
  assert.ok(client.folders.includes('Temporanea'));
  assert.equal(elements['document-title'].textContent, 'Temporanea');
  await elements['delete-folder'].click();
  assert.ok(!client.folders.includes('Temporanea'));
  assert.equal(elements['folder-actions'].hidden, true);
  await client.list(); assert.ok(!client.folders.some(name => name.startsWith('Temporanea')));
  // Le bozze impediscono la cancellazione anche quando GitHub non ha ancora pagine.
  await elements['new-folder'].click(); elements['folder-name'].value = 'Bozze'; await elements['folder-form'].fire('submit');
  await elements.upload.click(); await upload('bozza.tex', tex); await wait();
  await selectFolder('Bozze'); await elements['delete-folder'].click();
  assert.ok(elements['save-status'].textContent.includes('bozze'));
  const draftRow = elements['article-list'].children.find(li => li.children.some(button => button.textContent === 'bozza.tex'));
  await draftRow.children.find(button => button.textContent === 'bozza.tex').click();
  await elements['discard-draft'].click(); await elements['delete-folder'].click();
  assert.ok(!client.folders.includes('Bozze'));
  await assert.rejects(client.removeFolder('Geometria'), /pagine/);
  assert.ok(client.snapshot.some(doc => doc.id === 'norme'));
  controller.abort();
  const main = new Element();
  globalThis.document = {body: {dataset: {documentId: 'norme'}}, createElement: () => new Element(), querySelector: () => main};
  mountReader({client, navigate, siteURL});
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Raccolta', 'Gestisci pagina', 'Esci']);
  await main.children[0].children[2].click();
  assert.equal(client.authenticated, false);
  const login = new Proxy({}, {get(target, id) { return target[id] ??= new Element(); }});
  globalThis.document = {getElementById: id => login[id]}; globalThis.location = {search: ''};
  mountLogin({client, navigate, siteURL, signal: new AbortController().signal, safeDestination: value => value});
  login.key.value = testCredential; await login['login-form'].fire('submit');
  assert.equal(redirected, siteURL('admin/')); assert.equal(login.key.value, '');
  await client.list(); assert.ok(client.folders.includes('Analisi/Norme'));
  console.log('Verificati: sorgente originale, macro native, cartelle persistenti, upload/sostituzione, anteprima, pubblicazione, errori, URL stabili, ricerca, eliminazione, bozze e accesso. API/DOM simulati.');
} finally {
  controller.abort();
  for (const [key, value] of originalGlobals) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
}
