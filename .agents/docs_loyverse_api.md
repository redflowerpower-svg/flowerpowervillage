# Loyverse REST API v1.0 — Reference Locale (Contabilità Pizzeria)

- **Base URL**: `https://api.loyverse.com/v1.0`
- **Auth**: `Authorization: Bearer <LOYVERSE_API_TOKEN>` (Personal Access Token da *Loyverse Back Office → Settings → Access tokens*). Il token risiede in `.env.local` (e facoltativamente in `.secret_docs/api_credentials_report.md` come `**LOYVERSE_API_TOKEN:** \`...\``), letto solo lato server locale in `server/accounting/envLoader.ts` e **mai** esposto al browser o a Vercel.
- **Endpoint utilizzati (sola lettura)**:
  - `GET /v1.0/stores` — elenco filiali
  - `GET /v1.0/pos_devices` — mappatura `pos_device_id → name` (esclusione filiale chiusa `"walking street"`)
  - `GET /v1.0/payment_types` — mappatura `payment_type_id → name` (`Cash`, `Card`, `Check`, `Line Man`, `Shopee Food`, ecc.)
  - `GET /v1.0/categories` — mappatura `category_id → name`
  - `GET /v1.0/items` — mappatura `item_id → { item_name, category_id }` e `variant_id → sku`
  - `GET /v1.0/receipts?limit=250&created_at_min=<ISO>&created_at_max=<ISO>&cursor=<cursor>` — scontrini completi (vendite e rimborsi)
- **Paginazione**: cursor-based (`cursor` nella risposta fino a esaurimento). Mantenere identici i filtri su tutte le pagine.
- **Rate limit**: `300 richieste / 300 secondi` (`HTTP 429` → retry con backoff).
- **Timezone**: `Asia/Bangkok` (`+07:00`). Si richiede una finestra con buffer ±1 giorno su `created_at_min/max` e si filtra rigorosamente sul mese/anno locale Bangkok di `receipt_date` (escludendo ricevute con `cancelled_at != null`).
