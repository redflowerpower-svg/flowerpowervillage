# Guida Setup (2 minuti) — Pizzeria Gmail Bridge

Questo piccolo script gira **direttamente dentro l'account Google della Pizzeria** (`flowerpowerpizzaranong.th@gmail.com`): **zero Google Cloud Console, zero OAuth da rinnovare e zero inoltri manuali**.

## Passaggio 1 — Crea lo script
1. Accedi a [script.google.com](https://script.google.com) con **`flowerpowerpizzaranong.th@gmail.com`**.
2. Clicca **Nuovo progetto** (chiamalo `FP Pizza Gmail Bridge`).
3. Cancella il codice di esempio e incolla tutto il contenuto di [`Code.gs`](./Code.gs).

## Passaggio 2 — Imposta la password segreta
1. Dentro `setupBridgeSecret()`, sostituisci `'CHANGE_ME_TO_YOUR_RANDOM_SECRET_24PLUS_CHARS'` con una tua password casuale (es. 24+ lettere e numeri, **senza spazi**).
2. In alto seleziona la funzione **`setupBridgeSecret`** e premi **Esegui** (conferma i permessi Gmail in sola lettura quando richiesto).
3. *(Facoltativo ma consigliato per il pilota automatico giornaliero)*: seleziona **`installDailyTrigger`** e premi **Esegui** per salvare automaticamente ogni mattina alle 06:00 eventuali nuovi `KPSR_*.csv` dentro Google Drive.

## Passaggio 3 — Pubblica come Web App
1. In alto a destra clicca **Deploy → New deployment**.
2. Scegli tipo: **Web app**.
   - **Execute as**: `Me (flowerpowerpizzaranong.th@gmail.com)`
   - **Who has access**: `Anyone` *(lo script è comunque protetto dalla tua password `BRIDGE_SECRET`)*
3. Clicca **Deploy** e copia l'**URL Web app** (`https://script.google.com/macros/s/.../exec`).

## Passaggio 4 — Collega Flower Power Village
Aggiungi queste 2 righe in **`.env.local`** (e anche in **`.secret_docs/api_credentials_report.md`** per il backup cifrato nel Vault):

```env
PIZZERIA_GMAIL_BRIDGE_URL=https://script.google.com/macros/s/.../exec
PIZZERIA_GMAIL_BRIDGE_SECRET=la_stessa_password_di_setupBridgeSecret
```

*(Opzionale per salvare il backup cifrato nel Vault)*:
```markdown
**PIZZERIA_GMAIL_BRIDGE_URL:** `https://script.google.com/macros/s/.../exec`
**PIZZERIA_GMAIL_BRIDGE_SECRET:** `la_stessa_password_di_setupBridgeSecret`
```

## Cosa succede dopo
Da quel momento, ogni volta che apri `/admin?dept=accounting` l'**Auto-Pilot Mensile** scarica e aggiorna da solo:
- **K-Shop QR**: CSV per *Tickets Pizza* + PDF sbloccato automaticamente (`7820`) nello Slot 4 di *Monthly Pon*
- **KBank E-Statements (`FPP 782-0` & `FPV 786-7`)**: PDF sbloccato automaticamente (`09083`) negli Slot 1 e 2 di *Monthly Pon*
- **LINE MAN Wongnai**: Lordo, Commissioni e Netto reali al centesimo in *Accounting Pizza*
- **ShopeeFood**: Lordo, Commissioni e Netto reali al centesimo in *Accounting Pizza*
- **Ksher Slot 3** + **Loyverse API** + **Tickets Pon Slot 5 & 6**

## Estratti Conto KBank (`redflowerpower@gmail.com`)
Hai 2 opzioni (scegli la più comoda):
1. **Consigliata (1 filtro Gmail, zero script extra):** su `redflowerpower@gmail.com` crea un filtro per `from:(kasikornbank.com) subject:(E-statement)` con azione **Inoltra a** `flowerpowerpizzaranong.th@gmail.com`. Lo stesso bridge li intercetta, riconosce `782-0` (Pizza) e `786-7` (Village) e li sblocca con `09083`.
2. **Opzionale (secondo bridge separato):** pubblica lo stesso `Code.gs` anche su `redflowerpower@gmail.com` e aggiungi in `.env.local` e `.secret_docs/api_credentials_report.md`:
   ```env
   KBANK_GMAIL_BRIDGE_URL=https://script.google.com/macros/s/.../exec
   KBANK_GMAIL_BRIDGE_SECRET=la_password_del_secondo_bridge
   ```
