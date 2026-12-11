import {validateDocument, documentURL, sectionDocument, mergeSection, renderDocument, orderedPages} from './content.mjs';

export function createRepositoryClient(config, fetcher = globalThis.fetch.bind(globalThis)) {
  let token = '', documents = [], loaded = false, folders = [], folderRevision;
  const configured = /^[a-z0-9-]+$/i.test(config.owner || '') && /^[a-z0-9_.-]+$/i.test(config.repo || '') && !!config.branch;
  const repositoryPath = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const encode = text => {
    const bytes = new TextEncoder().encode(text); let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const decode = content => new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), c => c.charCodeAt(0)));

  async function request(path, {method = 'GET', data, credential = token, missing = false} = {}) {
    if (!configured) throw new Error('Il sito non è ancora collegato al repository GitHub.');
    if (!credential) { const error = new Error('Accedi con il token GitHub.'); error.status = 401; throw error; }
    let response;
    try {
      response = await fetcher('https://api.github.com' + repositoryPath + path, {
        method, cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: {Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + credential, 'X-GitHub-Api-Version': '2022-11-28', ...(data ? {'Content-Type': 'application/json'} : {})},
        ...(data ? {body: JSON.stringify(data)} : {})
      });
    } catch { throw new Error('GitHub non è raggiungibile. Le modifiche non salvate restano nella bozza.'); }
    if (missing && response.status === 404) return null;
    if (!response.ok) {
      const messages = {
        401: 'Token non valido o scaduto. Accedi nuovamente.',
        403: 'GitHub ha rifiutato la richiesta. Controlla il permesso Contents: Read and write, la scadenza del token e i limiti delle API.',
        404: 'Repository o branch non raggiungibile. Controlla la configurazione e i repository autorizzati dal token.',
        409: 'La pagina è stata modificata altrove. Riaprila prima di salvare; la tua bozza è conservata.',
        422: 'GitHub non ha accettato il salvataggio: il nome può essere già presente oppure il branch può essere protetto.',
        429: 'Troppe richieste a GitHub. Attendi prima di riprovare.'
      };
      if (response.status === 401) { token = ''; documents = []; folders = []; folderRevision = undefined; loaded = false; }
      const error = new Error(messages[response.status] || 'Operazione GitHub non riuscita. Riprova.'); error.status = response.status; throw error;
    }
    return response.json();
  }

  const filePath = id => '/contents/contenuti/' + encodeURIComponent(id) + '.json';
  async function read(id, missing = false) {
    const file = await request(filePath(id) + '?ref=' + encodeURIComponent(config.branch), {missing});
    if (!file) return null;
    if (file.type !== 'file' || file.encoding !== 'base64' || typeof file.content !== 'string') throw new Error('Sorgente non leggibile nel repository.');
    const doc = JSON.parse(decode(file.content));
    if (doc.id !== id) throw new Error('Identificativo del sorgente non coerente con il nome del file.');
    if (typeof doc.body === 'string') doc.body = doc.body.replace(/\r\n?/g, '\n');
    return {...doc, revision: file.sha, url: documentURL(doc)};
  }
  const clone = value => structuredClone(value);
  const conflict = () => { const error = new Error('La pagina esiste già o è stata modificata altrove. Riaprila prima di salvare; la tua bozza è conservata.'); error.status = 409; return error; };

  function folderPaths(names) {
    const result = new Set();
    for (const name of names.filter(Boolean)) {
      const parts = name.split('/');
      for (let i = 1; i <= parts.length; i++) result.add(parts.slice(0, i).join('/'));
    }
    return [...result].sort();
  }
  function pageFolder(doc) {
    const seen = new Set();
    while (doc.parent && !seen.has(doc.id)) {
      seen.add(doc.id); const parent = documents.find(page => page.id === doc.parent);
      if (!parent) break;
      doc = parent;
    }
    return doc.group || '';
  }
  async function saveFolders(next, message) {
    const result = await request('/contents/contenuti/.folders.json', {method: 'PUT', data: {
      message, content: encode(JSON.stringify(next, null, 2) + '\n'), branch: config.branch,
      ...(folderRevision ? {sha: folderRevision} : {})
    }});
    folders = next; folderRevision = result.content.sha;
    return [...folders];
  }

  return {
    get configured() { return configured; },
    get authenticated() { return !!token; },
    get loaded() { return loaded; },
    get namespace() { return `${config.owner}/${config.repo}/${config.branch}`; },
    get folders() { return [...folders]; },
    get snapshot() { return clone(documents); },
    async login(candidate) {
      candidate = candidate.trim();
      if (!candidate || candidate.length > 1024) throw new Error('Inserisci il token GitHub.');
      const repository = await request('', {credential: candidate});
      if (repository.permissions?.push === false) throw new Error('Questo account non ha accesso in scrittura al repository.');
      await request('/branches/' + encodeURIComponent(config.branch), {credential: candidate});
      token = candidate; documents = []; folders = []; folderRevision = undefined; loaded = false;
    },
    logout() { token = ''; documents = []; folders = []; folderRevision = undefined; loaded = false; },
    async list() {
      const files = await request('/contents/contenuti?ref=' + encodeURIComponent(config.branch));
      if (!Array.isArray(files)) throw new Error('Cartella dei contenuti non valida.');
      const names = files.filter(f => f.type === 'file' && f.name !== 'home.json' && /^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*\.json$/.test(f.name)).map(f => f.name.slice(0, -5)).sort();
      const loadedDocs = await Promise.all(names.map(id => read(id)));
      documents = loadedDocs.map(doc => ({...validateDocument(doc, loadedDocs), revision: doc.revision, url: documentURL(doc)}));
      const folderFile = await request('/contents/contenuti/.folders.json?ref=' + encodeURIComponent(config.branch), {missing: true});
      if (folderFile) {
        const names = JSON.parse(decode(folderFile.content));
        if (!Array.isArray(names) || names.some(name => typeof name !== 'string')) throw new Error('Elenco delle cartelle non valido.');
        folders = names; folderRevision = folderFile.sha;
      } else { folders = []; folderRevision = undefined; }
      // I dati della raccolta sono stati caricati, anche quando non contiene pagine.
      loaded = true;
      return clone(documents);
    },
    async createFolder(name) {
      if (typeof name !== 'string' || !name || name.length > 100 || name.split('/').some(part => !part.trim() || part === '.' || part === '..') || /[\\\x00-\x1f]/.test(name)) throw new Error('Percorso della cartella non valido.');
      return saveFolders(folderPaths([...folders, name]), 'Crea cartella ' + name);
    },
    async removeFolder(name) {
      if (typeof name !== 'string' || !name) throw new Error('La raccolta principale non è eliminabile.');
      // Controlla la versione corrente, anche se la cartella è cambiata altrove.
      await this.list();
      const names = folderPaths([...folders, ...documents.map(pageFolder)]);
      if (!names.includes(name)) throw new Error('Cartella non trovata. Riapri la raccolta.');
      if (names.some(path => path.startsWith(name + '/')) || documents.some(doc => pageFolder(doc) === name)) {
        throw new Error('La cartella contiene pagine o sottocartelle. Spostale o eliminale prima.');
      }
      return saveFolders(names.filter(path => path !== name), 'Elimina cartella ' + name);
    },
    section(id, anchor) {
      const doc = documents.find(d => d.id === id);
      if (!doc) throw new Error('Articolo non trovato. Riapri la raccolta.');
      if (doc.tex !== undefined) throw new Error('Questa pagina si aggiorna sostituendo il file .tex.');
      return sectionDocument(clone(doc), anchor);
    },
    preview(payload, siteURL) {
      let doc = validateDocument(payload, documents);
      if (payload.section) {
        const original = documents.find(d => d.id === doc.id);
        doc = validateDocument(mergeSection(original, payload), documents);
      }
      const all = documents.filter(d => d.id !== doc.id).concat(doc);
      return {html: renderDocument(doc, all, siteURL), url: documentURL(doc)};
    },
    async save(payload) {
      if (payload.section && payload.tex !== undefined) throw new Error('Questa pagina si aggiorna sostituendo il file .tex.');
      let doc = validateDocument(payload, documents);
      const latest = await read(doc.id, true);
      if (latest) {
        if (latest.revision !== payload.revision) throw conflict();
        if (payload.section) doc = validateDocument(mergeSection(latest, payload), documents);
      } else if (payload.revision || payload.section) throw conflict();
      const stored = {...doc};
      if (doc.tex !== undefined) { delete stored.body; delete stored.title; }
      const result = await request(filePath(doc.id), {
        method: 'PUT', data: {
          message: `${latest ? 'Aggiorna' : 'Crea'} ${doc.title}${payload.section ? ' — sezione ' + payload.section : ''}`,
          content: encode(JSON.stringify(stored, null, 2) + '\n'), branch: config.branch,
          ...(latest ? {sha: latest.revision} : {})
        }
      });
      const saved = {...doc, revision: result.content.sha, url: documentURL(doc), commitURL: result.commit.html_url};
      documents = documents.filter(d => d.id !== doc.id).concat(saved).sort((a, b) => a.id.localeCompare(b.id));
      return clone(saved);
    },
    async move(id, direction) {
      const page = documents.find(d => d.id === id);
      if (!page) throw new Error('Pagina non trovata.');
      const siblings = orderedPages(documents).filter(d => d.parent === page.parent && (page.parent || d.group === (page.group || '')));
      const index = siblings.findIndex(d => d.id === id), target = index + direction;
      if (![-1, 1].includes(direction) || target < 0 || target >= siblings.length) return clone(page);
      const near = siblings[target], far = siblings[target + direction];
      const order = far ? (near.order + far.order) / 2 : near.order + direction;
      if (order === near.order) throw new Error('Due posizioni coincidono. Imposta una posizione diversa nel campo Ordine.');
      return this.save({...page, order});
    },
    async remove(id) {
      const page = documents.find(d => d.id === id);
      if (!page || id === 'home') throw new Error('Pagina non eliminabile.');
      if (documents.some(d => d.parent === id)) throw new Error('Sposta prima le sottopagine in un’altra pagina principale.');
      const latest = await read(id);
      if (latest.revision !== page.revision) throw conflict();
      await request(filePath(id), {method: 'DELETE', data: {message: 'Elimina ' + page.title, sha: latest.revision, branch: config.branch}});
      documents = documents.filter(d => d.id !== id);
    }
  };
}
