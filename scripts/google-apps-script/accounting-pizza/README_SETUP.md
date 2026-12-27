# Setup Rapido: Telegram Mini App + Google Sheet DB (`Accounting Flower Power Pizza`)

## 1. Telegram (Bot + Supergruppo)
1. Apri **@BotFather** su Telegram → `/newbot` → scegli nome e username (es. `FppAccountingBot`) → copia il **BOT_TOKEN**.
2. Sempre su **@BotFather** (per avere il link diretto alla Mini App nel Supergruppo): `/newapp` → seleziona il bot → imposta un shortname (es. `accounting`) e come URL metti temporaneamente `https://script.google.com` (lo aggiornerai al punto 2.4 con l'URL definitivo della Web App).
3. Crea il **Supergruppo Telegram** dedicato alla contabilità e aggiungi il bot come **Amministratore**.

## 2. Google Sheet + Apps Script (H24 Gratis)
1. Su Google Drive (dentro `Red-Utilities-Apps/Accounting Flower Power Pizza/`) crea un nuovo **Google Sheet** chiamato `Accounting Flower Power Pizza - DB`.
2. Apri **Estensioni → Apps Script**:
   - Incolla [Code.gs](./Code.gs) nel file `Codice.gs` (o `Code.gs`).
   - Crea un nuovo file HTML chiamato esattamente **`MiniApp`** e incolla [MiniApp.html](./MiniApp.html).
3. Vai su **Impostazioni progetto (ingranaggio) → Proprietà script → Aggiungi proprietà script**:
   - `BOT_TOKEN`: il token di `@BotFather`
   - `API_SECRET`: una password segreta a tua scelta (la stessa che metterai in `.env.local`)
   - `BOT_USERNAME`: username del bot senza `@`
   - `MINI_APP_SHORTNAME`: shortname scelto al punto 1.2 (es. `accounting`)
   - *(Dopo il primo `/id` nel Supergruppo aggiungerai anche `ALLOWED_CHAT_ID` e `ALLOWED_USER_IDS`)*
4. Nell'editor Apps Script seleziona la funzione **`setupSheets`** e clicca **Esegui** (crea da solo tutte le 6 schede e le colonne formattate).
5. Clicca **Deploy → Nuova distribuzione → Tipo: App web**:
   - **Esegui come**: *Me*
   - **Chi può accedere**: *Chiunque* (la sicurezza è garantita dalla verifica crittografica `initData` di Telegram e da `API_SECRET`)
   - Copia l'**URL app web** generato.
6. Aggiorna l'URL della Mini App su `@BotFather` (`/myapps` → *Edit Web App URL*) con l'URL appena copiato, poi nell'editor Apps Script esegui la funzione **`setTelegramWebhook`**.
7. Nel tuo Supergruppo Telegram scrivi `/id`: il bot ti risponderà con `Chat ID` e `User ID`. Inseriscili nelle **Proprietà script** come `ALLOWED_CHAT_ID` e `ALLOWED_USER_IDS`.

## 3. Collegamento all'App Locale (`/accounting-pizza`)
Aggiungi queste due righe nel file `.env.local` del progetto (mai su Git!):
```env
GOOGLE_SHEET_SYNC_URL=https://script.google.com/macros/s/IL_TUO_ID/exec
GOOGLE_SHEET_SYNC_SECRET=LA_TUA_CHIAVE_SEGRETA
```
Riavvia `npm run dev`, apri `/accounting-pizza` e clicca **"Invia Storico su Sheet"** una prima volta per caricare tutti i 22 mesi storici (`2025-01` → `2026-10`) e i `24` dipendenti sul Google Sheet.
