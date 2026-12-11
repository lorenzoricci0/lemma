import {mountEditor} from '../admin/editor.mjs';
import {validateDocument, renderDocument, documentURL} from '../content.mjs';
const tex = await (await fetch('../examples/macro-e-ambienti.tex')).text();
const sample = {...validateDocument({id: 'norme', tex, filename: 'norme.tex', kind: 'article', group: 'Analisi/Spazi vettoriali'}), revision: 'review-1'};
let documents = new URLSearchParams(location.search).has('empty') ? [] : [sample];
let folders = ['Analisi/Spazi vettoriali', 'Geometria'];
const siteURL = path => new URL('../' + path, location.href).href;
const client = {
  namespace: 'local-review', get snapshot() { return structuredClone(documents); }, get folders() { return [...folders]; },
  async list() { return this.snapshot; },
  preview(doc) { doc = validateDocument(doc, documents); return {html: renderDocument(doc, documents, siteURL), url: documentURL(doc)}; },
  async save(doc) { const saved = {...validateDocument(doc, documents), revision: 'review-' + Date.now()}; documents = documents.filter(d => d.id !== doc.id).concat(saved); return saved; },
  async createFolder(name) { folders.push(name); },
  async removeFolder(name) { folders = folders.filter(path => path !== name); },
  async remove(id) { documents = documents.filter(doc => doc.id !== id); }, logout() {}
};
mountEditor({client, siteURL, navigate: url => location.assign(url), signal: new AbortController().signal});
