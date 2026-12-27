# Attivazione Lettore Ricevute Bancarie Telegram (Village + Pizza)

Un unico webhook Vercel (`/api/acc/slip-webhook`) legge automaticamente gli screenshot dei bonifici bancari (K PLUS, Bangkok Bank, SCB, Krungthai, PromptPay) condivisi nel supergruppo Telegram **`-1005704695279`**:
- **Topic `2` (`Flower Power Village`)** → salva su Supabase `acc_village_costs`
- **Topic `Flower Power Pizza`** → salva su Supabase `acc_pizza_months` + sincronizza il Google Sheet esistente

## 1. Variabili da aggiungere su Vercel (Settings → Environment Variables)

| Variabile | Valore |
|---|---|
| `ACCOUNTING_TG_BOT_TOKEN` | Token del Bot Accounting (lo stesso già usato in `Code.gs` → Script Properties `BOT_TOKEN`) |
| `ACCOUNTING_TG_WEBHOOK_SECRET` | Una stringa segreta casuale di 24+ caratteri (scelta da te) |
| `ACCOUNTING_TG_CHAT_ID` | `-1005704695279` *(opzionale: già default)* |
| `ACCOUNTING_TG_VILLAGE_THREAD_ID` | `2` *(opzionale: già default)* |
| `ACCOUNTING_TG_PIZZA_THREAD_ID` | *(opzionale)* ID del topic Flower Power Pizza — lo ottieni scrivendo `/topicid` nel topic Pizza |
| `ACCOUNTING_TG_ALLOWED_USERS` | *(opzionale)* ID utente Telegram autorizzati a confermare, separati da virgola |
| `GOOGLE_SHEET_SYNC_URL` | Lo stesso URL già presente nel tuo `.env.local` (per sincronizzare anche il Google Sheet Pizza) |
| `GOOGLE_SHEET_SYNC_SECRET` | Lo stesso segreto già presente nel tuo `.env.local` |

*(Verifica che `GEMINI_API_KEY`, `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` siano già presenti su Vercel.)*

## 2. Permessi Bot nel Supergruppo
1. Assicurati che il **Bot Accounting** sia membro/amministratore del supergruppo **`-1005704695279`** con permesso di leggere e inviare messaggi nei topic.

## 3. Attivazione Webhook (1 sola chiamata dopo il deploy su `main`)
Apri dal browser (o da PowerShell) sostituendo `IL_TUO_SECRET`:
```
https://flowerpowervillage.com/api/acc/slip-webhook-setup?secret=IL_TUO_SECRET
```
Quando risponde `"ok": true`, da quel momento ogni volta che condividi uno screenshot bancario nei due topic il Bot ti risponde in 2–3 secondi con la scheda di conferma e i pulsanti rapidi!
