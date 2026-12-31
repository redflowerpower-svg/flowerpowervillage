# TikTok Marketing API v1.3 — Reference

Reference file for the isolated **Ads & Maps** compartment (`/ads`, source in `/src/marketing` and `/api/_handlers/marketing-api.ts`).

> **Important:** The TikTok Marketing API (Ads Manager / Business Center) is completely separate from the **TikTok Content Posting API** used by `/social` for publishing organic videos. Do not mix credentials or apps between the two compartments.

## 1. Portal & App Setup
- **Portal:** TikTok for Business Developers (`https://business-api.tiktok.com/portal`)
- **App Name:** `Flower Power Pizza Ads` *(status as of 2026-12-31: `Pending` approval)*
- **Business Center:** `Flower Power Pizza` (ID: `7536962481449959441`)
- **Primary Advertiser ID:** `7502853238464200720`
- **Developer Communication Email:** `info@flowerpowerpizza.com` (forwarded via Spaceship catch-all to Gmail)
- **Product / Permissions:** `Ad account management` (`All`), `Ads management` (`All`), `Reporting` (`All`)
- **Isolated OAuth Redirect URI:**
  - Production: `https://www.flowerpowerpizza.com/api/marketing-api?action=tiktok-oauth-callback`
  - Staging: `https://staging.flowerpowerpizza.com/api/marketing-api?action=tiktok-oauth-callback`
  - Local: `http://localhost:3000/api/marketing-api?action=tiktok-oauth-callback`

### Storage & Optional Environment Variables
Credentials are stored in RLS-protected `public.telegram_config` under:
- `marketing_tiktok_config` (App ID, App Secret, Advertiser ID, Redirect URI, short-lived OAuth state nonce)
- `marketing_tiktok_token` (Access Token, authorized Advertiser IDs)

Optional server-side env fallbacks (never expose to client):
- `TIKTOK_ADS_APP_ID`
- `TIKTOK_ADS_APP_SECRET`
- `TIKTOK_ADS_ACCESS_TOKEN`
- `TIKTOK_ADS_ADVERTISER_ID`

---

## 2. OAuth 2.0 Flow
1. **Authorize URL:**
   `https://business-api.tiktok.com/portal/auth?app_id=<APP_ID>&state=<STATE>&redirect_uri=<REDIRECT_URI>`
   *(Legacy redirect host `https://ads.tiktok.com/marketing_api/auth` also redirects here.)*
2. **Token Exchange (`POST`):**
   `https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/`
   ```json
   {
     "app_id": "<APP_ID>",
     "secret": "<APP_SECRET>",
     "auth_code": "<AUTH_CODE>"
   }
   ```
   Returns `data.access_token` and `data.advertiser_ids`.

---

## 3. Core Endpoints Used (Base: `https://business-api.tiktok.com/open_api/v1.3/`)
All requests require header: `Access-Token: <access_token>`.

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/campaign/get/` | `GET` | List campaigns (`advertiser_id`, `page_size`) |
| `/report/integrated/get/` | `GET` | Daily metrics (`report_type=BASIC`, `data_level=AUCTION_CAMPAIGN`, `dimensions=["stat_time_day","campaign_id"]`, `metrics=["spend","impressions","clicks","conversion","campaign_name"]`) |
| `/campaign/status/update/` | `POST` | Pause/Enable campaign (`advertiser_id`, `campaign_ids`, `opt_status`: `"ENABLE"` or `"DISABLE"` only — `DELETE` is intentionally blocked) |

---

## 4. Safety & Isolation Rules
- Zero automatic campaign activation: status changes to `ENABLE` require explicit user confirmation in `/ads`.
- Daily metrics are stored in `marketing_metrics_daily` with `source = 'tiktok_ads'`.
- Failures or timeouts from TikTok API never impact orders, kitchen, dining, or village bookings.
- Never log or return `appSecret` or `accessToken` in API responses.
