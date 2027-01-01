import { VercelRequest, VercelResponse } from "@vercel/node";
import {
  buildDeliveryInfoFlexMessage,
  buildHoursStatusFlexMessage,
  buildLanguagePickerFlexMessage,
  buildLineWelcomeCouponTag,
  buildMenuOrderFlexMessage,
  buildPaymentFlexMessage,
  buildPromoFlexMessage,
  buildTableReservationFlexMessage,
  buildWelcomeFlexMessage,
  detectTextLang,
  getLineSupabaseClient,
  getLineUserProfile,
  getLivePizzaServiceStatus,
  LineLang,
  LineUserProfile,
  normalizeLineLang,
  pickHeroDish,
  sendLineReply,
  verifyLineSignature
} from "../_helpers/line-messaging.js";

/**
 * Resolves the raw request body string for LINE HMAC-SHA256 verification.
 */
async function readRawBody(req: VercelRequest): Promise<string | Buffer> {
  if (typeof req.body === "string" || Buffer.isBuffer(req.body)) {
    return req.body;
  }

  if (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0) {
    return JSON.stringify(req.body);
  }

  return await new Promise<string>((resolve) => {
    let data = "";
    req.on("data", (chunk: any) => {
      data += chunk;
    });
    req.on("end", () => resolve(data));
    req.on("error", () => resolve(""));
  });
}

type LineIntent = "menu" | "delivery" | "hours" | "promo" | "payment" | "reserve" | "lang_picker";

function classifyTextIntent(text: string): LineIntent | null {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return null;

  if (/^(th|thai|ไทย|ภาษาไทย|en|english|อังกฤษ|language|ภาษา)$/i.test(normalized) || /เปลี่ยนภาษา|change language/.test(normalized)) {
    return "lang_picker";
  }

  if (/จองโต๊ะ|จอง|table|reserve|reservation|book a table|prenota|tavolo/.test(normalized)) {
    return "reserve";
  }

  if (/จ่าย|ชำระ|โอน|promptpay|omise|card|cash|payment|pay|เงินสด|บัตร/.test(normalized)) {
    return "payment";
  }

  if (/โปร|ส่วนลด|ลด|คูปอง|promo|discount|coupon|10%|voucher|sconto/.test(normalized)) {
    return "promo";
  }

  if (/ส่ง|ค่าส่ง|ฟรี|ไรเดอร์|lineman|line man|delivery|free delivery|rider|consegna/.test(normalized)) {
    return "delivery";
  }

  if (/เปิด|ปิด|กี่โมง|เวลา|แผนที่|ที่อยู่|อยู่ไหน|เบอร์|โทร|open|close|hour|time|location|address|map|phone|call|orari|aperto|chiuso/.test(normalized)) {
    return "hours";
  }

  if (/เมนู|สั่ง|พิซซ่า|พาสต้า|โฟคาชเชีย|อาหาร|ราคา|menu|order|pizza|pasta|focaccia|food|price|ordina/.test(normalized)) {
    return "menu";
  }

  return null;
}

async function getSavedUserLang(userId: string): Promise<LineLang | null> {
  const supabase = getLineSupabaseClient();
  if (!supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from("line_users")
      .select("preferred_lang")
      .eq("line_user_id", userId)
      .maybeSingle();

    if (error) return null;
    return normalizeLineLang(data?.preferred_lang);
  } catch {
    return null;
  }
}

async function saveUserPreferredLang(userId: string, lang: LineLang) {
  const supabase = getLineSupabaseClient();
  if (!supabase || !userId) return;

  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase
      .from("line_users")
      .upsert(
        {
          line_user_id: userId,
          is_following: true,
          preferred_lang: lang,
          last_interaction_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: "line_user_id" }
      );

    if (error && !/preferred_lang/i.test(error.message)) {
      console.warn("[LINE Webhook] saveUserPreferredLang warning:", error.message);
    }
  } catch (err) {
    console.warn("[LINE Webhook] Exception saving preferred_lang:", err);
  }
}

async function resolveUserLang(
  userId: string,
  options?: { text?: string; profile?: LineUserProfile | null }
): Promise<LineLang> {
  // 1. Explicit text language (instant switch when a Thai user writes Thai or vice versa)
  const textLang = detectTextLang(options?.text);
  if (textLang === "th") {
    return "th";
  }

  // 2. Saved preference in Supabase
  const saved = await getSavedUserLang(userId);
  if (saved) return saved;

  // 3. LINE app profile language
  const profileLang = normalizeLineLang(options?.profile?.language);
  if (profileLang) return profileLang;

  // 4. Fallback to text detection or English
  return textLang || "en";
}

async function upsertLineUserOnFollow(userId: string, source = "organic") {
  const supabase = getLineSupabaseClient();
  const profile = await getLineUserProfile(userId);
  const detectedLang = normalizeLineLang(profile?.language) || "en";
  const nowIso = new Date().toISOString();

  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from("line_users")
        .select("line_user_id, first_order_coupon_code, source")
        .eq("line_user_id", userId)
        .maybeSingle();

      const couponCode = existing?.first_order_coupon_code || buildLineWelcomeCouponTag(userId);

      const payloadWithLang: Record<string, any> = {
        line_user_id: userId,
        display_name: profile?.displayName ?? null,
        picture_url: profile?.pictureUrl ?? null,
        is_following: true,
        first_order_coupon_code: couponCode,
        source: existing?.source || source,
        preferred_lang: detectedLang,
        last_interaction_at: nowIso,
        updated_at: nowIso
      };

      const { error } = await supabase
        .from("line_users")
        .upsert(payloadWithLang, { onConflict: "line_user_id" });

      // Graceful fallback if preferred_lang migration hasn't been executed yet
      if (error && /preferred_lang/i.test(error.message)) {
        delete payloadWithLang.preferred_lang;
        await supabase.from("line_users").upsert(payloadWithLang, { onConflict: "line_user_id" });
      } else if (error) {
        console.warn("[LINE Webhook] Supabase upsert error on follow:", error.message);
      }
    } catch (err) {
      console.warn("[LINE Webhook] Exception upserting line_users on follow:", err);
    }
  }

  return { profile, detectedLang };
}

async function markLineUserUnfollowed(userId: string) {
  const supabase = getLineSupabaseClient();
  if (!supabase) return;

  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase
      .from("line_users")
      .update({
        is_following: false,
        last_interaction_at: nowIso,
        updated_at: nowIso
      })
      .eq("line_user_id", userId);

    if (error) {
      console.warn("[LINE Webhook] Supabase update error on unfollow:", error.message);
    }
  } catch (err) {
    console.warn("[LINE Webhook] Exception updating line_users on unfollow:", err);
  }
}

async function touchLineUserInteraction(userId: string) {
  const supabase = getLineSupabaseClient();
  if (!supabase) return;

  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase
      .from("line_users")
      .upsert(
        {
          line_user_id: userId,
          is_following: true,
          last_interaction_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: "line_user_id" }
      );

    if (error) {
      console.warn("[LINE Webhook] Supabase touch error:", error.message);
    }
  } catch (err) {
    console.warn("[LINE Webhook] Exception touching line_users:", err);
  }
}

async function buildIntentReply(intent: LineIntent, lang: LineLang, seed?: string) {
  switch (intent) {
    case "menu":
      return buildMenuOrderFlexMessage(lang, pickHeroDish(seed));
    case "delivery":
      return buildDeliveryInfoFlexMessage(lang);
    case "hours": {
      const status = await getLivePizzaServiceStatus();
      return buildHoursStatusFlexMessage(lang, status);
    }
    case "promo":
      return buildPromoFlexMessage(lang, pickHeroDish(seed));
    case "payment":
      return buildPaymentFlexMessage(lang);
    case "reserve":
      return buildTableReservationFlexMessage(lang);
    case "lang_picker":
      return buildLanguagePickerFlexMessage(lang);
  }
}

export async function handleLineWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method === "GET" || req.method === "HEAD") {
    return res.status(200).json({ status: "LINE Webhook Ready" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const signatureHeader = req.headers["x-line-signature"];
  const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  const rawBody = await readRawBody(req);

  if (!verifyLineSignature(rawBody, signature)) {
    console.warn("[LINE Webhook] Invalid or missing x-line-signature.");
    return res.status(401).json({ error: "Invalid LINE signature" });
  }

  let body: any = req.body;
  if (!body || typeof body === "string" || Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }
  }

  const events: any[] = Array.isArray(body?.events) ? body.events : [];

  for (const event of events) {
    try {
      const eventType = String(event?.type || "");
      const userId = String(event?.source?.userId || "");
      const replyToken = String(event?.replyToken || "");

      if (eventType === "follow" && userId) {
        const sourceParam = String(req.query?.source || "organic");
        const { profile, detectedLang } = await upsertLineUserOnFollow(userId, sourceParam);
        if (replyToken) {
          await sendLineReply(replyToken, [
            buildWelcomeFlexMessage(detectedLang, profile?.displayName, pickHeroDish())
          ]);
        }
      } else if (eventType === "unfollow" && userId) {
        await markLineUserUnfollowed(userId);
      } else if (eventType === "postback" && userId) {
        await touchLineUserInteraction(userId);
        const rawData = String(event?.postback?.data || "");
        const params = new URLSearchParams(rawData);
        const action = params.get("action") || "";

        if (action === "set_lang") {
          const newLang = normalizeLineLang(params.get("lang")) || "en";
          await saveUserPreferredLang(userId, newLang);
          if (replyToken) {
            await sendLineReply(replyToken, [
              buildMenuOrderFlexMessage(newLang, pickHeroDish())
            ]);
          }
        } else if (
          ["menu", "delivery", "hours", "promo", "payment", "reserve", "lang_picker"].includes(action) &&
          replyToken
        ) {
          const lang = await resolveUserLang(userId);
          const replyMsg = await buildIntentReply(action as LineIntent, lang);
          await sendLineReply(replyToken, [replyMsg]);
        }
      } else if (eventType === "message" && userId) {
        await touchLineUserInteraction(userId);
        const messageType = String(event?.message?.type || "");
        if (messageType === "text" && replyToken) {
          const text = String(event?.message?.text || "");
          const intent = classifyTextIntent(text);
          if (intent) {
            const lang = await resolveUserLang(userId, { text });
            const replyMsg = await buildIntentReply(intent, lang);
            await sendLineReply(replyToken, [replyMsg]);
          }
          // Non-matching free text is intentionally left silent so staff can reply personally in LINE OA Manager.
        }
      }
    } catch (eventErr) {
      console.error("[LINE Webhook] Event processing error:", eventErr);
    }
  }

  return res.status(200).json({ ok: true, processed: events.length });
}
