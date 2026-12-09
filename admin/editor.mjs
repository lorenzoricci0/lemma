export function mountEditor({client, navigate, siteURL, signal}) {
  const $ = id => document.getElementById(id);
  const title = $('title'), note = $('note'), body = $('body'), parent = $('parent');
  let docs = [], current = null, dirty = false, saving = false, timer, version = 0;
  let previewQueue = Promise.resolve();
  const draftKey = doc => 'mol-draft:' + client.namespace + ':' + (doc.id || ('new-' + doc.kind + '-' + doc.parent)) + (doc.section ? ':' + doc.section : '');

  function status(message, error = false) {
    $('save-status').textContent = message;
    $('save-status').classList.toggle('error', error);
  }

  function handleError(error) {
    if (error.status === 401 && !signal.aborted) {
      remember(); navigate(siteURL('accedi/?next=' + encodeURIComponent(location.href)), {replace: true});
    }
    return error;
  }

  function value() {
    return {...current, title: title.value, note: note.value, body: body.value, parent: parent.value || current.parent};
  }

  function remember() {
    if (!current) return;
    try { localStorage.setItem(draftKey(current), JSON.stringify(value())); }
    catch { status('Modifiche non salvate. Il recupero automatico non è disponibile: usa «Salva».'); }
  }

  function drawList() {
    const list = $('article-list');
    list.replaceChildren();
    const ordered = [...docs.filter(d => d.kind === 'home'), ...docs.filter(d => d.kind === 'article').flatMap(d => [d, ...docs.filter(e => e.parent === d.id)])];
    for (const doc of ordered) {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.textContent = doc.kind === 'home' ? 'Pagina principale' : doc.kind === 'exercises' ? 'Esercizi' : doc.title;
      button.title = doc.title;
      if (doc.kind === 'exercises') button.className = 'exercise-item';
      if (current?.id === doc.id) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { if (!saving) open(doc); });
      li.append(button); list.append(li);
    }
    $('connection-status').textContent = docs.length ? '' : 'Nessun articolo ancora.';
  }

  function open(doc) {
    if (dirty) remember();
    current = {...doc}; dirty = false;
    let recovered = false, stale = null;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey(doc)) || 'null');
      if (draft && draft.revision === doc.revision && typeof draft.body === 'string') {
        current = {...doc, title: draft.title, note: draft.note, body: draft.body};
        dirty = true; recovered = true;
      } else if (draft && typeof draft.body === 'string') stale = draft;
    } catch { /* Il salvataggio dei file resta disponibile senza localStorage. */ }
    title.value = current.title; note.value = current.note; body.value = current.body;
    parent.replaceChildren();
    for (const article of docs.filter(d => d.kind === 'article')) {
      const option = document.createElement('option'); option.value = article.id; option.textContent = article.title; parent.append(option);
    }
    parent.value = current.parent;
    $('parent-field').hidden = current.kind !== 'exercises';
    parent.disabled = true;
    $('fields').disabled = false; $('save').disabled = false;
    title.disabled = !!current.section; note.disabled = !!current.section;
    $('new-exercises').hidden = !!current.section || !current.id || current.kind !== 'article' || docs.some(d => d.parent === current.id);
    $('open-page').hidden = !current.url;
    if (current.url) $('open-page').href = siteURL(current.url);
    $('return-to-page').href = siteURL(current.url || 'index.html') + (current.section ? '#' + current.section : '');
    $('editor-title').textContent = current.section ? 'Sezione: ' + current.section_title : current.id ? current.title : (current.kind === 'exercises' ? 'Nuova pagina di esercizi' : 'Nuovo articolo');
    status(recovered ? 'Modifiche non salvate recuperate da questo browser.' : '');
    if (stale) {
      status('È presente una bozza basata su una versione precedente.');
      const restore = document.createElement('button'); restore.type = 'button'; restore.textContent = 'Recupera la bozza';
      restore.addEventListener('click', () => {
        if (!current.section) { title.value = stale.title; note.value = stale.note; }
        body.value = stale.body; changed();
      });
      $('save-status').append(restore);
    }
    drawList(); refreshPreview();
  }

  async function refreshPreview() {
    const ownVersion = ++version;
    if (!current || !title.value.trim() || !body.value.trim()) {
      $('preview').replaceChildren(); $('preview-status').textContent = 'Scrivi un titolo e un testo.'; return;
    }
    $('preview-status').textContent = 'Aggiornamento…';
    try {
      const result = client.preview(value(), siteURL);
      previewQueue = previewQueue.catch(() => {}).then(async () => {
        if (ownVersion !== version) return;
        if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
        if (ownVersion !== version) return;
        const rendered = new DOMParser().parseFromString(result.html, 'text/html').querySelector('main');
        // I link relativi sono risolti rispetto alla pagina dell’articolo, non al pannello.
        const base = siteURL(result.url);
        for (const link of rendered.querySelectorAll('a[href]')) link.href = new URL(link.getAttribute('href'), base).href;
        if (window.MathJax?.typesetClear) window.MathJax.typesetClear([$('preview')]);
        $('preview').replaceChildren(rendered);
        if (window.MathJax?.typesetPromise) {
          await window.MathJax.typesetPromise([$('preview')]);
          if (ownVersion === version) $('preview-status').textContent = '';
        } else {
          $('preview-status').textContent = 'Formule in sorgente: MathJax non è disponibile. Controlla la connessione e ricarica.';
        }
      });
      await previewQueue;
    } catch (error) {
      if (ownVersion === version) $('preview-status').textContent = error.message;
    }
  }

  function changed() {
    dirty = true; status('Modifiche non salvate.'); remember();
    // Invalida subito anche una risposta di anteprima ancora in viaggio.
    version++; clearTimeout(timer); timer = setTimeout(refreshPreview, 600);
  }

  for (const input of [title, note, body, parent]) input.addEventListener('input', changed);
  $('new-article').addEventListener('click', () => {
    open({id: '', title: '', note: '', body: '', kind: 'article', parent: ''}); title.focus();
  });
  $('new-exercises').addEventListener('click', () => {
    open({id: '', title: current.title + ': esercizi', note: '', body: '', kind: 'exercises', parent: current.id}); body.focus();
  });

  const inserts = {
    heading: ['\n\n## ', 'Titolo', '\n\n'],
    inline: ['\\(', 'x^2', '\\)'],
    display: ['\n\n\\[', 'f(x)=x^2', '\\]\n\n'],
    fraction: ['\\[\\frac{', 'x+1', '}{x-2}\\]'],
    link: ['[', 'testo', '](../funzioni/index.html)']
  };
  document.querySelectorAll('[data-insert]').forEach(button => button.addEventListener('click', () => {
    const [before, fallback, after] = inserts[button.dataset.insert];
    const start = body.selectionStart, selection = body.value.slice(start, body.selectionEnd) || fallback;
    body.setRangeText(before + selection + after, start, body.selectionEnd, 'end');
    body.focus(); body.setSelectionRange(start + before.length, start + before.length + selection.length); changed();
  }));

  $('article-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!current || saving) return;
    saving = true; $('save').disabled = true; $('fields').disabled = true;
    $('new-article').disabled = true; $('new-exercises').disabled = true; status('Salvataggio…');
    const previousKey = draftKey(current);
    try {
      const saved = await client.save(value());
      try { localStorage.removeItem(previousKey); } catch { /* Nessuna bozza locale. */ }
      dirty = false;
      // Il salvataggio è già riuscito anche se il successivo aggiornamento dell’elenco fallisce.
      const section = current.section;
      current = saved;
      docs = docs.filter(d => d.id !== saved.id).concat(saved);
      open(saved); status('Salvato su GitHub. Pubblicazione in corso.');
      if (section) {
        try { open(client.section(saved.id, section)); status('Salvato su GitHub. Pubblicazione in corso.'); }
        catch { status('Salvato. Riapri la sezione dalla pagina aggiornata.'); }
      }
    } catch (error) { handleError(error); status(error.message, true); }
    finally {
      saving = false; $('save').disabled = false; $('fields').disabled = false;
      $('new-article').disabled = false; $('new-exercises').disabled = false;
    }
  });

  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault(); if (current && !saving) $('article-form').requestSubmit();
    }
  }, {signal});
  window.addEventListener('beforeunload', event => { if (dirty) { remember(); event.preventDefault(); event.returnValue = ''; } }, {signal});
  client.list().then(async result => {
    if (signal.aborted) return;
    docs = result;
    const params = new URLSearchParams(location.search);
    if (params.get('new') === 'article') { $('new-article').click(); return; }
    if (params.get('id')) {
      const selected = docs.find(d => d.id === params.get('id'));
      if (selected) {
        if (params.get('section')) open(client.section(selected.id, params.get('section')));
        else open(selected);
        return;
      }
    }
    if (docs.length) open(docs.find(d => d.kind === 'home') || docs[0]);
    else { drawList(); $('new-article').click(); }
  }).catch(error => {
    if (signal.aborted) return;
    handleError(error);
    $('connection-status').textContent = error.message; $('connection-status').classList.add('error');
    $('new-article').disabled = true;
  });
  signal.addEventListener('abort', () => { version++; clearTimeout(timer); }, {once: true});
}
