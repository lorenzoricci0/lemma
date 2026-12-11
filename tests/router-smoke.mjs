// Controllo del router con un DOM minimale: nessun browser o servizio reale.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base = new URL('../', import.meta.url);
const originals = new Map(['document', 'window', 'location', 'history', 'fetch', 'localStorage', 'DOMParser'].map(key => [key, globalThis[key]]));
const wait = () => new Promise(resolve => setTimeout(resolve, 30));
class Element {
  constructor() { this.children = []; this.dataset = {}; this.listeners = {}; this.value = ''; this.target = ''; this.attributes = {}; this.classList = {toggle() {}, add() {}}; this.style = {setProperty() {}}; }
  append(...items) { this.children.push(...items); }
  prepend(...items) { this.children.unshift(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute(key, value) { this.attributes[key] = value; }
  getAttribute(key) { return this.attributes[key]; }
  hasAttribute(key) { return key in this.attributes; }
  closest() { return null; }
  addEventListener(event, callback, options) { (this.listeners[event] ??= []).push({callback, signal: options?.signal}); }
  async fire(event) { await Promise.all((this.listeners[event] || []).filter(entry => !entry.signal?.aborted).map(entry => entry.callback({preventDefault() {}}))); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  focus() {}
}
let main = new Element(), documentClick, fullNavigations = 0;
const fields = new Map();
const body = new Element(); body.dataset.documentId = 'home';
body.replaceChildren = () => { main = new Element(); };
const document = {
  body, head: new Element(), title: 'Funzioni',
  createElement: () => new Element(),
  querySelector: selector => selector === 'main' ? main : null,
  querySelectorAll: () => [],
  getElementById: id => { if (!fields.has(id)) fields.set(id, new Element()); return fields.get(id); },
  addEventListener: (event, callback) => { if (event === 'click') documentClick = callback; }
};
function setLocation(value) {
  globalThis.location = new URL(value);
  globalThis.location.assign = () => { fullNavigations++; };
}
function click(anchor) {
  documentClick({defaultPrevented: false, button: 0, target: {closest: () => anchor}, preventDefault() {}});
}
const documents = JSON.parse(await readFile(new URL('documents.json', import.meta.url), 'utf8'));
const response = data => ({ok: true, status: 200, json: async () => data});
const key = 'ROUTER_TEST_FIXTURE_ONLY';
try {
  globalThis.document = document;
  globalThis.window = {addEventListener() {}, scrollTo() {}};
  setLocation(new URL('index.html', base));
  globalThis.history = {pushState: (_, __, url) => setLocation(url), replaceState: (_, __, url) => setLocation(url)};
  globalThis.localStorage = {getItem: () => null, setItem() {}, removeItem() {}};
  globalThis.DOMParser = class {
    parseFromString(text) {
      return {title: text.match(/<title>(.*?)<\/title>/)?.[1] || '', body: {dataset: {documentId: text.match(/data-document-id="([^"]+)"/)?.[1] || ''}, childNodes: []}, querySelector: () => new Element()};
    }
  };
  globalThis.fetch = async (value, options = {}) => {
    const url = new URL(value);
    if (url.protocol === 'file:') {
      if (url.pathname.endsWith('site-config.json')) return response({owner: 'example', repo: 'wiki', branch: 'main'});
      if (url.pathname.endsWith('/')) url.pathname += 'index.html';
      const text = await readFile(url, 'utf8'); return {ok: true, status: 200, text: async () => text};
    }
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(options.headers.Authorization, 'Bearer ' + key);
    const path = url.pathname.replace('/repos/example/wiki', '');
    if (!path) return response({permissions: {push: true}});
    if (path === '/branches/main') return response({name: 'main'});
    if (path === '/contents/contenuti') return response(documents.map(doc => ({name: doc.id + '.json', type: 'file'})));
    if (path === '/contents/contenuti/.folders.json') return {ok: false, status: 404};
    const id = path.split('/').at(-1).replace(/\.json$/, '');
    const doc = documents.find(doc => doc.id === id); assert.ok(doc);
    return response({type: 'file', encoding: 'base64', sha: 'sha-' + id, content: Buffer.from(JSON.stringify(doc)).toString('base64')});
  };
  const mounting = import('../app.mjs'); await wait();
  const editorStyle = document.head.children.find(link => 'editorStyle' in link.dataset);
  assert.equal(main.children.length, 0, 'Non montare la vista prima del caricamento del CSS');
  await editorStyle.fire('load'); await mounting; await wait();
  assert.ok(editorStyle);
  assert.equal(editorStyle.disabled, false);
  assert.equal(editorStyle.href, new URL('admin/editor.css', base).href);
  assert.equal(main.children[0].children[0].textContent, 'Accedi');
  click(main.children[0].children[0]); await wait();
  assert.ok(location.pathname.endsWith('/accedi/'));
  document.getElementById('key').value = key;
  await document.getElementById('login-form').fire('submit'); await wait();
  assert.equal(document.getElementById('key').value, '');
  assert.equal(main.children[0].children[0].textContent, 'Raccolta');
  assert.ok(!main.children[0].children.some(el => el.textContent === 'Gestisci pagina'));
  click(main.children[0].children[0]); await wait();
  assert.ok(location.pathname.endsWith('/admin/'));
  assert.equal(editorStyle.disabled, false);
  assert.equal(document.head.children.filter(link => 'editorStyle' in link.dataset).length, 1);
  const row = document.getElementById('article-list').children.find(li => li.children.some(button => button.textContent === 'Funzioni'));
  assert.ok(row); await row.children.find(button => button.textContent === 'Funzioni').fire('click');
  assert.equal(document.getElementById('document-title').textContent, 'Funzioni');
  click(document.getElementById('open-page')); await wait();
  assert.ok(location.pathname.endsWith('/articoli/funzioni/index.html'));
  assert.deepEqual(main.children[0].children.map(el => el.textContent), ['Raccolta', 'Gestisci pagina', 'Esci']);
  await main.children[0].children[2].fire('click'); await wait();
  assert.equal(main.children[0].children[0].textContent, 'Accedi');
  assert.equal(fullNavigations, 0);
  assert.equal(editorStyle.disabled, false);
  console.log('Router verificato: lettura → accesso → lettura → editor → lettura → uscita, senza ricaricamenti o persistenza del token. DOM/API simulati.');
} finally {
  for (const [key, value] of originals) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
}
