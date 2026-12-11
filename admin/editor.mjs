import {documentURL, orderedPages, slug} from '../content.mjs';
import {importTeX} from './tex.mjs';

export function mountEditor({client, navigate, siteURL, signal}) {
  const $ = id => document.getElementById(id);
  const key = 'lemma-files:' + client.namespace;
  let docs = [], current = null, folder = '', ready = false, busy = false, reading = false, replace = false, version = 0;
  let previewQueue = Promise.resolve(), previewValid = false;
  const drafts = new Map(), collapsed = new Set();
  const status = (message = '', error = false) => { $('save-status').textContent = message; $('save-status').classList.toggle('error', error); };
  const pages = () => orderedPages([...docs.filter(doc => !drafts.has(doc.id)), ...drafts.values()]);
  function folderOf(doc) {
    const visited = new Set();
    while (doc.parent && !visited.has(doc.id)) { visited.add(doc.id); const parent = docs.find(page => page.id === doc.parent); if (!parent) break; doc = parent; }
    return doc.group || '';
  }
  function folders() {
    const result = new Set(['', ...client.folders, ...pages().map(folderOf)]);
    for (const name of [...result]) {
      const parts = name.split('/');
      for (let i = 1; i < parts.length; i++) result.add(parts.slice(0, i).join('/'));
    }
    return [...result].sort((a, b) => a.localeCompare(b, 'it'));
  }
  function persist() {
    try { localStorage.setItem(key, JSON.stringify([...drafts.values()])); }
    catch { status('La bozza resta in questa scheda. Il recupero dopo la chiusura non è disponibile.', true); }
  }
  function controls() {
    for (const id of ['upload', 'choose-file', 'new-folder', 'tex-file', 'replace-file', 'move-file', 'delete-file', 'delete-folder', 'confirm-move', 'discard-draft', 'logout']) $(id).disabled = busy || reading || !ready;
    $('publish').disabled = busy || reading || !current || !drafts.has(current.id) || !previewValid;
    $('discard-draft').hidden = !current || !drafts.has(current.id);
    $('download-file').disabled = !current?.tex;
  }
  function drawList() {
    const list = $('article-list'); list.replaceChildren();
    const all = pages(), names = folders(), query = $('page-search').value.trim().toLocaleLowerCase();
    function dropTarget(element, name) {
      element.addEventListener('dragover', event => { if (!busy && [...event.dataTransfer.types].includes('text/lemma-file')) { event.preventDefault(); element.classList.add('drop-target'); } });
      element.addEventListener('dragleave', () => element.classList.remove('drop-target'));
      element.addEventListener('drop', event => {
        element.classList.remove('drop-target');
        const page = all.find(doc => doc.id === event.dataTransfer.getData('text/lemma-file'));
        if (!page || busy) return;
        event.preventDefault(); event.stopPropagation(); stageMove(page, name);
      });
    }
    function branch(name, depth) {
      const entries = all.filter(doc => folderOf(doc) === name && (!query || (doc.title + ' ' + (doc.filename || '') + ' ' + name).toLocaleLowerCase().includes(query)));
      const children = names.filter(child => child && child !== name && (child.includes('/') ? child.slice(0, child.lastIndexOf('/')) : '') === name);
      const relevant = !query || name.toLocaleLowerCase().includes(query) || all.some(doc => (folderOf(doc) === name || folderOf(doc).startsWith(name ? name + '/' : '')) && (doc.title + ' ' + (doc.filename || '') + ' ' + folderOf(doc)).toLocaleLowerCase().includes(query)) || names.some(child => child.startsWith(name ? name + '/' : '') && child.toLocaleLowerCase().includes(query));
      if (!relevant) return;
      const li = document.createElement('li'); li.className = 'explorer-row folder-row'; li.style.setProperty('--depth', depth);
      const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'disclosure'; toggle.textContent = collapsed.has(name) ? '▸' : '▾';
      toggle.setAttribute('aria-label', (collapsed.has(name) ? 'Apri ' : 'Chiudi ') + (name || 'Raccolta')); toggle.setAttribute('aria-expanded', String(!collapsed.has(name)));
      toggle.addEventListener('click', () => { collapsed.has(name) ? collapsed.delete(name) : collapsed.add(name); drawList(); });
      const button = document.createElement('button'); button.type = 'button'; button.className = 'entry'; button.textContent = name.split('/').at(-1) || 'Raccolta';
      if (folder === name && !current) button.setAttribute('aria-current', 'location');
      button.addEventListener('click', () => { if (!busy && !reading) { folder = name; current = null; show(); } });
      dropTarget(button, name); li.append(toggle, button); list.append(li);
      if (collapsed.has(name) && !query) return;
      for (const child of children) branch(child, depth + 1);
      for (const doc of entries) {
        const li = document.createElement('li'), button = document.createElement('button');
        li.className = 'explorer-row'; li.style.setProperty('--depth', depth + 1);
        button.type = 'button'; button.className = 'entry' + (drafts.has(doc.id) ? ' pending' : ''); button.textContent = doc.filename || doc.title;
        button.title = doc.title + (drafts.has(doc.id) ? ' — da pubblicare' : ''); button.draggable = true;
        button.addEventListener('dragstart', event => { event.dataTransfer.setData('text/lemma-file', doc.id); event.dataTransfer.effectAllowed = 'move'; });
        if (current?.id === doc.id) button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => { if (!busy && !reading) { current = doc; folder = folderOf(doc); show(); } });
        li.append(button); list.append(li);
      }
    }
    branch('', 0);
    $('connection-status').textContent = all.length ? `${all.length} ${all.length === 1 ? 'pagina' : 'pagine'}${drafts.size ? ' · ' + drafts.size + ' da pubblicare' : ''}` : 'La raccolta è vuota.';
    $('folder-options').replaceChildren();
    for (const name of names) { const option = document.createElement('option'); option.value = name; $('folder-options').append(option); }
  }
  function show() {
    version++; previewValid = false;
    $('breadcrumb').textContent = ['Raccolta', folder].filter(Boolean).join(' / ');
    $('document-title').textContent = current?.title || (folder ? folder.split('/').at(-1) : 'Le tue pagine, da un file.');
    $('file-actions').hidden = !current;
    $('folder-actions').hidden = !!current || !folder;
    $('empty-state').hidden = !!current; $('preview-region').hidden = !current;
    $('move-panel').hidden = true; $('folder-panel').hidden = true;
    $('file-name').textContent = current?.filename || (current ? 'Pagina precedente' : '');
    const saved = current && docs.find(doc => doc.id === current.id);
    $('open-page').hidden = !saved;
    if (saved) $('open-page').href = siteURL(documentURL(saved));
    status(current ? drafts.has(current.id) ? 'Da pubblicare. Il sorgente originale è conservato nella bozza.' : current.tex ? 'Pubblicata. Sostituisci il file per aggiornarla.' : 'Pagina precedente: carica un .tex con «Sostituisci» per aggiornarla.' : '');
    drawList(); controls();
    if (current) renderPreview();
    else { window.MathJax?.typesetClear?.([$('preview')]); $('preview').replaceChildren(); }
  }
  async function renderPreview() {
    const ownVersion = ++version, payload = {...current};
    try {
      const result = client.preview(payload, siteURL);
      previewQueue = previewQueue.catch(() => {}).then(async () => {
        if (signal.aborted || ownVersion !== version) return;
        if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
        if (signal.aborted || ownVersion !== version) return;
        const main = new DOMParser().parseFromString(result.html, 'text/html').querySelector('main');
        window.MathJax?.typesetClear?.([$('preview')]); $('preview').replaceChildren(main);
        if (window.MathJax?.typesetPromise) await window.MathJax.typesetPromise([$('preview')]);
        if (signal.aborted || ownVersion !== version) return;
        const mathError = $('preview').querySelector('[data-mjx-error], mjx-merror');
        if (mathError) throw new Error('Una formula non viene interpretata. Controlla il .tex e sostituisci il file.');
        previewValid = true; controls();
        if (!window.MathJax?.typesetPromise) status('Formule mostrate come sorgente: il motore matematico non è disponibile.');
      });
      await previewQueue;
    } catch (error) { if (ownVersion === version && !signal.aborted) { previewValid = false; controls(); status(error.message, true); } }
  }
  function choose(replacement = false) { if (busy || reading || !ready) return; replace = replacement; $('tex-file').click(); }
  async function importFile(files, replacement = false) {
    if (!ready || busy || reading) return;
    if (files.length !== 1) { status('Scegli un solo file .tex per volta.', true); return; }
    const file = files[0], previous = replacement ? current : null, destination = folder;
    reading = true; controls();
    try {
      if (!/^[^/\\\x00-\x1f]+\.tex$/i.test(file.name)) throw new Error('Scegli un file .tex.');
      if (file.size > 500 * 1024) throw new Error('Il file supera il limite di 500 KB.');
      const tex = await file.text(), imported = importTeX(tex, file.name);
      if (signal.aborted) return;
      let id = previous?.id || slug(file.name.replace(/\.tex$/i, '')) || slug(imported.title);
      if (!id || id === 'home') id = 'pagina';
      if (!previous) { const base = id; let number = 2; while (pages().some(doc => doc.id === id)) id = base + '-' + number++; }
      current = {...previous, ...imported, id, filename: file.name, tex, note: previous?.note || '', group: destination, parent: previous?.parent || '', kind: previous?.kind || 'article', order: previous?.order ?? 100};
      drafts.set(id, current); persist(); show();
    } catch (error) { if (!signal.aborted) status(error.message, true); }
    finally { reading = false; $('tex-file').value = ''; controls(); }
  }
  function stageMove(doc, destination) {
    if (busy || reading) return;
    current = {...doc, group: destination, parent: '', kind: 'article'}; folder = destination;
    drafts.set(doc.id, current); persist(); show();
    status('Spostamento pronto. Premi «Pubblica» per confermarlo.');
  }
  async function operation(callback) {
    if (busy || reading || !ready) return;
    busy = true; controls();
    try { await callback(); }
    catch (error) {
      if (signal.aborted) return;
      status(error.message, true);
      if (error.status === 401) navigate(siteURL('accedi/?next=' + encodeURIComponent(siteURL('admin/'))), {replace: true});
    } finally { busy = false; if (!signal.aborted) controls(); }
  }
  $('upload').addEventListener('click', () => choose());
  $('choose-file').addEventListener('click', () => choose());
  $('replace-file').addEventListener('click', () => choose(true));
  $('tex-file').addEventListener('change', event => importFile(event.target.files, replace));
  $('tex-drop').addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) { event.preventDefault(); $('tex-drop').classList.add('dragging'); } });
  $('tex-drop').addEventListener('dragleave', () => $('tex-drop').classList.remove('dragging'));
  $('tex-drop').addEventListener('drop', event => { event.preventDefault(); $('tex-drop').classList.remove('dragging'); if (event.dataTransfer.files.length) importFile(event.dataTransfer.files); });
  $('page-search').addEventListener('input', drawList);
  $('publish').addEventListener('click', () => {
    if (!current || !drafts.has(current.id) || !previewValid) return;
    const payload = {...current};
    return operation(async () => {
      status('Pubblicazione…');
      const saved = await client.save(payload);
      if (signal.aborted) return;
      drafts.delete(payload.id); persist(); docs = client.snapshot; current = saved; show();
      status('Salvata su GitHub. Il sito si aggiornerà al termine della pubblicazione.');
    });
  });
  $('download-file').addEventListener('click', () => {
    if (!current?.tex) return;
    const url = URL.createObjectURL(new Blob([current.tex], {type: 'text/x-tex;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = current.filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('move-file').addEventListener('click', () => { $('move-panel').hidden = false; $('destination').value = folder; $('destination').focus(); });
  $('cancel-move').addEventListener('click', () => { $('move-panel').hidden = true; });
  const cleanFolder = value => {
    const parts = value.split('/').map(part => part.trim()).filter(Boolean);
    if (parts.some(part => part === '.' || part === '..') || value.length > 100 || /[\x00-\x1f\\]/.test(value)) throw new Error('Usa un percorso di massimo 100 caratteri, separando le cartelle con /.');
    return parts.join('/');
  };
  $('confirm-move').addEventListener('click', () => { try { if (current) stageMove(current, cleanFolder($('destination').value)); } catch (error) { status(error.message, true); } });
  $('new-folder').addEventListener('click', () => { $('folder-panel').hidden = false; $('folder-name').value = folder ? folder + '/' : ''; $('folder-name').focus(); });
  $('cancel-folder').addEventListener('click', () => { $('folder-panel').hidden = true; });
  $('folder-form').addEventListener('submit', event => {
    event.preventDefault(); let name;
    try { name = cleanFolder($('folder-name').value); if (!name) throw new Error('Inserisci il nome della cartella.'); } catch (error) { status(error.message, true); return; }
    return operation(async () => { await client.createFolder(name); if (signal.aborted) return; folder = name; current = null; collapsed.delete(name); show(); status('Cartella creata.'); });
  });
  $('delete-folder').addEventListener('click', () => {
    if (!folder || current || busy || reading || !ready) return;
    const name = folder;
    const contains = path => path === name || path.startsWith(name + '/');
    if (folders().some(path => path.startsWith(name + '/')) || [...docs, ...drafts.values()].some(doc => contains(folderOf(doc)))) {
      status('La cartella contiene pagine, bozze o sottocartelle. Spostale o eliminale prima; pubblica gli spostamenti delle pagine.', true);
      return;
    }
    if (!window.confirm('Eliminare la cartella vuota «' + name + '»?')) return;
    return operation(async () => {
      await client.removeFolder(name);
      if (signal.aborted) return;
      docs = client.snapshot; collapsed.delete(name);
      folder = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
      show(); status('Cartella eliminata.');
    });
  });
  $('discard-draft').addEventListener('click', () => {
    if (!current || busy || reading) return;
    if (!window.confirm('Scartare la bozza? La versione pubblicata rimane disponibile.')) return;
    const id = current.id; drafts.delete(id); persist(); current = docs.find(doc => doc.id === id) || null; show();
  });
  $('delete-file').addEventListener('click', () => {
    if (!current || busy || !window.confirm('Eliminare «' + (current.filename || current.title) + '»?')) return;
    const id = current.id;
    return operation(async () => {
      if (docs.some(doc => doc.id === id)) await client.remove(id);
      if (signal.aborted) return;
      drafts.delete(id); persist(); docs = client.snapshot; current = null; show(); status('Pagina eliminata.');
    });
  });
  $('logout').addEventListener('click', () => { client.logout(); navigate(siteURL('index.html'), {replace: true}); });
  window.addEventListener('beforeunload', event => { if (busy || reading) { event.preventDefault(); event.returnValue = ''; } }, {signal});
  client.list().then(result => {
    if (signal.aborted) return;
    docs = result; ready = true;
    try {
      const recovered = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(recovered)) for (const doc of recovered) { try { client.preview(doc, siteURL); drafts.set(doc.id, doc); } catch { /* Una bozza invalida non blocca la raccolta. */ } }
    } catch { /* Memoria locale non disponibile. */ }
    const selected = new URLSearchParams(location.search).get('id');
    current = pages().find(doc => doc.id === selected) || [...drafts.values()][0] || null;
    if (current) folder = folderOf(current);
    show();
    if (drafts.size) status('Bozze non pubblicate recuperate. I file segnati con un punto sono da pubblicare.');
  }).catch(error => { if (!signal.aborted) { status(error.message, true); $('connection-status').textContent = 'Raccolta non disponibile.'; } });
  signal.addEventListener('abort', () => { version++; }, {once: true});
}
