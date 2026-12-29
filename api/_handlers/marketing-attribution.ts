import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

function getSupabaseAdmin() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_SERVICE_ROLE_KEY ||
    "";
  if (!supabaseUrl || !serviceRoleKey) return null;
  return createClient(supabaseUrl, serviceRoleKey);
}

function inferSourceChannel(promoCode: string, utmSource?: string | null): string {
  const utm = String(utmSource || "").trim().toLowerCase();
  const code = String(promoCode || "").trim().toUpperCase();

  if (utm.includes("map") || utm.includes("gbp") || code.startsWith("MAPS")) return "google_maps";
  if (utm.includes("google") || utm.includes("gads") || utm.includes("cpc") || code.startsWith("ADS")) return "google_ads";
  if (utm.includes("tiktok") || code.startsWith("TIKTOK")) return "tiktok";
  if (utm.includes("meta") || utm.includes("fb") || utm.includes("ig") || utm.includes("instagram") || utm.includes("facebook")) return "meta";
  if (code.startsWith("HOTEL")) return "hotel";
  if (code.startsWith("DINE")) return "dine_in";
  if (utm) return utm.slice(0, 40);
  return "direct";
}

export async function handleMarketingAttribution(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  if ((host.includes("localhost") || host.includes("127.0.0.1")) && req.body?.force !== true) {
    return res.status(200).json({ success: true, sandbox: true });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.status(500).json({ success: false, error: "Supabase service_role not configured" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const promoCode = String(body?.promoCode || "").trim().toUpperCase().slice(0, 64);
  const utmSource = body?.utmSource ? String(body.utmSource).trim().slice(0, 80) : null;
  const rawUtmMedium = body?.utmMedium ? String(body.utmMedium).trim().slice(0, 60) : null;
  const utmCampaign = body?.utmCampaign ? String(body.utmCampaign).trim().slice(0, 120) : null;

  const allowedLangs = new Set(["EN", "TH", "IT", "DE", "ES", "FR", "RU", "ZH", "MY"]);
  const rawCustomerLang = String(body?.customerLang || "").trim().toUpperCase();
  const cleanLang = allowedLangs.has(rawCustomerLang) ? rawCustomerLang : "";
  const baseMedium = rawUtmMedium || (cleanLang ? "direct" : null);
  const utmMedium =
    cleanLang && baseMedium && !baseMedium.includes("|lang:")
      ? `${baseMedium}|lang:${cleanLang}`.slice(0, 80)
      : baseMedium;

  if (!promoCode && !utmSource && !utmCampaign) {
    return res.status(400).json({ success: false, error: "promoCode or utm parameter required" });
  }

  const brand = String(body?.brand || "pizza").toLowerCase() === "village" ? "village" : "pizza";
  const rawOrderType = String(body?.orderType || "delivery").toLowerCase();
  const orderType =
    rawOrderType === "takeaway" || rawOrderType === "pickup"
      ? "pickup"
      : rawOrderType === "dine_in" || rawOrderType === "hotel"
      ? rawOrderType
      : "delivery";

  const subtotalThb = Math.max(0, Number(body?.subtotalThb) || 0);
  const discountThb = Math.max(0, Number(body?.discountThb) || 0);
  const netTotalThb = Math.max(0, Number(body?.netTotalThb) || Math.max(0, subtotalThb - discountThb));
  const orderRef = body?.orderRef ? String(body.orderRef).trim().slice(0, 80) : null;
  const sourceChannel = inferSourceChannel(promoCode, utmSource);

  try {
    const { data, error } = await supabase
      .from("promo_attribution_events")
      .insert([
        {
          brand,
          promo_code: promoCode || "UTM_ONLY",
          source_channel: sourceChannel,
          order_ref: orderRef,
          order_type: orderType,
          subtotal_thb: subtotalThb,
          discount_thb: discountThb,
          net_total_thb: netTotalThb,
          utm_source: utmSource,
          utm_medium: utmMedium,
          utm_campaign: utmCampaign
        }
      ])
      .select("id")
      .single();

    if (error) {
      console.warn("[MarketingAttribution] Insert error:", error.message);
      return res.status(500).json({ success: false, error: error.message });
    }

    return res.status(200).json({ success: true, id: data?.id, sourceChannel });
  } catch (err: any) {
    console.warn("[MarketingAttribution] Exception:", err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || "Unexpected error" });
  }
}
