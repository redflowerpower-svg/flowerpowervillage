import { VercelRequest, VercelResponse } from "@vercel/node";
import {
  buildLineWelcomeCouponTag,
  buildOrderQuickFlexMessage,
  buildWelcomeFlexMessage,
  getLineSupabaseClient,
  getLineUserProfile,
  sendLineReply,
  verifyLineSignature
} from "../_helpers/line-messaging.js";

/**
 * Resolves the raw request body string for LINE HMAC-SHA256 verification.
 * Prefers untouched Buffer/string; falls back to JSON.stringify if pre-parsed by runtime.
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

function classifyKeyword(text: string): "menu" | "delivery" | "hours" | null {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return null;

  if (
    /menu|เมนู|ordina|order|สั่ง|พิซซ่า|pizza|ราคา|price|promo|ลด|coupon|คูปอง/.test(normalized)
  ) {
    return "menu";
  }

  if (
    /consegna|delivery|ส่ง|ค่าส่ง|ฟรี|free|rider|ไรเดอร์|lineman|line man/.test(normalized)
  ) {
    return "delivery";
  }

  if (
    /orari|ora|aperto|chiuso|open|close|hour|time|เปิด|ปิด|กี่โมง|แผนที่|ที่อยู่|location|address|map|เบอร์|โทร/.test(normalized)
  ) {
    return "hours";
  }

  return null;
}

async function upsertLineUserOnFollow(userId: string, source = "organic") {
  const supabase = getLineSupabaseClient();
  const profile = await getLineUserProfile(userId);
  const nowIso = new Date().toISOString();

  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from("line_users")
        .select("line_user_id, first_order_coupon_code, source")
        .eq("line_user_id", userId)
        .maybeSingle();

      const couponCode = existing?.first_order_coupon_code || buildLineWelcomeCouponTag(userId);

      const payload = {
        line_user_id: userId,
        display_name: profile?.displayName ?? null,
        picture_url: profile?.pictureUrl ?? null,
        is_following: true,
        first_order_coupon_code: couponCode,
        source: existing?.source || source,
        last_interaction_at: nowIso,
        updated_at: nowIso
      };

      const { error } = await supabase
        .from("line_users")
        .upsert(payload, { onConflict: "line_user_id" });

      if (error) {
        console.warn("[LINE Webhook] Supabase upsert error on follow:", error.message);
      }
    } catch (err) {
      console.warn("[LINE Webhook] Exception upserting line_users on follow:", err);
    }
  }

  return profile;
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

  // Process events sequentially inside fail-safe try/catch so LINE always gets 200 OK
  for (const event of events) {
    try {
      const eventType = String(event?.type || "");
      const userId = String(event?.source?.userId || "");
      const replyToken = String(event?.replyToken || "");

      if (eventType === "follow" && userId) {
        const sourceParam = String(req.query?.source || "organic");
        const profile = await upsertLineUserOnFollow(userId, sourceParam);
        if (replyToken) {
          await sendLineReply(replyToken, [buildWelcomeFlexMessage(profile?.displayName)]);
        }
      } else if (eventType === "unfollow" && userId) {
        await markLineUserUnfollowed(userId);
      } else if (eventType === "message" && userId) {
        await touchLineUserInteraction(userId);

        const messageType = String(event?.message?.type || "");
        if (messageType === "text" && replyToken) {
          const text = String(event?.message?.text || "");
          const matched = classifyKeyword(text);
          if (matched) {
            await sendLineReply(replyToken, [buildOrderQuickFlexMessage(matched)]);
          }
        }
      }
    } catch (eventErr) {
      console.error("[LINE Webhook] Event processing error:", eventErr);
    }
  }

  return res.status(200).json({ ok: true, processed: events.length });
}
