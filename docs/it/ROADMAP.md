# Roadmap

[English](../ROADMAP.md) · **Italiano**

Obiettivo: Pi resta fluido come senza il package. Quando deleghi ottieni prove
verificabili, un debug basato sul comportamento osservato e una memoria di
progetto affidabile. Il lavoro piccolo deve costare poco; quello delegato o
autonomo deve far risparmiare supervisione.

Il package non è ancora in uso, quindi questa roadmap ammette cambiamenti
incompatibili di interfaccia e workflow. I progressi si misurano con il
[benchmark](../../benchmark/README.md), non solo con le suite di test.

## Garanzie che non cambiano

Interfacce, flussi e proporzioni possono cambiare. Queste garanzie no, e
ciascuna mantiene test dedicati:

1. **Autorità dell'host.** Nessun agente si autorizza da solo o dichiara concluso un lavoro.
2. **Approvazioni legate al contenuto.** Un'approvazione vale per una versione precisa, una volta sola.
3. **Regressioni provate.** Un test di regressione fallisce sulla baseline e passa sulla candidata.
4. **Integrazione separata.** Un task completato non è codice integrato.
5. **Nessuna verifica falsa.** Il lavoro non passato dal workflow non viene mai indicato come verificato.
6. **Le tracce temporanee non arrivano mai nel risultato.**
7. **Le decisioni riservate a un umano restano umane,** anche con Paperclip.

## Problemi che hanno guidato il piano

- Il modello principale poteva usare solo `read` per tutta la sessione: non
  poteva nemmeno cercare nel codice. *(Risolto nella fase 0.)*
- Il Developer in correzione riceveva un riassunto di al massimo 2 KiB: esito
  del processo, fino a quattro eventi ERROR senza valori e un suggerimento
  generico. Dati e metriche degli eventi, gli eventi DEBUG/INFO/WARN e l'output
  della verifica non gli arrivavano, mentre il Reviewer riceveva il confronto
  completo. *(Risolto nella fase 0.)*
- Una verifica dell'host fallita viene instradata usando come soggetto l'ID
  della singola esecuzione: due fallimenti identici della stessa verifica non
  condividono mai l'impronta, quindi "lo stesso errore ripetuto" non viene mai
  riconosciuto.
- Nessun percorso di produzione apre un'escalation o consulta l'Oracle.
  L'Oracle è registrato, documentato e testato in isolamento, ma nell'uso reale
  non è raggiungibile. Correggere solo l'impronta trasformerebbe un errore
  ripetuto in un blocco, quindi le due modifiche appartengono alla fase 2.
- Osservare con la strumentazione costa un tentativo di correzione (le tracce
  devono stare in una candidata eseguita dall'host) e il limite predefinito è 2.
- In modalità supervisionata ogni correzione richiede una nuova approvazione. *(Task Rapidi: risolto nella fase 3.)*

## Fasi

Ogni fase si chiude quando il criterio di uscita è soddisfatto e il benchmark è stato rieseguito.

### Fase 0 — Misura e correzioni rapide

- [x] Il modello principale ottiene `grep`, `find` e `ls` integrati in Pi oltre a
      `read`, con lo stesso controllo dei metadati canonici; gli omonimi restano bloccati.
- [x] Il Developer in correzione riceve tutte le prove del fallimento: ogni
      evento con dati e metriche, l'output della verifica con i segreti oscurati
      e se l'impronta del fallimento è uguale a quella del tentativo precedente.
- [x] Impronta stabile del fallimento (`failureSignature`), indipendente dall'esecuzione.
- [x] Protocollo del benchmark, modelli per task e risultati, script di riepilogo.
- [ ] Compilare il catalogo dei task e registrare le esecuzioni di riferimento
      (`pi-prompt` e la versione attuale). Servono progetti reali ed esecuzioni con i modelli.
- [ ] Formattazione automatica e limite di lunghezza delle righe per `src/`.
      Va fatta come modifica meccanica separata, subito prima che la fase 1
      divida i moduli grandi, così il diff resta leggibile.

**Uscita:** esiste una misura di partenza; i due difetti di consegna sono coperti da test.

### Fase 1 — Pi resta Pi

- [x] Tre modalità sostituiscono il blocco per sessione: **libera** (`free`,
      predefinita nel terminale; Pi conserva i suoi strumenti, quelli che
      modificano si sospendono solo durante un'operazione controllata o finché
      un suo agente non risulta fermo, le
      modifiche dirette sono registrate come non verificate), **guidata**
      (`guided`, come la libera ma con la chat inviata ai dialoghi del package)
      e **rigida** (`strict`, comportamento precedente; predefinita fuori dal
      terminale, imposta dall'adattatore Paperclip, mai allentata una volta attiva).
- [x] Un solo `/controlled-dev continue` che sceglie fra decisione, ripresa,
      avvio, recover, reconcile, repair e importazione del progetto, li esegue
      in ordine con le loro conferme oppure spiega cosa manca.
- [x] Quando un task si ferma, il package spiega come riprenderlo, a seconda che
      Pi abbia salvato o no la conversazione.
- [x] Dopo un `/quit` ordinato si può riprendere da qualunque sessione: una
      sessione diversa può consumare la consegna una sola volta e il cambio di
      proprietario viene registrato come nel subentro per lock orfani
      (modifica LC nel piano di affidabilità). Anche una sessione di Pi non
      ancora salvata può ora chiudere in modo ordinato.
- [ ] Un alias più breve `/dev`, se non entra in conflitto con altri package.

**Uscita:** una persona esegue un task e poi modifica liberamente nella stessa
sessione; dopo un riavvio un solo comando riprende il lavoro.

### Fase 2 — Laboratorio di debug

- [x] **Giri di osservazione**, con un cambio di design: un **Observer** in sola
      lettura (non il Developer) propone tracce come inserimenti ancorati;
      l'host esegue lo stesso comando approvato su una copia usa e getta e
      riporta i risultati, fino a tre giri, prima che la correzione venga
      autorizzata. L'indagine non consuma tentativi di correzione ed è
      registrata come prova. Nessuna shell viene concessa. Il Developer non può
      interpellare l'host durante l'esecuzione (il canale supervisore di
      pi-subagents è riservato al modello genitore), quindi osservare prima di
      correggere è la forma robusta.
- [x] **Tracce in un livello separato**, per costruzione: esistono solo nelle
      copie usa e getta. Il controllo del marcatore resta per le tracce
      aggiunte da un Developer.
- [~] **Stesso contesto**: ogni giro dell'Observer riceve tutte le osservazioni
      precedenti e il Developer riceve l'indagine; un vero `fork` dello stesso
      processo figlio non è disponibile.
- [x] **Limiti adatti al debug** con aggregazione degli eventi (per tipo:
      conteggio, primo e ultimo valore; 400 righe di eventi, 40 tipi).
- [ ] **Instradamento per ripetizione e progresso.** Non fatto: i fallimenti
      delle verifiche sono ancora instradati per esecuzione, quindi il motore
      dei tentativi non li porta mai in escalation, e nessun percorso di
      produzione consulta l'Oracle. Aprire un'escalation da TESTING richiede
      lavoro sulla macchina a stati; con il laboratorio il ruolo dell'Oracle
      potrebbe essere svolto meglio da un giro finale dell'Observer. Da
      decidere prima di implementare.
- [~] **Dossier** quando non restano tentativi: per ogni tentativo impronta del
      fallimento, prime osservazioni e diagnosi dell'indagine, più l'ultimo
      riepilogo del Developer. Le proposte di lezioni per la memoria restano da fare.
- [x] **`/controlled-dev diagnose`**: lo stesso laboratorio su copie usa e getta
      del progetto, senza task, per un comando che la persona conferma.

**Uscita:** nei task `bug-hard` del benchmark almeno due giri di osservazione e
correzione rientrano nel budget predefinito, senza tracce residue.

### Fase 3 — Livelli di rigore e approvazioni

| Livello | Quando | Include |
|---|---|---|
| **Rapido** | Pochi file noti, rischio basso | Niente Scout; Developer con osservazioni; verifica dell'host; Reviewer oltre una soglia; una conferma "accetta e integra" |
| **Standard** | Predefinito | Proposta dello Scout, revisione completa |
| **Rigoroso** | Codice critico o richiesto da Paperclip | Prova di regressione obbligatoria, una conferma per passaggio, modalità rigida |
| **Autonomo** | Lavoro pianificato | Piano e budget approvati una volta; nuove domande solo per cambiamenti sostanziali |

Stato:

- [x] **Livelli nel contratto.** `TaskSpec.rigour` (facoltativo, incluso
      nell'hash) corrisponde alle regole di conferma: solo Rapido elimina la
      conferma prima di ogni scrittura, ogni livello conserva l'accettazione
      finale e ogni altra combinazione è rifiutata. Le correzioni di un task
      Rapido sono ammesse dal budget approvato (TR-027), non da una nuova
      approvazione. Autonomo resta l'attuale Autonomia controllata.
- [x] **Proposta dal rischio.** Percorsi (dipendenze, CI, deployment,
      migrazioni, codice di sicurezza), numero di file e presenza di verifiche
      automatiche. Le persone possono solo alzare il livello; la modalità rigida
      e Paperclip hanno Standard come soglia minima.
- [x] **Rigoroso** richiede una verifica di regressione e mantiene Pi in sola
      lettura finché il task è aperto nella sessione.
- [~] **Un'approvazione iniziale** con il budget (correzioni e giri di
      osservazione), per i task Rapidi; l'osservazione dei fallimenti non chiede
      conferma a nessun livello. Il budget di costo non è fatto.
- [x] **Scheda del risultato** al completamento; la lezione proposta appartiene alla fase 4.
- [ ] **Vocabolario** (candidata, incarnazione, checkpoint) ancora da spostare nei dettagli tecnici.

Differenze rispetto alla tabella, volute:

- Rapido mantiene lo Scout: l'analisi durante l'esecuzione è richiesta dal
  nucleo prima di qualunque scrittura, e le sue domande proteggono l'unica approvazione.
- Il Reviewer interviene a ogni livello; non c'è ancora una soglia di dimensione.
- Rapido richiede **due** conferme, non una: accettare il risultato e
  integrarlo restano passi separati (garanzia 4).

**Uscita:** un task Rapido richiede due conferme (avvio, accettazione) invece di
quattro o più; i minuti umani per task calano in modo misurabile rispetto alla
fase 0 (da misurare con il benchmark).

### Fase 4 — Memoria aperta

- Strumento di consultazione della memoria in sola lettura per qualunque sessione Pi, compatibile con la modalità rigida.
- Proiezione generata in `AGENTS.md` di decisioni, convenzioni e vincoli attivi
  (i record strutturati restano l'unica fonte valida).
- Un'unica casella di revisione delle proposte; con Paperclip, un'unica richiesta umana.
- Selezione assistita delle lezioni con il motivo registrato; importazione
  iniziale di ADR e documenti esistenti come proposte.

Stato:

- [x] **Strumento di consultazione.** `controlled_dev_memory` cerca i record
      correnti per parole e percorsi, e le proposte solo su richiesta, indicate
      come non vincolanti. È in sola lettura ed è consentito in tutte le
      modalità, compresa quella rigida, solo quando Pi indica che è stato
      registrato dalla cartella di questo package.
- [x] **Memoria nel contesto.** Decisioni accettate, convenzioni e vincoli attivi
      sono una sezione limitata del contesto del modello in qualunque sessione Pi
      nel progetto; le lezioni si cercano, non vengono iniettate.
- [~] **Proiezione `AGENTS.md`.** Generata come `Indexes/AGENTS.md` nelle note
      della memoria, mai nel repository: il package modifica i file del progetto
      solo con l'integrazione (invariante 4). La persona la copia se vuole.
- [~] **Un'unica casella di revisione.** `/controlled-dev memory` elenca prima le
      proposte e le conta; la scheda del risultato conta le proposte fatte da un
      task. L'unica richiesta umana con Paperclip va con l'API senza interfaccia
      (fase 5).
- [x] **Motivo registrato.** Facoltativo, legato al contenuto della conferma
      nativa, mostrato nelle note.
- [x] **Lezioni assistite.** Il Developer che corregge può proporre una lezione;
      l'host la collega all'indagine del debug lab, così ha un'evidenza e può
      essere attivata.
- [~] **Importazione iniziale.** Gli ADR tracciati da Git diventano proposte con
      evidenza sul file. Altri documenti (convenzioni, guide per contribuire) non
      vengono ancora importati.

**Uscita:** meno errori ripetuti nei task `repeat` del benchmark (da misurare
con il benchmark).

### Fase 5 — API senza interfaccia e Paperclip

- Un'unica API (`start`, `status`, `continue`, `observe`, `decide`, `cancel`,
  `result`) che restituisce JSON con la prossima azione possibile, usata sia
  dalla TUI sia da Paperclip.
- Un comando di diagnosi dell'installazione: sandbox, directory privata,
  manifest, servizio persistente, lock e compatibilità delle versioni.
- Prova di accettazione completa su un Paperclip reale.

**Uscita:** richiesta, intervento umano, ripresa, stessa sessione e integrazione
funzionano su un Paperclip reale.

### Fase 6 — Rilascio

- Decidere licenza e pubblicazione npm.
- Guida rapida di una pagina; spostare i rapporti interni (audit del WAL,
  matrici storiche, piano di affidabilità) in `docs/internal`.
- Pubblicare i risultati del benchmark.

**Uscita:** un nuovo utente completa il primo task leggendo solo la guida rapida.

## Architettura interna

Dividere il codice in tre livelli mentre le fasi 1–3 lo toccano: **nucleo**
(contratti, macchina a stati, store), **motore** (ruoli, verifiche, laboratorio
di debug, memoria) e **interfacce** (TUI, API, Paperclip). L'orchestratore
(circa 2.000 righe) e il bridge di produzione (circa 1.100 righe) sono i primi candidati.

## Eliminato o sostituito

- Blocco del modello principale per sessione → modalità di lavoro (fatto).
- Verbi di recupero nell'interfaccia → `continue` (restano interni).
- Una sola esecuzione per task pianificato → riesecuzione dal dossier, con la cronologia conservata.
- Tetto fisso di 2 correzioni → budget di correzioni, osservazioni e costo approvato all'inizio.
- Un'approvazione per ogni correzione in modalità supervisionata → un'approvazione per budget (task Rapidi, fatto).
