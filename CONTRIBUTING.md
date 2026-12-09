# Contribuire

La raccolta è organizzata in articoli collegati. Sono benvenuti testi originali, esercizi, correzioni e materiali esterni verificati.

## Dal sito

Scegliere **Accedi** e inserire un token GitHub limitato al repository del progetto, con permesso **Contents: Read and write**. Il token rimane nella memoria della scheda; non va inserito nei contenuti, nel repository o nei messaggi.

**Nuovo articolo** crea una voce. **Modifica** nell’header apre la voce corrente; **modifica** accanto a una sezione ne apre soltanto il testo. **Salva** crea un commit nel repository: GitHub Actions rigenera e pubblica il sito. Per gli esercizi usare **Aggiungi esercizi** dall’editor della voce principale.

La home si modifica come gli articoli; `{{articoli}}` inserisce l’elenco automatico. I titoli possono cambiare senza cambiare URL. Il tipo della pagina e l’associazione con la voce principale rimangono stabili.

## Dal repository

I sorgenti sono in `contenuti/`. Ogni file JSON contiene `id`, `title`, `note`, `kind`, `parent` e `body`. I sorgenti non contengono token, revisioni temporanee o informazioni della sessione.

Le pagine in `articoli/` e `index.html` sono generate. Dopo modifiche manuali si può eseguire `python3 scripts/build.py`. Non modificare direttamente l’HTML generato. La cronologia dei commit conserva le versioni precedenti.

## Stile

Il testo tratta direttamente la matematica. La navigazione tra voce ed esercizi sta nell’header, con etichette brevi. Non introdurre questi collegamenti con frasi nel corpo dell’articolo. Le note sullo stato dimostrativo restano nei metadati sotto il titolo.

Usare `## Titolo`, `### Sottotitolo`, paragrafi separati da righe vuote, `*corsivo*`, `**grassetto**`, liste e collegamenti Markdown. Le formule usano `\(...\)` e `\[...\]`, oppure `$...$` e `$$...$$`. Per le frazioni usare `\frac{numeratore}{denominatore}`.

Controllare i rimandi, la leggibilità su mobile, la navigazione da tastiera e la modalità scura. I renderer del browser e della compilazione devono mantenere la stessa resa; i test includono esempi condivisi.

## Fonti

Per ogni materiale esterno indicare titolo, URL, autore o fonte verificati, livello e prerequisiti, tipo, formato, licenza con riferimento ai termini e data della verifica. Inserire le informazioni nella sezione fonti della voce pertinente. Se la licenza non è dichiarata, segnalarlo senza supporla.

L’accesso gratuito non implica una licenza aperta. Collegare un materiale e ripubblicarlo sono azioni diverse: non copiare file senza aver verificato il permesso. Distinguere i contributi originali dalle risorse esterne. Le pagine iniziali sono bozze originali dimostrative da revisionare.
