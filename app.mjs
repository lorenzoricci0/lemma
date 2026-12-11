import {createRepositoryClient} from './github.mjs';
import {documentURL, renderDocument} from './content.mjs';
import {mountReader} from './wiki.mjs';
import {mountEditor} from './admin/editor.mjs';
import {mountLogin} from './accedi/accesso.mjs';

const base = new URL('./', import.meta.url);
const siteURL = path => new URL(path.replace(/^\//, ''), base).href;
let active = new AbortController(), navigation = 0;
let config;
try {
  const response = await fetch(siteURL('site-config.json'), {cache: 'no-store'});
  if (!response.ok) throw new Error();
  config = await response.json();
} catch { config = {owner: '', repo: '', branch: 'main'}; }
const client = createRepositoryClient(config);
let fixedHome;
try {
  const response = await fetch(siteURL('home.json'), {cache: 'no-store'});
  if (response.ok) fixedHome = await response.json();
} catch { /* La home pubblica rimane leggibile anche senza il sorgente statico. */ }
// Conserva gli URL della head quando pushState cambia il percorso.
for (const link of document.querySelectorAll('link[rel="stylesheet"][href]')) link.href = new URL(link.getAttribute('href'), location.href).href;
let editorStyle = document.querySelector('link[data-editor-style]');
const needsEditorStyle = !editorStyle;
if (needsEditorStyle) {
  editorStyle = document.createElement('link'); editorStyle.rel = 'stylesheet';
  editorStyle.dataset.editorStyle = '';
}
// Mantieni il CSS attivo e attendine il caricamento prima di montare le viste.
// Disabilitare un link ancora in caricamento può annullarne la richiesta.
editorStyle.href = siteURL('admin/editor.css');
editorStyle.disabled = false;
const editorStyleReady = new Promise(resolve => {
  if (editorStyle.sheet) { resolve(); return; }
  editorStyle.addEventListener('load', resolve, {once: true});
  editorStyle.addEventListener('error', resolve, {once: true});
});
if (needsEditorStyle) document.head.append(editorStyle);
await editorStyleReady;

function internal(value) {
  const url = new URL(value, location.href);
  return url.origin === base.origin && url.pathname.startsWith(base.pathname) ? url : null;
}

async function typeset() {
  if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
  if (window.MathJax?.typesetPromise) await window.MathJax.typesetPromise();
}

function mount() {
  const path = location.pathname.slice(base.pathname.length);
  const context = {client, navigate, siteURL, signal: active.signal, safeDestination: value => internal(value)?.href || siteURL('index.html')};
  if (path.startsWith('admin/')) {
    if (!client.authenticated) { navigate(siteURL('accedi/?next=' + encodeURIComponent(location.href)), {replace: true}); return; }
    mountEditor(context);
  } else if (path.startsWith('accedi/')) mountLogin(context);
  else mountReader(context);
  typeset().catch(() => { /* Il testo resta leggibile se il CDN matematico non è disponibile. */ });
}

async function navigate(value, {replace = false, pop = false} = {}) {
  const target = internal(value);
  if (!target) { location.assign(value); return; }
  const ownNavigation = ++navigation;
  try {
    const canonical = path => path.endsWith('/') ? path + 'index.html' : path;
    const cached = [ ...(client.authenticated && client.loaded && fixedHome ? [fixedHome] : []), ...client.snapshot ].find(doc => canonical(new URL(documentURL(doc), base).pathname) === canonical(target.pathname));
    let parsed;
    if (cached) {
      parsed = new DOMParser().parseFromString('<!doctype html><title></title><body>' + renderDocument(cached, client.snapshot, siteURL), 'text/html');
      parsed.title = cached.kind === 'home' ? cached.title : cached.title + ' — Lemma'; parsed.body.dataset.documentId = cached.id;
    } else {
      const response = await fetch(target.href, {cache: 'no-store'});
      if (!response.ok) throw new Error('Pagina non ancora disponibile. Se hai appena salvato, attendi la pubblicazione di GitHub Pages.');
      parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
    }
    if (ownNavigation !== navigation) return;
    active.abort(); active = new AbortController();
    if (window.MathJax?.typesetClear) window.MathJax.typesetClear();
    document.body.replaceChildren(...parsed.body.childNodes);
    document.body.dataset.documentId = parsed.body.dataset.documentId || '';
    document.title = parsed.title;
    if (!pop) history[replace ? 'replaceState' : 'pushState']({}, '', target.href);
    mount();
    if (target.hash) document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView();
    else window.scrollTo(0, 0);
  } catch (error) {
    if (ownNavigation !== navigation) return;
    const message = document.createElement('p'); message.setAttribute('role', 'alert'); message.textContent = error.message;
    (document.querySelector('main') || document.body).prepend(message);
  }
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest('a[href]');
  if (!anchor || anchor.target || anchor.hasAttribute('download') || anchor.closest('.editor-preview')) return;
  const target = internal(anchor.href);
  if (!target || (!target.pathname.endsWith('.html') && !target.pathname.endsWith('/'))) return;
  if (target.pathname === location.pathname && target.search === location.search && target.hash) return;
  event.preventDefault(); navigate(target.href);
});
window.addEventListener('popstate', () => navigate(location.href, {pop: true}));
mount();
