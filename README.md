# Lemma

Una raccolta di articoli matematici collegati tra loro, con eventuali sottopagine di esercizi. Il repository previsto è `lorenzoricci0/lemma`, separato dal sito personale.

## Uso del sito

Il sito e l’editor sono statici e funzionano su GitHub Pages. Non servono un server applicativo, un database o un servizio di autenticazione aggiuntivo.

1. Aprire **Accedi** nel sito.
2. Inserire un token GitHub autorizzato per il repository del progetto.
3. Usare **Nuovo articolo**, **Modifica** o **modifica** accanto a una sezione.
4. Scrivere il testo con formule LaTeX e controllare l’anteprima.
5. Premere **Salva** (anche Cmd+S / Ctrl+S). L’articolo viene registrato nel repository; GitHub Actions rigenera e pubblica il sito.

Il token rimane soltanto nella memoria JavaScript della scheda. La navigazione interna conserva l’accesso; ricaricare la pagina, chiudere la scheda o scegliere **Esci** cancella l’accesso locale. Il token non viene scritto nel repository, nei cookie, nel localStorage o nel sessionStorage. Le nuove schede richiedono un nuovo accesso. «Esci» dimentica il token nella scheda, senza revocarlo sul proprio account GitHub.

Le bozze dei contenuti vengono conservate nel localStorage del browser, separatamente per repository, articolo e sezione. Una bozza basata su una versione precedente può essere recuperata esplicitamente dall’editor. Le versioni salvate sono nella cronologia Git del repository. Se una pagina è stata modificata altrove, il salvataggio viene rifiutato per evitare sovrascritture.

Dopo un salvataggio, nella stessa scheda le pagine aggiornate sono leggibili immediatamente. I visitatori e le altre schede vedranno la nuova versione quando la pubblicazione di GitHub Pages sarà terminata. Se la pubblicazione fallisce, il sorgente salvato resta su GitHub; verificare la relativa esecuzione nella sezione Actions.

## Collegare un repository e pubblicare

Il nome scelto è **Lemma** e il repository configurato è `lorenzoricci0/lemma`. Questa configurazione locale non crea automaticamente il repository o la pubblicazione. Il sito personale resta separato.

Quando il repository è pronto:

1. Caricare il progetto nel nuovo repository pubblico.
2. In **Settings → Pages → Build and deployment**, scegliere **GitHub Actions**.
3. Il workflow `.github/workflows/pages.yml` verifica il progetto, genera `dist/` e pubblica la wiki.
4. Ogni salvataggio dall’editor crea un commit nel branch configurato, avviando una nuova pubblicazione.

Il workflow compila automaticamente `site-config.json` con proprietario, repository e branch predefinito. Il file nel progetto punta a `lorenzoricci0/lemma`; l’accesso richiede che il repository sia stato creato e che il token lo autorizzi. Per una compilazione manuale:

```sh
python3 scripts/build.py --output dist --repository proprietario/repository --branch main
```

Sono supportati sia l’indirizzo di progetto `https://proprietario.github.io/repository/` sia un dominio personalizzato. I percorsi di navigazione e accesso sono relativi alla cartella in cui è pubblicato il sito.

## Token GitHub

Dal collegamento **Crea un token su GitHub** nella pagina di accesso, creare un **fine-grained personal access token**:

- Resource owner: il proprietario del repository.
- Repository access: **Only select repositories**, scegliendo soltanto quello del progetto.
- Repository permissions: **Contents → Read and write**. Non serve concedere il permesso Workflows.
- Scegliere una scadenza adeguata; alla scadenza si può sostituire il token.

Inserire il token soltanto nel campo di accesso del sito. Non inserirlo nei file, nelle impostazioni pubbliche o nei messaggi. Se il branch richiede pull request o blocca i commit diretti, questa prima versione dell’editor segnala il rifiuto: è pensata per scrittura diretta nel branch scelto.

Il sito usa le API GitHub per leggere e scrivere esclusivamente `contenuti/*.json`. GitHub applica i permessi. L’editor verifica l’accesso al repository e al branch; il salvataggio verifica anche il permesso di scrittura effettivo.

## Organizzazione degli articoli

- Ogni argomento ha una voce principale e può avere una pagina di esercizi.
- **Aggiungi esercizi**, nell’editor di una voce salvata, crea la sottopagina; i collegamenti reciproci sono nell’header.
- I titoli possono cambiare mantenendo gli URL.
- Le sezioni si creano con `## Titolo` o `### Sottotitolo`. **modifica** accanto al titolo apre soltanto quella sezione e le sue eventuali sottosezioni.
- La modifica di una sezione conserva il resto dell’articolo e l’ancora originale.
- La home è una voce modificabile come le altre. Il segnaposto `{{articoli}}` inserisce l’elenco aggiornato delle voci.

Questa prima versione non comprende eliminazione o spostamento delle pagine.

## Testo e LaTeX

Il testo usa un sottoinsieme Markdown: paragrafi separati da righe vuote, `## Titolo`, `### Sottotitolo`, liste, `*corsivo*`, `**grassetto**` e `[testo](indirizzo)`. Non serve scrivere HTML, che viene trattato come testo.

```text
Una funzione è indicata con \(f\colon A\to B\).

## Dominio

\[
f(x)=\frac{x+1}{x-2},\qquad D_f=\mathbb{R}\setminus\{2\}.
\]
```

Sono supportati anche `$...$` e `$$...$$`. La barra dell’editor inserisce titoli, formule, frazioni e collegamenti. Per collegare una voce: `[Funzioni](../funzioni/index.html)`. Un titolo può avere un riferimento esplicito, ad esempio `## Dominio {#dominio}`.

Le formule sono rese con MathJax 4.0.0, caricato da CDN. Il font Latin Modern Roman usa gli URL pubblici del sito personale. Entrambi richiedono una connessione; senza il font si usa Times New Roman/Times. Non si tratta di un compilatore di documenti LaTeX completi.

## File

- `contenuti/*.json`: sorgenti degli articoli; `home.json` contiene la home.
- `scripts/build.py`: generatore eseguito da GitHub Actions durante la pubblicazione.
- `content.mjs`: renderer e gestione delle sezioni per l’anteprima nel browser.
- `github.mjs`: accesso alle API GitHub e token in memoria.
- `app.mjs`: navigazione interna, che conserva l’accesso senza ricaricare la pagina.
- `wiki.mjs`, `admin/`, `accedi/`: comandi nelle pagine, editor e accesso.
- `style.css`, `math-config.js`: stile degli articoli e formule.
- `site-config.json`: metadati pubblici del repository, senza credenziali.
- `articoli/`, `index.html`: pagine generate; non modificarle direttamente.
- `dist/`: pacchetto pubblico generato, escluso dal repository.

L’artefatto pubblico non comprende sorgenti editoriali, test, strumenti di compilazione o configurazioni private. I sorgenti restano comunque pubblici nel repository open source.

## Anteprima facoltativa sul computer

Per leggere le pagine basta aprire `index.html`. I moduli dell’editor richiedono HTTP/HTTPS; per provarli prima della pubblicazione, usare `Avvia editor.command` su Mac, oppure:

```sh
python3 scripts/preview.py
```

Questo serve soltanto una copia statica locale: non gestisce accesso o salvataggi. Anche nell’anteprima, un editor collegato salva su GitHub. Prima di usare l’accesso, il repository configurato deve esistere su GitHub. Python 3.9 o successivo serve per compilazione/anteprima, non per visitare o modificare il sito pubblicato.

## Verifiche

```sh
python3 -m unittest discover -s tests -v
node tests/client-smoke.mjs
node tests/router-smoke.mjs
```

I test verificano il pacchetto pubblico, collegamenti e asset, corrispondenza tra formule pubblicate e anteprima, gestione delle sezioni, API GitHub simulate, Unicode, SHA e conflitti, bozze, errori di permesso, URL con sottocartella e token in sola memoria. Non sostituiscono la verifica visiva o una prova con repository e credenziale reali.

Il riferimento visivo resta il sito personale di Lorenzo Ricci: colonna di 640 px, Latin Modern Roman, palette monocromatica, simbolo ∞ di ritorno e titoli senza cornici. Funzioni e i suoi esercizi sono bozze originali dimostrative, da revisionare. Non sono presenti fonti esterne inventate. Il codice è distribuito con licenza MIT; le risorse esterne avranno fonti e licenze proprie.

Riferimenti: [API dei contenuti GitHub](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents), [workflow per GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
