import crypto from "crypto";
import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const CONFIG_ROW_ID = "marketing_google_config";
const TOKEN_ROW_ID = "marketing_google_token";
const DEEP_SNAPSHOT_ROW_ID = "marketing_ads_deep_snapshot";
const LEGACY_GBP_CONFIG_ROW_ID = "google_business_config";
const LEGACY_GBP_TOKEN_ROW_ID = "google_business_token";
const TIKTOK_CONFIG_ROW_ID = "marketing_tiktok_config";
const TIKTOK_TOKEN_ROW_ID = "marketing_tiktok_token";
const TIKTOK_API_BASE = "https://business-api.tiktok.com/open_api/v1.3";

interface MarketingTikTokConfig {
  appId: string;
  appSecret: string;
  advertiserId: string;
  redirectUri: string;
  oauthState: string | null;
  oauthStateExpiresAt: number | null;
  updatedAt?: string;
}

interface MarketingTikTokToken {
  access_token: string;
  advertiser_ids: string[];
  updated_at?: string;
}

function getDefaultTikTokRedirectUri(req: VercelRequest): string {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  if (host.includes("localhost") || host.includes("127.0.0.1")) {
    return "http://localhost:3000/api/marketing-api?action=tiktok-oauth-callback";
  }
  if (host.includes("staging.")) {
    return "https://staging.flowerpowerpizza.com/api/marketing-api?action=tiktok-oauth-callback";
  }
  return "https://www.flowerpowerpizza.com/api/marketing-api?action=tiktok-oauth-callback";
}

async function loadTikTokConfig(supabase: SupabaseClient, req: VercelRequest): Promise<MarketingTikTokConfig> {
  const row = await readTelegramConfigRow(supabase, TIKTOK_CONFIG_ROW_ID);
  const parsed = safeJsonParse<Partial<MarketingTikTokConfig>>(row?.chat_id, {});
  return {
    appId: String(parsed.appId || process.env.TIKTOK_ADS_APP_ID || "").trim(),
    appSecret: String(parsed.appSecret || process.env.TIKTOK_ADS_APP_SECRET || "").trim(),
    advertiserId: String(parsed.advertiserId || process.env.TIKTOK_ADS_ADVERTISER_ID || "").trim(),
    redirectUri: String(parsed.redirectUri || getDefaultTikTokRedirectUri(req)).trim(),
    oauthState: parsed.oauthState || null,
    oauthStateExpiresAt: parsed.oauthStateExpiresAt ? Number(parsed.oauthStateExpiresAt) : null,
    updatedAt: parsed.updatedAt || row?.updated_at || undefined,
  };
}

async function saveTikTokConfig(supabase: SupabaseClient, config: MarketingTikTokConfig): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...config, updatedAt: now };
  await supabase.from("telegram_config").upsert({
    id: TIKTOK_CONFIG_ROW_ID,
    bot_token: "config",
    chat_id: JSON.stringify(payload),
    updated_at: now,
  });
}

async function loadTikTokToken(supabase: SupabaseClient): Promise<MarketingTikTokToken | null> {
  const row = await readTelegramConfigRow(supabase, TIKTOK_TOKEN_ROW_ID);
  const meta = safeJsonParse<Record<string, any>>(row?.chat_id, {});
  const token = String(row?.bot_token || process.env.TIKTOK_ADS_ACCESS_TOKEN || "").trim();
  if (!token) return null;
  return {
    access_token: token,
    advertiser_ids: Array.isArray(meta.advertiser_ids)
      ? meta.advertiser_ids.map((id) => String(id).trim()).filter(Boolean)
      : process.env.TIKTOK_ADS_ADVERTISER_ID
      ? [String(process.env.TIKTOK_ADS_ADVERTISER_ID).trim()]
      : [],
    updated_at: meta.updated_at || row?.updated_at || undefined,
  };
}

async function saveTikTokToken(supabase: SupabaseClient, token: MarketingTikTokToken): Promise<void> {
  const now = new Date().toISOString();
  await supabase.from("telegram_config").upsert({
    id: TIKTOK_TOKEN_ROW_ID,
    bot_token: token.access_token,
    chat_id: JSON.stringify({
      advertiser_ids: token.advertiser_ids,
      updated_at: now,
    }),
    updated_at: now,
  });
}

function buildTikTokConnectionState(config: MarketingTikTokConfig, token: MarketingTikTokToken | null) {
  return {
    isConnected: Boolean(token?.access_token),
    hasAppId: Boolean(config.appId),
    hasAppSecret: Boolean(config.appSecret),
    hasAccessToken: Boolean(token?.access_token),
    appIdPreview: config.appId ? `${config.appId.slice(0, 4)}...${config.appId.slice(-4)}` : "",
    advertiserId: config.advertiserId || token?.advertiser_ids?.[0] || "",
    advertiserIds: token?.advertiser_ids || [],
    redirectUri: config.redirectUri,
    updatedAt: token?.updated_at || config.updatedAt || null,
  };
}

interface GeoZonePin {
  id: string;
  label: string;
  kind: "restaurant" | "transit" | "pier" | "airport" | "custom";
  lat: number;
  lng: number;
  radiusKm: number;
  enabled: boolean;
}

const DEFAULT_GEO_ZONES: GeoZonePin[] = [
  {
    id: "zone-restaurant",
    label: "Flower Power Pizza, Hot Springs & Centro/Bus",
    kind: "restaurant",
    lat: 9.9579545,
    lng: 98.6477837,
    radiusKm: 5,
    enabled: true,
  },
  {
    id: "zone-pier",
    label: "Moli Koh Phayam (Tai Kak + Speedboat) & Immigration",
    kind: "pier",
    lat: 9.942,
    lng: 98.5935,
    radiusKm: 2,
    enabled: true,
  },
  {
    id: "zone-airport",
    label: "Aeroporto di Ranong (UNN)",
    kind: "airport",
    lat: 9.7776,
    lng: 98.5855,
    radiusKm: 1.5,
    enabled: true,
  },
];

const OFFICIAL_GOOGLE_ADS_URL =
  "https://www.flowerpowerpizza.com/?promo=GOOGLE10&utm_source=google_ads&utm_medium=cpc&utm_campaign=ranong_unified";

const STARTER_RANONG_NEGATIVES = [
  "hotel",
  "resort",
  "bungalow",
  "koh phayam",
  "ferry",
  "boat",
  "job",
  "jobs",
  "recipe",
  "how to make",
  "free",
  "gratis",
  "โรงแรม",
  "รีสอร์ท",
  "เกาะพยาม",
  "เรือเฟอร์รี่",
  "ตั๋วเรือ",
  "สมัครงาน",
  "หางาน",
  "สูตร",
  "วิธีทำ",
  "แจกฟรี",
];

const CLEAN_CAMPAIGN_AD_GROUPS = {
  en: {
    name: "Ranong Pizza & Italian (EN)",
    keywords: [
      { text: "pizza ranong", matchType: "EXACT" as const },
      { text: "italian restaurant ranong", matchType: "EXACT" as const },
      { text: "pizza delivery ranong", matchType: "EXACT" as const },
      { text: "flower power pizza ranong", matchType: "EXACT" as const },
      { text: "best pizza ranong", matchType: "PHRASE" as const },
      { text: "italian food ranong", matchType: "PHRASE" as const },
      { text: "pasta ranong", matchType: "PHRASE" as const },
      { text: "pizza near me", matchType: "PHRASE" as const },
      { text: "italian restaurant near me", matchType: "PHRASE" as const },
      { text: "pizza near hot springs ranong", matchType: "PHRASE" as const },
      { text: "food delivery ranong", matchType: "PHRASE" as const },
      { text: "italian pizza ranong", matchType: "PHRASE" as const },
    ],
    path1: "Ranong",
    path2: "Pizza",
    headlines: [
      "Flower Power Pizza Ranong",
      "Authentic Italian Pizza",
      "Pizzas From Only 170 THB",
      "Margherita 190 THB · 48h Dough",
      "Fresh Pasta & Italian Food",
      "Free Delivery Over 300 THB",
      "10% Off Online Orders",
      "Near Rak Sawarin Hot Spring",
      "Dine-In or Fast Delivery",
    ],
    descriptions: [
      "Authentic traditional Italian pizza from 170 THB & fresh pasta in Ranong. Open 11-21:30.",
      "Imported Italian flour & toppings, 48h dough. Chicken alternatives available for meats.",
      "Order direct at flowerpowerpizza.com: free delivery over 300 THB & 10% off online.",
    ],
  },
  th: {
    name: "พิซซ่าระนอง & อิตาเลียน (TH)",
    keywords: [
      { text: "พิซซ่าระนอง", matchType: "EXACT" as const },
      { text: "ร้านอาหารอิตาเลียน ระนอง", matchType: "EXACT" as const },
      { text: "สั่งพิซซ่า ระนอง", matchType: "EXACT" as const },
      { text: "ฟลาวเวอร์ พาวเวอร์ พิซซ่า", matchType: "EXACT" as const },
      { text: "พิซซ่า ใกล้ฉัน", matchType: "PHRASE" as const },
      { text: "ร้านพิซซ่า ระนอง", matchType: "PHRASE" as const },
      { text: "พาสต้า ระนอง", matchType: "PHRASE" as const },
      { text: "อาหารอิตาเลียน ระนอง", matchType: "PHRASE" as const },
      { text: "พิซซ่า เดลิเวอรี่ ระนอง", matchType: "PHRASE" as const },
      { text: "พิซซ่า ใกล้บ่อน้ำพุร้อน", matchType: "PHRASE" as const },
    ],
    path1: "Ranong",
    path2: "Menu",
    headlines: [
      "ฟลาวเวอร์ พาวเวอร์ พิซซ่า",
      "พิซซ่าอิตาเลียนแท้ ระนอง",
      "พิซซ่าเริ่มต้นเพียง 170 บาท",
      "มาร์การิต้า 190 บ. แป้ง 48 ชม.",
      "แป้งหมัก 48 ชม. วัตถุดิบอิตาลี",
      "พาสต้าโฮมเมด และอาหารอิตาเลียน",
      "ส่งฟรีเมื่อสั่งครบ 300 บาท",
      "ลด 10% เมื่อสั่งผ่านเว็บ",
      "ใกล้บ่อน้ำพุร้อนรักษะวาริน",
      "ทานที่ร้าน หรือสั่งเดลิเวอรี่",
    ],
    descriptions: [
      "พิซซ่าอิตาเลียนแท้เริ่มต้น 170 บาท และพาสต้าสดใหม่ในบางริ้น ระนอง เปิดทุกวัน 11:00-21:30",
      "แป้งและวัตถุดิบนำเข้าจากอิตาลี หมัก 48 ชม. มีเมนูเนื้อไก่ทดแทนแฮมและซาลามี่",
      "สั่งตรงผ่านเว็บส่งฟรีเมื่อครบ 300 บาท พร้อมส่วนลดพิเศษ 10% อัตโนมัติ",
    ],
  },
};

const FPP_DASHBOARD_CHAT_ID = "-1005704695279";
const FPP_GOOGLE_ADS_TOPIC_ID = 457;
const MARKETING_DASHBOARD_URL = "https://www.flowerpowerpizza.com/marketing";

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
  geoZones?: GeoZonePin[];
  adImageUnlockedNotifiedAt?: string | null;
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
    geoZones: Array.isArray(parsed.geoZones) && parsed.geoZones.length > 0 ? parsed.geoZones : DEFAULT_GEO_ZONES,
    adImageUnlockedNotifiedAt: parsed.adImageUnlockedNotifiedAt || null,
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

function formatGoogleAdsError(data: any, fallback: string): string {
  const details = Array.isArray(data?.error?.details) ? data.error.details : [];
  const unpacked: string[] = [];

  for (const detail of details) {
    const innerErrors = Array.isArray(detail?.errors) ? detail.errors : [];
    for (const err of innerErrors) {
      if (unpacked.length >= 3) break;
      const codeObj = err?.errorCode && typeof err.errorCode === "object" ? err.errorCode : {};
      const codeStr = Object.entries(codeObj)
        .map(([k, v]) => `${k}=${v}`)
        .join(",");
      const pathEls = Array.isArray(err?.location?.fieldPathElements)
        ? err.location.fieldPathElements
            .map((el: any) =>
              el?.index !== undefined ? `${el.fieldName}[${el.index}]` : String(el?.fieldName || "")
            )
            .filter(Boolean)
            .join(".")
        : "";
      const triggerVal = err?.trigger?.stringValue ?? err?.trigger?.int64Value ?? "";
      const msg = String(err?.message || "").trim();
      const parts: string[] = [];
      if (codeStr) parts.push(codeStr);
      if (msg) parts.push(msg);
      if (pathEls) parts.push(`(campo: ${pathEls})`);
      if (triggerVal !== "") parts.push(`[val: ${triggerVal}]`);
      if (parts.length > 0) unpacked.push(parts.join(" "));
    }
  }

  if (unpacked.length > 0) return unpacked.join(" | ");
  return String(data?.error?.message || fallback);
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

function shiftDateIso(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function daysBetweenInclusive(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function extractCustomerLangFromMedium(utmMedium: string | null | undefined): string {
  const raw = String(utmMedium || "");
  const m = raw.match(/\|lang:([A-Z]{2})/i);
  return m ? m[1].toUpperCase() : "UNKNOWN";
}

function sanitizeGeoZones(rawZones: unknown): GeoZonePin[] {
  if (!Array.isArray(rawZones)) return DEFAULT_GEO_ZONES;
  const cleaned: GeoZonePin[] = [];
  for (const item of rawZones.slice(0, 20)) {
    const lat = Number((item as any)?.lat);
    const lng = Number((item as any)?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const kindRaw = String((item as any)?.kind || "custom");
    const kind: GeoZonePin["kind"] =
      kindRaw === "restaurant" || kindRaw === "transit" || kindRaw === "pier" || kindRaw === "airport"
        ? kindRaw
        : "custom";
    const radiusKm = Math.min(25, Math.max(1, Math.round(Number((item as any)?.radiusKm || 3) * 10) / 10));
    cleaned.push({
      id: String((item as any)?.id || `zone-${Date.now()}-${cleaned.length}`).trim().slice(0, 64),
      label: String((item as any)?.label || "Zona Ranong").trim().slice(0, 100),
      kind,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      radiusKm,
      enabled: Boolean((item as any)?.enabled),
    });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_GEO_ZONES;
}

async function readDeepSnapshot(supabase: SupabaseClient): Promise<any | null> {
  try {
    const row = await readTelegramConfigRow(supabase, DEEP_SNAPSHOT_ROW_ID);
    if (!row?.chat_id) return null;
    return safeJsonParse<any>(row.chat_id, null);
  } catch {
    return null;
  }
}

async function saveDeepSnapshot(supabase: SupabaseClient, snapshot: any): Promise<void> {
  await supabase.from("telegram_config").upsert({
    id: DEEP_SNAPSHOT_ROW_ID,
    bot_token: "snapshot",
    chat_id: JSON.stringify(snapshot),
    updated_at: new Date().toISOString(),
  });
}

function getOverlappingPeriods(from: string, to: string): string[] {
  const periods = new Set<string>();
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  let y = fy;
  let m = fm;
  let guard = 0;
  while ((y < ty || (y === ty && m <= tm)) && guard < 24) {
    periods.add(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return Array.from(periods);
}

async function computePizzaRevenueOverlay(
  supabase: SupabaseClient,
  from: string,
  to: string
): Promise<{
  websiteOrdersCount: number;
  websiteRevenueThb: number;
  diningTabletOrdersCount: number;
  diningTabletRevenueThb: number;
  accountingTotalThb: number;
  accountingBreakdown: { hotSpringThb: number; linemanNetThb: number; shopeeNetThb: number };
}> {
  let websiteOrdersCount = 0;
  let websiteRevenueThb = 0;
  let diningTabletOrdersCount = 0;
  let diningTabletRevenueThb = 0;
  try {
    const { data: orders } = await supabase
      .from("pizza_orders")
      .select("total, status, address, phone, payment_method, customer_name")
      .gte("created_at", `${from}T00:00:00.000Z`)
      .lte("created_at", `${to}T23:59:59.999Z`)
      .neq("status", "cancelled")
      .neq("status", "rejected")
      .limit(2000);
    if (Array.isArray(orders)) {
      for (const o of orders as any[]) {
        const customerName = String(o?.customer_name || "").toLowerCase();
        if (customerName.includes("sandbox")) continue;
        const address = String(o?.address || "");
        const phone = String(o?.phone || "").toLowerCase();
        const paymentMethod = String(o?.payment_method || "").toLowerCase();
        const total = Number(o?.total || 0);
        const isDiningTable =
          /\[DINE-IN:/i.test(address) ||
          paymentMethod === "cash_at_table" ||
          phone.includes("dining table");
        if (isDiningTable) {
          diningTabletOrdersCount += 1;
          diningTabletRevenueThb += total;
        } else {
          websiteOrdersCount += 1;
          websiteRevenueThb += total;
        }
      }
    }
  } catch {
    // read-only graceful fallback
  }

  let hotSpringThb = 0;
  let linemanNetThb = 0;
  let shopeeNetThb = 0;
  try {
    const periods = getOverlappingPeriods(from, to);
    if (periods.length > 0) {
      const { data: months } = await supabase
        .from("acc_pizza_months")
        .select("period, daily_hot_spring, lineman, shopee")
        .in("period", periods);
      if (Array.isArray(months)) {
        for (const row of months as any[]) {
          const period = String(row.period || "");
          const daily = row.daily_hot_spring || {};
          for (const [dayKey, rawVal] of Object.entries(daily)) {
            const dayNum = String(dayKey).padStart(2, "0");
            const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(dayKey) ? dayKey : `${period}-${dayNum}`;
            if (dateIso >= from && dateIso <= to) {
              const num = Number(rawVal);
              if (Number.isFinite(num)) hotSpringThb += num;
            }
          }
          linemanNetThb += Number(row.lineman?.net || 0);
          shopeeNetThb += Number(row.shopee?.net || 0);
        }
      }
    }
  } catch {
    // read-only graceful fallback
  }

  return {
    websiteOrdersCount,
    websiteRevenueThb: Math.round(websiteRevenueThb * 100) / 100,
    diningTabletOrdersCount,
    diningTabletRevenueThb: Math.round(diningTabletRevenueThb * 100) / 100,
    accountingTotalThb: Math.round((hotSpringThb + linemanNetThb + shopeeNetThb) * 100) / 100,
    accountingBreakdown: {
      hotSpringThb: Math.round(hotSpringThb * 100) / 100,
      linemanNetThb: Math.round(linemanNetThb * 100) / 100,
      shopeeNetThb: Math.round(shopeeNetThb * 100) / 100,
    },
  };
}

function computeNationalityBreakdown(events: any[]) {
  let thaiOrders = 0;
  let thaiNetThb = 0;
  let foreignOrders = 0;
  let foreignNetThb = 0;
  const byLangMap = new Map<string, { lang: string; orders: number; netThb: number }>();

  for (const ev of events) {
    const lang = extractCustomerLangFromMedium(ev.utm_medium);
    const net = Number(ev.net_total_thb || 0);
    if (lang === "TH") {
      thaiOrders += 1;
      thaiNetThb += net;
    } else if (lang !== "UNKNOWN") {
      foreignOrders += 1;
      foreignNetThb += net;
    }
    const cur = byLangMap.get(lang) || { lang, orders: 0, netThb: 0 };
    cur.orders += 1;
    cur.netThb += net;
    byLangMap.set(lang, cur);
  }

  return {
    thaiOrders,
    thaiNetThb: Math.round(thaiNetThb * 100) / 100,
    foreignOrders,
    foreignNetThb: Math.round(foreignNetThb * 100) / 100,
    byLang: Array.from(byLangMap.values()).sort((a, b) => b.orders - a.orders),
  };
}

interface MarketShareSummary {
  impressionSharePct: number | null;
  topImpressionSharePct: number | null;
  budgetLostPct: number | null;
  rankLostPct: number | null;
  sampleDays: number;
}

function toSharePct(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 1000) / 10;
}

function computeMarketShareSummary(metrics: any[]): MarketShareSummary {
  const adsRows = metrics.filter((m) => String(m.source) === "google_ads");
  const fields = [
    ["search_impression_share", "impressionSharePct"],
    ["search_top_impression_share", "topImpressionSharePct"],
    ["search_budget_lost_impression_share", "budgetLostPct"],
    ["search_rank_lost_impression_share", "rankLostPct"],
  ] as const;

  let sampleDays = 0;
  const result: MarketShareSummary = {
    impressionSharePct: null,
    topImpressionSharePct: null,
    budgetLostPct: null,
    rankLostPct: null,
    sampleDays: 0,
  };

  for (const row of adsRows) {
    const p = row?.raw_payload || {};
    if (
      (typeof p.search_impression_share === "number" && Number.isFinite(p.search_impression_share)) ||
      (typeof p.search_top_impression_share === "number" && Number.isFinite(p.search_top_impression_share)) ||
      (typeof p.search_budget_lost_impression_share === "number" && Number.isFinite(p.search_budget_lost_impression_share)) ||
      (typeof p.search_rank_lost_impression_share === "number" && Number.isFinite(p.search_rank_lost_impression_share))
    ) {
      sampleDays += 1;
    }
  }
  result.sampleDays = sampleDays;

  for (const [payloadKey, outKey] of fields) {
    let weightedSum = 0;
    let totalWeight = 0;
    let simpleSum = 0;
    let simpleCount = 0;

    for (const row of adsRows) {
      const rawVal = row?.raw_payload?.[payloadKey];
      if (rawVal === null || rawVal === undefined || rawVal === "") continue;
      const num = Number(rawVal);
      if (!Number.isFinite(num) || num < 0) continue;
      const w = Number(row?.impressions || 0);
      if (w > 0) {
        weightedSum += num * w;
        totalWeight += w;
      }
      simpleSum += num;
      simpleCount += 1;
    }

    if (totalWeight > 0) {
      result[outKey] = Math.round((weightedSum / totalWeight) * 10) / 10;
    } else if (simpleCount > 0) {
      result[outKey] = Math.round((simpleSum / simpleCount) * 10) / 10;
    }
  }

  return result;
}

function computeHealthVerdict(
  summary: {
    impressions: number;
    clicks: number;
    costThb: number;
    cpcThb: number;
    ctrPct: number;
    directionRequests: number;
    callClicks: number;
    websiteClicks: number;
    attributedOrders: number;
    attributedNetThb: number;
    roas: number | null;
  },
  hasActiveAdsCost: boolean,
  marketShare?: MarketShareSummary
) {
  const totalMapsActions = summary.directionRequests + summary.callClicks + summary.websiteClicks;
  const alerts: string[] = [];

  if (marketShare?.budgetLostPct !== null && marketShare?.budgetLostPct !== undefined && marketShare.budgetLostPct > 15) {
    alerts.push(
      `Quota persa per budget al ${marketShare.budgetLostPct}% (budget finito presto): stringi gli orari sulle ore di punta (es. 17:00–21:30) o valuta un piccolo ritocco nel weekend.`
    );
  }
  if (marketShare?.rankLostPct !== null && marketShare?.rankLostPct !== undefined && marketShare.rankLostPct > 15) {
    alerts.push(
      `Quota persa per posizionamento al ${marketShare.rankLostPct}% (competitor più forti o annuncio da rafforzare): migliora titoli EN/TH, verifica estensioni Maps/chiamata (094 980 0200) o alza leggermente il tetto CPC.`
    );
  }

  if (!hasActiveAdsCost) {
    return {
      level: "green" as const,
      headline: "Modalità Organica Gratuita (0 ฿ spesi)",
      summary: `La scheda Google Maps ha portato ${summary.impressions} visualizzazioni e ${totalMapsActions} azioni reali (${summary.directionRequests} indicazioni, ${summary.callClicks} chiamate, ${summary.websiteClicks} click sito) senza spendere nulla. Questi numeri sono la tua linea base PRIMA delle campagne a pagamento.`,
      alerts: [
        ...alerts,
        ...(summary.attributedOrders === 0
          ? ["Nessun ordine tracciato con UTM/GOOGLE10 nel periodo: verifica di usare il link UTM sulla scheda Maps o quando attiverai la campagna Ads."]
          : []),
      ],
    };
  }

  if (summary.cpcThb > 15) {
    alerts.push(`CPC alto per Ranong (${summary.cpcThb.toFixed(2)} ฿): conviene aggiungere parole chiave negative o disattivare reti extra.`);
  }
  if (summary.costThb >= 300 && summary.attributedOrders === 0 && totalMapsActions < 5) {
    alerts.push(`Spesa di ${Math.round(summary.costThb)} ฿ con poche azioni misurate: controlla subito i termini di ricerca e gli orari.`);
  }
  if (summary.ctrPct < 1.0 && summary.impressions >= 200) {
    alerts.push(`CTR basso (${summary.ctrPct}%): rivedi i titoli EN/TH per evidenziare 10% off 1° ordine e posizione vicino alle terme.`);
  }

  if (summary.roas !== null && summary.roas >= 2) {
    return {
      level: "green" as const,
      headline: "Campagna redditizia: continua così",
      summary: `Hai speso ${Math.round(summary.costThb)} ฿ generando ${Math.round(summary.attributedNetThb)} ฿ di ordini tracciati (ROAS ${summary.roas}x) oltre a ${totalMapsActions} azioni su Google Maps.`,
      alerts,
    };
  }

  if (alerts.length >= 2 || (summary.costThb >= 500 && summary.attributedOrders === 0 && totalMapsActions < 5)) {
    return {
      level: "red" as const,
      headline: "Attenzione: possibile spreco di budget",
      summary: `Sono stati spesi ${Math.round(summary.costThb)} ฿ (CPC medio ${summary.cpcThb.toFixed(2)} ฿) con ritorni ancora bassi. Apri "Ricerche Reali" e blocca i termini fuori target.`,
      alerts,
    };
  }

  return {
    level: "amber" as const,
    headline: "Campagna in fase di ottimizzazione",
    summary: `Hai speso ${Math.round(summary.costThb)} ฿ (${summary.clicks} click, CPC ${summary.cpcThb.toFixed(2)} ฿) con ${totalMapsActions} azioni Maps e ${summary.attributedOrders} ordini tracciati. Usa l'Analisi Profonda Ads per rifinire parole chiave e orari.`,
    alerts,
  };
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
  // PUBLIC TIKTOK MARKETING API OAUTH CALLBACK (validated via nonce `state`)
  // =========================================================================
  if (action === "tiktok-oauth-callback") {
    if (sb.mode !== "service_role") {
      return res.redirect(
        302,
        "/ads?tab=tiktok&tiktok_oauth=error&message=Abilita+SUPABASE_SERVICE_ROLE_KEY+su+Preview+in+Vercel"
      );
    }
    const query = req.query || {};
    const authCode = String(query.auth_code || query.code || "").trim();
    const returnedState = String(query.state || "").trim();
    if (!authCode) {
      return res.redirect(302, "/ads?tab=tiktok&tiktok_oauth=error&message=Codice+TikTok+OAuth+mancante");
    }

    const ttCfg = await loadTikTokConfig(supabase, req);
    if (!ttCfg.oauthState || !returnedState || returnedState !== ttCfg.oauthState) {
      return res.redirect(302, "/ads?tab=tiktok&tiktok_oauth=error&message=Stato+OAuth+TikTok+non+valido");
    }
    if (ttCfg.oauthStateExpiresAt && Date.now() > ttCfg.oauthStateExpiresAt) {
      return res.redirect(302, "/ads?tab=tiktok&tiktok_oauth=error&message=Sessione+OAuth+TikTok+scaduta");
    }
    if (!ttCfg.appId || !ttCfg.appSecret) {
      return res.redirect(302, "/ads?tab=tiktok&tiktok_oauth=error&message=App+ID+o+Secret+TikTok+mancanti");
    }

    try {
      const tokenResp = await fetch(`${TIKTOK_API_BASE}/oauth2/access_token/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app_id: ttCfg.appId,
          secret: ttCfg.appSecret,
          auth_code: authCode,
        }),
      });
      const tokenJson: any = await tokenResp.json().catch(() => ({}));
      if (tokenJson?.code !== 0 || !tokenJson?.data?.access_token) {
        const msg = String(tokenJson?.message || "Scambio token TikTok fallito");
        return res.redirect(302, `/ads?tab=tiktok&tiktok_oauth=error&message=${encodeURIComponent(msg)}`);
      }

      const accessToken = String(tokenJson.data.access_token).trim();
      const advIds: string[] = Array.isArray(tokenJson.data.advertiser_ids)
        ? tokenJson.data.advertiser_ids.map((id: any) => String(id).trim()).filter(Boolean)
        : [];

      await saveTikTokToken(supabase, {
        access_token: accessToken,
        advertiser_ids: advIds,
      });

      ttCfg.oauthState = null;
      ttCfg.oauthStateExpiresAt = null;
      if (!ttCfg.advertiserId && advIds.length > 0) {
        ttCfg.advertiserId = advIds[0];
      }
      await saveTikTokConfig(supabase, ttCfg);

      return res.redirect(302, "/ads?tab=tiktok&tiktok_oauth=ok");
    } catch (e: any) {
      const msg = String(e?.message || "Errore callback TikTok OAuth");
      return res.redirect(302, `/ads?tab=tiktok&tiktok_oauth=error&message=${encodeURIComponent(msg)}`);
    }
  }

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

async function loadPizzaTelegramBotToken(supabase: SupabaseClient): Promise<string | null> {
  // Prioritize @FP_AccountingBot (already active in supergroup -1005704695279)
  const dedicatedEnvToken = (
    process.env.MARKETING_TG_BOT_TOKEN ||
    process.env.ACCOUNTING_TG_BOT_TOKEN ||
    ""
  ).trim();
  if (dedicatedEnvToken) return dedicatedEnvToken;

  try {
    const { data: pizzaRow } = await supabase
      .from("telegram_config")
      .select("bot_token")
      .eq("id", "pizza")
      .maybeSingle();
    if (pizzaRow?.bot_token) return String(pizzaRow.bot_token).trim();

    const { data: legacyRow } = await supabase
      .from("telegram_config")
      .select("bot_token")
      .eq("id", "default")
      .maybeSingle();
    if (legacyRow?.bot_token) return String(legacyRow.bot_token).trim();
  } catch {
    // Fallback to env below
  }
  return (process.env.TELEGRAM_BOT_TOKEN || "").trim() || null;
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendMarketingTelegramAlert(
  supabase: SupabaseClient,
  htmlText: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const botToken = await loadPizzaTelegramBotToken(supabase);
  if (!botToken) {
    return { ok: false, error: "Token bot Telegram non trovato (ACCOUNTING_TG_BOT_TOKEN / MARKETING_TG_BOT_TOKEN / TELEGRAM_BOT_TOKEN)." };
  }
  const payload: Record<string, unknown> = {
    chat_id: FPP_DASHBOARD_CHAT_ID,
    message_thread_id: FPP_GOOGLE_ADS_TOPIC_ID,
    text: htmlText,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;

  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await tgRes.json().catch(() => ({}));
  if (!tgRes.ok || data?.ok === false) {
    return {
      ok: false,
      error: data?.description || `Errore Telegram API (HTTP ${tgRes.status})`,
    };
  }
  return { ok: true, messageId: data?.result?.message_id };
}

async function sendMarketingTelegramPhotos(
  supabase: SupabaseClient,
  photoUrls: string[],
  caption?: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanUrls = photoUrls.map((u) => String(u || "").trim()).filter((u) => u.startsWith("http")).slice(0, 8);
  if (cleanUrls.length === 0) return { ok: true };

  const botToken = await loadPizzaTelegramBotToken(supabase);
  if (!botToken) return { ok: false, error: "Token bot Telegram non trovato." };

  if (cleanUrls.length === 1) {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: FPP_DASHBOARD_CHAT_ID,
        message_thread_id: FPP_GOOGLE_ADS_TOPIC_ID,
        photo: cleanUrls[0],
        ...(caption ? { caption, parse_mode: "HTML" } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.ok !== false
      ? { ok: true }
      : { ok: false, error: data?.description || `HTTP ${res.status}` };
  }

  const media = cleanUrls.map((url, idx) => ({
    type: "photo",
    media: url,
    ...(idx === 0 && caption ? { caption, parse_mode: "HTML" } : {}),
  }));
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMediaGroup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: FPP_DASHBOARD_CHAT_ID,
      message_thread_id: FPP_GOOGLE_ADS_TOPIC_ID,
      media,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok && data?.ok !== false
    ? { ok: true }
    : { ok: false, error: data?.description || `HTTP ${res.status}` };
}

function fmtThb(val: number): string {
  return `${(Math.round(val * 100) / 100).toLocaleString("it-IT", {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} ฿`;
}

function bangkokDayOfWeek(): number {
  const ms = Date.now() + 7 * 60 * 60 * 1000;
  return new Date(ms).getUTCDay(); // 0=Dom, 1=Lun
}

async function syncGbpMetricsRange(
  supabase: SupabaseClient,
  config: MarketingGoogleConfig,
  from: string,
  to: string
): Promise<number> {
  if (!config.gbpLocationName) return 0;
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
    throw new Error(
      perfData?.error?.message || `Errore sync GBP Performance (HTTP ${perfRes.status})`
    );
  }

  const byDate = new Map<
    string,
    { impressions: number; websiteClicks: number; callClicks: number; directionRequests: number; raw: Record<string, number> }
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
        if (metricName.startsWith("BUSINESS_IMPRESSIONS_")) cur.impressions += val;
        else if (metricName === "WEBSITE_CLICKS") cur.websiteClicks += val;
        else if (metricName === "CALL_CLICKS") cur.callClicks += val;
        else if (metricName === "BUSINESS_DIRECTION_REQUESTS") cur.directionRequests += val;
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
  return rows.length;
}

async function syncGoogleAdsMetricsRange(
  supabase: SupabaseClient,
  config: MarketingGoogleConfig,
  from: string,
  to: string
): Promise<{ apiVersion: string; syncedRows: number; syncedCampaigns: number; activeDailyBudgetThb: number }> {
  const customerDigits = digitsOnly(config.customerId);
  const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
  if (!customerDigits || customerDigits === mccDigits) {
    return { apiVersion: config.googleAdsApiVersion || DEFAULT_GOOGLE_ADS_VERSION, syncedRows: 0, syncedCampaigns: 0, activeDailyBudgetThb: 66 };
  }

  const { accessToken } = await getValidAccessToken(supabase, config);
  const query = `
    SELECT
      campaign.id,
      campaign.name,
      campaign.status,
      campaign_budget.amount_micros,
      segments.date,
      metrics.impressions,
      metrics.clicks,
      metrics.cost_micros,
      metrics.conversions,
      metrics.search_impression_share,
      metrics.search_top_impression_share,
      metrics.search_budget_lost_impression_share,
      metrics.search_rank_lost_impression_share
    FROM campaign
    WHERE segments.date BETWEEN '${from}' AND '${to}'
  `;

  const adsRes = await fetchGoogleAdsWithVersionFallback(
    `customers/${customerDigits}/googleAds:search`,
    { method: "POST", body: JSON.stringify({ query }) },
    accessToken,
    config,
    true
  );
  if (!adsRes.ok) {
    throw new Error(
      adsRes.data?.error?.message || `Errore sync Google Ads (${adsRes.version}, HTTP ${adsRes.status})`
    );
  }

  const results = Array.isArray(adsRes.data?.results) ? adsRes.data.results : [];
  const metricRows: any[] = [];
  const campaignMap = new Map<string, any>();
  let activeDailyBudgetThb = 0;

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
    const rowBudget = Math.round((Number(item?.campaignBudget?.amountMicros || 0) / 1_000_000) * 100) / 100;
    if (rawStatus === "ENABLED" && rowBudget > 0) activeDailyBudgetThb = Math.max(activeDailyBudgetThb, rowBudget);
    else if (activeDailyBudgetThb === 0 && rowBudget > 0) activeDailyBudgetThb = rowBudget;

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
      raw_payload: {
        status: rawStatus,
        apiVersion: adsRes.version,
        daily_budget_thb: rowBudget || null,
        search_impression_share: toSharePct(m.searchImpressionShare),
        search_top_impression_share: toSharePct(m.searchTopImpressionShare),
        search_budget_lost_impression_share: toSharePct(m.searchBudgetLostImpressionShare),
        search_rank_lost_impression_share: toSharePct(m.searchRankLostImpressionShare),
      },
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

  return {
    apiVersion: adsRes.version,
    syncedRows: metricRows.length,
    syncedCampaigns: campaignMap.size,
    activeDailyBudgetThb: activeDailyBudgetThb > 0 ? activeDailyBudgetThb : 66,
  };
}

function avgNullable(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}

async function probeAdImageEligibility(
  supabase: SupabaseClient,
  config: MarketingGoogleConfig
): Promise<{
  state: "skipped" | "no_campaign" | "no_asset" | "attached" | "locked" | "unlocked" | "error";
  line: string | null;
  unlockedNow: boolean;
  method?: "campaignAssets" | "adGroupAssets";
  attachedCount?: number;
}> {
  const customerDigits = digitsOnly(config.customerId);
  const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
  if (!customerDigits || customerDigits === mccDigits) {
    return { state: "skipped", line: null, unlockedNow: false };
  }

  const { accessToken } = await getValidAccessToken(supabase, config);

  // 1. Find non-removed SEARCH campaigns, prioritizing ENABLED over PAUSED
  const campRes = await fetchGoogleAdsWithVersionFallback(
    `customers/${customerDigits}/googleAds:search`,
    {
      method: "POST",
      body: JSON.stringify({
        query:
          "SELECT campaign.id, campaign.resource_name, campaign.status FROM campaign WHERE campaign.advertising_channel_type = 'SEARCH' AND campaign.status != 'REMOVED'",
      }),
    },
    accessToken,
    config,
    true
  );
  if (!campRes.ok) {
    return {
      state: "error",
      line: `⚠️ test automatico non riuscito (${formatGoogleAdsError(campRes.data, `HTTP ${campRes.status}`).slice(0, 120)})`,
      unlockedNow: false,
    };
  }
  const campRows = Array.isArray(campRes.data?.results) ? campRes.data.results : [];
  const campRow =
    campRows.find((r: any) => String(r?.campaign?.status || "").toUpperCase() === "ENABLED") ||
    campRows[0] ||
    null;
  const campaignId = String(campRow?.campaign?.id || "");
  const campaignRn = String(campRow?.campaign?.resourceName || "");
  if (!campaignId || !campaignRn) {
    return { state: "no_campaign", line: null, unlockedNow: false };
  }

  // 2. Check if AD_IMAGE assets are already attached (campaign or ad group level)
  const [cAssetRes, agAssetRes, anyImgRes] = await Promise.all([
    fetchGoogleAdsWithVersionFallback(
      `customers/${customerDigits}/googleAds:search`,
      {
        method: "POST",
        body: JSON.stringify({
          query: `SELECT asset.resource_name FROM campaign_asset WHERE campaign.id = ${campaignId} AND campaign_asset.field_type = 'AD_IMAGE' AND campaign_asset.status != 'REMOVED'`,
        }),
      },
      accessToken,
      config,
      true
    ),
    fetchGoogleAdsWithVersionFallback(
      `customers/${customerDigits}/googleAds:search`,
      {
        method: "POST",
        body: JSON.stringify({
          query: `SELECT asset.resource_name FROM ad_group_asset WHERE campaign.id = ${campaignId} AND ad_group_asset.field_type = 'AD_IMAGE' AND ad_group_asset.status != 'REMOVED'`,
        }),
      },
      accessToken,
      config,
      true
    ),
    fetchGoogleAdsWithVersionFallback(
      `customers/${customerDigits}/googleAds:search`,
      {
        method: "POST",
        body: JSON.stringify({
          query: "SELECT asset.resource_name FROM asset WHERE asset.type = 'IMAGE' LIMIT 1",
        }),
      },
      accessToken,
      config,
      true
    ),
  ]);

  const attachedSet = new Set<string>();
  for (const r of Array.isArray(cAssetRes.data?.results) ? cAssetRes.data.results : []) {
    if (r?.asset?.resourceName) attachedSet.add(String(r.asset.resourceName));
  }
  for (const r of Array.isArray(agAssetRes.data?.results) ? agAssetRes.data.results : []) {
    if (r?.asset?.resourceName) attachedSet.add(String(r.asset.resourceName));
  }
  if (attachedSet.size > 0) {
    return {
      state: "attached",
      attachedCount: attachedSet.size,
      line: `✅ ${attachedSet.size} foto già collegate`,
      unlockedNow: false,
    };
  }

  const assetRn = String(anyImgRes.data?.results?.[0]?.asset?.resourceName || "");
  if (!assetRn) {
    return {
      state: "no_asset",
      line: "⏳ nessuna foto presente in Libreria Asset",
      unlockedNow: false,
    };
  }

  // 3. Dry-run probe via campaignAssets:mutate (validateOnly: true — zero side effects)
  const dryCampRes = await fetchGoogleAdsWithVersionFallback(
    `customers/${customerDigits}/campaignAssets:mutate`,
    {
      method: "POST",
      body: JSON.stringify({
        validateOnly: true,
        operations: [{ create: { campaign: campaignRn, asset: assetRn, fieldType: "AD_IMAGE" } }],
      }),
    },
    accessToken,
    config,
    true
  );
  if (dryCampRes.ok) {
    return {
      state: "unlocked",
      method: "campaignAssets",
      line: "🎉 SBLOCCATE! Ora puoi collegare le 8 foto da /marketing",
      unlockedNow: true,
    };
  }

  const campErr = formatGoogleAdsError(dryCampRes.data, `HTTP ${dryCampRes.status}`);
  let agErr = "";

  // 4. Dry-run fallback via adGroupAssets:mutate (validateOnly: true)
  const agRes = await fetchGoogleAdsWithVersionFallback(
    `customers/${customerDigits}/googleAds:search`,
    {
      method: "POST",
      body: JSON.stringify({
        query: `SELECT ad_group.resource_name FROM ad_group WHERE campaign.id = ${campaignId} AND ad_group.status != 'REMOVED' LIMIT 1`,
      }),
    },
    accessToken,
    config,
    true
  );
  const agRn = String(agRes.data?.results?.[0]?.adGroup?.resourceName || "");
  if (agRn) {
    const dryAgRes = await fetchGoogleAdsWithVersionFallback(
      `customers/${customerDigits}/adGroupAssets:mutate`,
      {
        method: "POST",
        body: JSON.stringify({
          validateOnly: true,
          operations: [{ create: { adGroup: agRn, asset: assetRn, fieldType: "AD_IMAGE" } }],
        }),
      },
      accessToken,
      config,
      true
    );
    if (dryAgRes.ok) {
      return {
        state: "unlocked",
        method: "adGroupAssets",
        line: "🎉 SBLOCCATE (gruppi annunci)! Ora puoi collegare le 8 foto da /marketing",
        unlockedNow: true,
      };
    }
    agErr = formatGoogleAdsError(dryAgRes.data, `HTTP ${dryAgRes.status}`);
  }

  const combinedErr = `${campErr} ${agErr}`;
  if (/UNSUPPORTED_FIELD_TYPE|NOT_ELIGIBLE|ASSET_LINK_ERROR|OPERATION_NOT_PERMITTED/i.test(combinedErr)) {
    return {
      state: "locked",
      line: "⏳ non ancora disponibili (test automatico eseguito)",
      unlockedNow: false,
    };
  }

  return {
    state: "error",
    line: `⚠️ test automatico interrotto da errore temporaneo (${(agErr || campErr).slice(0, 120)})`,
    unlockedNow: false,
  };
}

  // =========================================================================
  // READ-ONLY TELEMETRY: GET ?action=readonly-status (Zero writes, zero PII)
  // Protected by dedicated MARKETING_READONLY_KEY (constant-time compare)
  // =========================================================================
  if (action === "readonly-status") {
    if (req.method !== "GET") {
      return res.status(405).json({ ok: false, error: "Solo metodo GET consentito." });
    }
    const configuredKey = (process.env.MARKETING_READONLY_KEY || "").trim();
    const authHeader = String(req.headers.authorization || "");
    const providedKey = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!configuredKey || !providedKey) {
      return res.status(401).json({ ok: false, error: "Chiave di sola lettura mancante o non configurata." });
    }
    const a = Buffer.from(configuredKey, "utf8");
    const b = Buffer.from(providedKey, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ ok: false, error: "Chiave di sola lettura non valida." });
    }

    try {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(400).json({ ok: false, error: "Account cliente Google Ads non configurato." });
      }

      const dateFrom = isValidDateISO(req.query.from) ? req.query.from : bangkokDateISO(0);
      const dateTo = isValidDateISO(req.query.to) ? req.query.to : bangkokDateISO(0);
      const { accessToken } = await getValidAccessToken(supabase, config);

      const campQuery = `
        SELECT
          campaign.id,
          campaign.name,
          campaign.status,
          campaign.advertising_channel_type,
          campaign.network_settings.target_search_network,
          campaign.network_settings.target_content_network,
          campaign.geo_target_type_setting.positive_geo_target_type,
          campaign_budget.amount_micros
        FROM campaign
        WHERE campaign.status != 'REMOVED'
      `;
      const metricsQuery = `
        SELECT
          campaign.id,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions,
          metrics.search_impression_share,
          metrics.search_top_impression_share,
          metrics.search_budget_lost_impression_share,
          metrics.search_rank_lost_impression_share
        FROM campaign
        WHERE campaign.status != 'REMOVED'
          AND segments.date BETWEEN '${dateFrom}' AND '${dateTo}'
      `;
      const agQuery = `
        SELECT
          campaign.id,
          ad_group.id,
          ad_group.name,
          ad_group.status,
          ad_group.cpc_bid_micros
        FROM ad_group
        WHERE ad_group.status != 'REMOVED'
          AND campaign.status != 'REMOVED'
      `;
      const critQuery = `
        SELECT
          campaign.id,
          campaign_criterion.type,
          campaign_criterion.negative
        FROM campaign_criterion
        WHERE campaign.status != 'REMOVED'
          AND campaign_criterion.type IN ('PROXIMITY', 'KEYWORD', 'AD_SCHEDULE')
      `;
      const kwQuery = `
        SELECT
          campaign.id,
          ad_group_criterion.keyword.text,
          ad_group_criterion.keyword.match_type,
          ad_group_criterion.position_estimates.first_page_cpc_micros,
          ad_group_criterion.position_estimates.top_of_page_cpc_micros,
          ad_group_criterion.quality_info.quality_score
        FROM ad_group_criterion
        WHERE campaign.status != 'REMOVED'
          AND ad_group_criterion.type = 'KEYWORD'
          AND ad_group_criterion.negative = FALSE
          AND ad_group_criterion.status != 'REMOVED'
      `;
      const [campRes, metRes, agRes, critRes, kwRes] = await Promise.all([
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: campQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: metricsQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: agQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: critQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: kwQuery }) },
          accessToken,
          config,
          true
        ),
      ]);

      if (!campRes.ok) {
        return res.status(campRes.status).json({
          ok: false,
          error: formatGoogleAdsError(campRes.data, `HTTP ${campRes.status}`),
        });
      }

      const toPct = (v: unknown): number | null => {
        const n = Number(v);
        if (!Number.isFinite(n) || v === null || v === undefined || v === "") return null;
        return Math.round(n * 1000) / 10;
      };

      const campRows = Array.isArray(campRes.data?.results) ? campRes.data.results : [];
      const metRows = metRes.ok && Array.isArray(metRes.data?.results) ? metRes.data.results : [];
      const agRows = agRes.ok && Array.isArray(agRes.data?.results) ? agRes.data.results : [];
      const critRows = critRes.ok && Array.isArray(critRes.data?.results) ? critRes.data.results : [];
      const kwRows = kwRes.ok && Array.isArray(kwRes.data?.results) ? kwRes.data.results : [];

      const campaigns = campRows.map((r: any) => {
        const id = String(r?.campaign?.id || "");
        const cMets = metRows.filter((m: any) => String(m?.campaign?.id || "") === id);
        const cGroups = agRows.filter((a: any) => String(a?.campaign?.id || "") === id);
        const cCrits = critRows.filter((c: any) => String(c?.campaign?.id || "") === id);
        const cKws = kwRows.filter((k: any) => String(k?.campaign?.id || "") === id);

        const impressions = cMets.reduce((s: number, m: any) => s + Number(m?.metrics?.impressions || 0), 0);
        const clicks = cMets.reduce((s: number, m: any) => s + Number(m?.metrics?.clicks || 0), 0);
        const costMicros = cMets.reduce((s: number, m: any) => s + Number(m?.metrics?.costMicros || 0), 0);
        const conversions = cMets.reduce((s: number, m: any) => s + Number(m?.metrics?.conversions || 0), 0);
        const costThb = Math.round((costMicros / 1_000_000) * 100) / 100;
        const avgCpcThb = clicks > 0 ? Math.round((costThb / clicks) * 100) / 100 : 0;
        const adGroups = cGroups.map((a: any) => ({
          id: String(a?.adGroup?.id || ""),
          name: String(a?.adGroup?.name || ""),
          status: String(a?.adGroup?.status || ""),
          cpcBidThb: a?.adGroup?.cpcBidMicros
            ? Math.round((Number(a.adGroup.cpcBidMicros) / 1_000_000) * 100) / 100
            : 0,
        }));
        const maxCpcThb = adGroups.reduce((mx: number, ag: any) => Math.max(mx, ag.cpcBidThb || 0), 0);

        const keywordEstimates = cKws.map((k: any) => ({
          text: String(k?.adGroupCriterion?.keyword?.text || ""),
          matchType: String(k?.adGroupCriterion?.keyword?.matchType || ""),
          firstPageCpcThb: k?.adGroupCriterion?.positionEstimates?.firstPageCpcMicros
            ? Math.round((Number(k.adGroupCriterion.positionEstimates.firstPageCpcMicros) / 1_000_000) * 100) / 100
            : null,
          topOfPageCpcThb: k?.adGroupCriterion?.positionEstimates?.topOfPageCpcMicros
            ? Math.round((Number(k.adGroupCriterion.positionEstimates.topOfPageCpcMicros) / 1_000_000) * 100) / 100
            : null,
          qualityScore: k?.adGroupCriterion?.qualityInfo?.qualityScore
            ? Number(k.adGroupCriterion.qualityInfo.qualityScore)
            : null,
        }));

        return {
          id,
          name: String(r?.campaign?.name || ""),
          status: String(r?.campaign?.status || "PAUSED"),
          channelType: String(r?.campaign?.advertisingChannelType || "SEARCH"),
          targetSearchNetwork: Boolean(r?.campaign?.networkSettings?.targetSearchNetwork),
          targetContentNetwork: Boolean(r?.campaign?.networkSettings?.targetContentNetwork),
          positiveGeoTargetType: String(
            r?.campaign?.geoTargetTypeSetting?.positiveGeoTargetType || "PRESENCE_OR_INTEREST"
          ),
          dailyBudgetThb: Math.round((Number(r?.campaignBudget?.amountMicros || 0) / 1_000_000) * 100) / 100,
          maxCpcThb,
          metrics: {
            dateFrom,
            dateTo,
            impressions,
            clicks,
            costThb,
            avgCpcThb,
            conversions,
            impressionSharePct: avgNullable(cMets.map((m: any) => toPct(m?.metrics?.searchImpressionShare))),
            topImpressionSharePct: avgNullable(cMets.map((m: any) => toPct(m?.metrics?.searchTopImpressionShare))),
            lostBudgetPct: avgNullable(cMets.map((m: any) => toPct(m?.metrics?.searchBudgetLostImpressionShare))),
            lostRankPct: avgNullable(cMets.map((m: any) => toPct(m?.metrics?.searchRankLostImpressionShare))),
          },
          adGroups,
          keywordEstimates,
          counts: {
            positiveKeywords: cKws.length,
            negativeKeywords: cCrits.filter((c: any) => c?.campaignCriterion?.type === "KEYWORD" && c?.campaignCriterion?.negative).length,
            proximityZones: cCrits.filter((c: any) => c?.campaignCriterion?.type === "PROXIMITY").length,
            scheduleSlots: cCrits.filter((c: any) => c?.campaignCriterion?.type === "AD_SCHEDULE").length,
          },
        };
      });

      return res.status(200).json({
        ok: true,
        apiVersion: campRes.version,
        checkedAt: new Date().toISOString(),
        timezone: "Asia/Bangkok",
        range: { from: dateFrom, to: dateTo },
        campaigns,
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || "Errore lettura telemetria Google Ads.",
      });
    }
  }

  // =========================================================================
  // CRON: MARKETING TELEGRAM SENTINEL (03:00 UTC = 10:00 TH)
  // Authorized via Vercel Cron header, CRON_SECRET, or valid Staff JWT
  // =========================================================================
  if (action === "marketing-telegram-sentinel") {
    const isVercelCron = Boolean(req.headers["x-vercel-cron"]);
    const cronSecret = (process.env.CRON_SECRET || "").trim();
    const authHeader = String(req.headers.authorization || "");
    const hasCronSecret = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
    if (!isVercelCron && !hasCronSecret) {
      const staffCheck = await verifyStaffJwt(req, supabase);
      if (!staffCheck) {
        return res.status(401).json({ ok: false, error: "Autorizzazione cron o staff richiesta." });
      }
    }

    try {
      const config = await loadConfig(supabase, req);
      const yesterday = bangkokDateISO(-1);
      const weekFrom = bangkokDateISO(-7);
      const isMonday = bangkokDayOfWeek() === 1;
      const syncWarnings: string[] = [];
      let dailyBudgetThb = 66;

      // Silent sync of yesterday's GBP + Google Ads metrics (isolated try/catch)
      try {
        await syncGbpMetricsRange(supabase, config, yesterday, yesterday);
      } catch (err: any) {
        syncWarnings.push(`Maps: ${err?.message || "sync fallita"}`);
      }

      try {
        const adsSync = await syncGoogleAdsMetricsRange(supabase, config, yesterday, yesterday);
        dailyBudgetThb = adsSync.activeDailyBudgetThb;
      } catch (err: any) {
        syncWarnings.push(`Ads: ${err?.message || "sync fallita"}`);
      }

      // Silent daily dry-run probe for AD_IMAGE eligibility (validateOnly: true — zero side effects)
      let adImageProbe: Awaited<ReturnType<typeof probeAdImageEligibility>> = {
        state: "skipped",
        line: null,
        unlockedNow: false,
      };
      try {
        adImageProbe = await probeAdImageEligibility(supabase, config);
        if (adImageProbe.unlockedNow && !config.adImageUnlockedNotifiedAt) {
          const previewUrl = "https://www.flowerpowerpizza.com/marketing?tab=remote&inspect=1";
          const unlockMsg = [
            `🎉 <b>FOTO GOOGLE ADS (AD_IMAGE) SBLOCCATE!</b>`,
            `🏪 Flower Power Pizza Ranong · Account <code>734-924-9864</code>`,
            ``,
            `Google ha finalmente abilitato le estensioni Immagine (via <code>${adImageProbe.method || "AD_IMAGE"}</code>).`,
            `Apri <b>Telecomando Ads</b> e clicca <b>Collega 8 Foto</b> per attivarle sulla campagna.`,
            ``,
            `🔗 <a href="${previewUrl}">Apri Telecomando Ads</a>`,
          ].join("\n");
          const unlockRes = await sendMarketingTelegramAlert(supabase, unlockMsg, {
            inline_keyboard: [[{ text: "👁️ Apri Telecomando Ads", url: previewUrl }]],
          });
          if (unlockRes.ok) {
            await saveConfig(supabase, {
              ...config,
              adImageUnlockedNotifiedAt: new Date().toISOString(),
            });
          }
        }
      } catch (err: any) {
        syncWarnings.push(`AD_IMAGE check: ${err?.message || "errore"}`);
      }

      // Query yesterday's stored metrics + attribution orders (and 7d if Monday)
      const queryFrom = isMonday ? weekFrom : yesterday;
      const [metricsRes, eventsRes] = await Promise.all([
        supabase
          .from("marketing_metrics_daily")
          .select("*")
          .eq("brand", "pizza")
          .gte("metric_date", queryFrom)
          .lte("metric_date", yesterday),
        supabase
          .from("promo_attribution_events")
          .select("*")
          .eq("brand", "pizza")
          .gte("created_at", `${queryFrom}T00:00:00.000Z`)
          .lte("created_at", `${yesterday}T23:59:59.999Z`),
      ]);

      const allMetrics = Array.isArray(metricsRes.data) ? metricsRes.data : [];
      const allEvents = Array.isArray(eventsRes.data) ? eventsRes.data : [];

      const yMetrics = allMetrics.filter((r: any) => r.metric_date === yesterday);
      const yEvents = allEvents.filter(
        (e: any) => String(e.created_at || "").slice(0, 10) === yesterday
      );

      let costThb = 0;
      let adsClicks = 0;
      let directions = 0;
      let calls = 0;
      let websiteClicks = 0;
      let mapsImpressions = 0;
      const shareList: Array<number | null> = [];
      const lostBudgetList: Array<number | null> = [];
      const lostRankList: Array<number | null> = [];

      for (const r of yMetrics as any[]) {
        if (r.source === "google_ads") {
          costThb += Number(r.cost_thb || 0);
          adsClicks += Number(r.clicks || 0);
          const p = r.raw_payload || {};
          if (typeof p.daily_budget_thb === "number" && p.daily_budget_thb > 0) {
            dailyBudgetThb = p.daily_budget_thb;
          }
          shareList.push(typeof p.search_impression_share === "number" ? p.search_impression_share : null);
          lostBudgetList.push(typeof p.search_budget_lost_impression_share === "number" ? p.search_budget_lost_impression_share : null);
          lostRankList.push(typeof p.search_rank_lost_impression_share === "number" ? p.search_rank_lost_impression_share : null);
        } else if (r.source === "google_business") {
          mapsImpressions += Number(r.impressions || 0);
          directions += Number(r.direction_requests || 0);
          calls += Number(r.call_clicks || 0);
          websiteClicks += Number(r.website_clicks || 0);
        }
      }

      const ordersCount = yEvents.length;
      const ordersNetThb = yEvents.reduce((sum: number, e: any) => sum + Number(e.net_total_thb || 0), 0);
      const avgCpcThb = adsClicks > 0 ? Math.round((costThb / adsClicks) * 100) / 100 : 0;
      const impressionSharePct = avgNullable(shareList);
      const lostBudgetPct = avgNullable(lostBudgetList);
      const lostRankPct = avgNullable(lostRankList);

      // Exact deterministic Max CPC diagnosis (0 AI tokens)
      let diagnosis = "🟢 Tetto CPC equilibrato";
      if (dailyBudgetThb > 0 && costThb < dailyBudgetThb * 0.8 && lostRankPct !== null && lostRankPct > 35) {
        diagnosis = "⚠️ Max CPC attuale probabilmente troppo basso: proponi +1 THB";
      } else if (dailyBudgetThb > 0 && costThb > dailyBudgetThb * 0.9 && lostBudgetPct !== null && lostBudgetPct > 20) {
        diagnosis = "✅ Prezzo ottimo, budget in esaurimento presto: non alzare il CPC";
      } else if (costThb === 0 && adsClicks === 0) {
        diagnosis = "⏸️ Campagna Ads in pausa o 0 click ieri (spesa 0 ฿)";
      }

      const hasActivity =
        costThb > 0 ||
        adsClicks > 0 ||
        directions > 0 ||
        calls > 0 ||
        websiteClicks > 0 ||
        ordersCount > 0;

      const shouldSend =
        hasActivity ||
        isMonday ||
        adImageProbe.state === "locked" ||
        adImageProbe.state === "unlocked" ||
        adImageProbe.state === "error";
      let sent = false;
      let tgError: string | undefined;

      if (shouldSend) {
        const lines = [
          isMonday
            ? `📊 <b>Report Settimanale Google Ads &amp; Maps (Lunedì 10:00 TH)</b>`
            : `📈 <b>Report Giornaliero Google Ads &amp; Maps (${yesterday})</b>`,
          `🏪 Flower Power Pizza Ranong · Account <code>734-924-9864</code>`,
          ``,
          `<b>Ieri (${yesterday}):</b>`,
          `• Spesa Ads: <b>${fmtThb(costThb)}</b> (budget ${fmtThb(dailyBudgetThb)}/g)`,
          `• Click Ads: <b>${adsClicks}</b> · CPC medio: <b>${fmtThb(avgCpcThb)}</b>`,
          `• Google Maps: <b>${mapsImpressions}</b> vis. · <b>${directions}</b> indicazioni · <b>${calls}</b> chiamate · <b>${websiteClicks}</b> click sito`,
          `• Ordini GOOGLE10/UTM: <b>${ordersCount}</b> (${fmtThb(ordersNetThb)})`,
          `• Quota persa — Budget: <b>${lostBudgetPct !== null ? `${lostBudgetPct}%` : "N/D"}</b> · Ranking: <b>${lostRankPct !== null ? `${lostRankPct}%` : "N/D"}</b>${impressionSharePct !== null ? ` (Quota coperta: <b>${impressionSharePct}%</b>)` : ""}`,
          ...(adImageProbe.line ? [`• Foto annuncio (AD_IMAGE): ${adImageProbe.line}`] : []),
          ``,
          `<b>Diagnosi Max CPC:</b> ${diagnosis}`,
        ];

        if (isMonday) {
          let wCost = 0;
          let wClicks = 0;
          let wDir = 0;
          let wCalls = 0;
          let wSite = 0;
          for (const r of allMetrics as any[]) {
            if (r.source === "google_ads") {
              wCost += Number(r.cost_thb || 0);
              wClicks += Number(r.clicks || 0);
            } else if (r.source === "google_business") {
              wDir += Number(r.direction_requests || 0);
              wCalls += Number(r.call_clicks || 0);
              wSite += Number(r.website_clicks || 0);
            }
          }
          const wOrders = allEvents.length;
          const wNet = allEvents.reduce((sum: number, e: any) => sum + Number(e.net_total_thb || 0), 0);
          lines.push(
            ``,
            `<b>Riepilogo ultimi 7 giorni (${weekFrom} → ${yesterday}):</b>`,
            `• Spesa: <b>${fmtThb(wCost)}</b> · Click Ads: <b>${wClicks}</b>`,
            `• Azioni Maps: <b>${wDir}</b> indicazioni · <b>${wCalls}</b> chiamate · <b>${wSite}</b> click sito`,
            `• Ordini tracciati: <b>${wOrders}</b> (${fmtThb(wNet)})`
          );
        }

        if (syncWarnings.length > 0) {
          lines.push(``, `⚠️ <i>Avvisi sync: ${syncWarnings.join(" | ")}</i>`);
        }

        lines.push(``, `🔗 <a href="${MARKETING_DASHBOARD_URL}">Apri Dashboard Marketing</a>`);

        const tgRes = await sendMarketingTelegramAlert(supabase, lines.join("\n"));
        sent = tgRes.ok;
        tgError = tgRes.error;
      }

      return res.status(200).json({
        ok: true,
        date: yesterday,
        isMonday,
        sent,
        telegramError: tgError,
        summary: {
          costThb: Math.round(costThb * 100) / 100,
          dailyBudgetThb,
          adsClicks,
          avgCpcThb,
          mapsImpressions,
          directions,
          calls,
          websiteClicks,
          ordersCount,
          ordersNetThb: Math.round(ordersNetThb * 100) / 100,
          impressionSharePct,
          lostBudgetPct,
          lostRankPct,
        },
        diagnosis,
        adImageStatus: adImageProbe,
        syncWarnings,
      });
    } catch (err: any) {
      console.error("[MarketingAPI] marketing-telegram-sentinel error:", err?.message || err);
      return res.status(500).json({
        ok: false,
        error: err?.message || "Errore interno Marketing Telegram Sentinel.",
      });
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

      const spanDays = daysBetweenInclusive(from, to);
      const prevTo = shiftDateIso(from, -1);
      const prevFrom = shiftDateIso(prevTo, -(spanDays - 1));

      const [
        campaignsRes,
        metricsRes,
        eventsRes,
        prevMetricsRes,
        prevEventsRes,
        config,
        tokenBundle,
        deepSnapshot,
        pizzaRevenueOverlay,
      ] = await Promise.all([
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
        supabase
          .from("marketing_metrics_daily")
          .select("source, impressions, clicks, cost_thb, direction_requests, call_clicks, website_clicks")
          .eq("brand", brand)
          .gte("metric_date", prevFrom)
          .lte("metric_date", prevTo),
        supabase
          .from("promo_attribution_events")
          .select("net_total_thb")
          .eq("brand", brand)
          .gte("created_at", `${prevFrom}T00:00:00.000Z`)
          .lte("created_at", `${prevTo}T23:59:59.999Z`),
        loadConfig(supabase, req),
        loadToken(supabase),
        readDeepSnapshot(supabase),
        brand === "pizza"
          ? computePizzaRevenueOverlay(supabase, from, to)
          : Promise.resolve({
              websiteOrdersCount: 0,
              websiteRevenueThb: 0,
              diningTabletOrdersCount: 0,
              diningTabletRevenueThb: 0,
              accountingTotalThb: 0,
              accountingBreakdown: { hotSpringThb: 0, linemanNetThb: 0, shopeeNetThb: 0 },
            }),
      ]);

      const campaigns = campaignsRes.data || [];
      const metrics = metricsRes.data || [];
      const events = eventsRes.data || [];
      const prevMetrics = prevMetricsRes.data || [];
      const prevEvents = prevEventsRes.data || [];

      let impressions = 0;
      let clicks = 0;
      let costThb = 0;
      let conversions = 0;
      let directionRequests = 0;
      let callClicks = 0;
      let websiteClicks = 0;

      let organicImpressions = 0;
      let organicActions = 0;
      let organicWebsiteClicks = 0;
      let paidImpressions = 0;
      let paidClicks = 0;
      let paidCostThb = 0;

      for (const m of metrics) {
        const imp = Number(m.impressions || 0);
        const clk = Number(m.clicks || 0);
        const cst = Number(m.cost_thb || 0);
        const dir = Number(m.direction_requests || 0);
        const cal = Number(m.call_clicks || 0);
        const web = Number(m.website_clicks || 0);
        impressions += imp;
        clicks += clk;
        costThb += cst;
        conversions += Number(m.conversions || 0);
        directionRequests += dir;
        callClicks += cal;
        websiteClicks += web;
        if (String(m.source) === "google_business") {
          organicImpressions += imp;
          organicActions += dir + cal + web;
          organicWebsiteClicks += web;
        } else {
          paidImpressions += imp;
          paidClicks += clk;
          paidCostThb += cst;
        }
      }

      let prevImpressions = 0;
      let prevActions = 0;
      let prevWebsiteClicks = 0;
      for (const pm of prevMetrics) {
        prevImpressions += Number(pm.impressions || 0);
        prevActions +=
          Number(pm.direction_requests || 0) +
          Number(pm.call_clicks || 0) +
          Number(pm.website_clicks || 0);
        prevWebsiteClicks += Number(pm.website_clicks || 0);
      }
      const prevOrders = prevEvents.length;
      const prevNetThb = prevEvents.reduce((s, e) => s + Number(e.net_total_thb || 0), 0);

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

      const totalActions = directionRequests + callClicks + websiteClicks;
      const baselineComparison = {
        currentRange: { from, to },
        previousRange: { from: prevFrom, to: prevTo },
        organicMaps: {
          impressions: organicImpressions,
          actions: organicActions,
          websiteClicks: organicWebsiteClicks,
        },
        paidAds: {
          impressions: paidImpressions,
          clicks: paidClicks,
          costThb: Math.round(paidCostThb * 100) / 100,
        },
        previous: {
          impressions: prevImpressions,
          actions: prevActions,
          websiteClicks: prevWebsiteClicks,
          orders: prevOrders,
          netThb: Math.round(prevNetThb * 100) / 100,
        },
        deltas: {
          impressionsPct: pctDelta(impressions, prevImpressions),
          actionsPct: pctDelta(totalActions, prevActions),
          websiteClicksPct: pctDelta(websiteClicks, prevWebsiteClicks),
          ordersPct: pctDelta(events.length, prevOrders),
          netThbPct: pctDelta(attributedNetThb, prevNetThb),
        },
      };

      const nationalityBreakdown = computeNationalityBreakdown(events);
      const marketShare = computeMarketShareSummary(metrics);
      const healthVerdict = computeHealthVerdict(summary, paidCostThb > 0, marketShare);

      // Read-only lookup of currently sold-out dishes (Kitchen Monitor overrides)
      const soldOutDishIds: string[] = [];
      try {
        const { data: ovBlob } = await supabase.storage
          .from("site-images")
          .download("pizza_menu_overrides.json");
        if (ovBlob) {
          const ovText = await ovBlob.text();
          const ovJson = JSON.parse(ovText);
          const scanNode = (obj: unknown) => {
            if (!obj || typeof obj !== "object") return;
            for (const [k, v] of Object.entries(obj as Record<string, any>)) {
              if (v && typeof v === "object") {
                if (v.is_available === false || v.available === false || v.soldOut === true) {
                  soldOutDishIds.push(String(k));
                }
              }
            }
          };
          scanNode(ovJson?.items || ovJson?.dishes || ovJson);
        }
      } catch {
        // Fail-safe: never block dashboard if overrides file is unavailable
      }

      return res.status(200).json({
        ok: true,
        range: { from, to },
        brand,
        summary,
        channelBreakdown,
        campaigns,
        metrics,
        events,
        baselineComparison,
        pizzaRevenueOverlay,
        nationalityBreakdown,
        marketShare,
        healthVerdict,
        deepSnapshot,
        soldOutDishIds: Array.from(new Set(soldOutDishIds)),
        geoZones: config.geoZones || DEFAULT_GEO_ZONES,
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
          metrics.conversions,
          metrics.search_impression_share,
          metrics.search_top_impression_share,
          metrics.search_budget_lost_impression_share,
          metrics.search_rank_lost_impression_share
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
          raw_payload: {
            status: rawStatus,
            apiVersion: adsRes.version,
            search_impression_share: toSharePct(m.searchImpressionShare),
            search_top_impression_share: toSharePct(m.searchTopImpressionShare),
            search_budget_lost_impression_share: toSharePct(m.searchBudgetLostImpressionShare),
            search_rank_lost_impression_share: toSharePct(m.searchRankLostImpressionShare),
          },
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

    // -----------------------------------------------------------------------
    // 12. POST action=ads-inspect-campaigns (Live Google Ads state)
    // -----------------------------------------------------------------------
    if (action === "ads-inspect-campaigns" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(400).json({
          ok: false,
          error: "Configura prima l'ID account cliente Google Ads (734-924-9864) in 'Connessione Google'.",
        });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);

      const campQuery = `
        SELECT
          campaign.id,
          campaign.name,
          campaign.status,
          campaign.resource_name,
          campaign.advertising_channel_type,
          campaign.network_settings.target_search_network,
          campaign.network_settings.target_content_network,
          campaign.geo_target_type_setting.positive_geo_target_type,
          campaign_budget.resource_name,
          campaign_budget.amount_micros
        FROM campaign
        WHERE campaign.status != 'REMOVED'
      `;
      const adGroupQuery = `
        SELECT
          ad_group.id,
          ad_group.name,
          ad_group.status,
          ad_group.resource_name,
          ad_group.cpc_bid_micros,
          campaign.id,
          campaign.name
        FROM ad_group
        WHERE ad_group.status != 'REMOVED'
      `;
      const criteriaQuery = `
        SELECT
          campaign_criterion.resource_name,
          campaign_criterion.type,
          campaign_criterion.negative,
          campaign_criterion.keyword.text,
          campaign_criterion.keyword.match_type,
          campaign_criterion.proximity.radius,
          campaign_criterion.proximity.radius_units,
          campaign_criterion.proximity.geo_point.latitude_in_micro_degrees,
          campaign_criterion.proximity.geo_point.longitude_in_micro_degrees,
          campaign_criterion.ad_schedule.day_of_week,
          campaign_criterion.ad_schedule.start_hour,
          campaign_criterion.ad_schedule.start_minute,
          campaign_criterion.ad_schedule.end_hour,
          campaign_criterion.ad_schedule.end_minute,
          campaign.id
        FROM campaign_criterion
        WHERE campaign_criterion.type IN ('PROXIMITY', 'LOCATION', 'KEYWORD', 'AD_SCHEDULE')
          AND campaign.status != 'REMOVED'
      `;
      const adsQuery = `
        SELECT
          campaign.id,
          ad_group.id,
          ad_group.name,
          ad_group_ad.status,
          ad_group_ad.policy_summary.approval_status,
          ad_group_ad.ad.final_urls,
          ad_group_ad.ad.responsive_search_ad.headlines,
          ad_group_ad.ad.responsive_search_ad.descriptions,
          ad_group_ad.ad.responsive_search_ad.path1,
          ad_group_ad.ad.responsive_search_ad.path2
        FROM ad_group_ad
        WHERE ad_group_ad.status != 'REMOVED'
          AND ad_group_ad.ad.type = 'RESPONSIVE_SEARCH_AD'
      `;
      const imagesQuery = `
        SELECT
          campaign.id,
          campaign_asset.status,
          asset.resource_name,
          asset.name,
          asset.image_asset.full_size.url,
          asset.image_asset.full_size.width_pixels,
          asset.image_asset.full_size.height_pixels
        FROM campaign_asset
        WHERE campaign_asset.field_type = 'AD_IMAGE'
          AND campaign_asset.status != 'REMOVED'
      `;
      const adGroupImagesQuery = `
        SELECT
          campaign.id,
          ad_group_asset.status,
          asset.resource_name,
          asset.name,
          asset.image_asset.full_size.url,
          asset.image_asset.full_size.width_pixels,
          asset.image_asset.full_size.height_pixels
        FROM ad_group_asset
        WHERE ad_group_asset.field_type = 'AD_IMAGE'
          AND ad_group_asset.status != 'REMOVED'
      `;
      const posKeywordsQuery = `
        SELECT
          campaign.id,
          ad_group.id,
          ad_group.name,
          ad_group_criterion.status,
          ad_group_criterion.keyword.text,
          ad_group_criterion.keyword.match_type
        FROM ad_group_criterion
        WHERE ad_group_criterion.type = 'KEYWORD'
          AND ad_group_criterion.negative = FALSE
          AND ad_group_criterion.status != 'REMOVED'
      `;

      const [campRes, agRes, critRes, adsRes, imgRes, agImgRes, posKwRes] = await Promise.all([
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: campQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: adGroupQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: criteriaQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: adsQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: imagesQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: adGroupImagesQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: posKeywordsQuery }) },
          accessToken,
          config,
          true
        ),
      ]);

      if (!campRes.ok) {
        return res.status(campRes.status).json({
          ok: false,
          error: campRes.data?.error?.message || `Errore lettura campagne Google Ads (HTTP ${campRes.status})`,
        });
      }

      const campaigns = (Array.isArray(campRes.data?.results) ? campRes.data.results : []).map((r: any) => ({
        id: String(r?.campaign?.id || ""),
        name: String(r?.campaign?.name || ""),
        status: String(r?.campaign?.status || "PAUSED"),
        resourceName: String(r?.campaign?.resourceName || ""),
        channelType: String(r?.campaign?.advertisingChannelType || "SEARCH"),
        targetSearchNetwork: Boolean(r?.campaign?.networkSettings?.targetSearchNetwork),
        targetContentNetwork: Boolean(r?.campaign?.networkSettings?.targetContentNetwork),
        positiveGeoTargetType: String(
          r?.campaign?.geoTargetTypeSetting?.positiveGeoTargetType || "PRESENCE_OR_INTEREST"
        ),
        budgetResourceName: String(r?.campaignBudget?.resourceName || ""),
        dailyBudgetThb: Math.round((Number(r?.campaignBudget?.amountMicros || 0) / 1_000_000) * 100) / 100,
      }));

      const adGroups = (Array.isArray(agRes.data?.results) ? agRes.data.results : []).map((r: any) => ({
        id: String(r?.adGroup?.id || ""),
        name: String(r?.adGroup?.name || ""),
        status: String(r?.adGroup?.status || ""),
        resourceName: r?.adGroup?.resourceName ? String(r.adGroup.resourceName) : undefined,
        cpcBidThb: r?.adGroup?.cpcBidMicros
          ? Math.round((Number(r.adGroup.cpcBidMicros) / 1_000_000) * 100) / 100
          : 0,
        campaignId: String(r?.campaign?.id || ""),
        campaignName: String(r?.campaign?.name || ""),
      }));

      const criteria = (Array.isArray(critRes.data?.results) ? critRes.data.results : []).map((r: any) => ({
        resourceName: String(r?.campaignCriterion?.resourceName || ""),
        type: String(r?.campaignCriterion?.type || ""),
        negative: Boolean(r?.campaignCriterion?.negative),
        campaignId: String(r?.campaign?.id || ""),
        keywordText: r?.campaignCriterion?.keyword?.text ? String(r.campaignCriterion.keyword.text) : null,
        keywordMatchType: r?.campaignCriterion?.keyword?.matchType
          ? String(r.campaignCriterion.keyword.matchType)
          : null,
        radiusKm: r?.campaignCriterion?.proximity?.radius
          ? Number(r.campaignCriterion.proximity.radius)
          : null,
        lat: r?.campaignCriterion?.proximity?.geoPoint?.latitudeInMicroDegrees
          ? Number(r.campaignCriterion.proximity.geoPoint.latitudeInMicroDegrees) / 1e6
          : null,
        lng: r?.campaignCriterion?.proximity?.geoPoint?.longitudeInMicroDegrees
          ? Number(r.campaignCriterion.proximity.geoPoint.longitudeInMicroDegrees) / 1e6
          : null,
        schedule: r?.campaignCriterion?.adSchedule?.dayOfWeek
          ? {
              dayOfWeek: String(r.campaignCriterion.adSchedule.dayOfWeek),
              startHour: Number(r.campaignCriterion.adSchedule.startHour ?? 0),
              startMinute: String(r.campaignCriterion.adSchedule.startMinute || "ZERO"),
              endHour: Number(r.campaignCriterion.adSchedule.endHour ?? 0),
              endMinute: String(r.campaignCriterion.adSchedule.endMinute || "ZERO"),
            }
          : null,
      }));

      const ads = (adsRes.ok && Array.isArray(adsRes.data?.results) ? adsRes.data.results : []).map((r: any) => ({
        campaignId: String(r?.campaign?.id || ""),
        adGroupId: String(r?.adGroup?.id || ""),
        adGroupName: String(r?.adGroup?.name || ""),
        status: String(r?.adGroupAd?.status || "ENABLED"),
        approvalStatus: String(r?.adGroupAd?.policySummary?.approvalStatus || "UNKNOWN"),
        finalUrls: Array.isArray(r?.adGroupAd?.ad?.finalUrls)
          ? r.adGroupAd.ad.finalUrls.map((u: unknown) => String(u))
          : [],
        path1: r?.adGroupAd?.ad?.responsiveSearchAd?.path1
          ? String(r.adGroupAd.ad.responsiveSearchAd.path1)
          : "",
        path2: r?.adGroupAd?.ad?.responsiveSearchAd?.path2
          ? String(r.adGroupAd.ad.responsiveSearchAd.path2)
          : "",
        headlines: Array.isArray(r?.adGroupAd?.ad?.responsiveSearchAd?.headlines)
          ? r.adGroupAd.ad.responsiveSearchAd.headlines
              .map((h: any) => String(h?.text || "").trim())
              .filter(Boolean)
          : [],
        descriptions: Array.isArray(r?.adGroupAd?.ad?.responsiveSearchAd?.descriptions)
          ? r.adGroupAd.ad.responsiveSearchAd.descriptions
              .map((d: any) => String(d?.text || "").trim())
              .filter(Boolean)
          : [],
      }));

      const seenImgKeys = new Set<string>();
      const images: any[] = [];
      for (const r of imgRes.ok && Array.isArray(imgRes.data?.results) ? imgRes.data.results : []) {
        const campaignId = String(r?.campaign?.id || "");
        const resourceName = String(r?.asset?.resourceName || "");
        const url = String(r?.asset?.imageAsset?.fullSize?.url || "");
        if (!url) continue;
        const key = `${campaignId}:${resourceName}`;
        if (seenImgKeys.has(key)) continue;
        seenImgKeys.add(key);
        images.push({
          campaignId,
          status: String(r?.campaignAsset?.status || "ENABLED"),
          resourceName,
          name: String(r?.asset?.name || ""),
          url,
          width: Number(r?.asset?.imageAsset?.fullSize?.widthPixels || 0),
          height: Number(r?.asset?.imageAsset?.fullSize?.heightPixels || 0),
        });
      }
      for (const r of agImgRes.ok && Array.isArray(agImgRes.data?.results) ? agImgRes.data.results : []) {
        const campaignId = String(r?.campaign?.id || "");
        const resourceName = String(r?.asset?.resourceName || "");
        const url = String(r?.asset?.imageAsset?.fullSize?.url || "");
        if (!url) continue;
        const key = `${campaignId}:${resourceName}`;
        if (seenImgKeys.has(key)) continue;
        seenImgKeys.add(key);
        images.push({
          campaignId,
          status: String(r?.adGroupAsset?.status || "ENABLED"),
          resourceName,
          name: String(r?.asset?.name || ""),
          url,
          width: Number(r?.asset?.imageAsset?.fullSize?.widthPixels || 0),
          height: Number(r?.asset?.imageAsset?.fullSize?.heightPixels || 0),
        });
      }

      const keywords = (posKwRes.ok && Array.isArray(posKwRes.data?.results) ? posKwRes.data.results : []).map((r: any) => ({
        campaignId: String(r?.campaign?.id || ""),
        adGroupId: String(r?.adGroup?.id || ""),
        adGroupName: String(r?.adGroup?.name || ""),
        status: String(r?.adGroupCriterion?.status || "ENABLED"),
        text: String(r?.adGroupCriterion?.keyword?.text || ""),
        matchType: String(r?.adGroupCriterion?.keyword?.matchType || "PHRASE"),
      })).filter((k: any) => Boolean(k.text));

      return res.status(200).json({
        ok: true,
        apiVersion: campRes.version,
        campaigns,
        adGroups,
        criteria,
        ads,
        images,
        keywords,
      });
    }

    // -----------------------------------------------------------------------
    // 13. POST action=ads-deep-analytics (Search terms, hours, EN/TH, zones)
    // -----------------------------------------------------------------------
    if (action === "ads-deep-analytics" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(400).json({
          ok: false,
          error: "Configura prima l'ID account cliente Google Ads (734-924-9864).",
        });
      }

      const from = isValidDateISO(body.from) ? body.from : bangkokDateISO(-29);
      const to = isValidDateISO(body.to) ? body.to : bangkokDateISO(0);
      const { accessToken } = await getValidAccessToken(supabase, config);

      const searchTermQuery = `
        SELECT
          search_term_view.search_term,
          campaign.id,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions
        FROM search_term_view
        WHERE segments.date BETWEEN '${from}' AND '${to}'
        ORDER BY metrics.clicks DESC
        LIMIT 50
      `;
      const hourlyQuery = `
        SELECT
          segments.hour,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions
        FROM campaign
        WHERE segments.date BETWEEN '${from}' AND '${to}'
      `;
      const adGroupQuery = `
        SELECT
          ad_group.id,
          ad_group.name,
          ad_group.status,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions
        FROM ad_group
        WHERE segments.date BETWEEN '${from}' AND '${to}'
      `;
      const geoQuery = `
        SELECT
          geographic_view.country_criterion_id,
          geographic_view.location_type,
          metrics.impressions,
          metrics.clicks,
          metrics.cost_micros,
          metrics.conversions
        FROM geographic_view
        WHERE segments.date BETWEEN '${from}' AND '${to}'
      `;

      const [stRes, hrRes, agRes, geoRes] = await Promise.all([
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: searchTermQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: hourlyQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: adGroupQuery }) },
          accessToken,
          config,
          true
        ),
        fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          { method: "POST", body: JSON.stringify({ query: geoQuery }) },
          accessToken,
          config,
          true
        ),
      ]);

      const searchTerms = (Array.isArray(stRes.data?.results) ? stRes.data.results : []).map((r: any) => ({
        term: String(r?.searchTermView?.searchTerm || ""),
        campaignId: String(r?.campaign?.id || ""),
        impressions: Number(r?.metrics?.impressions || 0),
        clicks: Number(r?.metrics?.clicks || 0),
        costThb: Math.round((Number(r?.metrics?.costMicros || 0) / 1_000_000) * 100) / 100,
        conversions: Number(r?.metrics?.conversions || 0),
      }));

      const hourMap = new Map<number, { hour: number; impressions: number; clicks: number; costThb: number; conversions: number }>();
      for (const r of Array.isArray(hrRes.data?.results) ? hrRes.data.results : []) {
        const h = Number(r?.segments?.hour ?? 0);
        const cur = hourMap.get(h) || { hour: h, impressions: 0, clicks: 0, costThb: 0, conversions: 0 };
        cur.impressions += Number(r?.metrics?.impressions || 0);
        cur.clicks += Number(r?.metrics?.clicks || 0);
        cur.costThb += Number(r?.metrics?.costMicros || 0) / 1_000_000;
        cur.conversions += Number(r?.metrics?.conversions || 0);
        hourMap.set(h, cur);
      }
      const hourly = Array.from(hourMap.values())
        .sort((a, b) => a.hour - b.hour)
        .map((h) => ({ ...h, costThb: Math.round(h.costThb * 100) / 100 }));

      const adGroupMap = new Map<string, { id: string; name: string; status: string; impressions: number; clicks: number; costThb: number; conversions: number }>();
      for (const r of Array.isArray(agRes.data?.results) ? agRes.data.results : []) {
        const id = String(r?.adGroup?.id || "");
        if (!id) continue;
        const cur = adGroupMap.get(id) || {
          id,
          name: String(r?.adGroup?.name || id),
          status: String(r?.adGroup?.status || ""),
          impressions: 0,
          clicks: 0,
          costThb: 0,
          conversions: 0,
        };
        cur.impressions += Number(r?.metrics?.impressions || 0);
        cur.clicks += Number(r?.metrics?.clicks || 0);
        cur.costThb += Number(r?.metrics?.costMicros || 0) / 1_000_000;
        cur.conversions += Number(r?.metrics?.conversions || 0);
        adGroupMap.set(id, cur);
      }
      const adGroups = Array.from(adGroupMap.values()).map((a) => ({
        ...a,
        costThb: Math.round(a.costThb * 100) / 100,
      }));

      const geoBreakdown = (Array.isArray(geoRes.data?.results) ? geoRes.data.results : []).map((r: any) => ({
        locationType: String(r?.geographicView?.locationType || "LOCATION_OF_PRESENCE"),
        countryCriterionId: String(r?.geographicView?.countryCriterionId || ""),
        impressions: Number(r?.metrics?.impressions || 0),
        clicks: Number(r?.metrics?.clicks || 0),
        costThb: Math.round((Number(r?.metrics?.costMicros || 0) / 1_000_000) * 100) / 100,
        conversions: Number(r?.metrics?.conversions || 0),
      }));

      const snapshot = {
        syncedAt: new Date().toISOString(),
        range: { from, to },
        apiVersion: stRes.version,
        searchTerms,
        hourly,
        adGroups,
        geoBreakdown,
      };
      await saveDeepSnapshot(supabase, snapshot);
      return res.status(200).json({ ok: true, snapshot });
    }

    // -----------------------------------------------------------------------
    // 14. POST action=ads-mutate-campaign (Rename, Pause/Enable, Budget, Harden)
    // -----------------------------------------------------------------------
    if (action === "ads-mutate-campaign" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(400).json({ ok: false, error: "Account cliente Google Ads non configurato." });
      }

      const campaignResourceName = String(body.campaignResourceName || "").trim();
      if (!campaignResourceName) {
        return res.status(400).json({ ok: false, error: "campaignResourceName mancante." });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);

      // Optional explicit removal of a live campaign
      if (body.remove === true) {
        const rmRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/campaigns:mutate`,
          {
            method: "POST",
            body: JSON.stringify({
              operations: [{ remove: campaignResourceName }],
            }),
          },
          accessToken,
          config,
          true
        );
        if (!rmRes.ok) {
          return res.status(rmRes.status).json({
            ok: false,
            error: formatGoogleAdsError(rmRes.data, `Errore rimozione campagna Google Ads (HTTP ${rmRes.status})`),
          });
        }
        return res.status(200).json({ ok: true, applied: ["remove"] });
      }

      const applied: string[] = [];

      // Campaign fields update
      const updateObj: Record<string, any> = { resourceName: campaignResourceName };
      const updateMask: string[] = [];

      if (typeof body.rename === "string" && body.rename.trim()) {
        const renameErr = validatePizzaBrandCopy(body.rename, "Il nome campagna");
        if (renameErr) return res.status(400).json({ ok: false, error: renameErr });
        updateObj.name = body.rename.trim();
        updateMask.push("name");
      }

      if (body.status === "PAUSED" || body.status === "ENABLED") {
        updateObj.status = body.status;
        updateMask.push("status");
      }

      if (body.hardenSettings === true) {
        updateObj.networkSettings = {
          targetGoogleSearch: true,
          targetSearchNetwork: false,
          targetContentNetwork: false,
        };
        updateObj.geoTargetTypeSetting = {
          positiveGeoTargetType: "PRESENCE",
        };
        updateMask.push(
          "network_settings.target_google_search",
          "network_settings.target_search_network",
          "network_settings.target_content_network",
          "geo_target_type_setting.positive_geo_target_type"
        );
      }

      if (updateMask.length > 0) {
        const cRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/campaigns:mutate`,
          {
            method: "POST",
            body: JSON.stringify({
              operations: [
                {
                  updateMask: updateMask.join(","),
                  update: updateObj,
                },
              ],
            }),
          },
          accessToken,
          config,
          true
        );
        if (!cRes.ok) {
          return res.status(cRes.status).json({
            ok: false,
            error: formatGoogleAdsError(cRes.data, `Errore modifica campagna Google Ads (HTTP ${cRes.status})`),
          });
        }
        applied.push(...updateMask);
      }

      // Optional daily budget update
      if (body.budgetResourceName && Number.isFinite(Number(body.dailyBudgetThb)) && Number(body.dailyBudgetThb) > 0) {
        const amountMicros = String(Math.round(Number(body.dailyBudgetThb) * 1_000_000));
        const bRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/campaignBudgets:mutate`,
          {
            method: "POST",
            body: JSON.stringify({
              operations: [
                {
                  updateMask: "amount_micros",
                  update: {
                    resourceName: String(body.budgetResourceName).trim(),
                    amountMicros,
                  },
                },
              ],
            }),
          },
          accessToken,
          config,
          true
        );
        if (!bRes.ok) {
          return res.status(bRes.status).json({
            ok: false,
            error: formatGoogleAdsError(bRes.data, `Errore modifica budget giornaliero (HTTP ${bRes.status})`),
          });
        }
        applied.push("budget.amount_micros");
      }

      // Optional Max CPC update on all non-removed ad groups of this campaign
      if (Number.isFinite(Number(body.maxCpcThb)) && Number(body.maxCpcThb) > 0) {
        const campaignIdMatch = campaignResourceName.match(/campaigns\/(\d+)/);
        const campaignId = campaignIdMatch ? campaignIdMatch[1] : "";
        if (!campaignId) {
          return res.status(400).json({ ok: false, error: "ID campagna non valido per aggiornare Max CPC." });
        }
        const agListRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          {
            method: "POST",
            body: JSON.stringify({
              query: `SELECT ad_group.resource_name FROM ad_group WHERE campaign.id = ${campaignId} AND ad_group.status != 'REMOVED'`,
            }),
          },
          accessToken,
          config,
          true
        );
        if (!agListRes.ok) {
          return res.status(agListRes.status).json({
            ok: false,
            error: formatGoogleAdsError(agListRes.data, `Errore lettura gruppi annunci (HTTP ${agListRes.status})`),
          });
        }
        const cpcBidMicros = String(Math.round(Math.max(1, Number(body.maxCpcThb)) * 1_000_000));
        const agOps = (Array.isArray(agListRes.data?.results) ? agListRes.data.results : [])
          .map((r: any) => String(r?.adGroup?.resourceName || ""))
          .filter(Boolean)
          .map((resourceName: string) => ({
            updateMask: "cpc_bid_micros",
            update: { resourceName, cpcBidMicros },
          }));
        if (agOps.length === 0) {
          return res.status(404).json({ ok: false, error: "Nessun gruppo annunci trovato su questa campagna." });
        }
        const agMutRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/adGroups:mutate`,
          { method: "POST", body: JSON.stringify({ operations: agOps }) },
          accessToken,
          config,
          true
        );
        if (!agMutRes.ok) {
          return res.status(agMutRes.status).json({
            ok: false,
            error: formatGoogleAdsError(agMutRes.data, `Errore aggiornamento Max CPC (HTTP ${agMutRes.status})`),
          });
        }
        applied.push("ad_group.cpc_bid_micros");
      }

      // Automatic Telegram alert + live preview when a campaign is activated (fail-safe)
      let telegramNotified = false;
      if (body.status === "ENABLED") {
        try {
          const campaignIdMatch = campaignResourceName.match(/campaigns\/(\d+)/);
          const campaignId = campaignIdMatch ? campaignIdMatch[1] : "";
          let campName = String(body.rename || "ranong_unified_search").trim();
          let dailyBudgetThb = Number(body.dailyBudgetThb || 0);
          let maxCpcThb = Number(body.maxCpcThb || 0);
          const adPreviewLines: string[] = [];
          const photoUrls: string[] = [];

          if (campaignId) {
            const [cInfoRes, adInfoRes, imgInfoRes] = await Promise.all([
              fetchGoogleAdsWithVersionFallback(
                `customers/${customerDigits}/googleAds:search`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    query: `SELECT campaign.name, campaign_budget.amount_micros FROM campaign WHERE campaign.id = ${campaignId}`,
                  }),
                },
                accessToken,
                config,
                true
              ),
              fetchGoogleAdsWithVersionFallback(
                `customers/${customerDigits}/googleAds:search`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    query: `SELECT ad_group.name, ad_group.cpc_bid_micros, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions FROM ad_group_ad WHERE campaign.id = ${campaignId} AND ad_group_ad.status != 'REMOVED' AND ad_group_ad.ad.type = 'RESPONSIVE_SEARCH_AD'`,
                  }),
                },
                accessToken,
                config,
                true
              ),
              fetchGoogleAdsWithVersionFallback(
                `customers/${customerDigits}/googleAds:search`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    query: `SELECT asset.name, asset.image_asset.full_size.url FROM campaign_asset WHERE campaign.id = ${campaignId} AND campaign_asset.field_type = 'AD_IMAGE' AND campaign_asset.status != 'REMOVED'`,
                  }),
                },
                accessToken,
                config,
                true
              ),
            ]);

            const cRow = Array.isArray(cInfoRes.data?.results) ? cInfoRes.data.results[0] : null;
            if (cRow?.campaign?.name) campName = String(cRow.campaign.name);
            if (cRow?.campaignBudget?.amountMicros) {
              dailyBudgetThb = Math.round((Number(cRow.campaignBudget.amountMicros) / 1_000_000) * 100) / 100;
            }

            const adRows = Array.isArray(adInfoRes.data?.results) ? adInfoRes.data.results : [];
            for (const row of adRows.slice(0, 3)) {
              const agName = String(row?.adGroup?.name || "Gruppo annunci");
              const cpcMicros = Number(row?.adGroup?.cpcBidMicros || 0);
              if (cpcMicros > 0) {
                const cpcVal = Math.round((cpcMicros / 1_000_000) * 100) / 100;
                if (cpcVal > maxCpcThb) maxCpcThb = cpcVal;
              }
              const hls = Array.isArray(row?.adGroupAd?.ad?.responsiveSearchAd?.headlines)
                ? row.adGroupAd.ad.responsiveSearchAd.headlines
                    .map((h: any) => String(h?.text || "").trim())
                    .filter(Boolean)
                    .slice(0, 3)
                : [];
              const dsc = Array.isArray(row?.adGroupAd?.ad?.responsiveSearchAd?.descriptions)
                ? String(row.adGroupAd.ad.responsiveSearchAd.descriptions[0]?.text || "").trim()
                : "";
              if (hls.length > 0 || dsc) {
                adPreviewLines.push(
                  `📌 <b>${escapeHtml(agName)}</b>\n` +
                    (hls.length > 0 ? `<i>${escapeHtml(hls.join(" | "))}</i>\n` : "") +
                    (dsc ? `${escapeHtml(dsc)}` : "")
                );
              }
            }

            const imgRows = Array.isArray(imgInfoRes.data?.results) ? imgInfoRes.data.results : [];
            for (const row of imgRows) {
              const u = String(row?.asset?.imageAsset?.fullSize?.url || "").trim();
              if (u.startsWith("http")) photoUrls.push(u);
            }
          }

          const previewUrl = "https://www.flowerpowerpizza.com/marketing?tab=remote&inspect=1";
          const lines = [
            `🚀 <b>CAMPAGNA GOOGLE ADS ATTIVATA!</b>`,
            ``,
            `📣 <b>${escapeHtml(campName)}</b>`,
            `🏪 Flower Power Pizza Ranong · Account <code>734-924-9864</code>`,
            `💰 Budget giornaliero: <b>${dailyBudgetThb > 0 ? fmtThb(dailyBudgetThb) : "N/D"}</b>`,
            `🎯 Max CPC: <b>${maxCpcThb > 0 ? fmtThb(maxCpcThb) : "N/D"}</b>`,
            `🖼️ Foto allegate: <b>${photoUrls.length}</b>`,
          ];
          if (adPreviewLines.length > 0) {
            lines.push(``, `<b>Anteprima annunci live:</b>`, adPreviewLines.join("\n\n"));
          }
          lines.push(``, `🔗 <a href="${previewUrl}">Apri Anteprima Live completa</a>`);

          const alertRes = await sendMarketingTelegramAlert(supabase, lines.join("\n"), {
            inline_keyboard: [[{ text: "👁️ Apri Anteprima Live", url: previewUrl }]],
          });
          telegramNotified = alertRes.ok;

          if (photoUrls.length > 0) {
            await sendMarketingTelegramPhotos(
              supabase,
              photoUrls.slice(0, 8),
              `📸 Anteprima foto live (${photoUrls.slice(0, 8).length}) — ${escapeHtml(campName)}`
            );
          }
        } catch {
          // Fail-safe: never block campaign activation response if Telegram preview fails
        }
      }

      return res.status(200).json({ ok: true, applied, telegramNotified });
    }

    // -----------------------------------------------------------------------
    // 14b. POST action=ads-create-clean-campaign (ALWAYS created PAUSED)
    // -----------------------------------------------------------------------
    if (action === "ads-create-clean-campaign" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      if (!customerDigits || customerDigits === mccDigits) {
        return res.status(400).json({ ok: false, error: "Account cliente Google Ads non configurato." });
      }

      const campaignName = String(body.name || "ranong_unified_search").trim();
      const nameErr = validatePizzaBrandCopy(campaignName, "Il nome campagna");
      if (nameErr) return res.status(400).json({ ok: false, error: nameErr });

      const dailyBudgetThb = Math.max(10, Math.round(Number(body.dailyBudgetThb || 66) * 100) / 100);
      const maxCpcThb = Math.max(1, Math.round(Number(body.maxCpcThb || 5) * 100) / 100);

      // Brand guard over all built-in ad copy before touching Google Ads
      const allAdStrings = [
        ...CLEAN_CAMPAIGN_AD_GROUPS.en.headlines,
        ...CLEAN_CAMPAIGN_AD_GROUPS.en.descriptions,
        ...CLEAN_CAMPAIGN_AD_GROUPS.th.headlines,
        ...CLEAN_CAMPAIGN_AD_GROUPS.th.descriptions,
      ];
      for (const s of allAdStrings) {
        const forbiddenErr = validatePizzaBrandCopy(s, "Il testo dell'annuncio");
        if (forbiddenErr) return res.status(400).json({ ok: false, error: forbiddenErr });
      }

      let targetZones: GeoZonePin[];
      if (body.useDefaultSurgicalZones === true) {
        targetZones = DEFAULT_GEO_ZONES;
        await saveConfig(supabase, { ...config, geoZones: DEFAULT_GEO_ZONES });
      } else if (Array.isArray(body.geoZones) && body.geoZones.length > 0) {
        targetZones = sanitizeGeoZones(body.geoZones);
      } else if (Array.isArray(config.geoZones) && config.geoZones.length > 0) {
        targetZones = sanitizeGeoZones(config.geoZones);
      } else {
        targetZones = DEFAULT_GEO_ZONES;
      }
      const enabledZones = targetZones.filter((z) => z.enabled);

      const { accessToken } = await getValidAccessToken(supabase, config);
      const warnings: string[] = [];

      // Step A: Create dedicated daily budget
      const budgetRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignBudgets:mutate`,
        {
          method: "POST",
          body: JSON.stringify({
            operations: [
              {
                create: {
                  name: `${campaignName}_budget_${Date.now()}`,
                  amountMicros: String(Math.round(dailyBudgetThb * 1_000_000)),
                  deliveryMethod: "STANDARD",
                  explicitlyShared: false,
                },
              },
            ],
          }),
        },
        accessToken,
        config,
        true
      );
      if (!budgetRes.ok) {
        return res.status(budgetRes.status).json({
          ok: false,
          error: `[Budget] ${formatGoogleAdsError(budgetRes.data, `Errore creazione budget Google Ads (HTTP ${budgetRes.status})`)}`,
        });
      }
      const budgetResourceName = String(budgetRes.data?.results?.[0]?.resourceName || "");
      if (!budgetResourceName) {
        return res.status(502).json({ ok: false, error: "Budget creato ma resourceName mancante dalla risposta Google Ads." });
      }

      // Step B: Create Search campaign (HARDCODED PAUSED — zero spend until Red enables it)
      const campRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaigns:mutate`,
        {
          method: "POST",
          body: JSON.stringify({
            operations: [
              {
                create: {
                  name: campaignName,
                  advertisingChannelType: "SEARCH",
                  status: "PAUSED",
                  campaignBudget: budgetResourceName,
                  manualCpc: {},
                  containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
                  networkSettings: {
                    targetGoogleSearch: true,
                    targetSearchNetwork: false,
                    targetContentNetwork: false,
                  },
                  geoTargetTypeSetting: {
                    positiveGeoTargetType: "PRESENCE",
                  },
                },
              },
            ],
          }),
        },
        accessToken,
        config,
        true
      );
      if (!campRes.ok) {
        return res.status(campRes.status).json({
          ok: false,
          error: `[Campagna] ${formatGoogleAdsError(campRes.data, `Errore creazione campagna Google Ads (HTTP ${campRes.status})`)}`,
        });
      }
      const campaignResourceName = String(campRes.data?.results?.[0]?.resourceName || "");
      if (!campaignResourceName) {
        return res.status(502).json({ ok: false, error: "Campagna creata ma resourceName mancante dalla risposta Google Ads." });
      }

      // Step C: Campaign criteria (non-blocking batches so campaign stays safely PAUSED)
      let geoZonesSynced = 0;
      if (enabledZones.length > 0) {
        const proxOps = enabledZones.map((z) => ({
          create: {
            campaign: campaignResourceName,
            proximity: {
              geoPoint: {
                latitudeInMicroDegrees: Math.round(z.lat * 1e6),
                longitudeInMicroDegrees: Math.round(z.lng * 1e6),
              },
              radius: z.radiusKm,
              radiusUnits: "KILOMETERS",
            },
          },
        }));
        const proxRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/campaignCriteria:mutate`,
          { method: "POST", body: JSON.stringify({ operations: proxOps }) },
          accessToken,
          config,
          true
        );
        if (proxRes.ok) {
          geoZonesSynced = enabledZones.length;
        } else {
          warnings.push(`Zone GPS non applicate: ${formatGoogleAdsError(proxRes.data, `HTTP ${proxRes.status}`)}`);
        }
      }

      // Read weekly closed days (0=SUN..6=SAT) in read-only fail-safe mode
      let closedDays: number[] = [];
      try {
        const { data: statusBlob } = await supabase.storage
          .from("site-images")
          .download("pizza_service_status.json");
        if (statusBlob) {
          const parsed = JSON.parse(await statusBlob.text());
          const rawClosed = parsed?.openingHours?.closedDays;
          if (Array.isArray(rawClosed)) {
            closedDays = rawClosed.map((n: unknown) => Number(n)).filter((n: number) => n >= 0 && n <= 6);
          }
        }
      } catch {
        closedDays = [];
      }

      const indexToDay = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
      const activeDays = indexToDay.filter((_, idx) => !closedDays.includes(idx));
      // 30m before 11:00 open -> 30m before 21:30 close (10:30 - 21:00, continuous service)
      const schedOps = activeDays.map((dayOfWeek) => ({
        create: {
          campaign: campaignResourceName,
          adSchedule: {
            dayOfWeek,
            startHour: 10,
            startMinute: "THIRTY",
            endHour: 21,
            endMinute: "ZERO",
          },
        },
      }));
      const schedRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignCriteria:mutate`,
        { method: "POST", body: JSON.stringify({ operations: schedOps }) },
        accessToken,
        config,
        true
      );
      if (!schedRes.ok) {
        warnings.push(`Orari 10:30-21:00 non applicati: ${formatGoogleAdsError(schedRes.data, `HTTP ${schedRes.status}`)}`);
      }

      const langOps = ["languageConstants/1000", "languageConstants/1044"].map((languageConstant) => ({
        create: {
          campaign: campaignResourceName,
          language: { languageConstant },
        },
      }));
      const langRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignCriteria:mutate`,
        { method: "POST", body: JSON.stringify({ operations: langOps }) },
        accessToken,
        config,
        true
      );
      if (!langRes.ok) {
        warnings.push(`Lingue EN/TH non applicate: ${formatGoogleAdsError(langRes.data, `HTTP ${langRes.status}`)}`);
      }

      const negOps = STARTER_RANONG_NEGATIVES.map((text) => ({
        create: {
          campaign: campaignResourceName,
          negative: true,
          keyword: { text, matchType: "PHRASE" },
        },
      }));
      const negRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignCriteria:mutate`,
        { method: "POST", body: JSON.stringify({ operations: negOps }) },
        accessToken,
        config,
        true
      );
      if (!negRes.ok) {
        warnings.push(`Negative anti-spreco non applicate: ${formatGoogleAdsError(negRes.data, `HTTP ${negRes.status}`)}`);
      }

      // Step D: Create EN and TH ad groups
      const cpcBidMicros = String(Math.round(maxCpcThb * 1_000_000));
      const agRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/adGroups:mutate`,
        {
          method: "POST",
          body: JSON.stringify({
            operations: [
              {
                create: {
                  name: CLEAN_CAMPAIGN_AD_GROUPS.en.name,
                  campaign: campaignResourceName,
                  type: "SEARCH_STANDARD",
                  status: "ENABLED",
                  cpcBidMicros,
                },
              },
              {
                create: {
                  name: CLEAN_CAMPAIGN_AD_GROUPS.th.name,
                  campaign: campaignResourceName,
                  type: "SEARCH_STANDARD",
                  status: "ENABLED",
                  cpcBidMicros,
                },
              },
            ],
          }),
        },
        accessToken,
        config,
        true
      );

      let adGroupsCreated = 0;
      let keywordsCreated = 0;
      let adsCreated = 0;
      let createdAdGroupRns: string[] = [];

      if (!agRes.ok) {
        warnings.push(`Gruppi annunci EN/TH non creati: ${formatGoogleAdsError(agRes.data, `HTTP ${agRes.status}`)}`);
      } else {
        const enGroupRn = String(agRes.data?.results?.[0]?.resourceName || "");
        const thGroupRn = String(agRes.data?.results?.[1]?.resourceName || "");
        const groupDefs = [
          { rn: enGroupRn, def: CLEAN_CAMPAIGN_AD_GROUPS.en },
          { rn: thGroupRn, def: CLEAN_CAMPAIGN_AD_GROUPS.th },
        ].filter((g) => Boolean(g.rn));
        createdAdGroupRns = groupDefs.map((g) => g.rn);
        adGroupsCreated = groupDefs.length;

        // Step E: Add EXACT & PHRASE keywords (ZERO broad match) for EN and TH groups
        const kwOps = groupDefs.flatMap((g) =>
          g.def.keywords.map((kw) => ({
            create: {
              adGroup: g.rn,
              status: "ENABLED",
              keyword: { text: kw.text, matchType: kw.matchType },
            },
          }))
        );
        if (kwOps.length > 0) {
          const kwRes = await fetchGoogleAdsWithVersionFallback(
            `customers/${customerDigits}/adGroupCriteria:mutate`,
            { method: "POST", body: JSON.stringify({ operations: kwOps, partialFailure: true }) },
            accessToken,
            config,
            true
          );
          if (kwRes.ok) {
            const createdList = Array.isArray(kwRes.data?.results)
              ? kwRes.data.results.filter((r: any) => Boolean(r?.resourceName))
              : [];
            keywordsCreated = createdList.length;
            if (kwRes.data?.partialFailureError) {
              const skipped = Math.max(0, kwOps.length - keywordsCreated);
              warnings.push(
                `Parole chiave aggiunte: ${keywordsCreated}/${kwOps.length} (${skipped} saltate da Google per policy: ${String(kwRes.data.partialFailureError?.message || "POLICY_ERROR").slice(0, 140)}).`
              );
            }
          } else {
            warnings.push(`Parole chiave EN/TH non aggiunte: ${formatGoogleAdsError(kwRes.data, `HTTP ${kwRes.status}`)}`);
          }
        }

        // Step F: Create Responsive Search Ads (EN + TH) pointing to GOOGLE10 URL
        const adOps = groupDefs.map((g) => ({
          create: {
            adGroup: g.rn,
            status: "ENABLED",
            ad: {
              finalUrls: [OFFICIAL_GOOGLE_ADS_URL],
              responsiveSearchAd: {
                path1: g.def.path1,
                path2: g.def.path2,
                headlines: g.def.headlines.map((text) => ({ text })),
                descriptions: g.def.descriptions.map((text) => ({ text })),
              },
            },
          },
        }));
        if (adOps.length > 0) {
          const adsRes = await fetchGoogleAdsWithVersionFallback(
            `customers/${customerDigits}/adGroupAds:mutate`,
            { method: "POST", body: JSON.stringify({ operations: adOps }) },
            accessToken,
            config,
            true
          );
          if (adsRes.ok) {
            adsCreated = adOps.length;
          } else {
            warnings.push(`Annunci RSA EN/TH non creati: ${formatGoogleAdsError(adsRes.data, `HTTP ${adsRes.status}`)}`);
          }
        }
      }

      // Step G: Optional square JPEG AD_IMAGE assets (non-blocking)
      let imagesAttached = 0;
      const rawImages = Array.isArray(body.selectedImages) ? body.selectedImages : [];
      const validImages = rawImages
        .slice(0, 8)
        .filter(
          (img: any) =>
            img &&
            typeof img.base64Jpeg === "string" &&
            img.base64Jpeg.length > 100 &&
            img.base64Jpeg.length < 3_000_000
        );

      if (validImages.length > 0) {
        const assetOps = validImages.map((img: any, idx: number) => ({
          create: {
            name: String(img.name || `FP_Pizza_Ad_${idx + 1}_${Date.now()}`).slice(0, 120),
            type: "IMAGE",
            imageAsset: { data: img.base64Jpeg },
          },
        }));
        const assetRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/assets:mutate`,
          { method: "POST", body: JSON.stringify({ operations: assetOps }) },
          accessToken,
          config,
          true
        );
        if (!assetRes.ok) {
          warnings.push(
            `Foto annuncio non caricate: ${formatGoogleAdsError(assetRes.data, `HTTP ${assetRes.status}`)}`
          );
        } else {
          const assetRns = (Array.isArray(assetRes.data?.results) ? assetRes.data.results : [])
            .map((r: any) => String(r?.resourceName || ""))
            .filter(Boolean);
          if (assetRns.length > 0) {
            const linkOps = assetRns.map((asset: string) => ({
              create: {
                campaign: campaignResourceName,
                asset,
                fieldType: "AD_IMAGE",
              },
            }));
            const linkRes = await fetchGoogleAdsWithVersionFallback(
              `customers/${customerDigits}/campaignAssets:mutate`,
              { method: "POST", body: JSON.stringify({ operations: linkOps }) },
              accessToken,
              config,
              true
            );
            if (linkRes.ok) {
              imagesAttached = assetRns.length;
            } else {
              const formattedErr = formatGoogleAdsError(linkRes.data, `HTTP ${linkRes.status}`);
              let linkedViaAdGroup = false;
              if (formattedErr.includes("UNSUPPORTED_FIELD_TYPE") && createdAdGroupRns.length > 0) {
                const agLinkOps = createdAdGroupRns.flatMap((adGroup) =>
                  assetRns.map((asset: string) => ({
                    create: { adGroup, asset, fieldType: "AD_IMAGE" },
                  }))
                );
                const agLinkRes = await fetchGoogleAdsWithVersionFallback(
                  `customers/${customerDigits}/adGroupAssets:mutate`,
                  { method: "POST", body: JSON.stringify({ operations: agLinkOps }) },
                  accessToken,
                  config,
                  true
                );
                if (agLinkRes.ok) {
                  imagesAttached = assetRns.length;
                  linkedViaAdGroup = true;
                } else {
                  const agErr = formatGoogleAdsError(agLinkRes.data, `HTTP ${agLinkRes.status}`);
                  warnings.push(
                    `Foto salvate nella Libreria Asset (${assetRns.length}), ma rifiutate sia a livello Campagna sia a livello Gruppo annunci: ${agErr}`
                  );
                }
              }
              if (!linkedViaAdGroup && createdAdGroupRns.length === 0) {
                warnings.push(`Foto caricate ma non collegate: ${formattedErr}`);
              } else if (!linkedViaAdGroup && !formattedErr.includes("UNSUPPORTED_FIELD_TYPE")) {
                warnings.push(`Foto caricate ma non collegate alla campagna: ${formattedErr}`);
              }
            }
          }
        }
      }

      return res.status(200).json({
        ok: true,
        campaignResourceName,
        campaignName,
        status: "PAUSED",
        dailyBudgetThb,
        maxCpcThb,
        adGroupsCreated,
        keywordsCreated,
        adsCreated,
        geoZonesSynced,
        imagesAttached,
        warnings,
      });
    }

    // -----------------------------------------------------------------------
    // 14c. POST action=ads-attach-images (Test campaignAssets -> adGroupAssets:mutate)
    // -----------------------------------------------------------------------
    if (action === "ads-attach-images" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const campaignResourceName = String(body.campaignResourceName || "").trim();
      const rawImages = Array.isArray(body.selectedImages) ? body.selectedImages : [];
      const validImages = rawImages
        .slice(0, 8)
        .filter(
          (img: any) =>
            img &&
            typeof img.base64Jpeg === "string" &&
            img.base64Jpeg.length > 100 &&
            img.base64Jpeg.length < 3_000_000
        );

      if (!customerDigits || !campaignResourceName) {
        return res.status(400).json({ ok: false, error: "Campagna Google Ads mancante." });
      }
      if (validImages.length === 0) {
        return res.status(400).json({ ok: false, error: "Nessuna foto valida da inviare." });
      }

      const campaignIdMatch = campaignResourceName.match(/campaigns\/(\d+)/);
      const campaignId = campaignIdMatch ? campaignIdMatch[1] : "";
      if (!campaignId) {
        return res.status(400).json({ ok: false, error: "ID campagna non valido." });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);

      // 1. Read active ad groups of this campaign
      const agListRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/googleAds:search`,
        {
          method: "POST",
          body: JSON.stringify({
            query: `SELECT ad_group.resource_name FROM ad_group WHERE campaign.id = ${campaignId} AND ad_group.status != 'REMOVED'`,
          }),
        },
        accessToken,
        config,
        true
      );
      const adGroupRns = (Array.isArray(agListRes.data?.results) ? agListRes.data.results : [])
        .map((r: any) => String(r?.adGroup?.resourceName || ""))
        .filter(Boolean);

      // 2. Upload images to Asset Library (reuses existing names with timestamp suffix to avoid collision)
      const assetOps = validImages.map((img: any, idx: number) => ({
        create: {
          name: String(img.name || `FP_Pizza_Ad_${idx + 1}`).slice(0, 100) + `_${Date.now()}`,
          type: "IMAGE",
          imageAsset: { data: img.base64Jpeg },
        },
      }));
      const assetRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/assets:mutate`,
        { method: "POST", body: JSON.stringify({ operations: assetOps }) },
        accessToken,
        config,
        true
      );
      if (!assetRes.ok) {
        return res.status(assetRes.status).json({
          ok: false,
          error: `[Upload Asset] ${formatGoogleAdsError(assetRes.data, `HTTP ${assetRes.status}`)}`,
        });
      }
      const assetRns = (Array.isArray(assetRes.data?.results) ? assetRes.data.results : [])
        .map((r: any) => String(r?.resourceName || ""))
        .filter(Boolean);

      // 3. Try campaignAssets:mutate first
      const campLinkOps = assetRns.map((asset: string) => ({
        create: { campaign: campaignResourceName, asset, fieldType: "AD_IMAGE" },
      }));
      const campLinkRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignAssets:mutate`,
        { method: "POST", body: JSON.stringify({ operations: campLinkOps }) },
        accessToken,
        config,
        true
      );
      if (campLinkRes.ok) {
        return res.status(200).json({
          ok: true,
          methodUsed: "campaignAssets:mutate",
          imagesAttached: assetRns.length,
        });
      }
      const campErr = formatGoogleAdsError(campLinkRes.data, `HTTP ${campLinkRes.status}`);

      // 4. Fallback to adGroupAssets:mutate on every active ad group
      if (adGroupRns.length === 0) {
        return res.status(400).json({
          ok: false,
          error: `campaignAssets: ${campErr} | Nessun gruppo annunci trovato per testare adGroupAssets.`,
        });
      }
      const agLinkOps = adGroupRns.flatMap((adGroup: string) =>
        assetRns.map((asset: string) => ({
          create: { adGroup, asset, fieldType: "AD_IMAGE" },
        }))
      );
      const agLinkRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/adGroupAssets:mutate`,
        { method: "POST", body: JSON.stringify({ operations: agLinkOps }) },
        accessToken,
        config,
        true
      );
      if (agLinkRes.ok) {
        return res.status(200).json({
          ok: true,
          methodUsed: "adGroupAssets:mutate",
          imagesAttached: assetRns.length,
          adGroupsCount: adGroupRns.length,
        });
      }
      const agErr = formatGoogleAdsError(agLinkRes.data, `HTTP ${agLinkRes.status}`);
      return res.status(agLinkRes.status).json({
        ok: false,
        error: `campaignAssets: ${campErr} | adGroupAssets: ${agErr}`,
      });
    }

    // -----------------------------------------------------------------------
    // 15. POST action=ads-sync-geo-zones (Save locally + optional Google Ads sync)
    // -----------------------------------------------------------------------
    if (action === "ads-sync-geo-zones" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const geoZones = sanitizeGeoZones(body.geoZones);
      await saveConfig(supabase, { ...config, geoZones });

      if (body.applyToGoogleAds !== true) {
        return res.status(200).json({ ok: true, geoZones, appliedToGoogleAds: false });
      }

      const customerDigits = digitsOnly(config.customerId);
      const mccDigits = digitsOnly(config.mccId || DEFAULT_MCC_ID);
      const campaignResourceName = String(body.campaignResourceName || "").trim();
      if (!customerDigits || customerDigits === mccDigits || !campaignResourceName) {
        return res.status(400).json({
          ok: false,
          error: "Zone salvate in locale, ma manca la campagna Google Ads di destinazione per la sincronizzazione.",
        });
      }

      const campaignIdMatch = campaignResourceName.match(/campaigns\/(\d+)/);
      const campaignId = campaignIdMatch ? campaignIdMatch[1] : "";
      const { accessToken } = await getValidAccessToken(supabase, config);

      // 1. Find existing PROXIMITY criteria on this campaign
      const existingOps: any[] = [];
      if (campaignId) {
        const listRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/googleAds:search`,
          {
            method: "POST",
            body: JSON.stringify({
              query: `SELECT campaign_criterion.resource_name FROM campaign_criterion WHERE campaign.id = ${campaignId} AND campaign_criterion.type = 'PROXIMITY'`,
            }),
          },
          accessToken,
          config,
          true
        );
        if (listRes.ok && Array.isArray(listRes.data?.results)) {
          for (const row of listRes.data.results) {
            const rn = row?.campaignCriterion?.resourceName;
            if (rn) existingOps.push({ remove: String(rn) });
          }
        }
      }

      const enabledZones = geoZones.filter((z) => z.enabled);
      const createOps = enabledZones.map((z) => ({
        create: {
          campaign: campaignResourceName,
          proximity: {
            geoPoint: {
              latitudeInMicroDegrees: Math.round(z.lat * 1e6),
              longitudeInMicroDegrees: Math.round(z.lng * 1e6),
            },
            radius: z.radiusKm,
            radiusUnits: "KILOMETERS",
          },
        },
      }));

      const operations = [...existingOps, ...createOps];
      if (operations.length > 0) {
        const critRes = await fetchGoogleAdsWithVersionFallback(
          `customers/${customerDigits}/campaignCriteria:mutate`,
          { method: "POST", body: JSON.stringify({ operations }) },
          accessToken,
          config,
          true
        );
        if (!critRes.ok) {
          return res.status(critRes.status).json({
            ok: false,
            error: critRes.data?.error?.message || `Errore sync cerchi GPS su Google Ads (HTTP ${critRes.status})`,
          });
        }
      }

      // Enforce PRESENCE only
      await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaigns:mutate`,
        {
          method: "POST",
          body: JSON.stringify({
            operations: [
              {
                updateMask: "geo_target_type_setting.positive_geo_target_type",
                update: {
                  resourceName: campaignResourceName,
                  geoTargetTypeSetting: { positiveGeoTargetType: "PRESENCE" },
                },
              },
            ],
          }),
        },
        accessToken,
        config,
        true
      );

      return res.status(200).json({
        ok: true,
        geoZones,
        appliedToGoogleAds: true,
        syncedPins: enabledZones.length,
        removedPins: existingOps.length,
      });
    }

    // -----------------------------------------------------------------------
    // 16. POST action=ads-add-negative-keywords
    // -----------------------------------------------------------------------
    if (action === "ads-add-negative-keywords" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const campaignResourceName = String(body.campaignResourceName || "").trim();
      const rawKeywords = Array.isArray(body.keywords) ? body.keywords : [];
      const keywords = Array.from(
        new Set(rawKeywords.map((k: unknown) => String(k || "").trim().toLowerCase()).filter(Boolean))
      ).slice(0, 50);

      if (!customerDigits || !campaignResourceName || keywords.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "Seleziona una campagna e inserisci almeno una parola chiave negativa.",
        });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);
      const operations = keywords.map((text) => ({
        create: {
          campaign: campaignResourceName,
          negative: true,
          keyword: { text, matchType: "PHRASE" },
        },
      }));

      const resMut = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/campaignCriteria:mutate`,
        { method: "POST", body: JSON.stringify({ operations }) },
        accessToken,
        config,
        true
      );
      if (!resMut.ok) {
        return res.status(resMut.status).json({
          ok: false,
          error: resMut.data?.error?.message || `Errore aggiunta parole negative (HTTP ${resMut.status})`,
        });
      }
      return res.status(200).json({ ok: true, addedCount: keywords.length, keywords });
    }

    // -----------------------------------------------------------------------
    // 16b. POST action=ads-add-positive-keywords (EXACT/PHRASE only, zero BROAD)
    // -----------------------------------------------------------------------
    if (action === "ads-add-positive-keywords" && req.method === "POST") {
      const config = await loadConfig(supabase, req);
      const customerDigits = digitsOnly(config.customerId);
      const campaignResourceName = String(body.campaignResourceName || "").trim();
      const rawKeywords = Array.isArray(body.keywords) ? body.keywords : [];
      const cleaned = rawKeywords
        .map((k: any) => ({
          text: String(typeof k === "string" ? k : k?.text || "").trim(),
          matchType: k?.matchType === "EXACT" ? "EXACT" : "PHRASE",
        }))
        .filter((k: { text: string }) => Boolean(k.text))
        .slice(0, 30);

      if (!customerDigits || !campaignResourceName || cleaned.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "Seleziona una campagna e inserisci almeno una parola chiave valida.",
        });
      }

      for (const kw of cleaned) {
        const forbiddenErr = validatePizzaBrandCopy(kw.text, "La parola chiave");
        if (forbiddenErr) return res.status(400).json({ ok: false, error: forbiddenErr });
      }

      const campaignIdMatch = campaignResourceName.match(/campaigns\/(\d+)/);
      const campaignId = campaignIdMatch ? campaignIdMatch[1] : "";
      if (!campaignId) {
        return res.status(400).json({ ok: false, error: "ID campagna non valido." });
      }

      const { accessToken } = await getValidAccessToken(supabase, config);
      const agRes = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/googleAds:search`,
        {
          method: "POST",
          body: JSON.stringify({
            query: `SELECT ad_group.resource_name, ad_group.name FROM ad_group WHERE campaign.id = ${campaignId} AND ad_group.status != 'REMOVED'`,
          }),
        },
        accessToken,
        config,
        true
      );
      const groups = (Array.isArray(agRes.data?.results) ? agRes.data.results : []).map((r: any) => ({
        rn: String(r?.adGroup?.resourceName || ""),
        name: String(r?.adGroup?.name || ""),
      })).filter((g: { rn: string }) => Boolean(g.rn));

      if (groups.length === 0) {
        return res.status(404).json({ ok: false, error: "Nessun gruppo annunci trovato sulla campagna." });
      }

      const thGroup = groups.find((g: { name: string }) => /[\u0E00-\u0E7F]|\(TH\)/i.test(g.name)) || groups[0];
      const enGroup = groups.find((g: { name: string }) => /\(EN\)/i.test(g.name)) || groups[0];

      const operations = cleaned.map((kw: { text: string; matchType: string }) => {
        const isThai = /[\u0E00-\u0E7F]/.test(kw.text);
        return {
          create: {
            adGroup: isThai ? thGroup.rn : enGroup.rn,
            status: "ENABLED",
            keyword: { text: kw.text, matchType: kw.matchType },
          },
        };
      });

      const resMut = await fetchGoogleAdsWithVersionFallback(
        `customers/${customerDigits}/adGroupCriteria:mutate`,
        { method: "POST", body: JSON.stringify({ operations, partialFailure: true }) },
        accessToken,
        config,
        true
      );
      if (!resMut.ok) {
        return res.status(resMut.status).json({
          ok: false,
          error: formatGoogleAdsError(resMut.data, `Errore aggiunta parole chiave (HTTP ${resMut.status})`),
        });
      }
      const createdResults = Array.isArray(resMut.data?.results)
        ? resMut.data.results.filter((r: any) => Boolean(r?.resourceName))
        : [];
      const addedCount = createdResults.length;
      const skippedCount = Math.max(0, cleaned.length - addedCount);
      const partialWarning = resMut.data?.partialFailureError
        ? `${skippedCount} parole saltate da Google per policy (${String(resMut.data.partialFailureError?.message || "POLICY_ERROR").slice(0, 140)}).`
        : undefined;
      return res.status(200).json({ ok: true, addedCount, skippedCount, partialWarning, keywords: cleaned });
    }

    // -----------------------------------------------------------------------
    // 17. POST action=ai-analyst-advice (Explicit DeepSeek AI click only)
    // -----------------------------------------------------------------------
    if (action === "ai-analyst-advice" && req.method === "POST") {
      const apiKey = process.env.DEEPSEEK_API_KEY || process.env.VITE_DEEPSEEK_API_KEY || "";
      if (!apiKey) {
        return res.status(500).json({ ok: false, error: "DEEPSEEK_API_KEY non configurata su Vercel." });
      }

      const contextPayload = body.context || {};
      const systemPrompt =
        "Sei il direttore marketing personale di Flower Power Pizza a Bang Rin, Ranong (vicino alle Rak Sawarin Hot Spring). " +
        "Budget fisso 2.000 THB/mese (~66 THB/giorno). Orari 11:00–21:30 tutti i giorni. Codice esclusivo GOOGLE10 (-10%, non cumulabile col 10% primo ordine). " +
        "REGOLE TASSATIVE: scrivi in italiano semplice e concreto (zero gergo da tecnico). " +
        "NON menzionare mai 'napoletana', 'Naples', 'forno a legna', 'wood-fired', 'lievito madre', 'sourdough', 'halal' o 'aria condizionata'. " +
        "Rispondi SOLO con JSON valido nel formato: " +
        '{"verdict":"...","topActions":[{"title":"...","why":"...","impact":"..."}],"warnings":["..."]} (massimo 3 azioni concrete e pratiche).';

      const dsRes = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          temperature: 0.3,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content: `Analizza questi dati reali della dashboard /marketing e dammi il verdetto + 3 passi concreti:\n${JSON.stringify(
                contextPayload
              ).slice(0, 6000)}`,
            },
          ],
        }),
      });

      const dsData = await dsRes.json().catch(() => ({}));
      if (!dsRes.ok) {
        return res.status(502).json({
          ok: false,
          error: dsData?.error?.message || `Errore DeepSeek AI (HTTP ${dsRes.status})`,
        });
      }

      const rawText = String(dsData?.choices?.[0]?.message?.content || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      let report: any = null;
      if (jsonMatch) {
        try {
          report = JSON.parse(jsonMatch[0]);
        } catch {
          report = null;
        }
      }
      if (!report || !report.verdict) {
        report = {
          verdict: rawText || "Analisi completata.",
          topActions: [],
          warnings: [],
        };
      }
      return res.status(200).json({
        ok: true,
        generatedAt: new Date().toISOString(),
        report,
      });
    }

    // -----------------------------------------------------------------------
    // 18. POST action=telegram-test (Send test alert to Google Ads topic 457)
    // -----------------------------------------------------------------------
    if (action === "telegram-test" && req.method === "POST") {
      const nowTh = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().replace("T", " ").slice(0, 16);
      const html = [
        `✅ <b>Test Marketing Telegram Sentinel riuscito!</b>`,
        `📢 Topic collegato: <b>Google Ads</b> (<code>#${FPP_GOOGLE_ADS_TOPIC_ID}</code>) · Supergruppo <code>${FPP_DASHBOARD_CHAT_ID}</code>`,
        `⏰ Invio automatico giornaliero: <b>10:00 mattina (ora TH)</b>`,
        `🏪 Account monitorato: <code>734-924-9864</code> (Flower Power Pizza Ranong)`,
        `🕒 Data test (TH): <code>${nowTh}</code>`,
        ``,
        `🔗 <a href="${MARKETING_DASHBOARD_URL}">Apri Dashboard Marketing</a>`,
      ].join("\n");

      const tgRes = await sendMarketingTelegramAlert(supabase, html);
      if (!tgRes.ok) {
        return res.status(502).json({
          ok: false,
          error: tgRes.error || "Invio messaggio di test su Telegram fallito.",
        });
      }
      return res.status(200).json({
        ok: true,
        chatId: FPP_DASHBOARD_CHAT_ID,
        threadId: FPP_GOOGLE_ADS_TOPIC_ID,
        messageId: tgRes.messageId,
      });
    }

    // -----------------------------------------------------------------------
    // 19. TIKTOK MARKETING API v1.3 (Isolated Ads Management & Reporting)
    // -----------------------------------------------------------------------
    if (action === "tiktok-status" && req.method === "GET") {
      const ttCfg = await loadTikTokConfig(supabase, req);
      const ttTok = await loadTikTokToken(supabase);
      return res.status(200).json({
        ok: true,
        tiktok: buildTikTokConnectionState(ttCfg, ttTok),
      });
    }

    if (action === "tiktok-save-config" && req.method === "POST") {
      const current = await loadTikTokConfig(supabase, req);
      const next: MarketingTikTokConfig = {
        ...current,
        appId: body.appId !== undefined ? String(body.appId).trim() : current.appId,
        appSecret:
          body.appSecret !== undefined && String(body.appSecret).trim()
            ? String(body.appSecret).trim()
            : current.appSecret,
        advertiserId:
          body.advertiserId !== undefined ? String(body.advertiserId).trim() : current.advertiserId,
        redirectUri:
          body.redirectUri !== undefined && String(body.redirectUri).trim()
            ? String(body.redirectUri).trim()
            : current.redirectUri,
      };
      await saveTikTokConfig(supabase, next);

      let ttTok = await loadTikTokToken(supabase);
      const directToken = body.accessToken !== undefined ? String(body.accessToken).trim() : "";
      if (directToken) {
        const advList = next.advertiserId
          ? Array.from(new Set([next.advertiserId, ...(ttTok?.advertiser_ids || [])]))
          : ttTok?.advertiser_ids || [];
        ttTok = { access_token: directToken, advertiser_ids: advList };
        await saveTikTokToken(supabase, ttTok);
      }

      return res.status(200).json({
        ok: true,
        tiktok: buildTikTokConnectionState(next, ttTok),
      });
    }

    if (action === "tiktok-oauth-url" && req.method === "POST") {
      const ttCfg = await loadTikTokConfig(supabase, req);
      if (!ttCfg.appId || !ttCfg.appSecret) {
        return res.status(400).json({
          ok: false,
          error: "Inserisci prima App ID e App Secret dell'app TikTok Marketing API.",
        });
      }
      const redirectUri = String(body.redirectUri || ttCfg.redirectUri || getDefaultTikTokRedirectUri(req)).trim();
      const state = crypto.randomBytes(20).toString("hex");
      ttCfg.redirectUri = redirectUri;
      ttCfg.oauthState = state;
      ttCfg.oauthStateExpiresAt = Date.now() + 15 * 60 * 1000;
      await saveTikTokConfig(supabase, ttCfg);

      const authUrl =
        `https://business-api.tiktok.com/portal/auth` +
        `?app_id=${encodeURIComponent(ttCfg.appId)}` +
        `&state=${encodeURIComponent(state)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}`;

      return res.status(200).json({ ok: true, authUrl, redirectUri });
    }

    if (action === "tiktok-disconnect" && req.method === "POST") {
      await supabase.from("telegram_config").delete().eq("id", TIKTOK_TOKEN_ROW_ID);
      const ttCfg = await loadTikTokConfig(supabase, req);
      return res.status(200).json({
        ok: true,
        tiktok: buildTikTokConnectionState(ttCfg, null),
      });
    }

    if (action === "tiktok-campaigns" && req.method === "POST") {
      const ttCfg = await loadTikTokConfig(supabase, req);
      const ttTok = await loadTikTokToken(supabase);
      const advertiserId = String(body.advertiserId || ttCfg.advertiserId || ttTok?.advertiser_ids?.[0] || "").trim();
      if (!ttTok?.access_token) {
        return res.status(400).json({ ok: false, error: "TikTok Ads non collegato: manca l'access token." });
      }
      if (!advertiserId) {
        return res.status(400).json({ ok: false, error: "Configura prima l'Advertiser ID TikTok." });
      }

      const qs = new URLSearchParams({
        advertiser_id: advertiserId,
        page_size: "100",
      });
      const resp = await fetch(`${TIKTOK_API_BASE}/campaign/get/?${qs.toString()}`, {
        method: "GET",
        headers: { "Access-Token": ttTok.access_token },
      });
      const json: any = await resp.json().catch(() => ({}));
      if (json?.code !== 0) {
        return res.status(502).json({
          ok: false,
          error: json?.message || `Errore TikTok campaign/get (code ${json?.code ?? resp.status})`,
        });
      }

      const list: any[] = Array.isArray(json?.data?.list) ? json.data.list : [];
      const campaigns = list.map((c) => ({
        campaign_id: String(c.campaign_id || ""),
        campaign_name: String(c.campaign_name || ""),
        objective_type: String(c.objective_type || ""),
        operation_status: String(c.operation_status || "UNKNOWN").toUpperCase(),
        secondary_status: String(c.secondary_status || ""),
        budget: Number(c.budget || 0),
        budget_mode: String(c.budget_mode || ""),
        modify_time: String(c.modify_time || ""),
      }));

      return res.status(200).json({ ok: true, advertiserId, campaigns });
    }

    if (action === "tiktok-campaign-status" && req.method === "POST") {
      const ttCfg = await loadTikTokConfig(supabase, req);
      const ttTok = await loadTikTokToken(supabase);
      const advertiserId = String(body.advertiserId || ttCfg.advertiserId || ttTok?.advertiser_ids?.[0] || "").trim();
      const campaignId = String(body.campaignId || "").trim();
      const optStatus = String(body.optStatus || "").toUpperCase();
      if (!ttTok?.access_token || !advertiserId) {
        return res.status(400).json({ ok: false, error: "Collega prima TikTok Ads e imposta l'Advertiser ID." });
      }
      if (!campaignId || (optStatus !== "ENABLE" && optStatus !== "DISABLE")) {
        return res.status(400).json({
          ok: false,
          error: "Parametri non validi: sono ammessi solo campaignId e optStatus ENABLE o DISABLE.",
        });
      }

      const resp = await fetch(`${TIKTOK_API_BASE}/campaign/status/update/`, {
        method: "POST",
        headers: {
          "Access-Token": ttTok.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          advertiser_id: advertiserId,
          campaign_ids: [campaignId],
          opt_status: optStatus,
        }),
      });
      const json: any = await resp.json().catch(() => ({}));
      if (json?.code !== 0) {
        return res.status(502).json({
          ok: false,
          error: json?.message || `Errore aggiornamento stato campagna TikTok (code ${json?.code ?? resp.status})`,
        });
      }

      return res.status(200).json({
        ok: true,
        campaignId,
        optStatus,
      });
    }

    if (action === "tiktok-sync-metrics" && req.method === "POST") {
      const ttCfg = await loadTikTokConfig(supabase, req);
      const ttTok = await loadTikTokToken(supabase);
      const advertiserId = String(body.advertiserId || ttCfg.advertiserId || ttTok?.advertiser_ids?.[0] || "").trim();
      if (!ttTok?.access_token || !advertiserId) {
        return res.status(400).json({ ok: false, error: "Collega prima TikTok Ads e imposta l'Advertiser ID." });
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const defaultFrom = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(body.from || "")) ? String(body.from) : defaultFrom;
      const to = /^\d{4}-\d{2}-\d{2}$/.test(String(body.to || "")) ? String(body.to) : todayStr;

      const qs = new URLSearchParams({
        advertiser_id: advertiserId,
        report_type: "BASIC",
        data_level: "AUCTION_CAMPAIGN",
        dimensions: JSON.stringify(["stat_time_day", "campaign_id"]),
        metrics: JSON.stringify(["spend", "impressions", "clicks", "conversion", "campaign_name"]),
        start_date: from,
        end_date: to,
        page_size: "1000",
      });
      const resp = await fetch(`${TIKTOK_API_BASE}/report/integrated/get/?${qs.toString()}`, {
        method: "GET",
        headers: { "Access-Token": ttTok.access_token },
      });
      const json: any = await resp.json().catch(() => ({}));
      if (json?.code !== 0) {
        return res.status(502).json({
          ok: false,
          error: json?.message || `Errore report TikTok Ads (code ${json?.code ?? resp.status})`,
        });
      }

      const rows: any[] = Array.isArray(json?.data?.list) ? json.data.list : [];
      const metricRows: any[] = [];
      const campaignMap = new Map<string, any>();
      const nowIso = new Date().toISOString();

      for (const r of rows) {
        const dims = r?.dimensions || {};
        const mets = r?.metrics || {};
        const extId = String(dims.campaign_id || "").trim();
        const rawDate = String(dims.stat_time_day || "").trim();
        const metricDate = rawDate.slice(0, 10);
        if (!extId || !/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) continue;

        const campName = String(mets.campaign_name || `TikTok Campaign ${extId}`);
        metricRows.push({
          metric_date: metricDate,
          brand: "pizza",
          source: "tiktok_ads",
          external_campaign_id: extId,
          campaign_name: campName,
          impressions: Number(mets.impressions || 0),
          clicks: Number(mets.clicks || 0),
          cost_thb: Math.round(Number(mets.spend || 0) * 100) / 100,
          conversions: Number(mets.conversion || 0),
          direction_requests: 0,
          call_clicks: 0,
          website_clicks: Number(mets.clicks || 0),
          raw_payload: { advertiser_id: advertiserId, apiVersion: "v1.3" },
          synced_at: nowIso,
        });

        campaignMap.set(extId, {
          id: `tiktok_${extId}`,
          brand: "pizza",
          platform: "tiktok",
          channel: "general",
          name: campName,
          status: "active",
          external_account_id: advertiserId,
          external_campaign_id: extId,
          updated_at: nowIso,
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
        advertiserId,
        from,
        to,
        rowsSynced: metricRows.length,
        campaignsFound: campaignMap.size,
      });
    }

    if (action === "tiktok-import-csv" && req.method === "POST") {
      const inputRows: any[] = Array.isArray(body.rows) ? body.rows : [];
      if (inputRows.length === 0) {
        return res.status(400).json({ ok: false, error: "Nessuna riga CSV valida da importare." });
      }
      if (inputRows.length > 5000) {
        return res.status(400).json({ ok: false, error: "Troppi dati in una sola volta (massimo 5.000 righe)." });
      }

      const nowIso = new Date().toISOString();
      const metricMap = new Map<string, any>();
      const campaignMap = new Map<string, any>();

      for (const r of inputRows) {
        const metricDate = String(r?.metric_date || "").trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) continue;

        const campName = String(r?.campaign_name || "").trim() || "TikTok Campaign";
        const rawId = String(r?.campaign_id || "").trim();
        const extId = rawId
          ? rawId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
          : `csv_${campName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48) || "campaign"}`;

        const impressions = Math.max(0, Math.round(Number(r?.impressions || 0) || 0));
        const clicks = Math.max(0, Math.round(Number(r?.clicks || 0) || 0));
        const costThb = Math.max(0, Math.round((Number(r?.cost_thb || 0) || 0) * 100) / 100);
        const conversions = Math.max(0, Number(r?.conversions || 0) || 0);

        const dedupKey = `${metricDate}|tiktok_ads|${extId}`;
        metricMap.set(dedupKey, {
          metric_date: metricDate,
          brand: "pizza",
          source: "tiktok_ads",
          external_campaign_id: extId,
          campaign_name: campName,
          impressions,
          clicks,
          cost_thb: costThb,
          conversions,
          direction_requests: 0,
          call_clicks: 0,
          website_clicks: clicks,
          raw_payload: { imported_via: "csv" },
          synced_at: nowIso,
        });

        campaignMap.set(extId, {
          id: `tiktok_${extId}`,
          brand: "pizza",
          platform: "tiktok",
          channel: "general",
          name: campName,
          status: "active",
          external_campaign_id: extId,
          updated_at: nowIso,
        });
      }

      const metricRows = Array.from(metricMap.values());
      if (metricRows.length === 0) {
        return res.status(400).json({ ok: false, error: "Nessuna riga valida trovata (verifica colonna Data)." });
      }

      const { error: mErr } = await supabase
        .from("marketing_metrics_daily")
        .upsert(metricRows, { onConflict: "metric_date,source,external_campaign_id" });
      if (mErr) throw mErr;

      if (campaignMap.size > 0) {
        const { error: cErr } = await supabase
          .from("marketing_campaigns")
          .upsert(Array.from(campaignMap.values()), { onConflict: "id" });
        if (cErr) throw cErr;
      }

      return res.status(200).json({
        ok: true,
        rowsImported: metricRows.length,
        campaignsFound: campaignMap.size,
      });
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
