# Google Ads API & Google Business Profile API — Reference

Reference file for the isolated **Google Ads & Maps Marketing** compartment (`/marketing` and `/api/marketing-api`).

## 1. Google Cloud & OAuth Setup
- **Project Name:** `Flower Power Social Studio`
- **Project ID:** `flower-power-social-studio`
- **Project Number:** `129023399780`
- **OAuth Consent Screen Status:** In Production (External, internal use `1/100` users — refresh tokens do not expire after 7 days)
- **Required Scopes:**
  - `https://www.googleapis.com/auth/business.manage`
  - `https://www.googleapis.com/auth/adwords`
  - `openid email`

### Isolated Marketing Redirect URIs
Add these to the OAuth 2.0 Web Client (`Flower Power Google Business Studio`) in Google Cloud Console:
- `https://www.flowerpowerpizza.com/api/marketing-oauth-callback`
- `https://flowerpowerpizza.com/api/marketing-oauth-callback`
- `https://staging.flowerpowerpizza.com/api/marketing-oauth-callback` *(optional, for staging OAuth testing before production deploy)*
- `http://localhost:3000/api/marketing-oauth-callback`

### Environment Variables (Optional Override)
Credentials can also be saved securely through the `/marketing` Settings tab (stored in RLS-protected `public.telegram_config` under `marketing_google_config` and `marketing_google_token`).
- `GOOGLE_MARKETING_CLIENT_ID` (fallback: `GOOGLE_BUSINESS_CLIENT_ID`, `GOOGLE_CLIENT_ID`)
- `GOOGLE_MARKETING_CLIENT_SECRET` (fallback: `GOOGLE_BUSINESS_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`)
- `GOOGLE_ADS_DEVELOPER_TOKEN` (optional — legacy developer tokens were sunset Sept 9, 2026)

---

## 2. Google Ads API (v26 / Explorer Access Level)
- **Manager Account (MCC):** `Flower Power Manager` — ID `702-239-9693` (`7022399693`)
- **Access Level:** `EXPLORER` (active in production)
  - `2,880` production operations/day
  - `15,000` test operations/day
- **Note on Developer Tokens:** Traditional Google Ads developer tokens were sunset on **September 9, 2026**. Quota and access level are governed directly by the Google Cloud project owning the OAuth client (`flower-power-social-studio`).
- **API Version:** `v26` (automatic single retry on `v25` if `404` is returned).
- **Base Endpoint:** `https://googleads.googleapis.com/v26`
- **Required Headers:**
  - `Authorization: Bearer <access_token>`
  - `Content-Type: application/json`
  - `x-goog-user-project: flower-power-social-studio`
  - `login-customer-id: 7022399693` (when querying through MCC)
  - `developer-token: <optional_legacy_token>` (only if configured)
- **Key Endpoints:**
  - Accessible customers: `GET /v26/customers:listAccessibleCustomers`
  - GAQL search (campaigns & daily metrics): `POST /v26/customers/{customerId}/googleAds:search`

---

## 3. Google Business Profile APIs (v1)
1. **Account Management API v1**
   - `GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts`
2. **Business Information API v1**
   - List locations: `GET https://mybusinessbusinessinformation.googleapis.com/v1/{parent=accounts/*}/locations?readMask=name,title,websiteUri,phoneNumbers,storefrontAddress,profile,metadata`
   - Read location: `GET https://mybusinessbusinessinformation.googleapis.com/v1/{name=locations/*}?readMask=name,title,websiteUri,phoneNumbers,storefrontAddress,profile,metadata`
   - Update location: `PATCH https://mybusinessbusinessinformation.googleapis.com/v1/{name=locations/*}?updateMask=websiteUri,profile.description`
3. **Business Profile Performance API v1**
   - Daily metrics time series: `GET https://businessprofileperformance.googleapis.com/v1/{location=locations/*}:fetchMultiDailyMetricsTimeSeries`
   - Metrics synced:
     - `WEBSITE_CLICKS`
     - `CALL_CLICKS`
     - `BUSINESS_DIRECTION_REQUESTS`
     - `BUSINESS_IMPRESSIONS_DESKTOP_MAPS`
     - `BUSINESS_IMPRESSIONS_MOBILE_MAPS`
     - `BUSINESS_IMPRESSIONS_DESKTOP_SEARCH`
     - `BUSINESS_IMPRESSIONS_MOBILE_SEARCH`
   - Query range format: `dailyRange.start_date.{year,month,day}` and `dailyRange.end_date.{year,month,day}`.

---

## 4. Brand & Tracking Guardrails (Flower Power Pizza Ranong)
- **Brand Identity:** Authentic Traditional Italian Pizza, Fresh Pasta & Homemade Italian Dishes (near Rak Sawarin Hot Spring, Bang Rin, Ranong).
- **Strictly Forbidden Terms:** Never mention Neapolitan/Naples/เนเปิลส์ or wood-fired/wood oven/forno a legna/เตาฟืน in Google Business descriptions or campaign copy. Backend and frontend both enforce regex guards.
- **Channel Strategy:** Keep the existing 10% first-order delivery welcome discount active; track Google Maps & Google Ads at full margin via clean UTM links (`?utm_source=google_maps&utm_medium=organic`, `?utm_source=google_ads&utm_medium=cpc&utm_campaign=...`).
- **60-Day Promo Protection:** Leave the Google Ads Client Customer ID empty until ready to launch paid spend under MCC `702-239-9693`.
