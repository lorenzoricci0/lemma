# Contribuire

La raccolta pubblica pagine matematiche da file `.tex` autonomi.

## Dal sito

Aprire **Accedi**, poi scegliere una cartella nella **Raccolta** e caricare il file. Controllare l’anteprima e premere **Pubblica**. Per modificare una pagina, usare **Sostituisci .tex**. Il sorgente originale è scaricabile e gli URL restano stabili. Gli spostamenti di file vanno pubblicati; le cartelle nuove vengono conservate subito.

Il token GitHub deve essere limitato al repository con permesso **Contents: Read and write**. Rimane nella memoria della scheda e non va scritto nei sorgenti o nei messaggi.

## Sorgenti

I file JSON in `contenuti/` conservano sorgente `tex`, nome del file, identificativo e collocazione. Per i nuovi documenti titolo e contenuto web sono ricavati dal sorgente originale, usando il medesimo parser in anteprima e compilazione. Le vecchie pagine Markdown sono supportate per compatibilità e possono essere sostituite con file TeX.

Raccogliere macro e ambienti matematici personalizzati nel preambolo. Il renderer usa MathJax, senza caricare i pacchetti LaTeX. Un esempio è in `examples/macro-e-ambienti.tex`.

Non modificare direttamente le pagine HTML generate. Usare Python 3.9+ e Node.js 22+ per compilare con `python3 scripts/build.py --output dist`. Per provare l’interfaccia con dati locali eseguire `python3 scripts/review.py` e aprire `anteprima.html`.

## Verifiche

Eseguire i comandi descritti nel README. Verificare anche la leggibilità su mobile, la navigazione da tastiera e la modalità scura. Anteprima e pubblicazione devono usare il medesimo parser e renderer. Non aggiungere contenuti dimostrativi alla raccolta pubblica.

Per materiale esterno citare autore, titolo, URL e licenza verificata. L’accesso gratuito non implica il permesso di ripubblicare contenuti.
