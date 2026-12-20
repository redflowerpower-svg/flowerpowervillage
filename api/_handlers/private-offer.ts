import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import {
  getPrivateOffer,
  savePrivateOffer,
  listPrivateOffers,
  cancelPrivateOffer,
  createPrivateOfferRecord
} from "../_helpers/private-offers.js";
import { sendDepartmentTelegramMessage } from "../_helpers/telegram.js";

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  return url && key ? createClient(url, key) : null;
}

async function isAuthorizedStaff(req: VercelRequest, supabase: any): Promise<boolean> {
  const authHeader = String(req.headers.authorization || "");
  const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return false;

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const adminSecret = process.env.ADMIN_API_SECRET || "";
  if ((serviceKey && bearer === serviceKey) || (adminSecret && bearer === adminSecret)) {
    return true;
  }

  try {
    const { data, error } = await supabase.auth.getUser(bearer);
    return !error && Boolean(data?.user);
  } catch {
    return false;
  }
}

export async function handlePrivateOffer(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.status(500).json({ error: "Database configuration missing" });
  }

  // GET: List offers (staff) or read single offer by token (public)
  if (req.method === "GET") {
    if (req.query.action === "list") {
      if (!(await isAuthorizedStaff(req, supabase))) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      const offers = await listPrivateOffers(supabase, 30);
      return res.status(200).json({ success: true, offers });
    }

    const token = String(req.query.token || "").trim();
    if (!token) {
      return res.status(400).json({ error: "Missing offer token" });
    }

    const offer = await getPrivateOffer(token, supabase);
    if (!offer) {
      return res.status(404).json({ error: "Private offer not found" });
    }

    const isExpired = offer.expiresAt && new Date(offer.expiresAt).getTime() < Date.now();
    const effectiveStatus = offer.status === "active" && isExpired ? "expired" : offer.status;

    return res.status(200).json({
      success: true,
      offer: {
        token: offer.token,
        guestName: offer.guestName,
        guestEmail: offer.guestEmail,
        guestPhone: offer.guestPhone || "",
        accommodationId: offer.accommodationId,
        roomName: offer.roomName,
        checkIn: offer.checkIn,
        checkOut: offer.checkOut,
        nights: offer.nights,
        adults: offer.adults,
        children: offer.children,
        roomBaseNightly: offer.roomBaseNightly,
        discountPercent: offer.discountPercent,
        roomDiscountedNightly: offer.roomDiscountedNightly,
        extraGuestNightly: offer.extraGuestNightly || 0,
        extraAC: Boolean(offer.extraAC),
        acNightlyPrice: offer.acNightlyPrice || 0,
        breakfastCount: offer.breakfastCount,
        breakfastUnitPrice: offer.breakfastUnitPrice,
        segments: offer.segments && offer.segments.length > 0 ? offer.segments : undefined,
        totalAmount: offer.totalAmount,
        depositPercent: offer.depositPercent,
        depositAmount: offer.depositAmount,
        notes: offer.notes || "",
        status: effectiveStatus,
        expiresAt: offer.expiresAt
      }
    });
  }

  // POST: Protected creation or cancellation of a private offer
  if (req.method === "POST") {
    if (!(await isAuthorizedStaff(req, supabase))) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: "Invalid JSON body" });
      }
    }

    if (body?.action === "cancel" && body?.token) {
      const updated = await cancelPrivateOffer(String(body.token), supabase);
      if (!updated) {
        return res.status(404).json({ error: "Private offer not found" });
      }
      return res.status(200).json({ success: true, offer: updated });
    }

    const {
      guestName,
      guestEmail,
      guestPhone = "",
      accommodationId,
      roomName,
      checkIn,
      checkOut,
      adults = 2,
      children = 0,
      roomBaseNightly,
      discountPercent = 10,
      extraGuestNightly = 0,
      useWebsiteExtraGuestFee = false,
      extraAC = false,
      acNightlyPrice,
      breakfastCount = 0,
      breakfastUnitPrice = 150,
      segments,
      depositPercent = 30,
      replacesOctorateId = null,
      notes = "",
      expiresInDays = 14,
      notifyTelegram = true
    } = body || {};

    const hasSegments = Array.isArray(segments) && segments.length >= 2;
    if (!guestName || !guestEmail || (!hasSegments && (!accommodationId || !roomName || !checkIn || !checkOut || !roomBaseNightly))) {
      return res.status(400).json({ error: "Missing required fields for private offer" });
    }

    const offer = createPrivateOfferRecord({
      guestName,
      guestEmail,
      guestPhone,
      accommodationId: Number(accommodationId || (hasSegments ? segments[0].accommodationId : 0)),
      roomName: roomName || (hasSegments ? segments[0].roomName : ""),
      checkIn: checkIn || (hasSegments ? segments[0].checkIn : ""),
      checkOut: checkOut || (hasSegments ? segments[segments.length - 1].checkOut : ""),
      adults: Number(adults),
      children: Number(children),
      roomBaseNightly: Number(roomBaseNightly || (hasSegments ? segments[0].roomBaseNightly : 0)),
      discountPercent: Number(discountPercent),
      extraGuestNightly: extraGuestNightly !== undefined ? Number(extraGuestNightly) : undefined,
      useWebsiteExtraGuestFee: Boolean(useWebsiteExtraGuestFee),
      extraAC: Boolean(extraAC),
      acNightlyPrice: acNightlyPrice !== undefined ? Number(acNightlyPrice) : undefined,
      breakfastCount: Number(breakfastCount),
      breakfastUnitPrice: Number(breakfastUnitPrice),
      segments: hasSegments ? segments : undefined,
      depositPercent: Number(depositPercent),
      replacesOctorateId: replacesOctorateId ? String(replacesOctorateId) : null,
      notes: String(notes || ""),
      expiresInDays: Number(expiresInDays)
    });

    await savePrivateOffer(offer, supabase);

    const origin = String(body?.origin || "https://www.flowerpowervillage.com").replace(/\/$/, "");
    const url = `${origin}/village/offer/${offer.token}`;

    if (notifyTelegram !== false) {
      const staySummary = offer.segments && offer.segments.length >= 2
        ? offer.segments.map((s) => `🏡 <b>${s.roomName}</b> · ${s.checkIn} → ${s.checkOut} (${s.nights} notti)`).join("\n")
        : `🏡 <b>${offer.roomName}</b> · ${offer.checkIn} → ${offer.checkOut} (${offer.nights} notti)`;
      await sendDepartmentTelegramMessage(
        "village",
        `🎟️ <b>Nuovo Link Prenotazione Privata Creato</b>\n` +
          `👤 <b>${offer.guestName}</b> (${offer.guestEmail})\n` +
          `${staySummary}\n` +
          `💰 Totale: <b>${offer.totalAmount.toLocaleString("en")} THB</b> · Deposito ${offer.depositPercent}%: <b>${offer.depositAmount.toLocaleString("en")} THB</b>\n` +
          `🔗 <a href="${url}">${url}</a>`,
        { topic: "BOOKING_EDITOR" }
      ).catch(() => null);
    }

    return res.status(200).json({
      success: true,
      offer,
      url
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
