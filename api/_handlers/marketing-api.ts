import crypto from "crypto";
import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const CONFIG_ROW_ID = "marketing_google_config";
const TOKEN_ROW_ID = "marketing_google_token";
const LEGACY_GBP_CONFIG_ROW_ID = "google_business_config";
const LEGACY_GBP_TOKEN_ROW_ID = "google_business_token";

const DEFAULT_GCP_PROJECT_ID = "flower-power-social-studio";
const DEFAULT_MCC_ID = "702-239-9693";
const DEFAULT_GOOGLE_ADS_VERSION = "v26";
const DEFAULT_PROD_REDIRECT_URI = "https://www.flowerpowerpizza.com/api/marketing-oauth-callback";
const DEFAULT_LOCAL_REDIRECT_URI = "http://localhost:3000/api/marketing-oauth-callback";
const OAUTH_SCOPES = "https://www.googleapis.com/auth/business.manage https://www.googleapis.com/auth/adwords openid email";

const FORBIDDEN_PIZZA_TERMS_REGEX =
  /\b(napoletan[aoe]?|naples|wood[- ]?fired|wood[- ]?oven|forno a legna|holzofen)\b|เนเปิลส์|เตาฟืน/i;

const GBP_DAILY_METRICS = [
  "WEBSITE_CLICKS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
] as const;

interface MarketingGoogleConfig {
  gcpProjectId: string;
  mccId: string;
  customerId: string;
  gbpAccountName: string;
  gbpLocationName: string;
  gbpLocationTitle: string;
  googleAdsApiVersion: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
  developerToken: string;
  oauthState?: string | null;
  oauthStateExpiresAt?: number | null;
  updatedAt?: string;
}

interface MarketingGoogleToken {
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  scope?: string | null;
  email?: string | null;
  locations: GoogleLocationRecord[];
  accessible_customers: string[];
  child_accounts?: GoogleAdsChildAccount[];
  updated_at?: string;
}

interface GoogleLocationRecord {
  account: string;
  name: string;
  title: string;
  websiteUri?: string;
  phoneNumbers?: unknown;
  storefrontAddress?: unknown;
  profile?: { description?: string };
  metadata?: unknown;
}

interface GoogleAdsChildAccount {
  id: string;
  descriptiveName: string;
  manager: boolean;
  currencyCode: string;
  status: string;
}

function getSupabaseForRequest(
  req: VercelRequest
): { client: SupabaseClient; mode: "service_role" | "authenticated_jwt" } | null {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (supabaseUrl && serviceRoleKey) {
    return {
      mode: "service_role",
      client: createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }

  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
  const authHeader = String(req.headers.authorization || "");
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (supabaseUrl && anonKey && bearerToken) {
    return {
      mode: "authenticated_jwt",
      client: createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      }),
    };
  }

  return null;
}

function parseBody(req: VercelRequest): Record<string, any> {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body as Record<string, any>;
}

function getRequestHost(req: VercelRequest): string {
  return String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
}

function getDefaultRedirectUri(req: VercelRequest): string {
  const host = getRequestHost(req);
  if (host.includes("localhost") || host.includes("127.0.0.1")) {
    return DEFAULT_LOCAL_REDIRECT_URI;
  }
  return DEFAULT_PROD_REDIRECT_URI;
}

function isValidDateISO(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function bangkokDateISO(offsetDays = 0): string {
  const ms = Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

function digitsOnly(value: string | null | undefined): string {
  return String(value || "").replace(/\D/g, "");
}

function parseDateParts(dateIso: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateIso.split("-").map((part) => Number(part));
  return { year: y, month: m, day: d };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function verifyStaffJwt(req: VercelRequest, supabase: SupabaseClient) {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

async function readTelegramConfigRow(supabase: SupabaseClient, id: string) {
  const { data } = await supabase
    .from("telegram_config")
    .select("id, bot_token, chat_id, updated_at")
    .eq("id", id)
    .maybeSingle();
  return data;
}

async function loadConfig(supabase: SupabaseClient, req: VercelRequest): Promise<MarketingGoogleConfig> {
  const row = await readTelegramConfigRow(supabase, CONFIG_ROW_ID);
  const parsed = safeJsonParse<Partial<MarketingGoogleConfig>>(row?.chat_id, {});

  let clientId = parsed.clientId || "";
  let clientSecret = parsed.clientSecret || "";
  let developerToken = parsed.developerToken || process.env.GOOGLE_ADS_DEVELOPER_TOKEN || "";

  if (!clientId) {
    clientId =
      process.env.GOOGLE_MARKETING_CLIENT_ID ||
      process.env.GOOGLE_BUSINESS_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      "";
  }
  if (!clientSecret) {
    clientSecret =
      process.env.GOOGLE_MARKETING_CLIENT_SECRET ||
      process.env.GOOGLE_BUSINESS_CLIENT_SECRET ||
      process.env.GOOGLE_CLIENT_SECRET ||
      "";
  }

  // Fallback read-only check to legacy google_business_config if credentials still absent
  if (!clientId || !clientSecret) {
    const legacyRow = await readTelegramConfigRow(supabase, LEGACY_GBP_CONFIG_ROW_ID);
    const legacyParsed = safeJsonParse<Record<string, any>>(legacyRow?.chat_id, {});
    if (!clientId && legacyParsed.client_id) clientId = String(legacyParsed.client_id);
    if (!clientSecret && legacyParsed.client_secret) clientSecret = String(legacyParsed.client_secret);
  }

  return {
    gcpProjectId: parsed.gcpProjectId || DEFAULT_GCP_PROJECT_ID,
    mccId: parsed.mccId || DEFAULT_MCC_ID,
    customerId: parsed.customerId || "",
    gbpAccountName: parsed.gbpAccountName || "",
    gbpLocationName: parsed.gbpLocationName || "",
    gbpLocationTitle: parsed.gbpLocationTitle || "",
    googleAdsApiVersion: parsed.googleAdsApiVersion || DEFAULT_GOOGLE_ADS_VERSION,
    redirectUri: parsed.redirectUri || getDefaultRedirectUri(req),
    clientId,
    clientSecret,
    developerToken,
    oauthState: parsed.oauthState || null,
    oauthStateExpiresAt: parsed.oauthStateExpiresAt || null,
    updatedAt: parsed.updatedAt || row?.updated_at || undefined,
  };
}

async function saveConfig(supabase: SupabaseClient, config: MarketingGoogleConfig): Promise<void> {
  const payload = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  await supabase.from("telegram_config").upsert({
    id: CONFIG_ROW_ID,
    bot_token: "config",
    chat_id: JSON.stringify(payload),
    updated_at: new Date().toISOString(),
  });
}

async function loadToken(
  supabase: SupabaseClient
): Promise<{ token: MarketingGoogleToken | null; source: "marketing" | "legacy_social" | null }> {
  const primary = await readTelegramConfigRow(supabase, TOKEN_ROW_ID);
  if (primary?.bot_token) {
    const meta = safeJsonParse<Record<string, any>>(primary.chat_id, {});
    return {
      source: "marketing",
      token: {
        access_token: primary.bot_token,
        refresh_token: meta.refresh_token || null,
        expires_at: Number(meta.expires_at || 0),
        scope: meta.scope || null,
        email: meta.email || null,
        locations: Array.isArray(meta.locations) ? meta.locations : [],
        accessible_customers: Array.isArray(meta.accessible_customers) ? meta.accessible_customers : [],
        child_accounts: Array.isArray(meta.child_accounts) ? meta.child_accounts : [],
        updated_at: meta.updated_at || primary.updated_at,
      },
    };
  }

  // Read-only fallback detection of legacy google_business_token
  const legacy = await readTelegramConfigRow(supabase, LEGACY_GBP_TOKEN_ROW_ID);
  if (legacy?.bot_token) {
    const meta = safeJsonParse<Record<string, any>>(legacy.chat_id, {});
    return {
      source: "legacy_social",
      token: {
        access_token: legacy.bot_token,
        refresh_token: meta.refresh_token || null,
        expires_at: Number(meta.expires_at || 0),
        scope: meta.scope || null,
        email: meta.primary_account || meta.email || null,
        locations: Array.isArray(meta.locations) ? meta.locations : [],
        accessible_customers: [],
        child_accounts: [],
        updated_at: meta.updated_at || legacy.updated_at,
      },
    };
  }

  return { token: null, source: null };
}

async function saveToken(supabase: SupabaseClient, token: MarketingGoogleToken): Promise<void> {
  const { access_token, ...meta } = token;
  await supabase.from("telegram_config").upsert({
    id: TOKEN_ROW_ID,
    bot_token: access_token,
    chat_id: JSON.stringify({
      ...meta,
      updated_at: new Date().toISOString(),
    }),
    updated_at: new Date().toISOString(),
  });
}

function buildMaskedConnectionState(
  config: MarketingGoogleConfig,
  token: MarketingGoogleToken | null,
  tokenSource: "marketing" | "legacy_social" | null
) {
  return {
    gcpProjectId: config.gcpProjectId,
    mccId: config.mccId,
    customerId: config.customerId,
    gbpAccountName: config.gbpAccountName,
    gbpLocationName: config.gbpLocationName,
    gbpLocationTitle: config.gbpLocationTitle,
    googleAdsApiVersion: config.googleAdsApiVersion,
    redirectUri: config.redirectUri,
    hasClientId: Boolean(config.clientId),
    hasClientSecret: Boolean(config.clientSecret),
    hasDeveloperToken: Boolean(config.developerToken),
    isConnected: Boolean(token?.access_token || token?.refresh_token),
    hasRefreshToken: Boolean(token?.refresh_token),
    tokenSource,
    connectedEmail: token?.email || null,
    scope: token?.scope || null,
    expiresAt: token?.expires_at || null,
    locations: token?.locations || [],
    accessibleCustomers: token?.accessible_customers || [],
    childAccounts: token?.child_accounts || [],
    updatedAt: token?.updated_at || config.updatedAt || null,
  };
}

function buildGoogleAdsHeaders(
  accessToken: string,
  config: MarketingGoogleConfig,
  includeLoginCustomer = true
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "x-goog-user-project": config.gcpProjectId || DEFAULT_GCP_PROJECT_ID,
  };
  const mccDigits = digitsOnly(config.mccId);
  if (includeLoginCustomer && mccDigits) {
    headers["login-customer-id"] = mccDigits;
  }
  if (config.developerToken) {
    headers["developer-token"] = config.developerToken;
  }
  return headers;
}

async function fetchGoogleAdsWithVersionFallback(
  pathSuffix: string,
  options: { method: "GET" | "POST"; body?: string },
  accessToken: string,
  config: MarketingGoogleConfig,
  includeLoginCustomer = true
): Promise<{ ok: boolean; status: number; version: string; data: any }> {
  const primaryVersion = (config.googleAdsApiVersion || DEFAULT_GOOGLE_ADS_VERSION).replace(/^\/+|\/+$/g, "");
  const versions = primaryVersion === "v25" ? ["v25"] : [primaryVersion, "v25"];

  let lastResult = { ok: false, status: 500, version: primaryVersion, data: {} as any };
  for (const version of versions) {
    const url = `https://googleads.googleapis.com/${version}/${pathSuffix}`;
    const res = await fetch(url, {
      method: options.method,
      headers: buildGoogleAdsHeaders(accessToken, config, includeLoginCustomer),
      body: options.body,
    });
    const data = await res.json().catch(() => ({}));
    lastResult = { ok: res.ok, status: res.status, version, data };
    if (res.status !== 404) {
      return lastResult;
    }
  }
  return lastResult;
}

async function getValidAccessToken(
  supabase: SupabaseClient,
  config: MarketingGoogleConfig
): Promise<{ accessToken: string; token: MarketingGoogleToken }> {
  const { token } = await loadToken(supabase);
  if (!token) {
    throw new Error("Account Google non ancora collegato. Apri la scheda 'Connessione Google' e clicca 'Collega Account Google (OAuth)'.");
  }

  const stillValid = Boolean(token.access_token) && token.expires_at > Date.now() + 120_000;
  if (stillValid) {
    return { accessToken: token.access_token, token };
  }

  if (!token.refresh_token) {
    throw new Error("Token Google scaduto e refresh_token assente. Ripeti il login OAuth dalla scheda 'Connessione Google'.");
  }

  if (!config.clientId || !config.clientSecret) {
    throw new Error("Client ID o Client Secret Google mancanti nelle impostazioni di 'Connessione Google'.");
  }

  const params = new URLSearchParams();
  params.set("client_id", config.clientId);
  params.set("client_secret", config.clientSecret);
  params.set("refresh_token", token.refresh_token);
  params.set("grant_type", "refresh_token");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Rinnovo token Google fallito: ${data.error_description || data.error || res.statusText}`);
  }

  const updated: MarketingGoogleToken = {
    ...token,
    access_token: data.access_token,
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
    scope: data.scope || token.scope || null,
  };
  await saveToken(supabase, updated);
  return { accessToken: updated.access_token, token: updated };
}

async function discoverGoogleAssets(
  accessToken: string,
  config: MarketingGoogleConfig
): Promise<{
  email: string | null;
  accounts: any[];
  locations: GoogleLocationRecord[];
  accessibleCustomers: string[];
  childAccounts: GoogleAdsChildAccount[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  let email: string | null = null;
  let accounts: any[] = [];
  const locations: GoogleLocationRecord[] = [];
  let accessibleCustomers: string[] = [];
  const childAccounts: GoogleAdsChildAccount[] = [];

  // 1. User email
  try {
    const infoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (infoRes.ok) {
      const info = await infoRes.json().catch(() => ({}));
      if (info?.email) email = String(info.email);
    }
  } catch {
    // non-fatal
  }

  // 2. Google Business Profile accounts & locations
  try {
    const accRes = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    });
    const accData = await accRes.json().catch(() => ({}));
    if (!accRes.ok) {
      warnings.push(`GBP accounts: ${accData?.error?.message || `HTTP ${accRes.status}`}`);
    } else if (Array.isArray(accData.accounts)) {
      accounts = accData.accounts;
      for (const acc of accounts) {
        const parent = String(acc.name || "");
        if (!parent) continue;
        try {
          const locUrl = `https://mybusinessbusinessinformation.googleapis.com/v1/${parent}/locations?readMask=name,title,websiteUri,phoneNumbers,storefrontAddress,profile,metadata`;
          const locRes = await fetch(locUrl, {
            headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
          });
          const locData = await locRes.json().catch(() => ({}));
          if (!locRes.ok) {
            warnings.push(`GBP locations (${parent}): ${locData?.error?.message || `HTTP ${locRes.status}`}`);
            continue;
          }
          if (Array.isArray(locData.locations)) {
            for (const loc of locData.locations) {
              locations.push({
                account: parent,
                name: String(loc.name || ""),
                title: String(loc.title || loc.name || ""),
                websiteUri: loc.websiteUri || "",
                phoneNumbers: loc.phoneNumbers,
                storefrontAddress: loc.storefrontAddress,
                profile: loc.profile,
                metadata: loc.metadata,
              });
            }
          }
        } catch (locErr: any) {
          warnings.push(`GBP locations error: ${locErr?.message || locErr}`);
        }
      }
    }
  } catch (err: any) {
    warnings.push(`GBP discovery error: ${err?.message || err}`);
  }

  // 3. Google Ads accessible customers
  try {
    const adsRes = await fetchGoogleAdsWithVersionFallback(
      "customers:listAccessibleCustomers",
      { method: "GET" },
      accessToken,
      config,
      false
    );
    if (adsRes.ok && Array.isArray(adsRes.data?.resourceNames)) {
      accessibleCustomers = adsRes.data.resourceNames.map((rn: string) => String(rn));
    } else if (!adsRes.ok) {
      warnings.push(`Google Ads customers: ${adsRes.data?.error?.message || `HTTP ${adsRes.status}`}`);
    }
  } catch (err: any) {
    warnings.push(`Google Ads discovery error: ${err?.message || err}`);
  }

  // 4. Child accounts under MCC (optional)
  const mccDigits = digitsOnly(config.mccId);
  if (mccDigits) {
    try {
      const searchRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${mccDigits}/googleAds:search`,
        {
          method: "POST",
          body: JSON.stringify({
            query:
              "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.currency_code, customer_client.status FROM customer_client",
          }),
        },
        accessToken,
        config,
        true
      );
      if (searchRes.ok && Array.isArray(searchRes.data?.results)) {
        for (const row of searchRes.data.results) {
          const cc = row?.customerClient;
          if (!cc?.id) continue;
          childAccounts.push({
            id: String(cc.id),
            descriptiveName: String(cc.descriptiveName || cc.id),
            manager: Boolean(cc.manager),
            currencyCode: String(cc.currencyCode || "THB"),
            status: String(cc.status || "ENABLED"),
          });
        }
      }
    } catch {
      // non-fatal if MCC has no child ad accounts yet
    }
  }

  return { email, accounts, locations, accessibleCustomers, childAccounts, warnings };
}

function validatePizzaBrandCopy(text: string | undefined | null, fieldLabel: string): string | null {
  if (!text) return null;
  if (FORBIDDEN_PIZZA_TERMS_REGEX.test(text)) {
    return `${fieldLabel} contiene termini vietati dal brand (vietato citare 'napoletana/Naples' o 'forno a legna/wood-fired'). Usa 'autentica pizza tradizionale italiana'.`;
  }
  return null;
}

export async function handleMarketingApi(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const body = parseBody(req);
  const rawUrl = String(req.url || "").toLowerCase();
  const action = String(
    req.query.action ||
      body.action ||
      (rawUrl.includes("marketing-oauth-callback") ? "oauth-callback" : "dashboard")
  ).toLowerCase();

  const sb = getSupabaseForRequest(req);
  if (!sb) {
    if (action === "oauth-callback") {
      return res.redirect(
        302,
        "/marketing?tab=settings&oauth=error&message=Abilita+SUPABASE_SERVICE_ROLE_KEY+su+Preview+in+Vercel"
      );
    }
    return res.status(500).json({
      ok: false,
      error: "Configura SUPABASE_SERVICE_ROLE_KEY su Vercel (anche su Preview) per abilitare le API marketing.",
    });
  }
  const supabase = sb.client;

  // =========================================================================
  // PUBLIC OAUTH REDIRECT CALLBACK (validated via short-lived nonce `state`)
  // =========================================================================
  if (action === "oauth-callback") {
    if (sb.mode !== "service_role") {
      return res.redirect(
        302,
        "/marketing?tab=settings&oauth=error&message=Abilita+SUPABASE_SERVICE_ROLE_KEY+su+Preview+in+Vercel"
      );
    }
    const query = req.query || {};
    const oauthError = query.error ? String(query.error) : "";
    const oauthErrorDesc = query.error_description ? String(query.error_description) : "";
    if (oauthError) {
      return res.redirect(
        302,
        `/marketing?tab=settings&oauth=error&message=${encodeURIComponent(oauthErrorDesc || oauthError)}`
      );
    }

    const code = query.code ? String(query.code) : "";
    const returnedState = query.state ? String(query.state) : "";
    if (!code) {
      return res.redirect(302, "/marketing?tab=settings&oauth=error&message=Codice+OAuth+mancante");
    }

    const config = await loadConfig(supabase, req);
    const stateValid =
      Boolean(config.oauthState) &&
      returnedState === config.oauthState &&
      Number(config.oauthStateExpiresAt || 0) > Date.now();

    if (!stateValid) {
      return res.redirect(
        302,
        "/marketing?tab=settings&oauth=error&message=Sessione+OAuth+scaduta,+riprova"
      );
    }

    if (!config.clientId || !config.clientSecret) {
      return res.redirect(
        302,
        "/marketing?tab=settings&oauth=error&message=Client+ID+o+Client+Secret+mancanti"
      );
    }

    try {
      const tokenParams = new URLSearchParams();
      tokenParams.set("code", code);
      tokenParams.set("client_id", config.clientId);
      tokenParams.set("client_secret", config.clientSecret);
      tokenParams.set("redirect_uri", config.redirectUri || getDefaultRedirectUri(req));
      tokenParams.set("grant_type", "authorization_code");

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: tokenParams.toString(),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        const msg = tokenData.error_description || tokenData.error || "Scambio token Google fallito";
        return res.redirect(302, `/marketing?tab=settings&oauth=error&message=${encodeURIComponent(msg)}`);
      }

      const existing = await loadToken(supabase);
      const refreshToken = tokenData.refresh_token || existing.token?.refresh_token || null;
      const accessToken = String(tokenData.access_token);
      const expiresIn = Number(tokenData.expires_in || 3600);

      const assets = await discoverGoogleAssets(accessToken, config);

      await saveToken(supabase, {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: Date.now() + expiresIn * 1000,
        scope: tokenData.scope || OAUTH_SCOPES,
        email: assets.email || existing.token?.email || null,
        locations: assets.locations,
        accessible_customers: assets.accessibleCustomers,
        child_accounts: assets.childAccounts,
      });

      // Auto-select pizza location if none configured yet
      let nextLocationName = config.gbpLocationName;
      let nextLocationTitle = config.gbpLocationTitle;
      let nextAccountName = config.gbpAccountName;
      if (!nextLocationName && assets.locations.length > 0) {
        const pizzaLoc =
          assets.locations.find((l) => l.title.toLowerCase().includes("pizza")) || assets.locations[0];
        nextLocationName = pizzaLoc.name;
        nextLocationTitle = pizzaLoc.title;
        nextAccountName = pizzaLoc.account;
      }

      await saveConfig(supabase, {
        ...config,
        gbpAccountName: nextAccountName,
        gbpLocationName: nextLocationName,
        gbpLocationTitle: nextLocationTitle,
        oauthState: null,
        oauthStateExpiresAt: null,
      });

      return res.redirect(
        302,
        `/marketing?tab=settings&oauth=connected&locations=${assets.locations.length}&ads=${assets.accessibleCustomers.length}`
      );
    } catch (err: any) {
      return res.redirect(
        302,
        `/marketing?tab=settings&oauth=error&message=${encodeURIComponent(err?.message || "Errore interno OAuth")}`
      );
    }
  }

  // =========================================================================
  // ALL OTHER ACTIONS REQUIRE VALID SUPABASE STAFF JWT
  // =========================================================================
  const staffUser = await verifyStaffJwt(req, supabase);
  if (!staffUser) {
    return res.status(401).json({ ok: false, error: "Autenticazione staff richiesta." });
  }

  try {
    // -----------------------------------------------------------------------
    // 1. GET ?action=dashboard
    // -----------------------------------------------------------------------
    if (action === "dashboard" && req.method === "GET") {
      const from = isValidDateISO(req.query.from) ? req.query.from : bangkokDateISO(-29);
      const to = isValidDateISO(req.query.to) ? req.query.to : bangkokDateISO(0);
      const brand = String(req.query.brand || "pizza").toLowerCase() === "village" ? "village" : "pizza";

      const [campaignsRes, metricsRes, eventsRes, config, tokenBundle] = await Promise.all([
        supabase
          .from("marketing_campaigns")
          .select("*")
          .eq("brand", brand)
          .order("updated_at", { ascending: false }),
        supabase
          .from("marketing_metrics_daily")
          .select("*")
          .eq("brand", brand)
          .gte("metric_date", from)
          .lte("metric_date", to)
          .order("metric_date", { ascending: true }),
        supabase
          .from("promo_attribution_events")
          .select("*")
          .eq("brand", brand)
          .gte("created_at", `${from}T00:00:00.000Z`)
          .lte("created_at", `${to}T23:59:59.999Z`)
          .order("created_at", { ascending: false })
          .limit(200),
        loadConfig(supabase, req),
        loadToken(supabase),
      ]);

      const campaigns = campaignsRes.data || [];
      const metrics = metricsRes.data || [];
      const events = eventsRes.data || [];

      let impressions = 0;
      let clicks = 0;
      let costThb = 0;
      let conversions = 0;
      let directionRequests = 0;
      let callClicks = 0;
      let websiteClicks = 0;

      for (const m of metrics) {
        impressions += Number(m.impressions || 0);
        clicks += Number(m.clicks || 0);
        costThb += Number(m.cost_thb || 0);
        conversions += Number(m.conversions || 0);
        directionRequests += Number(m.direction_requests || 0);
        callClicks += Number(m.call_clicks || 0);
        websiteClicks += Number(m.website_clicks || 0);
      }

      let attributedSubtotalThb = 0;
      let attributedDiscountThb = 0;
      let attributedNetThb = 0;
      const channelMap = new Map<
        string,
        { channel: string; orders: number; subtotalThb: number; discountThb: number; netThb: number }
      >();

      for (const ev of events) {
        const sub = Number(ev.subtotal_thb || 0);
        const disc = Number(ev.discount_thb || 0);
        const net = Number(ev.net_total_thb || 0);
        attributedSubtotalThb += sub;
        attributedDiscountThb += disc;
        attributedNetThb += net;

        const ch = String(ev.source_channel || "direct");
        const cur = channelMap.get(ch) || {
          channel: ch,
          orders: 0,
          subtotalThb: 0,
          discountThb: 0,
          netThb: 0,
        };
        cur.orders += 1;
        cur.subtotalThb += sub;
        cur.discountThb += disc;
        cur.netThb += net;
        channelMap.set(ch, cur);
      }

      const channelBreakdown = Array.from(channelMap.values()).sort((a, b) => b.netThb - a.netThb);
      const summary = {
        impressions,
        clicks,
        costThb: Math.round(costThb * 100) / 100,
        cpcThb: clicks > 0 ? Math.round((costThb / clicks) * 100) / 100 : 0,
        ctrPct: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
        conversions: Math.round(conversions * 100) / 100,
        directionRequests,
        callClicks,
        websiteClicks,
        attributedOrders: events.length,
        attributedSubtotalThb: Math.round(attributedSubtotalThb * 100) / 100,
        attributedDiscountThb: Math.round(attributedDiscountThb * 100) / 100,
        attributedNetThb: Math.round(attributedNetThb * 100) / 100,
        roas: costThb > 0 ? Math.round((attributedNetThb / costThb) * 100) / 100 : null,
      };

      return res.status(200).json({
        ok: true,
        range: { from, to },
        brand,
        summary,
        channelBreakdown,
        campaigns,
        metrics,
        events,
        connection: buildMaskedConnectionState(config, tokenBundle.token, tokenBundle.source),
      });
    }

    // -----------------------------------------------------------------------
    // 2. POST action=save-config
    // -----------------------------------------------------------------------
    if (action === "save-config" && req.method === "POST") {
      const current = await loadConfig(supabase, req);
      const updated: MarketingGoogleConfig = {
        ...current,
        gcpProjectId: String(body.gcpProjectId || current.gcpProjectId || DEFAULT_GCP_PROJECT_ID).trim(),
        mccId: String(body.mccId || current.mccId || DEFAULT_MCC_ID).trim(),
        customerId: body.customerId !== undefined ? String(body.customerId).trim() : current.customerId,
        gbpAccountName:
          body.gbpAccountName !== undefined ? String(body.gbpAccountName).trim() : current.gbpAccountName,
        gbpLocationName:
          body.gbpLocationName !== undefined ? String(body.gbpLocationName).trim() : current.gbpLocationName,
        gbpLocationTitle:
          body.gbpLocationTitle !== undefined ? String(body.gbpLocationTitle).trim() : current.gbpLocationTitle,
        googleAdsApiVersion: String(
          body.googleAdsApiVersion || current.googleAdsApiVersion || DEFAULT_GOOGLE_ADS_VERSION
        ).trim(),
        redirectUri: String(body.redirectUri || current.redirectUri || getDefaultRedirectUri(req)).trim(),
        clientId:
          typeof body.clientId === "string" && body.clientId.trim()
            ? body.clientId.trim()
            : current.clientId,
        clientSecret:
          typeof body.clientSecret === "string" && body.clientSecret.trim()
            ? body.clientSecret.trim()
            : current.clientSecret,
        developerToken:
          typeof body.developerToken === "string" && body.developerToken.trim()
            ? body.developerToken.trim()
            : current.developerToken,
      };

      await saveConfig(supabase, updated);
      const tokenBundle = await loadToken(supabase);
      return res.status(200).json({
        ok: true,
        connection: buildMaskedConnectionState(updated, tokenBundle.token, tokenBundle.source),
      });
    }

    // -----------------------------------------------------------------------
    // 3. POST action=oauth-url
    // -----------------------------------------------------------------------
    if (action === "oauth-url" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      if (!config.clientId || !config.clientSecret) {
        return res.status(400).json({
          ok: false,
          error:
            "Inserisci e salva prima Client ID e Client Secret (dal client OAuth 'Flower Power Google Business Studio') nella scheda Connessione Google.",
        });
      }

      const redirectUri =
        typeof body.redirectUri === "string" && body.redirectUri.trim()
          ? body.redirectUri.trim()
          : config.redirectUri || getDefaultRedirectUri(req);

      const state = `mkt_${crypto.randomBytes(16).toString("hex")}`;
      await saveConfig(supabase, {
        ...config,
        redirectUri,
        oauthState: state,
        oauthStateExpiresAt: Date.now() + 15 * 60 * 1000,
      });

      const params = new URLSearchParams();
      params.set("client_id", config.clientId);
      params.set("redirect_uri", redirectUri);
      params.set("response_type", "code");
      params.set("access_type", "offline");
      params.set("prompt", "consent");
      params.set("include_granted_scopes", "true");
      params.set("state", state);
      params.set("scope", OAUTH_SCOPES);

      return res.status(200).json({
        ok: true,
        authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri,
      });
    }

    // -----------------------------------------------------------------------
    // 4. POST action=discover-accounts
    // -----------------------------------------------------------------------
    if (action === "discover-accounts" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const { accessToken, token } = await getValidAccessToken(supabase, config);
      const assets = await discoverGoogleAssets(accessToken, config);

      await saveToken(supabase, {
        ...token,
        email: assets.email || token.email || null,
        locations: assets.locations,
        accessible_customers: assets.accessibleCustomers,
        child_accounts: assets.childAccounts,
      });

      let nextLocationName = config.gbpLocationName;
      let nextLocationTitle = config.gbpLocationTitle;
      let nextAccountName = config.gbpAccountName;
      if (!nextLocationName && assets.locations.length > 0) {
        const pizzaLoc =
          assets.locations.find((l) => l.title.toLowerCase().includes("pizza")) || assets.locations[0];
        nextLocationName = pizzaLoc.name;
        nextLocationTitle = pizzaLoc.title;
        nextAccountName = pizzaLoc.account;
        await saveConfig(supabase, {
          ...config,
          gbpAccountName: nextAccountName,
          gbpLocationName: nextLocationName,
          gbpLocationTitle: nextLocationTitle,
        });
      }

      return res.status(200).json({
        ok: true,
        email: assets.email || token.email || null,
        locations: assets.locations,
        accessibleCustomers: assets.accessibleCustomers,
        childAccounts: assets.childAccounts,
        warnings: assets.warnings,
      });
    }

    // -----------------------------------------------------------------------
    // 5. GET ?action=gbp-location
    // -----------------------------------------------------------------------
    if (action === "gbp-location" && req.method === "GET") {
      const config = await loadConfig(supabase, req);
      if (!config.gbpLocationName) {
        return res.status(400).json({
          ok: false,
          error: "Nessuna sede Google Maps selezionata. Vai in 'Connessione Google' e clicca 'Scansiona Sedi Maps'.",
        });
      }
      const { accessToken } = await getValidAccessToken(supabase, config);
      const url = `https://mybusinessbusinessinformation.googleapis.com/v1/${config.gbpLocationName}?readMask=name,title,websiteUri,phoneNumbers,storefrontAddress,profile,metadata`;
      const gbpRes = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      });
      const data = await gbpRes.json().catch(() => ({}));
      if (!gbpRes.ok) {
        return res.status(gbpRes.status).json({
          ok: false,
          error: data?.error?.message || `Errore lettura scheda Google Maps (HTTP ${gbpRes.status})`,
        });
      }
      return res.status(200).json({ ok: true, location: data });
    }

    // -----------------------------------------------------------------------
    // 6. POST action=gbp-update-location
    // -----------------------------------------------------------------------
    if (action === "gbp-update-location" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      if (!config.gbpLocationName) {
        return res.status(400).json({
          ok: false,
          error: "Nessuna sede Google Maps selezionata.",
        });
      }

      const websiteUri = typeof body.websiteUri === "string" ? body.websiteUri.trim() : undefined;
      const description = typeof body.description === "string" ? body.description.trim() : undefined;

      const updateFields: string[] = [];
      const payload: Record<string, any> = {};

      if (websiteUri !== undefined) {
        if (!websiteUri.startsWith("https://")) {
          return res.status(400).json({
            ok: false,
            error: "Il sito web deve iniziare con https:// (protocollo sicuro obbligatorio).",
          });
        }
        payload.websiteUri = websiteUri;
        updateFields.push("websiteUri");
      }

      if (description !== undefined) {
        if (description.length > 750) {
          return res.status(400).json({
            ok: false,
            error: `La descrizione supera il limite di Google (${description.length}/750 caratteri).`,
          });
        }
        const forbiddenErr = validatePizzaBrandCopy(description, "La descrizione");
        if (forbiddenErr) {
          return res.status(400).json({ ok: false, error: forbiddenErr });
        }
        payload.profile = { description };
        updateFields.push("profile.description");
      }

      if (updateFields.length === 0) {
        return res.status(400).json({ ok: false, error: "Nessun campo da aggiornare." });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);
      const mask = updateFields.join(",");
      const url = `https://mybusinessbusinessinformation.googleapis.com/v1/${config.gbpLocationName}?updateMask=${encodeURIComponent(mask)}`;

      const patchRes = await fetch(url, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        return res.status(patchRes.status).json({
          ok: false,
          error: data?.error?.message || `Errore aggiornamento scheda Google Maps (HTTP ${patchRes.status})`,
        });
      }

      return res.status(200).json({ ok: true, location: data });
    }

    // -----------------------------------------------------------------------
    // 7. POST action=sync-google-business
    // -----------------------------------------------------------------------
    if (action === "sync-google-business" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      if (!config.gbpLocationName) {
        return res.status(400).json({
          ok: false,
          error: "Seleziona prima la sede Google Maps nella scheda 'Connessione Google'.",
        });
      }

      const from = isValidDateISO(body.from) ? body.from : bangkokDateISO(-29);
      const to = isValidDateISO(body.to) ? body.to : bangkokDateISO(0);
      const startParts = parseDateParts(from);
      const endParts = parseDateParts(to);

      const { accessToken } = await getValidAccessToken(supabase, config);
      const qs = new URLSearchParams();
      for (const metric of GBP_DAILY_METRICS) {
        qs.append("dailyMetrics", metric);
      }
      qs.set("dailyRange.start_date.year", String(startParts.year));
      qs.set("dailyRange.start_date.month", String(startParts.month));
      qs.set("dailyRange.start_date.day", String(startParts.day));
      qs.set("dailyRange.end_date.year", String(endParts.year));
      qs.set("dailyRange.end_date.month", String(endParts.month));
      qs.set("dailyRange.end_date.day", String(endParts.day));

      const perfUrl = `https://businessprofileperformance.googleapis.com/v1/${config.gbpLocationName}:fetchMultiDailyMetricsTimeSeries?${qs.toString()}`;
      const perfRes = await fetch(perfUrl, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      });
      const perfData = await perfRes.json().catch(() => ({}));
      if (!perfRes.ok) {
        return res.status(perfRes.status).json({
          ok: false,
          error:
            perfData?.error?.message ||
            `Errore sincronizzazione Google Business Performance (HTTP ${perfRes.status})`,
        });
      }

      const byDate = new Map<
        string,
        {
          impressions: number;
          websiteClicks: number;
          callClicks: number;
          directionRequests: number;
          raw: Record<string, number>;
        }
      >();

      const seriesGroups = Array.isArray(perfData?.multiDailyMetricTimeSeries)
        ? perfData.multiDailyMetricTimeSeries
        : [];

      for (const group of seriesGroups) {
        const innerSeries = Array.isArray(group?.dailyMetricTimeSeries) ? group.dailyMetricTimeSeries : [];
        for (const metricSeries of innerSeries) {
          const metricName = String(metricSeries?.dailyMetric || "");
          const datedValues = Array.isArray(metricSeries?.timeSeries?.datedValues)
            ? metricSeries.timeSeries.datedValues
            : [];
          for (const dv of datedValues) {
            const y = Number(dv?.date?.year || 0);
            const m = Number(dv?.date?.month || 0);
            const d = Number(dv?.date?.day || 0);
            if (!y || !m || !d) continue;
            const dateIso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            const val = Number(dv?.value || 0);
            const cur = byDate.get(dateIso) || {
              impressions: 0,
              websiteClicks: 0,
              callClicks: 0,
              directionRequests: 0,
              raw: {},
            };
            cur.raw[metricName] = val;
            if (metricName.startsWith("BUSINESS_IMPRESSIONS_")) {
              cur.impressions += val;
            } else if (metricName === "WEBSITE_CLICKS") {
              cur.websiteClicks += val;
            } else if (metricName === "CALL_CLICKS") {
              cur.callClicks += val;
            } else if (metricName === "BUSINESS_DIRECTION_REQUESTS") {
              cur.directionRequests += val;
            }
            byDate.set(dateIso, cur);
          }
        }
      }

      const rows = Array.from(byDate.entries()).map(([metricDate, v]) => ({
        metric_date: metricDate,
        brand: "pizza",
        source: "google_business",
        external_campaign_id: config.gbpLocationName,
        campaign_name: config.gbpLocationTitle || "Google Maps Profile",
        impressions: v.impressions,
        clicks: v.websiteClicks,
        cost_thb: 0,
        conversions: 0,
        direction_requests: v.directionRequests,
        call_clicks: v.callClicks,
        website_clicks: v.websiteClicks,
        raw_payload: v.raw,
        synced_at: new Date().toISOString(),
      }));

      if (rows.length > 0) {
        const { error: upsertErr } = await supabase
          .from("marketing_metrics_daily")
          .upsert(rows, { onConflict: "metric_date,source,external_campaign_id" });
        if (upsertErr) throw upsertErr;
      }

      return res.status(200).json({ ok: true, syncedDays: rows.length });
    }

    // -----------------------------------------------------------------------
    // 8. POST action=sync-google-ads
    // -----------------------------------------------------------------------
    if (action === "sync-google-ads" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);

      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(200).json({
          ok: true,
          noAdAccountYet: true,
          message:
            "Nessun account pubblicitario cliente collegato sotto MCC 702-239-9693 (promozione 60 giorni ancora protetta e in attesa di attivazione).",
        });
      }

      const from = isValidDateISO(body.from) ? body.from : bangkokDateISO(-29);
      const to = isValidDateISO(body.to) ? body.to : bangkokDateISO(0);
      const { accessToken } = await getValidAccessToken(supabase, config);

      const query = `
        SELECT
          campaign.id,
          campaign.name,
          campaign.status,
          segments.date,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions
        FROM campaign
        WHERE segments.date BETWEEN '${from}' AND '${to}'
      `;

      const adsRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/googleAds:search`,
        {
          method: "POST",
          body: JSON.stringify({ query }),
        },
        accessToken,
        config,
        true
      );

      if (!adsRes.ok) {
        return res.status(adsRes.status).json({
          ok: false,
          error:
            adsRes.data?.error?.message ||
            `Errore sincronizzazione Google Ads (${adsRes.version}, HTTP ${adsRes.status})`,
        });
      }

      const results = Array.isArray(adsRes.data?.results) ? adsRes.data.results : [];
      const metricRows: any[] = [];
      const campaignMap = new Map<string, any>();

      for (const item of results) {
        const camp = item?.campaign || {};
        const seg = item?.segments || {};
        const m = item?.metrics || {};
        const extId = String(camp.id || "");
        const metricDate = String(seg.date || "");
        if (!extId || !metricDate) continue;

        const campName = String(camp.name || `Campaign ${extId}`);
        const rawStatus = String(camp.status || "PAUSED").toUpperCase();
        const status =
          rawStatus === "ENABLED" ? "active" : rawStatus === "REMOVED" ? "ended" : "paused";

        metricRows.push({
          metric_date: metricDate,
          brand: "pizza",
          source: "google_ads",
          external_campaign_id: extId,
          campaign_name: campName,
          impressions: Number(m.impressions || 0),
          clicks: Number(m.clicks || 0),
          cost_thb: Math.round((Number(m.costMicros || 0) / 1_000_000) * 100) / 100,
          conversions: Number(m.conversions || 0),
          direction_requests: 0,
          call_clicks: 0,
          website_clicks: 0,
          raw_payload: { status: rawStatus, apiVersion: adsRes.version },
          synced_at: new Date().toISOString(),
        });

        campaignMap.set(extId, {
          id: `gads_${extId}`,
          brand: "pizza",
          platform: "google_ads",
          channel: campName.toLowerCase().includes("hotel")
            ? "hotel"
            : campName.toLowerCase().includes("dine") || campName.toLowerCase().includes("map")
            ? "dine_in"
            : "delivery",
          name: campName,
          status,
          external_account_id: config.customerId || config.mccId,
          external_campaign_id: extId,
          updated_at: new Date().toISOString(),
        });
      }

      if (metricRows.length > 0) {
        const { error: mErr } = await supabase
          .from("marketing_metrics_daily")
          .upsert(metricRows, { onConflict: "metric_date,source,external_campaign_id" });
        if (mErr) throw mErr;
      }

      if (campaignMap.size > 0) {
        const { error: cErr } = await supabase
          .from("marketing_campaigns")
          .upsert(Array.from(campaignMap.values()), { onConflict: "id" });
        if (cErr) throw cErr;
      }

      return res.status(200).json({
        ok: true,
        apiVersion: adsRes.version,
        syncedRows: metricRows.length,
        syncedCampaigns: campaignMap.size,
      });
    }

    // -----------------------------------------------------------------------
    // 9. POST action=upsert-campaign
    // -----------------------------------------------------------------------
    if (action === "upsert-campaign" && req.method === "POST") {
      const c = body.campaign || body;
      const name = String(c.name || "").trim();
      const notes = String(c.notes || "").trim();
      if (!name) {
        return res.status(400).json({ ok: false, error: "Il nome della campagna è obbligatorio." });
      }
      const nameErr = validatePizzaBrandCopy(name, "Il nome campagna");
      const notesErr = validatePizzaBrandCopy(notes, "Le note campagna");
      if (nameErr || notesErr) {
        return res.status(400).json({ ok: false, error: nameErr || notesErr });
      }

      const id = String(c.id || `mkt-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`).trim();
      const row = {
        id,
        brand: c.brand === "village" ? "village" : "pizza",
        platform: ["google_ads", "google_maps", "tiktok", "meta"].includes(c.platform)
          ? c.platform
          : "google_ads",
        channel: ["dine_in", "delivery", "hotel", "general"].includes(c.channel)
          ? c.channel
          : "delivery",
        name,
        status: ["draft", "active", "paused", "ended"].includes(c.status) ? c.status : "draft",
        promo_code: c.promo_code ? String(c.promo_code).trim().toUpperCase() : null,
        landing_url: c.landing_url ? String(c.landing_url).trim() : null,
        budget_thb: Math.max(0, Number(c.budget_thb) || 0),
        external_account_id: c.external_account_id ? String(c.external_account_id).trim() : DEFAULT_MCC_ID,
        external_campaign_id: c.external_campaign_id ? String(c.external_campaign_id).trim() : null,
        notes,
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from("marketing_campaigns")
        .upsert(row, { onConflict: "id" })
        .select("*")
        .single();
      if (error) throw error;
      return res.status(200).json({ ok: true, campaign: data });
    }

    // -----------------------------------------------------------------------
    // 10. POST action=delete-campaign
    // -----------------------------------------------------------------------
    if (action === "delete-campaign" && req.method === "POST") {
      const id = String(body.id || "").trim();
      if (!id) {
        return res.status(400).json({ ok: false, error: "ID campagna mancante." });
      }
      const { error } = await supabase.from("marketing_campaigns").delete().eq("id", id);
      if (error) throw error;
      return res.status(200).json({ ok: true, id });
    }

    // -----------------------------------------------------------------------
    // 11. POST action=seed-starter-campaigns
    // -----------------------------------------------------------------------
    if (action === "seed-starter-campaigns" && req.method === "POST") {
      const nowIso = new Date().toISOString();
      const starters = [
        {
          id: "mkt-ranong-delivery",
          brand: "pizza",
          platform: "google_ads",
          channel: "delivery",
          name: "Delivery Casa Ranong — Raggio Consegna & 10% 1° Ordine",
          status: "draft",
          promo_code: null,
          landing_url:
            "https://www.flowerpowerpizza.com/?utm_source=google_ads&utm_medium=cpc&utm_campaign=delivery_ranong",
          budget_thb: 800,
          external_account_id: DEFAULT_MCC_ID,
          external_campaign_id: null,
          notes:
            "Campagna test CPC locale per ordini delivery diretti sul sito (10% di benvenuto primo ordine già attivo, zero codici extra).",
          updated_at: nowIso,
        },
        {
          id: "mkt-ranong-hotels",
          brand: "pizza",
          platform: "google_ads",
          channel: "hotel",
          name: "Target Ospiti Hotel Ranong — Consegna Cena in Camera",
          status: "draft",
          promo_code: null,
          landing_url:
            "https://www.flowerpowerpizza.com/?utm_source=google_ads&utm_medium=cpc&utm_campaign=hotel_delivery_ranong",
          budget_thb: 700,
          external_account_id: DEFAULT_MCC_ID,
          external_campaign_id: null,
          notes:
            "Campagna serale mirata agli hotel nel raggio di consegna a Ranong per turisti che preferiscono mangiare autentica pizza tradizionale italiana e pasta fresca in camera.",
          updated_at: nowIso,
        },
        {
          id: "mkt-ranong-dinein",
          brand: "pizza",
          platform: "google_maps",
          channel: "dine_in",
          name: "Dine-in Ristorante Italiano — Zona Rak Sawarin Hot Springs",
          status: "draft",
          promo_code: null,
          landing_url:
            "https://www.flowerpowerpizza.com/?utm_source=google_ads&utm_medium=cpc&utm_campaign=dine_in_ranong",
          budget_thb: 500,
          external_account_id: DEFAULT_MCC_ID,
          external_campaign_id: null,
          notes:
            "Obiettivo visite in sala e indicazioni stradali su Google Maps vicino alle Rak Sawarin Hot Spring (Bang Rin, Ranong).",
          updated_at: nowIso,
        },
      ];

      const { data, error } = await supabase
        .from("marketing_campaigns")
        .upsert(starters, { onConflict: "id" })
        .select("*");
      if (error) throw error;
      return res.status(200).json({ ok: true, campaigns: data || starters });
    }

    return res.status(400).json({ ok: false, error: `Azione non supportata: ${action}` });
  } catch (err: any) {
    console.error(`[MarketingAPI] ${action} error:`, err?.message || err);
    return res.status(500).json({
      ok: false,
      error: err?.message || "Errore interno nel reparto Marketing API.",
    });
  }
}
