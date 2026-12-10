import {sections, orderedPages, pageGroups, descendants, documentURL, insideMath} from '../content.mjs';

export function mountEditor({client, navigate, siteURL, signal}) {
  const $ = id => document.getElementById(id);
  const title = $('title'), note = $('note'), body = $('body'), parent = $('parent');
  const group = $('group'), order = $('order'), kind = $('kind'), scope = $('scope');
  let docs = [], current = null, dirty = false, saving = false, timer, version = 0;
  let previewQueue = Promise.resolve();
  const draftKey = doc => `lemma-draft:${client.namespace}:${doc.id || 'new-' + doc.parent}:${doc.section || 'all'}`;
  const status = (message, error = false) => { $('save-status').textContent = message; $('save-status').classList.toggle('error', error); };
  function handleError(error) {
    if (error.status === 401 && !signal.aborted) { remember(); navigate(siteURL('accedi/?next=' + encodeURIComponent(location.href)), {replace: true}); }
    status(error.message, true);
  }
  function value() {
    return {...current, title: title.value, note: note.value, body: body.value, parent: parent.value, group: group.value, order: Number(order.value), kind: kind.value};
  }
  function remember() {
    if (!current) return;
    try { localStorage.setItem(draftKey(current), JSON.stringify(value())); }
    catch { status('Il recupero della bozza non è disponibile. Usa «Salva».'); }
  }
  function siblings(page) {
    return orderedPages(docs).filter(d => d.parent === (page.parent || '') && (page.parent || d.group === (page.group || '')));
  }
  function controls() {
    const editingSection = !!current?.section;
    for (const field of [title, note, parent, group, order, kind]) field.disabled = editingSection;
    $('group-field').hidden = !!parent.value;
    body.required = current?.section !== '__intro';
    const peers = current?.id ? siblings(current) : [], index = peers.findIndex(d => d.id === current.id);
    $('move-up').disabled = saving || dirty || editingSection || index <= 0;
    $('move-down').disabled = saving || dirty || editingSection || index < 0 || index >= peers.length - 1;
    $('new-child').hidden = !current?.id;
    $('delete-page').hidden = !current?.id;
    scope.disabled = !current?.id || saving;
  }
  function drawList() {
    const list = $('article-list'); list.replaceChildren();
    const pages = orderedPages(docs);
    function add(page, depth) {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.textContent = page.title; button.title = page.title;
      button.style.setProperty('--depth', depth);
      if (current?.id === page.id) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { if (!saving) open(page); });
      li.append(button); list.append(li);
      for (const child of pages.filter(d => d.parent === page.id)) add(child, depth + 1);
    }
    for (const name of pageGroups(pages)) {
      const heading = document.createElement('li'); heading.className = 'library-group'; heading.textContent = name || 'Articoli'; list.append(heading);
      for (const page of pages.filter(d => !d.parent && d.group === name)) add(page, 0);
    }
    $('connection-status').textContent = pages.length ? '' : 'Nessuna pagina. Usa «Nuova pagina» per iniziare.';
  }
  function options() {
    parent.replaceChildren();
    const none = document.createElement('option'); none.value = ''; none.textContent = 'Nessuna — pagina principale'; parent.append(none);
    const excluded = current.id ? descendants(docs, current.id) : new Set();
    for (const page of orderedPages(docs).filter(d => !excluded.has(d.id))) {
      const option = document.createElement('option'); option.value = page.id; option.textContent = page.title; parent.append(option);
    }
    $('group-options').replaceChildren();
    for (const name of pageGroups(docs).filter(Boolean)) {
      const option = document.createElement('option'); option.value = name; $('group-options').append(option);
    }
    scope.replaceChildren();
    const all = document.createElement('option'); all.value = ''; all.textContent = 'Pagina intera'; scope.append(all);
    const complete = docs.find(d => d.id === current.id);
    for (const section of complete ? sections(complete.body) : []) {
      const option = document.createElement('option'); option.value = section.anchor; option.textContent = section.title; scope.append(option);
    }
    $('link-target').replaceChildren();
    const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Scegli una pagina'; $('link-target').append(placeholder);
    for (const page of orderedPages(docs)) {
      const option = document.createElement('option'); option.value = page.id; option.textContent = page.title; $('link-target').append(option);
    }
  }
  function open(doc) {
    if (dirty) remember();
    current = {...doc}; dirty = false;
    let recovered = false, stale = null;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey(doc)) || 'null');
      if (draft && typeof draft.body === 'string') {
        if (draft.revision === doc.revision) { current = {...doc, ...draft}; dirty = true; recovered = true; }
        else stale = draft;
      }
    } catch { /* Il salvataggio su GitHub resta disponibile. */ }
    options();
    title.value = current.title; note.value = current.note || ''; body.value = current.body;
    parent.value = current.parent || ''; group.value = current.group || ''; order.value = current.order ?? 100; kind.value = current.kind;
    scope.value = current.section || '';
    $('fields').disabled = false; $('save').disabled = false;
    $('open-page').hidden = !current.id;
    if (current.id) $('open-page').href = siteURL(documentURL(current));
    $('return-to-page').href = siteURL(current.id ? documentURL(current) : 'index.html') + (current.section && current.section !== '__intro' ? '#' + current.section : '');
    $('editor-title').textContent = current.section ? 'Sezione: ' + current.section_title : current.id ? current.title : 'Nuova pagina';
    status(recovered ? 'Bozza non salvata recuperata.' : '');
    if (stale) {
      status('È presente una bozza basata su una versione precedente.');
      const restore = document.createElement('button'); restore.type = 'button'; restore.textContent = 'Recupera bozza';
      restore.addEventListener('click', () => { body.value = stale.body; if (!current.section) { title.value = stale.title; note.value = stale.note || ''; } changed(); });
      $('save-status').append(restore);
    }
    controls(); drawList(); refreshPreview();
  }
  function blank() {
    current = null; dirty = false; version++; clearTimeout(timer);
    $('fields').disabled = true; $('save').disabled = true; $('open-page').hidden = true;
    $('new-child').hidden = true; $('delete-page').hidden = true;
    $('editor-title').textContent = 'Pagine'; $('preview').replaceChildren(); $('preview-status').textContent = '';
    title.value = ''; note.value = ''; body.value = ''; scope.replaceChildren();
    $('return-to-page').href = siteURL('index.html'); drawList();
  }
  function create(parentID = '') {
    const peers = orderedPages(docs).filter(d => d.parent === parentID && (parentID || !d.group));
    open({id: '', title: '', note: '', body: '', kind: 'article', parent: parentID, group: '', order: Math.max(0, ...peers.map(d => d.order)) + 1});
    title.focus();
  }
  async function refreshPreview() {
    const ownVersion = ++version;
    if (!current || !title.value.trim() || (!body.value.trim() && current.section !== '__intro')) {
      $('preview').replaceChildren(); $('preview-status').textContent = 'Scrivi titolo e testo.'; return;
    }
    $('preview-status').textContent = 'Aggiornamento…';
    try {
      const result = client.preview(value(), siteURL);
      previewQueue = previewQueue.catch(() => {}).then(async () => {
        if (ownVersion !== version || signal.aborted) return;
        if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
        if (ownVersion !== version || signal.aborted) return;
        const rendered = new DOMParser().parseFromString(result.html, 'text/html').querySelector('main');
        for (const link of rendered.querySelectorAll('a[href]')) link.href = new URL(link.getAttribute('href'), siteURL(result.url)).href;
        window.MathJax?.typesetClear?.([$('preview')]); $('preview').replaceChildren(rendered);
        if (window.MathJax?.typesetPromise) { await window.MathJax.typesetPromise([$('preview')]); if (ownVersion === version) $('preview-status').textContent = ''; }
        else $('preview-status').textContent = 'MathJax non disponibile: formule mostrate come sorgente.';
      });
      await previewQueue;
    } catch (error) { if (ownVersion === version) $('preview-status').textContent = error.message; }
  }
  function changed() {
    dirty = true; status('Modifiche non salvate.'); remember(); controls();
    version++; clearTimeout(timer); timer = setTimeout(refreshPreview, 400);
  }
  for (const field of [title, note, body, parent, group, order, kind]) field.addEventListener('input', () => {
    if (field === parent || field === group) {
      const peers = orderedPages(docs).filter(d => d.id !== current.id && d.parent === parent.value && (parent.value || d.group === group.value.trim()));
      order.value = Math.max(0, ...peers.map(d => d.order)) + 1;
    }
    changed();
  });
  scope.addEventListener('change', () => {
    const full = docs.find(d => d.id === current?.id);
    if (!full) return;
    try { open(scope.value ? client.section(full.id, scope.value) : full); } catch (error) { handleError(error); }
  });
  $('new-article').addEventListener('click', () => { if (!saving) create(); });
  $('new-child').addEventListener('click', () => { if (!saving && current?.id) create(current.id); });
  async function operation(callback) {
    if (saving) return;
    saving = true; $('save').disabled = true; $('fields').disabled = true;
    $('new-article').disabled = true; $('new-child').disabled = true; $('delete-page').disabled = true;
    status('Salvataggio…'); controls();
    try { await callback(); } catch (error) { handleError(error); }
    finally {
      saving = false; $('save').disabled = !current; $('fields').disabled = !current;
      $('new-article').disabled = false; $('new-child').disabled = false; $('delete-page').disabled = false;
      if (current) controls();
    }
  }
  $('article-form').addEventListener('submit', event => {
    event.preventDefault(); if (!current || saving) return;
    const payload = value(), key = draftKey(current), section = current.section;
    return operation(async () => {
      const saved = await client.save(payload);
      try { localStorage.removeItem(key); } catch { /* Memoria locale disabilitata. */ }
      dirty = false; docs = client.snapshot;
      open(section ? client.section(saved.id, section) : saved);
      status('Salvato su GitHub. Pubblicazione in corso.');
    });
  });
  for (const [id, direction] of [['move-up', -1], ['move-down', 1]]) $(id).addEventListener('click', () => {
    if (!current?.id || dirty) return;
    return operation(async () => { const moved = await client.move(current.id, direction); docs = client.snapshot; open(moved); status('Ordine salvato. Pubblicazione in corso.'); });
  });
  $('delete-page').addEventListener('click', () => {
    if (!current?.id || !window.confirm('Eliminare «' + current.title + '»? Le versioni precedenti resteranno nella cronologia GitHub.')) return;
    return operation(async () => { const id = current.id; await client.remove(id); docs = client.snapshot; dirty = false; blank(); status('Pagina eliminata. Pubblicazione in corso.'); });
  });
  const unwrap = text => text.trim().replace(/^(?:\\\(([\s\S]*)\\\)|\\\[([\s\S]*)\\\]|\$\$([\s\S]*)\$\$|\$([^$]*)\$)$/, (_, ...parts) => parts.slice(0, 4).find(p => p !== undefined));
  document.querySelectorAll('[data-insert]').forEach(button => button.addEventListener('click', () => {
    const start = body.selectionStart, end = body.selectionEnd;
    const selection = body.value.slice(start, end); let before, after, text;
    const mode = button.dataset.insert, inside = insideMath(body.value, start, end);
    if (mode === 'heading') { before = '\n\n## '; text = selection || 'Titolo'; after = '\n\n'; }
    else if (mode === 'link') {
      const page = docs.find(d => d.id === $('link-target').value);
      if (!page) { status('Scegli una pagina nel campo dei collegamenti.'); return; }
      before = '['; text = selection || page.title; after = `](../${page.id}/index.html)`;
    } else if (mode === 'fraction') { before = (inside ? '' : '\\[') + '\\frac{'; text = unwrap(selection) || 'a'; after = '}{b}' + (inside ? '' : '\\]'); }
    else {
      if (inside) { status('Il cursore è già all’interno di una formula.'); return; }
      before = mode === 'display' ? '\n\n\\[' : '\\('; text = unwrap(selection) || 'x^2'; after = mode === 'display' ? '\\]\n\n' : '\\)';
    }
    body.setRangeText(before + text + after, start, end, 'end'); body.focus();
    body.setSelectionRange(start + before.length, start + before.length + text.length); changed();
  }));
  document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (current && !saving) $('article-form').requestSubmit(); } }, {signal});
  window.addEventListener('beforeunload', event => { if (dirty) { remember(); event.preventDefault(); event.returnValue = ''; } }, {signal});
  client.list().then(result => {
    if (signal.aborted) return;
    docs = result;
    const params = new URLSearchParams(location.search), selected = docs.find(d => d.id === params.get('id'));
    if (params.get('new') === 'article') create();
    else if (selected) open(params.get('section') ? client.section(selected.id, params.get('section')) : selected);
    else blank();
  }).catch(error => { if (!signal.aborted) { handleError(error); $('connection-status').textContent = error.message; } });
  signal.addEventListener('abort', () => { version++; clearTimeout(timer); }, {once: true});
}
