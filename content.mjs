const ID = /^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/;
const MATH_SOURCE = String.raw`\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)[^\n$]+\$`;
const headingPattern = /^(#{2,3})[ \t]+(.+?)(?:[ \t]+\{#([a-z0-9-]+)\})?[ \t]*$/;
export const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;'}[char]));
export const slug = value => value.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function validateDocument(input, documents = []) {
  const doc = Object.fromEntries(['id', 'title', 'note', 'kind', 'parent', 'body'].map(key => [key, input[key] ?? '']));
  if (Object.values(doc).some(value => typeof value !== 'string')) throw new Error('Documento non valido.');
  doc.title = doc.title.trim(); doc.note = doc.note.trim(); doc.body = doc.body.replace(/\r\n?/g, '\n');
  if (!doc.title || doc.title.length > 200 || doc.note.length > 500) throw new Error('Inserisci un titolo di massimo 200 caratteri. Nota: massimo 500 caratteri.');
  if (!doc.body.trim()) throw new Error('Il testo è vuoto.');
  if (!['article', 'exercises', 'home'].includes(doc.kind)) throw new Error('Tipo di pagina non valido.');
  if (doc.kind === 'exercises') {
    if (!documents.some(d => d.id === doc.parent && d.kind === 'article')) throw new Error('Articolo di appartenenza non trovato.');
    const expected = doc.parent + '--esercizi';
    if (doc.id && doc.id !== expected) throw new Error('La pagina di esercizi non può cambiare articolo.');
    doc.id = expected;
  } else {
    doc.parent = ''; doc.id ||= slug(doc.title);
  }
  if (!ID.test(doc.id) || doc.id.length > 160 || (doc.kind === 'home') !== (doc.id === 'home')) throw new Error('Identificativo della pagina non valido.');
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 1024 * 1024) throw new Error('Documento troppo grande (massimo 1 MB).');
  return doc;
}

export function documentURL(doc) {
  return doc.kind === 'home' ? 'index.html' : `articoli/${doc.kind === 'exercises' ? doc.parent : doc.id}/${doc.kind === 'exercises' ? 'esercizi.html' : 'index.html'}`;
}

export function sections(source) {
  const spans = [...source.matchAll(new RegExp(MATH_SOURCE, 'g'))].map(m => [m.index, m.index + m[0].length]);
  const matches = [...source.matchAll(new RegExp(headingPattern.source, 'gm'))].filter(m => !spans.some(([start, end]) => start <= m.index && m.index < end));
  const used = new Set();
  return matches.map((match, index) => {
    const [, hashes, title, explicit] = match;
    const base = explicit || slug(title) || 'sezione'; let anchor = base, count = 2;
    while (used.has(anchor)) anchor = `${base}-${count++}`;
    used.add(anchor);
    const next = matches.slice(index + 1).find(m => m[1].length <= hashes.length);
    return {anchor, title, start: match.index, end: next ? next.index : source.length, level: hashes.length};
  });
}

export function sectionDocument(doc, anchor) {
  const section = sections(doc.body).find(s => s.anchor === anchor);
  if (!section) throw new Error('Sezione non trovata. Riapri la pagina aggiornata.');
  return {...doc, section: anchor, section_title: section.title, body: doc.body.slice(section.start, section.end).trimEnd()};
}

export function mergeSection(original, payload) {
  const section = sections(original.body).find(s => s.anchor === payload.section);
  if (!section) throw new Error('Sezione non trovata.');
  const text = payload.body.trim(), heading = text.split('\n')[0].match(headingPattern);
  if (!heading || heading[1].length !== section.level) throw new Error('Conserva il titolo iniziale della sezione con lo stesso livello di ##.');
  const replacement = `${heading[1]} ${heading[2]} {#${section.anchor}}` + text.slice(heading[0].length);
  return {...original, body: original.body.slice(0, section.start) + replacement + '\n\n' + original.body.slice(section.end)};
}

export function renderMarkdown(source) {
  const formulas = [];
  source = source.replace(/\x00/g, '').replace(new RegExp(MATH_SOURCE, 'g'), formula => {
    formulas.push(formula); return `\x00M${formulas.length - 1}\x00`;
  });
  const restore = text => text.replace(/\x00M(\d+)\x00/g, (_, n) => formulas[Number(n)]);
  function inline(text) {
    text = escapeHTML(text).replace(/\[([^\]\n]+)\]\(([^\s)]+)\)/g, (_, label, url) => {
      const decoded = url.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      if (/^[\x00-\x20]*[a-z][a-z0-9+.-]*:/i.test(decoded) && !/^https?:/i.test(decoded) || decoded.startsWith('//') || /[\\\x00-\x1f]/.test(decoded)) return label;
      return `<a href="${url}">${label}</a>`;
    });
    return text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  }
  const output = [], paragraph = [], items = [], used = new Set(); let listType;
  const flushParagraph = () => { if (paragraph.length) { output.push('<p>' + inline(paragraph.join(' ')) + '</p>'); paragraph.length = 0; } };
  const flushList = () => { if (items.length) { output.push(`<${listType}>\n` + items.map(item => '<li>' + inline(item) + '</li>').join('\n') + `\n</${listType}>`); items.length = 0; } };
  for (const line of source.split('\n')) {
    const heading = line.match(headingPattern), item = line.match(/^\s*(?:([-*])|\d+\.)\s+(.+)/);
    if (!line.trim()) { flushParagraph(); flushList(); }
    else if (heading) {
      flushParagraph(); flushList();
      const [, hashes, title, explicit] = heading;
      const base = explicit || slug(restore(title)) || 'sezione'; let anchor = base, count = 2;
      while (used.has(anchor)) anchor = `${base}-${count++}`;
      used.add(anchor); output.push(`<h${hashes.length} id="${anchor}">${inline(title)}</h${hashes.length}>`);
    } else if (item) {
      flushParagraph(); const kind = item[1] ? 'ul' : 'ol';
      if (listType !== kind) { flushList(); listType = kind; } items.push(item[2]);
    } else { flushList(); paragraph.push(line.trim()); }
  }
  flushParagraph(); flushList();
  return output.join('\n').replace(/\x00M(\d+)\x00/g, (_, n) => escapeHTML(formulas[Number(n)]));
}

export function articleListing(documents) {
  const articles = documents.filter(d => d.kind === 'article');
  const links = articles.map(d => `<li><a href="${documentURL(d)}">${escapeHTML(d.title)}</a></li>`);
  for (const [id, title] of [['limiti', 'Limiti e continuità'], ['derivate', 'Derivate e studio di funzione'], ['integrali', 'Integrali']]) {
    if (!articles.some(d => d.id === id)) links.push(`<li>${title} <span class="muted">(da sviluppare)</span></li>`);
  }
  return '<ul class="article-list">\n' + links.join('\n') + '\n</ul>';
}

export function renderDocument(doc, documents, siteURL) {
  let related = '';
  if (doc.kind === 'exercises') {
    const parent = documents.find(d => d.id === doc.parent);
    related = `<a href="${siteURL(documentURL(parent))}">${escapeHTML(parent.title)}</a>`;
  } else if (documents.some(d => d.kind === 'exercises' && d.parent === doc.id)) related = `<a href="${siteURL(`articoli/${doc.id}/esercizi.html`)}">Esercizi</a>`;
  let text = renderMarkdown(doc.body);
  if (doc.kind === 'home') text = text.replace('<p>{{articoli}}</p>', articleListing(documents));
  return `<main class="content"><header class="article-header"><nav class="article-nav" aria-label="Navigazione dell’articolo"><a class="back" href="${siteURL('index.html')}" aria-label="Pagina principale">∞</a>${related}</nav><h1>${escapeHTML(doc.title)}</h1>${doc.note ? '<p class="post-date muted">' + escapeHTML(doc.note) + '</p>' : ''}</header><article>${text}</article></main>`;
}
