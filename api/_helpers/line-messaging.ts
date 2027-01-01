import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const LINE_API_BASE = "https://api.line.me/v2/bot";
const DEFAULT_SITE_URL = "https://www.flowerpowerpizza.com";
const DEFAULT_MAPS_URL = "https://maps.google.com/?q=Flower+Power+Pizza+Ranong";
const DEFAULT_PHONE_URI = "tel:0949800200";
const DEFAULT_PUSH_LIMIT = 300; // LINE OA Thailand Free Tier monthly push quota
const SERVICE_STATUS_URL =
  "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/site-images/pizzeria_service_status.json";

export type LineLang = "th" | "en";
export type LineMessageObject = Record<string, any>;

export interface LineSendResult {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
  pushCount?: number;
}

export interface LineUserProfile {
  userId: string;
  displayName?: string;
  pictureUrl?: string;
  statusMessage?: string;
  language?: string;
}

export interface LineHeroDish {
  id: string;
  category: "pizza" | "pasta" | "focaccia";
  imageUrl: string;
  titleTh: string;
  titleEn: string;
}

export interface LiveServiceStatus {
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  pausedUntil: string | null;
  isCurrentlyOpenNow: boolean;
}

/**
 * Curated JPEG hero pool hosted on production domain (public/line-assets/).
 * LINE Flex Message hero images require JPEG/PNG (not WEBP) for 100% iOS/Android compatibility.
 * Strictly culinary items only (zero beverages, zero forbidden brand terms).
 */
export const LINE_HERO_DISHES: LineHeroDish[] = [
  {
    id: "pizza-margherita",
    category: "pizza",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-pizza-margherita.jpg`,
    titleTh: "พิซซ่ามาร์เกอริต้า",
    titleEn: "Pizza Margherita"
  },
  {
    id: "pasta-scoglio",
    category: "pasta",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-pasta-scoglio.jpg`,
    titleTh: "สปาเก็ตตี้ทะเล",
    titleEn: "Spaghetti allo Scoglio"
  },
  {
    id: "focaccia-porchetta",
    category: "focaccia",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-focaccia-porchetta.jpg`,
    titleTh: "โฟคาชเชียพอร์เคตต้า",
    titleEn: "Focaccia Porchetta"
  },
  {
    id: "pizza-calabrese",
    category: "pizza",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-pizza-calabrese.jpg`,
    titleTh: "พิซซ่าซาลามี่คาลาเบรเซ",
    titleEn: "Pizza Salame Calabrese"
  },
  {
    id: "pasta-ravioli",
    category: "pasta",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-pasta-ravioli.jpg`,
    titleTh: "ราวิโอลีซอสวอลนัท",
    titleEn: "Ravioli Walnut Sauce"
  },
  {
    id: "pizza-4formaggi",
    category: "pizza",
    imageUrl: `${DEFAULT_SITE_URL}/line-assets/hero-pizza-4formaggi.jpg`,
    titleTh: "พิซซ่า 4 ชีส",
    titleEn: "Pizza 4 Formaggi"
  }
];

let heroRotationCounter = 0;

/**
 * Rotates automatically through Pizza -> Pasta -> Focaccia on every call.
 */
export function pickHeroDish(seed?: string): LineHeroDish {
  if (seed) {
    const hash = crypto.createHash("sha256").update(seed).digest()[0] || 0;
    return LINE_HERO_DISHES[hash % LINE_HERO_DISHES.length];
  }
  const idx = heroRotationCounter % LINE_HERO_DISHES.length;
  heroRotationCounter += 1;
  return LINE_HERO_DISHES[idx];
}

export function getLineConfig() {
  return {
    channelId: (process.env.LINE_CHANNEL_ID || "").trim(),
    channelSecret: (process.env.LINE_CHANNEL_SECRET || "").trim(),
    channelAccessToken: (process.env.LINE_CHANNEL_ACCESS_TOKEN || "").trim(),
    liffId: (process.env.LINE_LIFF_ID || "").trim()
  };
}

export function getLineSupabaseClient() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

/**
 * Normalizes any language tag to our two supported languages: 'th' | 'en'.
 */
export function normalizeLineLang(raw?: string | null): LineLang | null {
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (clean.startsWith("th")) return "th";
  if (clean.startsWith("en")) return "en";
  return null;
}

/**
 * Detects Thai characters in user text; otherwise returns null (falls back to saved/profile/en).
 */
export function detectTextLang(text?: string | null): LineLang | null {
  if (!text) return null;
  if (/[\u0E00-\u0E7F]/.test(text)) return "th";
  if (/[a-zA-Z]{2,}/.test(text)) return "en";
  return null;
}

/**
 * Returns the LIFF URL when LINE_LIFF_ID is configured, otherwise the direct website URL.
 */
export function buildOrderUrl(params?: Record<string, string>): string {
  const { liffId } = getLineConfig();
  const baseUrl = liffId
    ? `https://liff.line.me/${encodeURIComponent(liffId)}`
    : DEFAULT_SITE_URL;

  if (!params || Object.keys(params).length === 0) {
    return baseUrl;
  }

  const qs = new URLSearchParams(params).toString();
  return `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}${qs}`;
}

/**
 * Timing-safe HMAC-SHA256 verification of the x-line-signature header.
 */
export function verifyLineSignature(rawBody: string | Buffer, signatureHeader: string | undefined): boolean {
  const { channelSecret } = getLineConfig();
  if (!channelSecret || !signatureHeader) return false;

  const expected = crypto
    .createHmac("sha256", channelSecret)
    .update(rawBody)
    .digest("base64");

  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(signatureHeader.trim(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function getBangkokYearMonth(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit"
  }).formatToParts(date);

  const year = parts.find(p => p.type === "year")?.value || String(date.getUTCFullYear());
  const month = parts.find(p => p.type === "month")?.value || String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getBangkokMinutesNow(): { minutes: number; dayOfWeek: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false
  }).formatToParts(now);

  const hour = parseInt(parts.find(p => p.type === "hour")?.value || "0", 10) % 24;
  const minute = parseInt(parts.find(p => p.type === "minute")?.value || "0", 10);
  const weekdayStr = parts.find(p => p.type === "weekday")?.value || "Mon";
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };

  return { minutes: hour * 60 + minute, dayOfWeek: weekdayMap[weekdayStr] ?? 1 };
}

function parseTimeMinutes(hhmm: string, fallback: number): number {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

let cachedServiceStatus: { value: LiveServiceStatus; fetchedAt: number } | null = null;

/**
 * Fetches live open/closed status from the same public JSON used by the pizzeria website.
 * Fail-safe: never throws and caches for 3 minutes.
 */
export async function getLivePizzaServiceStatus(): Promise<LiveServiceStatus> {
  if (cachedServiceStatus && Date.now() - cachedServiceStatus.fetchedAt < 3 * 60 * 1000) {
    return cachedServiceStatus.value;
  }

  let openTime = "11:00";
  let closeTime = "21:30";
  let isOpen = true;
  let pausedUntil: string | null = null;
  let closedDays: number[] = [];

  try {
    const res = await fetch(`${SERVICE_STATUS_URL}?_v=${Math.floor(Date.now() / 180000)}`, {
      cache: "no-store"
    });
    if (res.ok) {
      const data = await res.json();
      isOpen = data?.isOpen !== false;
      pausedUntil = data?.pausedUntil ? String(data.pausedUntil) : null;
      openTime = String(data?.openingHours?.openTime || openTime);
      closeTime = String(data?.openingHours?.closeTime || closeTime);
      closedDays = Array.isArray(data?.openingHours?.closedDays) ? data.openingHours.closedDays : [];
    }
  } catch (err) {
    console.warn("[LINE Status] Failed reading live service status:", err);
  }

  const { minutes, dayOfWeek } = getBangkokMinutesNow();
  const openMin = parseTimeMinutes(openTime, 11 * 60);
  const closeMin = parseTimeMinutes(closeTime, 21 * 60 + 30);
  const withinHours = minutes >= openMin && minutes <= closeMin;
  const notClosedDay = !closedDays.includes(dayOfWeek);
  const notPaused = !pausedUntil || new Date(pausedUntil).getTime() <= Date.now();

  const value: LiveServiceStatus = {
    isOpen,
    openTime,
    closeTime,
    pausedUntil,
    isCurrentlyOpenNow: isOpen && withinHours && notClosedDay && notPaused
  };

  cachedServiceStatus = { value, fetchedAt: Date.now() };
  return value;
}

export async function getMonthlyPushUsage(): Promise<{ yearMonth: string; pushCount: number; pushLimit: number }> {
  const yearMonth = getBangkokYearMonth();
  const supabase = getLineSupabaseClient();
  if (!supabase) {
    return { yearMonth, pushCount: 0, pushLimit: DEFAULT_PUSH_LIMIT };
  }

  try {
    const { data } = await supabase
      .from("line_push_usage_monthly")
      .select("push_count, push_limit")
      .eq("year_month", yearMonth)
      .maybeSingle();

    return {
      yearMonth,
      pushCount: Number(data?.push_count || 0),
      pushLimit: Number(data?.push_limit || DEFAULT_PUSH_LIMIT)
    };
  } catch (err) {
    console.warn("[LINE Messaging] Failed reading push usage:", err);
    return { yearMonth, pushCount: 0, pushLimit: DEFAULT_PUSH_LIMIT };
  }
}

async function recordMonthlyPushUsage(delta = 1): Promise<number | undefined> {
  const supabase = getLineSupabaseClient();
  if (!supabase) return undefined;

  const yearMonth = getBangkokYearMonth();
  try {
    const { data, error } = await supabase.rpc("increment_line_push_usage", {
      p_year_month: yearMonth,
      p_delta: delta
    });
    if (error) {
      console.warn("[LINE Messaging] RPC increment_line_push_usage warning:", error.message);
      return undefined;
    }
    return typeof data === "number" ? data : undefined;
  } catch (err) {
    console.warn("[LINE Messaging] Failed recording push usage:", err);
    return undefined;
  }
}

/**
 * Fetches basic profile info from LINE Messaging API (displayName, pictureUrl, language).
 */
export async function getLineUserProfile(userId: string): Promise<LineUserProfile | null> {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken || !userId) return null;

  try {
    const res = await fetch(`${LINE_API_BASE}/profile/${encodeURIComponent(userId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${channelAccessToken}`
      }
    });

    if (!res.ok) {
      console.warn(`[LINE Profile] HTTP ${res.status} for ${userId}`);
      return null;
    }

    const data = await res.json();
    return {
      userId: String(data.userId || userId),
      displayName: data.displayName ? String(data.displayName) : undefined,
      pictureUrl: data.pictureUrl ? String(data.pictureUrl) : undefined,
      statusMessage: data.statusMessage ? String(data.statusMessage) : undefined,
      language: data.language ? String(data.language) : undefined
    };
  } catch (err) {
    console.warn("[LINE Profile] Exception:", err);
    return null;
  }
}

/**
 * Reply API — FREE & UNLIMITED (must be used immediately with webhook replyToken).
 */
export async function sendLineReply(
  replyToken: string,
  messages: LineMessageObject[]
): Promise<LineSendResult> {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken) {
    console.warn("[LINE Reply] Skipped: LINE_CHANNEL_ACCESS_TOKEN not configured.");
    return { ok: false, skipped: true, error: "LINE_CHANNEL_ACCESS_TOKEN missing" };
  }
  if (!replyToken || !Array.isArray(messages) || messages.length === 0) {
    return { ok: false, skipped: true, error: "replyToken and messages are required" };
  }

  try {
    const res = await fetch(`${LINE_API_BASE}/message/reply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channelAccessToken}`
      },
      body: JSON.stringify({
        replyToken,
        messages: messages.slice(0, 5)
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[LINE Reply] HTTP ${res.status}:`, errText);
      return { ok: false, status: res.status, error: errText };
    }

    return { ok: true, status: res.status };
  } catch (err: any) {
    console.error("[LINE Reply] Exception:", err);
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Push API — Consumes monthly Free Tier quota (default 300/month in Thailand).
 */
export async function sendLinePush(
  toUserId: string,
  messages: LineMessageObject[],
  options?: { enforceQuotaLimit?: boolean }
): Promise<LineSendResult> {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken) {
    console.warn("[LINE Push] Skipped: LINE_CHANNEL_ACCESS_TOKEN not configured.");
    return { ok: false, skipped: true, error: "LINE_CHANNEL_ACCESS_TOKEN missing" };
  }
  if (!toUserId || !Array.isArray(messages) || messages.length === 0) {
    return { ok: false, skipped: true, error: "toUserId and messages are required" };
  }

  const enforceQuota = options?.enforceQuotaLimit !== false;
  if (enforceQuota) {
    const usage = await getMonthlyPushUsage();
    if (usage.pushCount >= usage.pushLimit) {
      console.warn(`[LINE Push] Monthly quota reached (${usage.pushCount}/${usage.pushLimit} for ${usage.yearMonth}).`);
      return { ok: false, skipped: true, error: "Monthly Free Tier push quota reached", pushCount: usage.pushCount };
    }
  }

  try {
    const res = await fetch(`${LINE_API_BASE}/message/push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channelAccessToken}`
      },
      body: JSON.stringify({
        to: toUserId,
        messages: messages.slice(0, 5)
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[LINE Push] HTTP ${res.status}:`, errText);
      return { ok: false, status: res.status, error: errText };
    }

    const pushCount = await recordMonthlyPushUsage(messages.slice(0, 5).length);
    return { ok: true, status: res.status, pushCount };
  } catch (err: any) {
    console.error("[LINE Push] Exception:", err);
    return { ok: false, error: err?.message || String(err) };
  }
}

export function buildLineWelcomeCouponTag(lineUserId: string): string {
  const suffix = crypto
    .createHash("sha256")
    .update(lineUserId)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  return `LINE10-${suffix}`;
}

/**
 * Thumb-friendly Quick Reply chips attached to automated responses (free & unlimited).
 */
export function buildQuickReply(lang: LineLang) {
  const isTh = lang === "th";
  const otherLang: LineLang = isTh ? "en" : "th";

  return {
    items: [
      {
        type: "action",
        action: {
          type: "postback",
          label: isTh ? "🍕 สั่งอาหาร" : "🍕 Order Now",
          data: "action=menu",
          displayText: isTh ? "ดูเมนูและสั่งอาหาร" : "Menu & Order"
        }
      },
      {
        type: "action",
        action: {
          type: "postback",
          label: isTh ? "🛵 ส่งฟรี/ราคา" : "🛵 Delivery",
          data: "action=delivery",
          displayText: isTh ? "ข้อมูลการจัดส่ง" : "Delivery Info"
        }
      },
      {
        type: "action",
        action: {
          type: "postback",
          label: isTh ? "🎁 ลด10%แรก" : "🎁 10% 1st",
          data: "action=promo",
          displayText: isTh ? "โปรโมชั่นออเดอร์แรก" : "1st Order Promo"
        }
      },
      {
        type: "action",
        action: {
          type: "postback",
          label: isTh ? "🕒 เวลา/แผนที่" : "🕒 Hours/Map",
          data: "action=hours",
          displayText: isTh ? "เวลาทำการและแผนที่" : "Hours & Map"
        }
      },
      {
        type: "action",
        action: {
          type: "postback",
          label: isTh ? "💳 การชำระเงิน" : "💳 Payment",
          data: "action=payment",
          displayText: isTh ? "วิธีชำระเงิน" : "Payment Options"
        }
      },
      {
        type: "action",
        action: {
          type: "postback",
          label: otherLang === "en" ? "🇬🇧 English" : "🇹🇭 ไทย",
          data: `action=set_lang&lang=${otherLang}`,
          displayText: otherLang === "en" ? "Switch to English" : "เปลี่ยนเป็นภาษาไทย"
        }
      }
    ]
  };
}

function buildInfoRow(label: string, value: string, valueColor = "#FFFFFF"): Record<string, any> {
  return {
    type: "box",
    layout: "baseline",
    spacing: "sm",
    contents: [
      {
        type: "text",
        text: label,
        size: "xs",
        color: "#A3A3A3",
        flex: 3,
        wrap: true
      },
      {
        type: "text",
        text: value,
        size: "xs",
        color: valueColor,
        weight: "bold",
        flex: 5,
        wrap: true
      }
    ]
  };
}

function buildHeroBubble(params: {
  altText: string;
  eyebrow: string;
  title: string;
  body: string;
  badgeText?: string;
  badgeBg?: string;
  badgeColor?: string;
  rows?: Record<string, any>[];
  heroDish?: LineHeroDish;
  primaryLabel: string;
  primaryUri: string;
  secondaryLabel?: string;
  secondaryUri?: string;
  lang: LineLang;
  withQuickReply?: boolean;
}): LineMessageObject {
  const {
    altText,
    eyebrow,
    title,
    body,
    badgeText,
    badgeBg = "#064E3B",
    badgeColor = "#6EE7B7",
    rows,
    heroDish,
    primaryLabel,
    primaryUri,
    secondaryLabel,
    secondaryUri,
    lang,
    withQuickReply = true
  } = params;

  const bodyContents: Record<string, any>[] = [
    {
      type: "text",
      text: eyebrow,
      weight: "bold",
      color: "#F59E0B",
      size: "xxs",
      wrap: true
    },
    {
      type: "text",
      text: title,
      weight: "bold",
      size: "xl",
      color: "#FFFFFF",
      wrap: true
    },
    {
      type: "text",
      text: body,
      size: "sm",
      color: "#D4D4D8",
      wrap: true,
      lineSpacing: "4px"
    }
  ];

  if (badgeText) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      margin: "md",
      paddingAll: "10px",
      cornerRadius: "10px",
      backgroundColor: badgeBg,
      contents: [
        {
          type: "text",
          text: badgeText,
          size: "xs",
          weight: "bold",
          color: badgeColor,
          align: "center",
          wrap: true
        }
      ]
    });
  }

  if (rows && rows.length > 0) {
    bodyContents.push({
      type: "separator",
      margin: "lg",
      color: "#27272A"
    });
    bodyContents.push({
      type: "box",
      layout: "vertical",
      margin: "md",
      spacing: "sm",
      contents: rows
    });
  }

  const footerContents: Record<string, any>[] = [
    {
      type: "button",
      style: "primary",
      color: "#D97706",
      height: "sm",
      action: {
        type: "uri",
        label: primaryLabel,
        uri: primaryUri
      }
    }
  ];

  if (secondaryLabel && secondaryUri) {
    footerContents.push({
      type: "button",
      style: "secondary",
      color: "#27272A",
      height: "sm",
      action: {
        type: "uri",
        label: secondaryLabel,
        uri: secondaryUri
      }
    });
  }

  const bubble: Record<string, any> = {
    type: "bubble",
    size: "mega",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      paddingAll: "20px",
      backgroundColor: "#111111",
      contents: bodyContents
    },
    footer: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      paddingAll: "16px",
      paddingTop: "4px",
      backgroundColor: "#111111",
      contents: footerContents
    }
  };

  if (heroDish) {
    bubble.hero = {
      type: "image",
      url: heroDish.imageUrl,
      size: "full",
      aspectRatio: "16:10",
      aspectMode: "cover",
      action: {
        type: "uri",
        uri: primaryUri
      }
    };
  }

  const message: LineMessageObject = {
    type: "flex",
    altText,
    contents: bubble
  };

  if (withQuickReply) {
    message.quickReply = buildQuickReply(lang);
  }

  return message;
}

/**
 * Welcome Flex Message sent on `follow` via Reply API (free & unlimited).
 */
export function buildWelcomeFlexMessage(lang: LineLang, displayName?: string, dish?: LineHeroDish): LineMessageObject {
  const isTh = lang === "th";
  const heroDish = dish || pickHeroDish();
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "welcome",
    utm_campaign: "direct_order_10"
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "Flower Power Pizza — ลด 10% ออเดอร์แรก + ส่งฟรีเมื่อครบ 300฿",
      eyebrow: "FLOWER POWER PIZZA • RANONG",
      title: displayName ? `สวัสดีคุณ ${displayName}` : "ยินดีต้อนรับสู่ Flower Power Pizza",
      body: "สั่งตรงผ่านเว็บไซต์ ราคาหน้าร้าน ไม่มีบวกเพิ่ม 35–40% เหมือนแอปเดลิเวอรี่ พิซซ่าอิตาเลียนแท้สูตรดั้งเดิม อบสดใหม่ส่งถึงบ้าน",
      badgeText: "🎁 ลด 10% เฉพาะออเดอร์แรกเท่านั้น • ส่งฟรีครบ 300฿",
      rows: [
        buildInfoRow("เมนูแนะนำ", `${heroDish.titleTh}`),
        buildInfoRow("ออเดอร์แรก", "ลด 10% อัตโนมัติ (เฉพาะครั้งแรก)", "#6EE7B7"),
        buildInfoRow("ค่าจัดส่ง", "ฟรี เมื่อสั่งครบ 300฿ ขึ้นไป", "#FCD34D")
      ],
      heroDish,
      primaryLabel: "สั่งตรงเลย / Order -10%",
      primaryUri: orderUrl,
      secondaryLabel: "📍 แผนที่ร้าน / Google Maps",
      secondaryUri: DEFAULT_MAPS_URL,
      lang
    });
  }

  return buildHeroBubble({
    altText: "Flower Power Pizza — 10% OFF 1st direct order only + Free delivery over 300฿",
    eyebrow: "FLOWER POWER PIZZA • RANONG",
    title: displayName ? `Welcome, ${displayName}` : "Welcome to Flower Power Pizza",
    body: "Order direct on our website with NO 35–40% delivery app markup. Authentic Traditional Italian Pizza baked fresh and delivered hot in Ranong.",
    badgeText: "🎁 10% OFF 1st order only • Free delivery over 300฿",
    rows: [
      buildInfoRow("Featured", heroDish.titleEn),
      buildInfoRow("First Order", "10% OFF (new customers only)", "#6EE7B7"),
      buildInfoRow("Delivery", "FREE on orders over 300฿", "#FCD34D")
    ],
    heroDish,
    primaryLabel: "Order Direct (10% OFF 1st)",
    primaryUri: orderUrl,
    secondaryLabel: "📍 Open Google Maps",
    secondaryUri: DEFAULT_MAPS_URL,
    lang
  });
}

/**
 * Direct-to-website Menu & Order card with rotating real Pizza/Pasta/Focaccia photo.
 */
export function buildMenuOrderFlexMessage(lang: LineLang, dish?: LineHeroDish): LineMessageObject {
  const isTh = lang === "th";
  const heroDish = dish || pickHeroDish();
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "menu_card",
    utm_campaign: heroDish.id
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "เมนู Flower Power Pizza — สั่งตรงผ่านเว็บ ราคาหน้าร้าน",
      eyebrow: "DIRECT ONLINE MENU",
      title: "เมนู & สั่งอาหาร",
      body: "เลือกพิซซ่า พาสต้า และโฟคาชเชียทั้งหมดบนเว็บไซต์ของเรา ราคาเดียวกับหน้าร้าน ไม่มีบวกเพิ่ม 35–40%",
      badgeText: "✨ สั่งตรงรับราคาจริง • ลด 10% เฉพาะออเดอร์แรก",
      rows: [
        buildInfoRow("ภาพตัวอย่าง", heroDish.titleTh),
        buildInfoRow("ส่งฟรี", "เมื่อยอดสั่งซื้อครบ 300฿", "#FCD34D"),
        buildInfoRow("ชำระเงิน", "PromptPay QR / บัตร / เงินสด")
      ],
      heroDish,
      primaryLabel: "เปิดเมนู & สั่งเลย",
      primaryUri: orderUrl,
      secondaryLabel: "โทร 094-980-0200",
      secondaryUri: DEFAULT_PHONE_URI,
      lang
    });
  }

  return buildHeroBubble({
    altText: "Flower Power Pizza Menu — Order direct at restaurant prices",
    eyebrow: "DIRECT ONLINE MENU",
    title: "Full Menu & Order",
    body: "Browse all pizzas, fresh pasta, and focaccia directly on our website at restaurant prices — zero 35–40% delivery app markup.",
    badgeText: "✨ Direct prices • 10% OFF 1st order only",
    rows: [
      buildInfoRow("Featured", heroDish.titleEn),
      buildInfoRow("Free Delivery", "On orders over 300฿", "#FCD34D"),
      buildInfoRow("Payment", "PromptPay QR / Card / Cash")
    ],
    heroDish,
    primaryLabel: "Open Menu & Order Now",
    primaryUri: orderUrl,
    secondaryLabel: "Call 094-980-0200",
    secondaryUri: DEFAULT_PHONE_URI,
    lang
  });
}

/**
 * Delivery & LINE MAN price comparison card.
 */
export function buildDeliveryInfoFlexMessage(lang: LineLang): LineMessageObject {
  const isTh = lang === "th";
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "delivery_info",
    utm_campaign: "no_markup"
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "ข้อมูลการจัดส่ง Flower Power Pizza — ส่งฟรีเมื่อครบ 300฿",
      eyebrow: "DELIVERY INFO • RANONG",
      title: "จัดส่งทั่วระนอง & บางริ้น",
      body: "สั่งตรงผ่านเว็บประหยัดกว่าทุกครั้ง ไม่มีค่าคอมมิชชันบวกเพิ่ม 35–40% ในราคาอาหารเหมือนแอปเดลิเวอรี่",
      badgeText: "🛵 ส่งฟรีเมื่อสั่งครบ 300฿ (ทุกออเดอร์)",
      badgeBg: "#451A03",
      badgeColor: "#FCD34D",
      rows: [
        buildInfoRow("ราคาอาหาร", "ราคาหน้าร้าน (ไม่บวกเพิ่ม 35–40%)", "#6EE7B7"),
        buildInfoRow("ส่งฟรี", "ยอดสั่งซื้อ 300฿ ขึ้นไป", "#FCD34D"),
        buildInfoRow("ออเดอร์แรก", "ลดเพิ่ม 10% (เฉพาะครั้งแรกเท่านั้น)")
      ],
      primaryLabel: "สั่งตรงผ่านเว็บเลย",
      primaryUri: orderUrl,
      secondaryLabel: "โทร 094-980-0200",
      secondaryUri: DEFAULT_PHONE_URI,
      lang
    });
  }

  return buildHeroBubble({
    altText: "Flower Power Pizza Delivery — Free over 300฿, no app markup",
    eyebrow: "DELIVERY INFO • RANONG",
    title: "Ranong & Bang Rin Delivery",
    body: "Save on every single order by ordering direct on our website instead of paying the 35–40% delivery app markup.",
    badgeText: "🛵 FREE delivery over 300฿ (all orders)",
    badgeBg: "#451A03",
    badgeColor: "#FCD34D",
    rows: [
      buildInfoRow("Menu Prices", "Direct prices (no 35–40% markup)", "#6EE7B7"),
      buildInfoRow("Free Delivery", "Orders over 300฿", "#FCD34D"),
      buildInfoRow("First Order", "Extra 10% OFF (1st order only)")
    ],
    primaryLabel: "Order Direct Now",
    primaryUri: orderUrl,
    secondaryLabel: "Call 094-980-0200",
    secondaryUri: DEFAULT_PHONE_URI,
    lang
  });
}

/**
 * Live Open/Closed status card + hours + Google Maps.
 */
export function buildHoursStatusFlexMessage(lang: LineLang, status: LiveServiceStatus): LineMessageObject {
  const isTh = lang === "th";
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "hours_card",
    utm_campaign: "status"
  });

  if (isTh) {
    const statusBadge = status.isCurrentlyOpenNow
      ? `🟢 ตอนนี้ร้านเปิดอยู่ (${status.openTime}–${status.closeTime})`
      : `🔴 ตอนนี้ร้านปิด / พักรับออเดอร์ (${status.openTime}–${status.closeTime})`;

    return buildHeroBubble({
      altText: `Flower Power Pizza — ${statusBadge}`,
      eyebrow: "HOURS & LOCATION",
      title: "เวลาทำการ & ที่ตั้งร้าน",
      body: "Flower Power Pizza ตั้งอยู่ที่บางริ้น จังหวัดระนอง ตรวจสอบสถานะเปิด-ปิดสดได้ตลอดเวลาบนเว็บไซต์",
      badgeText: statusBadge,
      badgeBg: status.isCurrentlyOpenNow ? "#064E3B" : "#450A0A",
      badgeColor: status.isCurrentlyOpenNow ? "#6EE7B7" : "#FCA5A5",
      rows: [
        buildInfoRow("เวลาทำการ", `${status.openTime} – ${status.closeTime} น.`),
        buildInfoRow("โทรศัพท์", "094-980-0200"),
        buildInfoRow("ที่ตั้ง", "Bang Rin, Ranong")
      ],
      primaryLabel: "เปิดแผนที่ Google Maps",
      primaryUri: DEFAULT_MAPS_URL,
      secondaryLabel: "สั่งอาหารผ่านเว็บ",
      secondaryUri: orderUrl,
      lang
    });
  }

  const statusBadge = status.isCurrentlyOpenNow
    ? `🟢 OPEN NOW (${status.openTime}–${status.closeTime})`
    : `🔴 CURRENTLY CLOSED / PAUSED (${status.openTime}–${status.closeTime})`;

  return buildHeroBubble({
    altText: `Flower Power Pizza — ${statusBadge}`,
    eyebrow: "HOURS & LOCATION",
    title: "Hours & Location",
    body: "Located in Bang Rin, Ranong. You can always check our live kitchen status directly on the website.",
    badgeText: statusBadge,
    badgeBg: status.isCurrentlyOpenNow ? "#064E3B" : "#450A0A",
    badgeColor: status.isCurrentlyOpenNow ? "#6EE7B7" : "#FCA5A5",
    rows: [
      buildInfoRow("Hours", `${status.openTime} – ${status.closeTime}`),
      buildInfoRow("Phone", "094-980-0200"),
      buildInfoRow("Area", "Bang Rin, Ranong")
    ],
    primaryLabel: "Open Google Maps",
    primaryUri: DEFAULT_MAPS_URL,
    secondaryLabel: "Order on Website",
    secondaryUri: orderUrl,
    lang
  });
}

/**
 * First-order 10% OFF promo card (clearly states: 1st order ONLY).
 */
export function buildPromoFlexMessage(lang: LineLang, dish?: LineHeroDish): LineMessageObject {
  const isTh = lang === "th";
  const heroDish = dish || pickHeroDish();
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "promo_card",
    utm_campaign: "first_order_10"
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "ส่วนลด 10% เฉพาะออเดอร์แรกเท่านั้น — Flower Power Pizza",
      eyebrow: "FIRST ORDER WELCOME",
      title: "ลด 10% ออเดอร์แรก",
      body: "สิทธิพิเศษสำหรับลูกค้าใหม่ที่สั่งตรงผ่านเว็บไซต์ครั้งแรกเท่านั้น ระบบจะคำนวณส่วนลดให้อัตโนมัติในหน้าชำระเงิน",
      badgeText: "⚠️ ใช้ได้เฉพาะออเดอร์แรกเท่านั้น (ไม่รวมซ้ำ)",
      badgeBg: "#451A03",
      badgeColor: "#FCD34D",
      rows: [
        buildInfoRow("ลูกค้าใหม่", "ลด 10% ออเดอร์แรก", "#6EE7B7"),
        buildInfoRow("ลูกค้าประจำ", "ราคาหน้าร้าน (ไม่บวกเพิ่ม 35–40%)"),
        buildInfoRow("ค่าส่ง", "ฟรี เมื่อสั่งครบ 300฿ ขึ้นไป", "#FCD34D")
      ],
      heroDish,
      primaryLabel: "สั่งออเดอร์แรก (-10%)",
      primaryUri: orderUrl,
      lang
    });
  }

  return buildHeroBubble({
    altText: "10% OFF first direct order only — Flower Power Pizza",
    eyebrow: "FIRST ORDER WELCOME",
    title: "10% OFF 1st Order Only",
    body: "Exclusive welcome discount for new customers placing their first direct order on our website. Applied automatically at checkout.",
    badgeText: "⚠️ Valid on 1st order only (non-stackable)",
    badgeBg: "#451A03",
    badgeColor: "#FCD34D",
    rows: [
      buildInfoRow("New Customers", "10% OFF 1st order", "#6EE7B7"),
      buildInfoRow("Repeat Orders", "Direct prices (no 35–40% markup)"),
      buildInfoRow("Delivery", "FREE on orders over 300฿", "#FCD34D")
    ],
    heroDish,
    primaryLabel: "Claim 10% on 1st Order",
    primaryUri: orderUrl,
    lang
  });
}

/**
 * Payment options card.
 */
export function buildPaymentFlexMessage(lang: LineLang): LineMessageObject {
  const isTh = lang === "th";
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "payment_card",
    utm_campaign: "payment_info"
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "วิธีชำระเงิน Flower Power Pizza",
      eyebrow: "SECURE CHECKOUT",
      title: "วิธีชำระเงิน",
      body: "ชำระเงินสะดวกและปลอดภัยบนเว็บไซต์ของเรา รองรับทั้งออนไลน์และเงินสดปลายทาง",
      rows: [
        buildInfoRow("PromptPay QR", "สแกนจ่ายทันทีผ่าน Omise", "#6EE7B7"),
        buildInfoRow("บัตรเครดิต/เดบิต", "รองรับ 3D Secure ปลอดภัย"),
        buildInfoRow("เงินสด", "จ่ายตอนรับอาหารได้")
      ],
      primaryLabel: "ไปที่เว็บไซต์สั่งอาหาร",
      primaryUri: orderUrl,
      lang
    });
  }

  return buildHeroBubble({
    altText: "Flower Power Pizza Payment Options",
    eyebrow: "SECURE CHECKOUT",
    title: "Payment Options",
    body: "Fast, secure checkout directly on our website with online and cash-on-delivery options.",
    rows: [
      buildInfoRow("PromptPay QR", "Instant scan via Omise", "#6EE7B7"),
      buildInfoRow("Credit / Debit Card", "Secured with 3D Secure"),
      buildInfoRow("Cash", "Pay on delivery / pickup")
    ],
    primaryLabel: "Order on Website",
    primaryUri: orderUrl,
    lang
  });
}

/**
 * Table reservation card.
 */
export function buildTableReservationFlexMessage(lang: LineLang): LineMessageObject {
  const isTh = lang === "th";
  const reserveUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "table_card",
    utm_campaign: "reservation"
  });

  if (isTh) {
    return buildHeroBubble({
      altText: "จองโต๊ะ Flower Power Pizza ระนอง",
      eyebrow: "DINE-IN RANONG",
      title: "จองโต๊ะล่วงหน้า",
      body: "สามารถจองโต๊ะล่วงหน้าผ่านเว็บไซต์ หรือโทรหาเราได้โดยตรงที่เบอร์ 094-980-0200",
      primaryLabel: "จองโต๊ะบนเว็บไซต์",
      primaryUri: reserveUrl,
      secondaryLabel: "โทร 094-980-0200",
      secondaryUri: DEFAULT_PHONE_URI,
      lang
    });
  }

  return buildHeroBubble({
    altText: "Book a table at Flower Power Pizza Ranong",
    eyebrow: "DINE-IN RANONG",
    title: "Reserve a Table",
    body: "Reserve your table online through our website, or call us directly at 094-980-0200.",
    primaryLabel: "Reserve Online",
    primaryUri: reserveUrl,
    secondaryLabel: "Call 094-980-0200",
    secondaryUri: DEFAULT_PHONE_URI,
    lang
  });
}

/**
 * Clean TH / EN language picker card.
 */
export function buildLanguagePickerFlexMessage(currentLang: LineLang): LineMessageObject {
  return {
    type: "flex",
    altText: "Select language / เลือกภาษา",
    contents: {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "18px",
        backgroundColor: "#111111",
        contents: [
          {
            type: "text",
            text: "LANGUAGE / ภาษา",
            size: "xxs",
            weight: "bold",
            color: "#F59E0B"
          },
          {
            type: "text",
            text: "เลือกภาษา / Choose language",
            size: "md",
            weight: "bold",
            color: "#FFFFFF",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "16px",
        paddingTop: "0px",
        backgroundColor: "#111111",
        contents: [
          {
            type: "button",
            style: currentLang === "th" ? "primary" : "secondary",
            color: currentLang === "th" ? "#D97706" : "#27272A",
            height: "sm",
            action: {
              type: "postback",
              label: "🇹🇭 ภาษาไทย (Thai)",
              data: "action=set_lang&lang=th",
              displayText: "ภาษาไทย"
            }
          },
          {
            type: "button",
            style: currentLang === "en" ? "primary" : "secondary",
            color: currentLang === "en" ? "#D97706" : "#27272A",
            height: "sm",
            action: {
              type: "postback",
              label: "🇬🇧 English",
              data: "action=set_lang&lang=en",
              displayText: "English"
            }
          }
        ]
      }
    }
  };
}
