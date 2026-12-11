# Lemma

Una raccolta di pagine matematiche, con un’amministrazione basata sui file `.tex`.

Repository: [lorenzoricci0/lemma](https://github.com/lorenzoricci0/lemma). Sito: [GitHub Pages](https://lorenzoricci0.github.io/lemma/).

## Il flusso

1. Aprire **Accedi** e inserire un token GitHub della raccolta.
2. Scegliere una cartella nell’explorer.
3. Trascinare un `.tex` nell’area principale, oppure usare **Carica .tex**.
4. Controllare l’anteprima e premere **Pubblica**.

Ogni file prepara una pagina. Titolo e contenuto provengono dal `.tex`; non c’è un editor Markdown nel pannello. Per aggiornare una pagina, selezionarla e usare **Sostituisci .tex**, poi **Pubblica**. Il collegamento della pagina resta uguale anche se cambiano titolo, nome del file o cartella. Un nuovo caricamento con lo stesso nome crea una pagina distinta; non sovrascrive una pagina pubblicata.

**Scarica sorgente** restituisce il file originale, con tutte le definizioni. **Sposta**, oppure il trascinamento su una cartella, prepara lo spostamento: diventa pubblico premendo **Pubblica**. **Nuova cartella** accetta percorsi come `Analisi/Limiti` e conserva anche le cartelle vuote. La ricerca filtra per titolo, nome del file e percorso. Per eliminare una cartella, selezionarla e premere **Elimina cartella**. La rimozione è immediata dopo la conferma; la cartella deve essere vuota, senza bozze o sottocartelle. Pubblicare prima eventuali spostamenti delle pagine. La raccolta principale non è eliminabile.

Le bozze rimangono nel browser, separate per repository; un punto accanto al file indica una modifica da pubblicare. Si possono selezionare altre pagine senza perdere la bozza. **Scarta bozza** ripristina la versione pubblicata. **Elimina** rimuove la pagina dal repository e avvia l’aggiornamento del sito, dopo una conferma. La cronologia Git conserva le versioni precedenti. Una modifica esterna alla stessa pagina impedisce la sovrascrittura: scaricare il proprio sorgente, scartare la bozza e sostituire il file sulla versione aggiornata.

## LaTeX e formule

Il `.tex` originale è il sorgente conservato. L’anteprima e la pubblicazione ricavano da esso il contenuto web con lo stesso parser. Il documento può includere `\title`, `\section`, sottosezioni, enfasi, liste semplici e formule. Sono accettati file autonomi UTF-8 fino a 500 KB. Il titolo viene da `\title{…}`, oppure dal nome del file.

La matematica è interpretata da MathJax 4.0.0. Sono conservate le definizioni con `\newcommand`, `\renewcommand`, `\def`, `\let`, `\DeclareMathOperator`, `\newenvironment` e `\renewenvironment`, compresi gli argomenti facoltativi gestiti da MathJax. Raccogliere le definizioni nel preambolo o all’inizio di un frammento. Non viene riprodotta la gestione degli ambiti di un compilatore TeX completo. Il parser non espande le macro in proprio: ogni formula riceve le definizioni in un ambito isolato. I pacchetti del preambolo non vengono caricati.

Un esempio pronto da caricare è [macro-e-ambienti.tex](examples/macro-e-ambienti.tex). Inclusioni, immagini, tabelle, bibliografie e comandi di impaginazione non supportati vengono segnalati; non è una compilazione LaTeX completa. Per `\providecommand` usare `\newcommand`. I problemi matematici rilevati nell’anteprima impediscono la pubblicazione. Se MathJax non è raggiungibile, l’anteprima avverte che sta mostrando il sorgente delle formule.

## Accesso e pubblicazione

Il sito e l’admin sono statici: non richiedono un database o un server applicativo. L’accesso usa un fine-grained personal access token GitHub, limitato al repository del progetto, con **Contents → Read and write**. Non serve concedere il permesso Workflows.

Il token rimane soltanto nella memoria JavaScript della scheda. Non viene scritto nel repository, nei cookie, nel localStorage o nel sessionStorage. La navigazione interna conserva l’accesso; un ricaricamento, la chiusura della scheda o **Esci** lo cancellano localmente. **Esci** non revoca il token sull’account GitHub.

**Pubblica** crea un commit nel branch configurato. GitHub Actions genera il sito e lo pubblica su Pages. Nella stessa scheda le pagine salvate sono consultabili subito; i visitatori vedono l’aggiornamento al termine della pubblicazione. Se il workflow fallisce, il sorgente resta salvato su GitHub.

Per configurare un altro repository, impostare `site-config.json` e scegliere **Settings → Pages → GitHub Actions**. Il workflow compila proprietario, repository e branch automaticamente. Il sito personale rimane separato.

## Sorgenti e compatibilità

- `contenuti/*.json` contiene l’identificativo stabile, il percorso della cartella e il sorgente originale `tex`, con il suo `filename`. Questo involucro consente di salvare sorgente e collocazione insieme. Il testo derivato e il titolo non vengono duplicati nei nuovi salvataggi.
- `contenuti/.folders.json` conserva le cartelle esplicite, comprese quelle vuote.
- Le pagine precedenti con `body` Markdown restano leggibili. Nell’admin si aggiornano sostituendole con un `.tex`; non viene inventato un sorgente LaTeX per quelle pagine.
- `home.json` contiene i testi fissi della home, che elenca le pagine pubblicate.
- `admin/` contiene l’interfaccia e il parser TeX; `content.mjs` il renderer condiviso; `github.mjs` l’accesso al repository.
- `scripts/build.py` genera il sito. Per i sorgenti TeX richiama `scripts/tex-render.mjs`, usando lo stesso parser dell’anteprima.

L’artefatto pubblico non comprende sorgenti editoriali, test o strumenti di compilazione. Il repository open source conserva i sorgenti. Non modificare direttamente `articoli/` e `index.html`: sono generati.

## Anteprima e verifiche

Per valutare l’interfaccia senza accesso a GitHub:

```sh
python3 scripts/review.py
```

Aprire `anteprima.html` direttamente nel browser. Contiene dati di prova e simula i salvataggi soltanto in memoria; non viene pubblicato nel sito. Con `?empty` si può mostrare la raccolta vuota. Formule e font richiedono la connessione ai rispettivi CDN.

Per compilare i contenuti servono Python 3.9+ e Node.js 22+:

```sh
python3 scripts/build.py --output dist
python3 scripts/preview.py
```

L’anteprima HTTP serve una copia statica. L’admin reale, anche in locale, salva nel repository configurato quando si accede. Per scegliere un eseguibile Node non presente nel PATH si può impostare `LEMMA_NODE`.

```sh
python3 -m unittest discover -s tests -v
node tests/tex-smoke.mjs
node tests/client-smoke.mjs
node tests/router-smoke.mjs
```

I test verificano sorgenti originali, renderer, pubblicazione statica, cartelle, bozze, API GitHub simulate, sostituzioni, conflitti, URL stabili e autenticazione senza persistenza del token. Le prove simulate non sostituiscono una verifica visiva e una pubblicazione reale.

Lo stile del sito e dell’admin usa Latin Modern Roman, spaziatura ampia e una palette monocromatica, con supporto per schermi piccoli e modalità scura. Codice distribuito con licenza MIT.
