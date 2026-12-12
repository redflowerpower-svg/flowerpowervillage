import crypto from "crypto";
import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import {
  getPrivateOffer,
  savePrivateOffer,
  PrivateBookingOffer
} from "../_helpers/private-offers.js";

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  return url && key ? createClient(url, key) : null;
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

  // GET: Public read by token for PrivateOfferPage
  if (req.method === "GET") {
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
        breakfastCount: offer.breakfastCount,
        breakfastUnitPrice: offer.breakfastUnitPrice,
        totalAmount: offer.totalAmount,
        depositPercent: offer.depositPercent,
        depositAmount: offer.depositAmount,
        notes: offer.notes || "",
        status: effectiveStatus,
        expiresAt: offer.expiresAt
      }
    });
  }

  // POST: Protected creation of a new private offer
  if (req.method === "POST") {
    const authHeader = String(req.headers.authorization || "");
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    const adminSecret = process.env.ADMIN_API_SECRET || "";

    if (!bearer || (bearer !== serviceKey && (!adminSecret || bearer !== adminSecret))) {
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
      breakfastCount = 0,
      breakfastUnitPrice = 150,
      depositPercent = 30,
      replacesOctorateId = null,
      notes = "",
      expiresInDays = 14
    } = body || {};

    if (!guestName || !guestEmail || !accommodationId || !roomName || !checkIn || !checkOut || !roomBaseNightly) {
      return res.status(400).json({ error: "Missing required fields for private offer" });
    }

    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const nights = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));

    const baseNightly = Number(roomBaseNightly);
    const discPct = Number(discountPercent);
    const discountedNightly = Math.round(baseNightly * (1 - discPct / 100));
    const roomTotal = discountedNightly * nights;
    const breakfastTotal = Number(breakfastCount) * Number(breakfastUnitPrice) * nights;
    const totalAmount = roomTotal + breakfastTotal;
    const depPct = Number(depositPercent);
    const depositAmount = Math.round(totalAmount * (depPct / 100));

    const token = crypto.randomBytes(12).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + Number(expiresInDays) * 24 * 60 * 60 * 1000).toISOString();

    const offer: PrivateBookingOffer = {
      token,
      guestName: String(guestName).trim(),
      guestEmail: String(guestEmail).trim(),
      guestPhone: String(guestPhone || "").trim(),
      accommodationId: Number(accommodationId),
      roomName: String(roomName).trim(),
      checkIn: String(checkIn).slice(0, 10),
      checkOut: String(checkOut).slice(0, 10),
      nights,
      adults: Number(adults),
      children: Number(children),
      roomBaseNightly: baseNightly,
      discountPercent: discPct,
      roomDiscountedNightly: discountedNightly,
      breakfastCount: Number(breakfastCount),
      breakfastUnitPrice: Number(breakfastUnitPrice),
      totalAmount,
      depositPercent: depPct,
      depositAmount,
      replacesOctorateId: replacesOctorateId ? String(replacesOctorateId) : null,
      notes: String(notes || ""),
      status: "active",
      expiresAt,
      createdAt: now.toISOString()
    };

    await savePrivateOffer(offer, supabase);

    const origin = String(body.origin || "https://flowerpower-phayam.com").replace(/\/$/, "");
    return res.status(200).json({
      success: true,
      offer,
      url: `${origin}/village/offer/${token}`
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
