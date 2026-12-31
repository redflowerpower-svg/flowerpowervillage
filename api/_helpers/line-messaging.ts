import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const LINE_API_BASE = "https://api.line.me/v2/bot";
const DEFAULT_SITE_URL = "https://www.flowerpowerpizza.com";
const DEFAULT_MAPS_URL = "https://maps.google.com/?q=Flower+Power+Pizza+Ranong";
const DEFAULT_PUSH_LIMIT = 300; // LINE OA Thailand Free Tier monthly push quota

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
 * Fetches basic profile info from LINE Messaging API (optional enrichment).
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
      statusMessage: data.statusMessage ? String(data.statusMessage) : undefined
    };
  } catch (err) {
    console.warn("[LINE Profile] Exception:", err);
    return null;
  }
}

/**
 * Reply API — FREE & UNLIMITED (must be used immediately in response to a webhook event replyToken).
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
 * Fail-safe: checks quota when enforceQuotaLimit is true and never throws.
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

/**
 * Generates a simple trackable code tag for a new LINE user (e.g. LINE10-A1B2).
 * Note: actual -10% eligibility is enforced by /api/pizza-first-order.
 */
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
 * Welcome Flex Message sent on `follow` event via Reply API (free & unlimited).
 * Strictly avoids forbidden terms ("napoletana", "wood-fired", "forno a legna").
 */
export function buildWelcomeFlexMessage(displayName?: string): LineMessageObject {
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "welcome",
    utm_campaign: "direct_order_10"
  });

  const greetingLine = displayName
    ? `สวัสดีคุณ ${displayName} 👋`
    : "สวัสดีครับ 👋";

  return {
    type: "flex",
    altText: "Flower Power Pizza: ส่วนลด 10% ออเดอร์แรก + ส่งฟรีเมื่อครบ 300฿ (10% OFF first direct order)",
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: "FLOWER POWER PIZZA",
            weight: "bold",
            color: "#D97706",
            size: "xs"
          },
          {
            type: "text",
            text: greetingLine,
            weight: "bold",
            size: "lg",
            wrap: true
          },
          {
            type: "text",
            text: "🇹🇭 สั่งตรงผ่านเว็บไซต์ ถูกกว่าแอปเดลิเวอรี่ (ไม่มีบวกเพิ่ม 35–40%) พิซซ่าอิตาเลียนแท้สูตรดั้งเดิม อบร้อนสดใหม่ส่งตรงถึงบ้านในระนอง",
            size: "sm",
            color: "#374151",
            wrap: true
          },
          {
            type: "text",
            text: "🇬🇧 Order direct on our website with NO 35–40% delivery app markup. Authentic Traditional Italian Pizza delivered hot in Ranong.",
            size: "xs",
            color: "#6B7280",
            wrap: true
          },
          {
            type: "separator",
            margin: "md"
          },
          {
            type: "box",
            layout: "vertical",
            margin: "md",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "🎁 ลด 10% ออเดอร์แรก (10% OFF first order)",
                size: "sm",
                weight: "bold",
                color: "#047857",
                wrap: true
              },
              {
                type: "text",
                text: "🛵 ส่งฟรีเมื่อสั่งครบ 300฿ (Free delivery over 300฿)",
                size: "sm",
                color: "#111827",
                wrap: true
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#D97706",
            action: {
              type: "uri",
              label: "สั่งเลย / Order -10%",
              uri: orderUrl
            }
          },
          {
            type: "button",
            style: "secondary",
            action: {
              type: "uri",
              label: "📍 Google Maps / แผนที่",
              uri: DEFAULT_MAPS_URL
            }
          }
        ]
      }
    }
  };
}

/**
 * Quick Action Flex Message for keyword replies ("menu", "ordina", "consegna", "orari", etc.).
 */
export function buildOrderQuickFlexMessage(kind: "menu" | "delivery" | "hours"): LineMessageObject {
  const orderUrl = buildOrderUrl({
    utm_source: "line_oa",
    utm_medium: "keyword_reply",
    utm_campaign: kind
  });

  let title = "เมนู & สั่งอาหาร / Menu & Order";
  let bodyTh = "ดูเมนูทั้งหมดและสั่งตรงผ่านเว็บ ราคาหน้าบ้าน ไม่มีบวกเพิ่ม 35–40% พร้อมลด 10% ออเดอร์แรก";
  let bodyEn = "Browse our full menu and order direct with zero app markup plus 10% off your first direct order.";

  if (kind === "delivery") {
    title = "การจัดส่ง / Delivery Info";
    bodyTh = "จัดส่งทั่วตัวเมืองระนอง (Bang Rin & Ranong) ส่งฟรีเมื่อสั่งครบ 300฿ ขึ้นไป";
    bodyEn = "We deliver across Ranong & Bang Rin. FREE delivery on direct orders over 300฿.";
  } else if (kind === "hours") {
    title = "ที่ตั้ง & เวลาทำการ / Location & Hours";
    bodyTh = "Flower Power Pizza (Bang Rin, Ranong) • โทร 094-980-0200 • ตรวจสอบสถานะเปิด-ปิดสดได้บนเว็บไซต์";
    bodyEn = "Flower Power Pizza (Bang Rin, Ranong) • Tel 094-980-0200 • Live open/closed status is shown on the website.";
  }

  return {
    type: "flex",
    altText: `Flower Power Pizza — ${title}`,
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: title,
            weight: "bold",
            size: "md",
            wrap: true
          },
          {
            type: "text",
            text: `🇹🇭 ${bodyTh}`,
            size: "sm",
            color: "#374151",
            wrap: true
          },
          {
            type: "text",
            text: `🇬🇧 ${bodyEn}`,
            size: "xs",
            color: "#6B7280",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#D97706",
            action: {
              type: "uri",
              label: "สั่งตรงเลย / Order Direct",
              uri: orderUrl
            }
          },
          {
            type: "button",
            style: "secondary",
            action: {
              type: "uri",
              label: "📍 Google Maps",
              uri: DEFAULT_MAPS_URL
            }
          }
        ]
      }
    }
  };
}
