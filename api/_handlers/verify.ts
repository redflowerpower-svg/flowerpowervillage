import { VercelRequest, VercelResponse } from "@vercel/node";
import { stripe } from "../_helpers/stripe.js";
import { createClient } from "@supabase/supabase-js";
import { generateConfirmationPDF, sendConfirmationEmail } from "../_helpers/booking-confirmation.js";
import { executeAutoShieldForReservation } from "../_helpers/octorate-auto-shield.js";
import {
  claimPendingBookingForProcessingAsync,
  getPendingBookingAsync,
  updatePendingBookingStatusAsync,
  waitForPendingBookingResolutionAsync,
  PendingBookingRecord
} from "../_helpers/pending-bookings.js";
import { backupBookingToGoogleDrive, backupBookingPdfToGoogleDrive } from "../_helpers/booking-drive-backup.js";
import { resolveOctorateBookingTarget } from "../_helpers/octorate-booking-target.js";
import { mirrorReservationToStandby } from "../_helpers/octorate-jungle-mirror.js";
import { mirrorHubitatReservationToStandby } from "../_helpers/octorate-hubitat-mirror.js";
import { sendDepartmentTelegramMessage } from "../_helpers/telegram.js";
import { verifyLiveAvailabilityForCheckout } from "../_helpers/octorate-availability-guard.js";
import { getPrivateOffer, markPrivateOfferRedeemed } from "../_helpers/private-offers.js";
import { applyBulkPatchToGridCache } from "../_helpers/octorate-cache.js";
import {
  ALL_ACCOMMODATIONS_MAP,
  getCompanionRateId,
  getHubitatCompanionRateId,
  getHubitatTwinPairByRateId,
  getJungleTwinPairByRateId,
  HUBITAT_RATE_PAIRS,
  JUNGLE_RATE_PAIRS
} from "../_helpers/octorate-catalog.js";
import { clearOctorateGridCache } from "./octorate.js";
import * as https from "https";

function getLastOccupiedNightISO(checkIn: string, checkOut: string): string {
  const ci = String(checkIn || "").slice(0, 10);
  const co = String(checkOut || "").slice(0, 10);
  if (!co) return ci;
  const dt = new Date(`${co}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return ci;
  dt.setUTCDate(dt.getUTCDate() - 1);
  const lastNight = dt.toISOString().slice(0, 10);
  return ci && lastNight < ci ? ci : lastNight;
}

async function patchBookedRoomsInGridCache(
  sb: any,
  roomIds: Array<number | string | null | undefined>,
  checkIn: string,
  checkOut: string
): Promise<void> {
  if (!sb || !checkIn || !checkOut) return;
  const dateFrom = String(checkIn).slice(0, 10);
  const dateTo = getLastOccupiedNightISO(checkIn, checkOut);
  if (!dateFrom || !dateTo) return;

  const uniqueIds = new Set<number>();
  const addWithCompanions = (idNum: number) => {
    if (!Number.isFinite(idNum) || idNum <= 0) return;
    uniqueIds.add(idNum);
    const jComp = getCompanionRateId(idNum);
    if (jComp && jComp > 0) uniqueIds.add(jComp);
    const hComp = getHubitatCompanionRateId(idNum);
    if (hComp && hComp > 0) uniqueIds.add(hComp);
  };

  for (const raw of roomIds) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) continue;
    addWithCompanions(num);

    const jPair = getJungleTwinPairByRateId(num);
    if (jPair) {
      const targetKeys =
        jPair.key === "jvl" || jPair.key === "jvr"
          ? [jPair.key, "jv"]
          : jPair.key === "jv"
            ? ["jv", "jvl", "jvr"]
            : [jPair.key];
      for (const p of JUNGLE_RATE_PAIRS) {
        if (targetKeys.includes(p.key) && (p.isMother || p.isBe)) {
          addWithCompanions(p.fpvId);
          addWithCompanions(p.jungleId);
        }
      }
      continue;
    }

    const hPair = getHubitatTwinPairByRateId(num);
    if (hPair) {
      for (const p of HUBITAT_RATE_PAIRS) {
        if (p.key === hPair.key && (p.isMother || p.isBe)) {
          addWithCompanions(p.fpvId);
          addWithCompanions(p.hubitatId);
        }
      }
      continue;
    }

    const mapEntry = Object.values(ALL_ACCOMMODATIONS_MAP).find(
      (a) => a.motherId === num || a.ids.includes(String(num))
    );
    if (mapEntry) {
      addWithCompanions(mapEntry.motherId);
      if (mapEntry.ids[1]) addWithCompanions(Number(mapEntry.ids[1]));
    }
  }

  if (uniqueIds.size === 0) return;

  const blocks = Array.from(uniqueIds).map((room) => ({
    room,
    dateFrom,
    dateTo,
    values: { availability: 0, bookable: false }
  }));

  try {
    await applyBulkPatchToGridCache(sb, blocks, "direct-booking-confirmed");
  } catch (cachePatchErr) {
    console.warn("[Verify API] Grid cache immediate patch non-fatal warning:", cachePatchErr);
  }
}

// Robust HTTP POST using Node built-in https — avoids global fetch() issues in vercel dev on Windows
function httpsPost(url: string, body: object, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const payload = JSON.stringify(body);
    const options = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Content-Length": Buffer.byteLength(payload),
        ...headers
      },
      timeout: 20000
    };
    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => resolve({ status: res.statusCode || 0, body: data }));
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(new Error("Octorate request timed out after 20s")); });
    req.write(payload);
    req.end();
  });
}

// Initialize Supabase (use service role key to bypass RLS and read octorate_tokens)
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null as any;

export interface FinalizeBookingInput {
  sessionId: string;
  gateway: "ksher" | "stripe" | string;
  paymentIntentId?: string;
  metadata: Record<string, any>;
  websiteUrl?: string;
  skipEmail?: boolean;
  supabaseOverride?: any;
}

export interface FinalizeBookingResult {
  paid: boolean;
  alreadyProcessed?: boolean;
  overbookingBlocked?: boolean;
  stripeSessionId: string;
  paymentIntentId: string;
  octorateReservationId: string | null;
  octorateStructureId: string | null;
  octorateProductId: number | null;
  octorateStatus: string | null;
  octorateError: string | null;
  finalTotal: number;
  depositPaid: number;
  balanceDue: number;
  promoCode: string | null;
  discountAmount: number;
  bookingData: Record<string, any>;
}

/**
 * Core idempotent booking finalizer shared between:
 *  - Frontend redirect verification (`/api/verify-checkout-session`)
 *  - Ksher server-to-server webhook (`/api/payments-admin?action=ksher-notify`)
 *
 * Guarantees:
 *  1. Dynamic multi-structure Octorate routing (`366879`, `807324`, `619403`) + active Jungle source
 *  2. Automatic fallback from BE Rate Plan ID to Mother ID if Octorate rejects a derived product
 *  3. Immediate Jungle standby mirror + Auto-Shield closure of derived OTA rates
 *  4. Cross-lambda idempotency via Supabase (`pending_booking_<sessionId>`)
 *  5. Immediate red Telegram alert (`ALERTS_OVERBOOKING`) if Octorate creation fails for any reason
 */
export async function finalizeWebsiteBooking(input: FinalizeBookingInput): Promise<FinalizeBookingResult> {
  const sb = input.supabaseOverride || supabase;
  const { sessionId, metadata } = input;
  const isKsher = input.gateway === "ksher" || sessionId.startsWith("FPBK");
  const isStripe = input.gateway === "stripe" || sessionId.startsWith("cs_");
  const isPaypal = input.gateway === "paypal";
  const gatewayLabel = isKsher ? "Ksher" : isPaypal ? "PayPal" : "Stripe";
  const gatewayNotesLabel = isKsher ? "Ksher (PromptPay/Card)" : isPaypal ? "PayPal" : "Stripe";
  const channelLabelEn = `Website Direct (${gatewayLabel})`;
  const channelLabelIt = `Sito Web Diretto (${gatewayLabel})`;
  const paymentIntentId = input.paymentIntentId || (isKsher ? `KSHER-${sessionId}` : "");

  const {
    accommodationId,
    accommodationName,
    checkIn,
    checkOut,
    guests,
    guestName,
    guestEmail,
    guestPhone,
    extraBreakfast,
    extraAC,
    totalPrice,
    depositPaid,
    balanceDue
  } = metadata;

  const finalTotalAmt = Number(metadata?.grandTotal || metadata?.finalTotal || metadata?.totalPrice || totalPrice || 0);
  const depositPaidAmt = Number(metadata?.depositAmount || metadata?.depositPaid || depositPaid || Math.round(finalTotalAmt * 0.3));
  const balanceDueAmt = Number(metadata?.balanceDue || balanceDue || (finalTotalAmt - depositPaidAmt));
  const promoCodeVal = metadata?.promoCode || null;
  const discountAmountVal = Number(metadata?.discountAmount || metadata?.promoDiscountAmount || 0);

  const buildBookingData = () => ({
    accommodationId: Number(accommodationId),
    accommodationName: accommodationName || metadata?.roomName || "",
    checkIn,
    checkOut,
    guests: Number(guests || 1),
    guestName,
    guestEmail,
    guestPhone,
    extraBreakfast: extraBreakfast === "true" || extraBreakfast === true,
    extraAC: extraAC === "true" || extraAC === true,
    totalPrice: finalTotalAmt,
    depositPaid: depositPaidAmt,
    balanceDue: balanceDueAmt,
    finalTotal: finalTotalAmt,
    promoCode: promoCodeVal,
    discountAmount: discountAmountVal
  });

  // 0. Cross-lambda idempotency check (for Ksher & Stripe)
  if (metadata?.emailSent === "true" && metadata?.octorateReservationId) {
    console.log(`[Verify API] Session ${sessionId} already verified via Stripe metadata.`);
    return {
      paid: true,
      alreadyProcessed: true,
      stripeSessionId: sessionId,
      paymentIntentId,
      octorateReservationId: metadata.octorateReservationId,
      octorateStructureId: metadata.octorateStructureId || null,
      octorateProductId: Number(accommodationId) || null,
      octorateStatus: "confirmed",
      octorateError: null,
      finalTotal: finalTotalAmt,
      depositPaid: depositPaidAmt,
      balanceDue: balanceDueAmt,
      promoCode: promoCodeVal,
      discountAmount: discountAmountVal,
      bookingData: buildBookingData()
    };
  }

  const buildResolvedResult = (rec: PendingBookingRecord) => {
    const isBlocked = rec.status === "overbooking_blocked";
    const isProcessing = rec.status === "processing";
    return {
      paid: true,
      alreadyProcessed: !isProcessing,
      ...(isBlocked ? { overbookingBlocked: true } : {}),
      ...(isProcessing ? { processing: true } : {}),
      stripeSessionId: sessionId,
      paymentIntentId,
      octorateReservationId: rec.octorateReservationId || null,
      octorateStructureId: rec.octorateStructureId || null,
      octorateProductId: Number(accommodationId) || null,
      octorateStatus: rec.status || (rec.octorateReservationId ? "confirmed" : "processing"),
      octorateError: rec.octorateError || null,
      finalTotal: finalTotalAmt,
      depositPaid: depositPaidAmt,
      balanceDue: balanceDueAmt,
      promoCode: promoCodeVal,
      discountAmount: discountAmountVal,
      bookingData: buildBookingData()
    };
  };

  const existingRecord = sb ? await getPendingBookingAsync(sessionId, sb) : null;
  const effectiveOfferToken = String(metadata?.offerToken || existingRecord?.offerToken || "").trim();
  const effectiveReplacesOctorateId = String(metadata?.replacesOctorateId || existingRecord?.replacesOctorateId || "").trim();
  const effectiveAcType = String(metadata?.acType || existingRecord?.acType || "");
  const effectiveAcPricePerNight = Number(metadata?.acPricePerNight ?? existingRecord?.acPricePerNight ?? 0) || undefined;
  const effectiveAcTotal = Number(metadata?.acTotal ?? existingRecord?.acTotal ?? 0) || undefined;

  let prefetchedPrivateOffer: any = null;
  let allowRetryOverbookingBlocked = false;

  if (existingRecord?.status === "confirmed" && existingRecord.octorateReservationId) {
    console.log(`[Verify API] Session ${sessionId} already finalized on Octorate (#${existingRecord.octorateReservationId}). Returning cached result.`);
    return buildResolvedResult(existingRecord);
  }

  if (existingRecord?.status === "overbooking_blocked") {
    if (effectiveOfferToken && sb) {
      prefetchedPrivateOffer = await getPrivateOffer(effectiveOfferToken, sb).catch(() => null);
      if (prefetchedPrivateOffer && prefetchedPrivateOffer.status === "active") {
        allowRetryOverbookingBlocked = true;
        console.warn(`[Verify API] Self-healing stale overbooking_blocked for active private offer ${effectiveOfferToken} (session ${sessionId}).`);
      }
    }
    if (!allowRetryOverbookingBlocked) {
      console.log(`[Verify API] Session ${sessionId} already marked overbooking_blocked. Returning cached result.`);
      return buildResolvedResult(existingRecord);
    }
  }

  if (sb) {
    const claim = await claimPendingBookingForProcessingAsync(
      sessionId,
      sb,
      {
        gateway: input.gateway || (isKsher ? "ksher" : "stripe"),
        accommodationId: Number(accommodationId || 0),
        accommodationName: accommodationName || metadata?.roomName || "",
        checkIn,
        checkOut,
        nights: Number(metadata?.nights || 1),
        guests: Number(guests || 1),
        guestName,
        guestEmail,
        guestPhone,
        extraBreakfast: extraBreakfast === true || extraBreakfast === "true",
        extraAC: extraAC === true || extraAC === "true",
        acType: effectiveAcType || undefined,
        acPricePerNight: effectiveAcPricePerNight,
        acTotal: effectiveAcTotal,
        grandTotal: finalTotalAmt,
        depositAmount: depositPaidAmt,
        balanceDue: balanceDueAmt,
        promoCode: promoCodeVal,
        discountAmount: discountAmountVal,
        offerToken: effectiveOfferToken || null,
        replacesOctorateId: effectiveReplacesOctorateId || null,
        lang: metadata?.lang || "EN",
        origin: input.websiteUrl
      },
      { allowRetryOverbookingBlocked }
    );

    if (!claim.acquired) {
      const existing = claim.existing;
      if (existing && (existing.status === "confirmed" && existing.octorateReservationId || existing.status === "overbooking_blocked")) {
        console.log(`[Verify API] Lock skipped for ${sessionId}; already resolved as ${existing.status}.`);
        return buildResolvedResult(existing);
      }

      console.log(`[Verify API] Concurrent request detected for ${sessionId}; waiting for active processor...`);
      const resolved = await waitForPendingBookingResolutionAsync(sessionId, sb, 15000);
      if (resolved) {
        return buildResolvedResult(resolved);
      }
      return {
        paid: true,
        processing: true,
        stripeSessionId: sessionId,
        paymentIntentId,
        octorateReservationId: null,
        octorateStructureId: null,
        octorateProductId: Number(accommodationId) || null,
        octorateStatus: "processing",
        octorateError: null,
        finalTotal: finalTotalAmt,
        depositPaid: depositPaidAmt,
        balanceDue: balanceDueAmt,
        promoCode: promoCodeVal,
        discountAmount: discountAmountVal,
        bookingData: buildBookingData()
      };
    }
  }

  // 1. Resolve exact Octorate structure & product ID dynamically (handles 366879, 807324, 619403 + active Jungle source)
  const target = await resolveOctorateBookingTarget(
    accommodationId,
    sb,
    accommodationName || metadata?.roomName || ""
  );

  // 1a. 🛡️ BARRIERA 3 (PRE-INSERT RACE CONDITION GATE):
  // Verifica live su Octorate prima di forzare POST /reservation/{structureId}.
  // Bypass controllato SOLO se la prenotazione proviene da un'offerta privata che sostituisce un'occupazione esistente.
  let skipPreInsertForPrivateOffer = false;
  let privateOfferForSplit: any = null;
  if (effectiveOfferToken && sb) {
    const offer = prefetchedPrivateOffer || await getPrivateOffer(effectiveOfferToken, sb).catch(() => null);
    if (offer && offer.status === "active") {
      skipPreInsertForPrivateOffer = true;
      privateOfferForSplit = offer;
      console.log(`[Verify API] 🎟️ Controlled overbooking bypass for private offer ${offer.token} (replacing #${effectiveReplacesOctorateId || offer.replacesOctorateId || 'manual_block'})`);
    }
  }

  const preInsertGuard = skipPreInsertForPrivateOffer
    ? { ok: true as const, statusCode: 200 }
    : await verifyLiveAvailabilityForCheckout({
        accommodationId,
        roomNameHint: target.roomName || accommodationName || metadata?.roomName || "",
        checkIn,
        checkOut,
        lang: metadata?.lang || "EN",
        supabaseAdmin: sb,
        excludeSessionId: sessionId,
        skipSoftHoldCheck: true
      });

  if (!preInsertGuard.ok && preInsertGuard.statusCode === 409) {
    const latestRec = sb ? await getPendingBookingAsync(sessionId, sb) : null;
    if (latestRec?.status === "confirmed" && latestRec.octorateReservationId) {
      console.log(`[Verify API] Session ${sessionId} already confirmed (#${latestRec.octorateReservationId}) before 409 guard check.`);
      return buildResolvedResult(latestRec);
    }

    const conflictDetail = preInsertGuard.conflictingReservation
      ? `Conflitto con prenotazione #${preInsertGuard.conflictingReservation.id} (${preInsertGuard.conflictingReservation.channelName}, ${preInsertGuard.conflictingReservation.roomName}, ${preInsertGuard.conflictingReservation.checkIn} → ${preInsertGuard.conflictingReservation.checkOut} su struttura ${preInsertGuard.conflictingReservation.structureId})`
      : (preInsertGuard.reason || "Date risultate occupate su Octorate durante il pagamento");

    console.error(`[Verify API] 🚨 OVERBOOKING BLOCKED PRE-INSERT for session ${sessionId}: ${conflictDetail}`);

    try {
      const alertLines = [
        `🚨 <b>OVERBOOKING BLOCCATO AUTOMATICO — PAGAMENTO GIA' INCASSATO!</b>`,
        ``,
        `🛡️ <b>Il sistema ha impedito la creazione della doppia prenotazione su Octorate.</b>`,
        `⚠️ <b>AZIONE IMMEDIATA RICHIESTA:</b> Contattare subito l'ospite per rimborso o proposta di alloggio alternativo!`,
        ``,
        `👤 <b>Ospite:</b> ${guestName || "-"}`,
        `📧 <b>Email:</b> ${guestEmail || "-"}`,
        `📞 <b>Telefono:</b> ${guestPhone || "-"}`,
        `🏡 <b>Alloggio richiesto:</b> ${target.roomName || accommodationName || `#${accommodationId}`} (Struttura ${target.structureId})`,
        `📅 <b>Soggiorno:</b> ${checkIn} → ${checkOut}`,
        `💰 <b>Caparra Incassata:</b> ${depositPaidAmt.toLocaleString("en")} ฿ | <b>Totale:</b> ${finalTotalAmt.toLocaleString("en")} ฿`,
        `🧾 <b>Sessione Gateway:</b> <code>${sessionId}</code> (${gatewayLabel})`,
        ...(effectiveOfferToken ? [`🎟️ <b>Offerta Privata:</b> <code>${effectiveOfferToken}</code> (stato: ${prefetchedPrivateOffer?.status || 'verifica richiesta'})`] : []),
        `⚡ <b>Motivo Blocco:</b> ${conflictDetail}`
      ];
      await sendDepartmentTelegramMessage("village", alertLines.join("\n"), { topic: "ALERTS_OVERBOOKING", isCritical: true });
    } catch (tgErr) {
      console.error("[Verify API] Failed to send overbooking-blocked Telegram alert:", tgErr);
    }

    if (sb) {
      const blockedRecord = await updatePendingBookingStatusAsync(
        sessionId,
        {
          status: "overbooking_blocked",
          octorateReservationId: null,
          octorateStructureId: target.structureId,
          octorateError: conflictDetail
        },
        sb
      );
      if (blockedRecord) {
        await backupBookingToGoogleDrive(blockedRecord, sb).catch(() => null);
      }
    }

    return {
      paid: true,
      overbookingBlocked: true,
      stripeSessionId: sessionId,
      paymentIntentId,
      octorateReservationId: null,
      octorateStructureId: target.structureId,
      octorateProductId: target.productId,
      octorateStatus: "overbooking_blocked",
      octorateError: conflictDetail,
      finalTotal: finalTotalAmt,
      depositPaid: depositPaidAmt,
      balanceDue: balanceDueAmt,
      promoCode: promoCodeVal,
      discountAmount: discountAmountVal,
      bookingData: buildBookingData()
    };
  }

  let octorateReservationId: string | null = null;
  let octorateStatus: string | null = null;
  let octorateError: string | null = null;
  let usedProductId: number = target.productId;

  try {
    const { data: tokenData } = sb
      ? await sb.from("octorate_tokens").select("access_token, refresh_token").eq("id", "singleton").maybeSingle()
      : { data: null };

    if (tokenData?.access_token) {
      const OCTORATE_API_BASE = "https://api.octorate.com/connect/rest/v1";
      const now = new Date().toISOString();
      const [givenName, ...lastNameParts] = String(guestName || "Guest Guest").trim().split(/\s+/);
      const familyName = lastNameParts.join(" ") || "Guest";
      const totalGuest = Number(guests || 1);

      const guestsList = [{
        type: "BOOKER",
        givenName,
        familyName,
        email: guestEmail || "",
        phone: guestPhone || "",
        checkin: checkIn,
        checkout: checkOut,
        sex: "MALE"
      }];

      const sessionSuffix = sessionId.replace(/^cs_test_|^cs_/, "");
      const refer = (Date.now().toString(36).substring(0, 8) + sessionSuffix.slice(-17)).substring(0, 25);

      const computedDays = (checkIn && checkOut)
        ? Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)))
        : 1;
      const stayNights = Number(metadata?.nights || computedDays || 1);
      const discountPct = Number(metadata?.discountPercent || 0);
      const hasAC = extraAC === "true" || extraAC === true;
      const hasBreakfast = extraBreakfast === "true" || extraBreakfast === true;
      const numGuests = Number(guests || 1);
      const breakfastCount = hasBreakfast ? numGuests * stayNights : 0;
      const promoCode = metadata?.promoCode || "";
      const discountType = metadata?.discountType || "";
      const discountValue = metadata?.discountValue || "0";
      const promoDiscountAmount = Number(metadata?.promoDiscountAmount || metadata?.discountAmount || 0);
      const directDiscountAmount = Number(metadata?.directDiscountAmount || 0);

      let discountLine = "";
      let promoLine = "";

      if (promoCode) {
        const formattedDisc = discountType === "percentage" ? `-${discountValue}%` : `-${discountValue} ฿`;
        discountLine = `Discount Applied    : EXCLUSIVE PROMO COUPON (${promoCode})`;
        promoLine = `Coupon Details      : ${promoCode} (${formattedDisc}, saved ${promoDiscountAmount.toLocaleString("en")} ฿)`;
      } else if (directDiscountAmount > 0 || discountPct > 0) {
        const savedStr = directDiscountAmount > 0 ? `saved ${directDiscountAmount.toLocaleString("en")} ฿` : `-${discountPct}%`;
        discountLine = `Discount Applied    : Standard Direct Stay Discount (${savedStr})`;
      } else {
        discountLine = `Discount Applied    : None`;
      }

      const formatDisplayDate = (dStr: string) => {
        if (!dStr) return "";
        const p = dStr.slice(0, 10).split(/[\/\-]/);
        return p.length === 3 && p[0].length === 4 ? `${p[2]}/${p[1]}/${p[0]}` : dStr;
      };

      const breakfastLine = hasBreakfast
        ? `Breakfast           : YES — ${breakfastCount} breakfast${breakfastCount !== 1 ? "s" : ""} (${numGuests} guest${numGuests !== 1 ? "s" : ""} × ${stayNights} night${stayNights !== 1 ? "s" : ""})`
        : `Breakfast           : No`;

      const acLine = hasAC
        ? `Air Conditioning    : YES — AC surcharge included`
        : `Air Conditioning    : No`;

      // Rule 28: 100% English, BALANCE DUE first, ฿ after figure, flush left
      const notesLines = [
        `FLOWER POWER VILLAGE — BOOKING SUMMARY`,
        `BALANCE DUE         : ${balanceDueAmt.toLocaleString("en")} ฿`,
        `Total Amount        : ${finalTotalAmt.toLocaleString("en")} ฿`,
        `Deposit Paid        : ${depositPaidAmt.toLocaleString("en")} ฿`,
        breakfastLine,
        acLine,
        `Stay                : ${stayNights} night${stayNights !== 1 ? "s" : ""} (${formatDisplayDate(checkIn)} → ${formatDisplayDate(checkOut)})`,
        discountLine
      ];
      if (promoLine) {
        notesLines.push(promoLine);
      }
      notesLines.push(
        `Gateway & Session   : ${gatewayNotesLabel} - ${sessionId}`,
        `-----------------------------------------------`
      );

      const privateNotes = notesLines.join("\n");

      const splitSegments = Array.isArray(privateOfferForSplit?.segments) && privateOfferForSplit.segments.length >= 2
        ? privateOfferForSplit.segments
        : null;
      const primaryCheckIn = splitSegments ? splitSegments[0].checkIn : checkIn;
      const primaryCheckOut = splitSegments ? splitSegments[0].checkOut : checkOut;
      const primaryRoomGross = splitSegments ? Number(splitSegments[0].subtotal) : finalTotalAmt;
      const primaryNotes = splitSegments
        ? `${privateNotes}\n[SPLIT-STAY 1/${splitSegments.length}] Full stay: ${splitSegments.map((s: any) => `${s.roomName} ${s.checkIn}→${s.checkOut}`).join(" | ")}`
        : privateNotes;

      const buildReservationBody = (productIdToUse: number) => ({
        status: "CONFIRMED",
        refer,
        channelId: 233,
        product: productIdToUse,
        checkin: `${primaryCheckIn}T14:00:00Z`,
        checkout: `${primaryCheckOut}T12:00:00Z`,
        createTime: now,
        updateTime: now,
        guests: guestsList.map((g) => ({ ...g, checkin: primaryCheckIn, checkout: primaryCheckOut })),
        roomGross: primaryRoomGross,
        totalGuest,
        totalChildren: 0,
        totalInfants: 0,
        privateNotes: primaryNotes
      });

      const targetEndpoint = `${OCTORATE_API_BASE}/reservation/${target.structureId}`;
      console.log(`[Verify API] Posting to Octorate: ${targetEndpoint} (structure=${target.structureName}, product=${target.productId}, mother=${target.motherId}, isJungle=${target.isJungle})`);

      let currentToken = tokenData.access_token;

      const httpsPostForm = (url: string, params: Record<string, string>, hdrs: Record<string, string> = {}): Promise<{ status: number; body: string }> =>
        new Promise((resolve, reject) => {
          const payload = new URLSearchParams(params).toString();
          const parsed = new URL(url);
          const req = https.request({
            hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(payload), ...hdrs },
            timeout: 15000
          }, (res) => { let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ status: res.statusCode || 0, body: d })); });
          req.on("error", reject);
          req.on("timeout", () => req.destroy(new Error("refresh token timeout")));
          req.write(payload); req.end();
        });

      let octRaw = await httpsPost(targetEndpoint, buildReservationBody(usedProductId), { "Authorization": `Bearer ${currentToken}` });
      console.log("[Verify API] Octorate initial response status:", octRaw.status);

      if (octRaw.status === 401 && tokenData.refresh_token) {
        console.log("[Verify API] 401 - Octorate token expired, attempting refresh...");
        const refreshRaw = await httpsPostForm(`${OCTORATE_API_BASE}/identity/refresh`, {
          grant_type: "refresh_token",
          refresh_token: tokenData.refresh_token,
          client_id: process.env.VITE_OCTORATE_CLIENT_ID || "",
          client_secret: process.env.OCTORATE_SECRET_KEY || process.env.VITE_OCTORATE_SECRET_KEY || "",
        });

        if (refreshRaw.status >= 200 && refreshRaw.status < 300) {
          const newTokens = JSON.parse(refreshRaw.body);
          currentToken = newTokens.access_token;
          if (sb) {
            await sb.from("octorate_tokens").upsert({
              id: "singleton",
              access_token: newTokens.access_token,
              refresh_token: newTokens.refresh_token || tokenData.refresh_token,
              expires_in: newTokens.expires_in,
              updated_at: new Date().toISOString()
            });
          }
          octRaw = await httpsPost(targetEndpoint, buildReservationBody(usedProductId), { "Authorization": `Bearer ${currentToken}` });
          console.log("[Verify API] Octorate retry-after-refresh response status:", octRaw.status);
        } else {
          console.error("[Verify API] Token refresh FAILED:", refreshRaw.status, refreshRaw.body);
        }
      }

      // Fallback: if Octorate rejects the BE Rate Plan ID (400/404/422), retry automatically with Mother ID on the same structure
      if ((octRaw.status === 400 || octRaw.status === 404 || octRaw.status === 422) && target.motherId && target.motherId !== usedProductId) {
        console.warn(`[Verify API] Octorate rejected product ${usedProductId} on structure ${target.structureId} (${octRaw.status}). Retrying with Mother ID ${target.motherId}...`);
        usedProductId = target.motherId;
        octRaw = await httpsPost(targetEndpoint, buildReservationBody(usedProductId), { "Authorization": `Bearer ${currentToken}` });
        console.log("[Verify API] Octorate Mother ID fallback response status:", octRaw.status);
      }

      if (octRaw.status >= 200 && octRaw.status < 300) {
        const octData = JSON.parse(octRaw.body);
        octorateReservationId = String(octData.id || octData.reservationId || "") || null;
        octorateStatus = "confirmed";
        // Aggiorna subito la cache Supabase `grid_master_v1` + RAM così la camera sparisce immediatamente dal sito (0 chiamate Octorate)
        await patchBookedRoomsInGridCache(
          sb,
          [usedProductId, target.productId, target.motherId, Number(accommodationId)],
          primaryCheckIn,
          primaryCheckOut
        );
        try { clearOctorateGridCache(); } catch { }
        console.log(`[Verify API] Octorate reservation created: #${octorateReservationId} on structure ${target.structureId} (product ${usedProductId})`);

        if (octorateReservationId) {
          // Persist confirmed status IMMEDIATELY before payment registration, mirroring, Auto-Shield, and email
          // so concurrent or timed-out requests never re-insert or overwrite as failed/overbooking.
          if (sb) {
            await updatePendingBookingStatusAsync(
              sessionId,
              {
                gateway: input.gateway || (isKsher ? "ksher" : "stripe"),
                status: "confirmed",
                octorateReservationId,
                octorateStructureId: target.structureId,
                octorateError: null
              },
              sb
            ).catch((persistErr: any) => {
              console.warn("[Verify API] Immediate confirmed status persist warning:", persistErr);
            });
          }

          // 1b. Register deposit payment on the SAME target structure
          const paymentBody = {
            paymentMode: "CREDITCARD",
            referenceTime: new Date().toISOString(),
            amount: depositPaidAmt,
            transaction: paymentIntentId || sessionId,
            description: `Deposit paid via ${gatewayLabel} - Session: ${sessionId}`,
            status: "NORMAL"
          };

          try {
            const payRaw = await httpsPost(
              `${OCTORATE_API_BASE}/reservation/${target.structureId}/${octorateReservationId}/payment`,
              paymentBody,
              { "Authorization": `Bearer ${currentToken}` }
            );
            if (payRaw.status >= 200 && payRaw.status < 300) {
              console.log(`[Verify API] Octorate deposit payment registered (฿${depositPaidAmt}).`);
            } else {
              console.warn(`[Verify API] Failed to register deposit payment in Octorate:`, payRaw.status, payRaw.body);
            }
          } catch (payErr: any) {
            console.error(`[Verify API] Error registering Octorate payment:`, payErr);
          }

          // 1c. Mirror Jungle or Hubitat reservation to standby structure immediately
          if (target.isJungle) {
            try {
              console.log(`[Verify API] Mirroring Jungle reservation #${octorateReservationId} from ${target.structureId} to standby structure...`);
              await mirrorReservationToStandby({
                supabaseAdmin: sb,
                accessToken: currentToken,
                sourceStructureId: target.structureId,
                sourceReservationId: octorateReservationId,
                productId: usedProductId,
                roomName: target.roomName || accommodationName || "",
                checkIn: primaryCheckIn,
                checkOut: primaryCheckOut,
                guestName,
                isCancelled: false,
                channelId: 233,
                channelName: channelLabelEn,
                totalGross: primaryRoomGross,
                origPrivateNotes: primaryNotes,
                totalGuest,
                totalChildren: 0,
                totalInfants: 0
              });
            } catch (mirrorErr) {
              console.warn("[Verify API] Jungle mirror non-fatal warning:", mirrorErr);
            }
          } else if (target.structureId === "366879" || target.structureId === "619403") {
            try {
              console.log(`[Verify API] Mirroring Hubitat reservation #${octorateReservationId} from ${target.structureId} to standby structure...`);
              await mirrorHubitatReservationToStandby({
                supabaseAdmin: sb,
                accessToken: currentToken,
                sourceStructureId: target.structureId,
                sourceReservationId: octorateReservationId,
                productId: usedProductId,
                roomName: target.roomName || accommodationName || "",
                checkInDate: primaryCheckIn,
                checkOutDate: primaryCheckOut,
                guestName,
                status: "CONFIRMED",
                channelId: 233,
                channelName: channelLabelEn,
                totalGross: primaryRoomGross,
                origPrivateNotes: primaryNotes,
                totalGuest,
                totalChildren: 0,
                totalInfants: 0
              });
            } catch (hubMirrorErr) {
              console.warn("[Verify API] Hubitat mirror non-fatal warning:", hubMirrorErr);
            }
          }

          // 1d. Post-Booking Auto-Shield: close all derived OTA rates for this accommodation & dates
          try {
            console.log(`[Verify API] Triggering Auto-Shield for reservation #${octorateReservationId} (product=${usedProductId})...`);
            await executeAutoShieldForReservation({
              accessToken: currentToken,
              checkIn: primaryCheckIn,
              checkOut: primaryCheckOut,
              roomName: target.roomName || accommodationName || metadata?.roomName || "",
              productId: usedProductId,
              reservationId: octorateReservationId,
              guestName,
              channelName: channelLabelIt,
              supabaseAdmin: sb
            });
          } catch (shieldErr) {
            console.warn("[Verify API] Auto-Shield non-fatal warning:", shieldErr);
          }

          // 1e. Split-Stay secondary segments (create linked Octorate reservations for Room 2, 3, ...)
          if (splitSegments && splitSegments.length >= 2) {
            const extraResIds: string[] = [];
            for (let idx = 1; idx < splitSegments.length; idx++) {
              const seg = splitSegments[idx];
              try {
                const segTarget = await resolveOctorateBookingTarget(seg.accommodationId, sb, seg.roomName);
                let segProductId = segTarget.productId;
                const segRefer = `${refer}-S${idx + 1}`;
                const segNotes = [
                  `[SPLIT-STAY ${idx + 1}/${splitSegments.length}] Linked to primary #${octorateReservationId}`,
                  `Room: ${seg.roomName} | ${seg.checkIn} → ${seg.checkOut} (${seg.nights} nights)`,
                  `Full stay: ${splitSegments.map((s: any) => `${s.roomName} ${s.checkIn}→${s.checkOut}`).join(" | ")}`,
                  `Breakfast: ${seg.breakfastCount > 0 ? `${seg.breakfastCount}/day @ ${seg.breakfastUnitPrice} THB (no discount)` : "Not included"}`,
                  `AC: ${seg.extraAC ? "Included" : "Not included"}`,
                  `Segment Total: ${Number(seg.subtotal).toLocaleString("en")} THB | Full Offer Deposit: ${depositPaidAmt.toLocaleString("en")} THB`,
                  `Gateway & Session: ${gatewayLabel} - ${sessionId}`
                ].join("\n");

                const segBody = (pid: number) => ({
                  status: "CONFIRMED",
                  refer: segRefer,
                  channelId: 233,
                  product: pid,
                  checkin: `${seg.checkIn}T14:00:00Z`,
                  checkout: `${seg.checkOut}T12:00:00Z`,
                  createTime: now,
                  updateTime: now,
                  guests: guestsList.map((g) => ({ ...g, checkin: seg.checkIn, checkout: seg.checkOut })),
                  roomGross: Number(seg.subtotal),
                  totalGuest: Math.max(1, Number(seg.adults || 1) + Number(seg.children || 0)),
                  totalChildren: Number(seg.children || 0),
                  totalInfants: 0,
                  privateNotes: segNotes
                });

                const segEndpoint = `${OCTORATE_API_BASE}/reservation/${segTarget.structureId}`;
                let segRaw = await httpsPost(segEndpoint, segBody(segProductId), { "Authorization": `Bearer ${currentToken}` });
                if ((segRaw.status === 400 || segRaw.status === 404 || segRaw.status === 422) && segTarget.motherId && segTarget.motherId !== segProductId) {
                  segProductId = segTarget.motherId;
                  segRaw = await httpsPost(segEndpoint, segBody(segProductId), { "Authorization": `Bearer ${currentToken}` });
                }

                if (segRaw.status >= 200 && segRaw.status < 300) {
                  const segData = JSON.parse(segRaw.body);
                  const segResId = String(segData.id || segData.reservationId || "");
                  if (segResId) {
                    extraResIds.push(`${seg.roomName}: #${segResId}`);
                    console.log(`[Verify API] Split-stay segment ${idx + 1} created: #${segResId} (${seg.roomName})`);
                    await patchBookedRoomsInGridCache(
                      sb,
                      [segProductId, segTarget.productId, segTarget.motherId, Number(seg.accommodationId)],
                      seg.checkIn,
                      seg.checkOut
                    );
                    try { clearOctorateGridCache(); } catch { }
                    if (segTarget.structureId === "366879" || segTarget.structureId === "619403") {
                      await mirrorHubitatReservationToStandby({
                        supabaseAdmin: sb,
                        accessToken: currentToken,
                        sourceStructureId: segTarget.structureId,
                        sourceReservationId: segResId,
                        productId: segProductId,
                        roomName: seg.roomName,
                        checkInDate: seg.checkIn,
                        checkOutDate: seg.checkOut,
                        guestName,
                        status: "CONFIRMED",
                        channelId: 233,
                        channelName: channelLabelEn,
                        totalGross: Number(seg.subtotal),
                        origPrivateNotes: segNotes,
                        totalGuest: Math.max(1, Number(seg.adults || 1) + Number(seg.children || 0)),
                        totalChildren: Number(seg.children || 0),
                        totalInfants: 0
                      }).catch(() => null);
                    }
                    await executeAutoShieldForReservation({
                      accessToken: currentToken,
                      checkIn: seg.checkIn,
                      checkOut: seg.checkOut,
                      roomName: seg.roomName,
                      productId: segProductId,
                      reservationId: segResId,
                      guestName,
                      channelName: channelLabelIt,
                      supabaseAdmin: sb
                    }).catch(() => null);
                  }
                } else {
                  console.error(`[Verify API] Split-stay segment ${idx + 1} failed (${segRaw.status}):`, segRaw.body);
                  await sendDepartmentTelegramMessage(
                    "village",
                    `🚨 <b>SPLIT-STAY: Errore creazione tratto ${idx + 1} (${seg.roomName})!</b>\n` +
                      `👤 ${guestName} | Date: ${seg.checkIn} → ${seg.checkOut}\n` +
                      `Tratto 1 OK: #${octorateReservationId}\n` +
                      `Inserire manualmente su Octorate!`,
                    { topic: "ALERTS_OVERBOOKING", isCritical: true }
                  ).catch(() => null);
                }
              } catch (segErr: any) {
                console.error(`[Verify API] Split-stay segment ${idx + 1} exception:`, segErr);
              }
            }
            if (extraResIds.length > 0 && sb) {
              await sendDepartmentTelegramMessage(
                "village",
                `🔀 <b>Split-Stay Confermato (${splitSegments.length} camere)</b>\n` +
                  `👤 ${guestName}\n` +
                  `1️⃣ ${splitSegments[0].roomName}: <b>#${octorateReservationId}</b>\n` +
                  extraResIds.map((r, i) => `${i + 2}️⃣ ${r}`).join("\n"),
                { topic: "BOOKING_EDITOR" }
              ).catch(() => null);
            }
          }
        }
      } else {
        octorateError = `Octorate API error (${octRaw.status}) on structure ${target.structureId} product ${usedProductId}: ${octRaw.body}`;
        console.error(`[Verify API] ${octorateError}`);
      }
    } else {
      octorateError = `Octorate non connesso (token mancante). Prenotazione registrata solo su ${gatewayLabel}.`;
      console.error(`[Verify API] ${octorateError}`);
    }
  } catch (octErr: any) {
    octorateError = `Octorate exception on structure ${target.structureId}: ${octErr.message}`;
    console.error("[Verify API] Octorate reservation error:", octErr);
  }

  // 2. PERSIST STATUS + BACKUP TO GOOGLE DRIVE + CRITICAL TELEGRAM ALERT IF OCTORATE FAILED
  let savedBookingRecord: PendingBookingRecord | null = null;
  if (sb) {
    const statusPatch: Partial<PendingBookingRecord> = {
      gateway: input.gateway || (isKsher ? "ksher" : "stripe"),
      status: octorateReservationId ? "confirmed" : "octorate_failed",
      octorateReservationId,
      octorateStructureId: target.structureId,
      octorateError,
      accommodationId: Number(accommodationId),
      accommodationName: target.roomName || accommodationName || "",
      checkIn,
      checkOut,
      nights: Number(metadata?.nights || 1),
      guests: Number(guests || 1),
      guestName,
      guestEmail,
      guestPhone,
      extraBreakfast: extraBreakfast === true || extraBreakfast === "true",
      extraAC: extraAC === true || extraAC === "true",
      acType: effectiveAcType || undefined,
      acPricePerNight: effectiveAcPricePerNight,
      acTotal: effectiveAcTotal,
      grandTotal: finalTotalAmt,
      depositAmount: depositPaidAmt,
      balanceDue: balanceDueAmt,
      promoCode: promoCodeVal,
      discountAmount: discountAmountVal,
      offerToken: effectiveOfferToken || null,
      replacesOctorateId: effectiveReplacesOctorateId || null,
      lang: metadata?.lang || "EN"
    };
    savedBookingRecord = await updatePendingBookingStatusAsync(sessionId, statusPatch, sb);
    if (effectiveOfferToken && octorateReservationId && sb) {
      await markPrivateOfferRedeemed(effectiveOfferToken, sessionId, sb);
      await sendDepartmentTelegramMessage(
        "village",
        `🎟️ <b>Offerta Privata Pagata & Confermata!</b>\n` +
          `👤 ${guestName || "-"} (${guestEmail || "-"})\n` +
          `🏡 ${target.roomName || accommodationName || `#${accommodationId}`} (${checkIn} → ${checkOut})\n` +
          `🆕 <b>Nuova Prenotazione Octorate:</b> #${octorateReservationId}\n` +
          `💰 <b>Caparra Incassata:</b> ${depositPaidAmt.toLocaleString("en")} THB\n` +
          `✅ <i>Ora puoi rimuovere in sicurezza il blocco manuale precedente su questa camera.</i>`
      ).catch(() => null);
    }
  }

  const driveBackupRes = savedBookingRecord
    ? await backupBookingToGoogleDrive(savedBookingRecord, sb).catch(() => null)
    : null;

  if (!octorateReservationId && octorateError) {
    try {
      const alertLines = [
        `🚨 <b>ALLARME CRITICO: PRENOTAZIONE SITO PAGATA MA NON REGISTRATA SU OCTORATE!</b>`,
        ``,
        `⚠️ <b>AZIONE IMMEDIATA RICHIESTA:</b> Inserire manualmente su Octorate per evitare overbooking sulle OTA!`,
        ``,
        `👤 <b>Ospite:</b> ${guestName || "-"}`,
        `📧 <b>Email:</b> ${guestEmail || "-"}`,
        `📞 <b>Telefono:</b> ${guestPhone || "-"}`,
        `🏡 <b>Alloggio:</b> ${target.roomName || accommodationName || `#${accommodationId}`} (Struttura ${target.structureId})`,
        `📅 <b>Soggiorno:</b> ${checkIn} → ${checkOut}`,
        `💰 <b>Totale:</b> ${finalTotalAmt.toLocaleString("en")} ฿ | <b>Caparra Pagata:</b> ${depositPaidAmt.toLocaleString("en")} ฿ | <b>Saldo:</b> ${balanceDueAmt.toLocaleString("en")} ฿`,
        `🧾 <b>Sessione Gateway:</b> <code>${sessionId}</code> (${gatewayLabel})`,
        ...(effectiveOfferToken ? [`🎟️ <b>Offerta Privata:</b> <code>${effectiveOfferToken}</code>`] : []),
        `❌ <b>Errore Octorate:</b> <code>${String(octorateError).slice(0, 300)}</code>`,
        ...(driveBackupRes?.folderUrl ? [`📁 <b>Backup Google Drive:</b> ${driveBackupRes.folderUrl}`] : [])
      ];
      await sendDepartmentTelegramMessage("village", alertLines.join("\n"), { topic: "ALERTS_OVERBOOKING", isCritical: true });
    } catch (tgErr) {
      console.error("[Verify API] Failed to send critical Telegram alert:", tgErr);
    }
  }

  // 4. Generate Confirmation PDF and Send Confirmation Email
  if (!input.skipEmail) {
    try {
      const websiteUrl = input.websiteUrl || "https://flowerpower-phayam.com";
      console.log(`[Verify API] Generating PDF and sending email for session ${sessionId}...`);

      const fullMetadata = {
        ...metadata,
        accommodationId: Number(accommodationId),
        accommodationName: target.roomName || accommodationName || metadata?.roomName || "",
        stripeSessionId: sessionId,
        finalTotal: finalTotalAmt,
        totalPrice: finalTotalAmt,
        grandTotal: finalTotalAmt,
        depositPaid: depositPaidAmt,
        depositAmount: depositPaidAmt,
        balanceDue: balanceDueAmt,
        promoCode: promoCodeVal,
        discountAmount: discountAmountVal,
        promoDiscountAmount: discountAmountVal,
        extraBreakfast: String(extraBreakfast === true || extraBreakfast === "true"),
        extraAC: String(extraAC === true || extraAC === "true"),
        offerToken: effectiveOfferToken,
        replacesOctorateId: effectiveReplacesOctorateId
      };

      const pdfBuffer = await generateConfirmationPDF(fullMetadata, octorateReservationId, websiteUrl);
      const pdfBackupRecord: PendingBookingRecord = savedBookingRecord || {
        sessionId,
        gateway: input.gateway || (isKsher ? "ksher" : "stripe"),
        accommodationId: Number(accommodationId),
        accommodationName: target.roomName || accommodationName || "",
        checkIn,
        checkOut,
        nights: Number(metadata?.nights || 1),
        guests: Number(guests || 1),
        guestName,
        guestEmail,
        guestPhone,
        extraBreakfast: extraBreakfast === true || extraBreakfast === "true",
        extraAC: extraAC === true || extraAC === "true",
        grandTotal: finalTotalAmt,
        depositAmount: depositPaidAmt,
        balanceDue: balanceDueAmt,
        status: octorateReservationId ? "confirmed" : "octorate_failed",
        octorateReservationId,
        createdAt: Date.now()
      };
      await backupBookingPdfToGoogleDrive(pdfBackupRecord, pdfBuffer).catch(() => null);
      await sendConfirmationEmail(fullMetadata, octorateReservationId, pdfBuffer, websiteUrl);

      if (sb) {
        const emailUpdated = await updatePendingBookingStatusAsync(sessionId, { emailSent: true }, sb);
        if (emailUpdated) {
          await backupBookingToGoogleDrive(emailUpdated, sb).catch(() => null);
        }
      }
      if (isStripe) {
        console.log(`[Verify API] Updating Stripe Checkout Session ${sessionId} metadata...`);
        await stripe.checkout.sessions.update(sessionId, {
          metadata: {
            emailSent: "true",
            octorateReservationId: octorateReservationId || "",
            octorateStructureId: target.structureId
          }
        });
      }
    } catch (emailErr: any) {
      console.error("[Verify API] Confirmation email / metadata update failed:", emailErr);
    }
  }

  return {
    paid: true,
    stripeSessionId: sessionId,
    paymentIntentId,
    octorateReservationId,
    octorateStructureId: target.structureId,
    octorateProductId: usedProductId,
    octorateStatus,
    octorateError,
    finalTotal: finalTotalAmt,
    depositPaid: depositPaidAmt,
    balanceDue: balanceDueAmt,
    promoCode: promoCodeVal,
    discountAmount: discountAmountVal,
    bookingData: buildBookingData()
  };
}

export async function handleVerifyCheckoutSession(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawSessionId = req.method === "POST" ? (req.body?.session_id || req.query.session_id) : req.query.session_id;
  const session_id = typeof rawSessionId === "string" ? rawSessionId.trim() : "";
  if (!session_id) {
    return res.status(400).json({ error: "Missing or invalid session_id parameter" });
  }

  try {
    // 0. Handle Simulation Sessions
    if (session_id.startsWith("FPSIM") || session_id.startsWith("SIM_")) {
      return res.status(200).json({
        paid: true,
        stripeSessionId: session_id,
        octorateReservationId: `SIM-${session_id}`,
        octorateStatus: "confirmed",
        finalTotal: 21600,
        depositPaid: 6739,
        balanceDue: 15120,
        bookingData: {
          accommodationId: 529784,
          checkIn: "2026-11-10",
          checkOut: "2026-11-15",
          guests: 2,
          guestName: "Snooker0 (Simulazione Test)",
          guestEmail: "test@flowerpower-phayam.com",
          guestPhone: "+66 81 234 5678",
          extraBreakfast: false,
          extraAC: false,
          totalPrice: 21600,
          depositPaid: 6739,
          balanceDue: 15120
        }
      });
    }

    const isKsher = session_id.startsWith("FPBK") || req.body?.gateway === "ksher" || req.query.gateway === "ksher";
    let metadata: Record<string, any> = {};
    let paymentIntentId = "";
    let websiteUrl = "https://flowerpower-phayam.com";

    if (isKsher) {
      // 1. Resolve booking metadata from persistent Supabase store, RAM cache, or client payload
      const cached = await getPendingBookingAsync(session_id, supabase);
      const clientData = req.body?.bookingData || {};

      const accommodationId = clientData.accommodationId || cached?.accommodationId;
      const accommodationName = clientData.accommodationName || cached?.accommodationName || clientData.roomName || "";
      const checkIn = clientData.checkIn || cached?.checkIn;
      const checkOut = clientData.checkOut || cached?.checkOut;
      const guests = Number(clientData.guests || cached?.guests || 1);
      const guestName = clientData.guestName || cached?.guestName || "Guest";
      const guestEmail = clientData.guestEmail || cached?.guestEmail || "";
      const guestPhone = clientData.guestPhone || cached?.guestPhone || "";
      const extraBreakfast = clientData.extraBreakfast === true || clientData.extraBreakfast === "true" || cached?.extraBreakfast === true;
      const extraAC = clientData.extraAC === true || clientData.extraAC === "true" || cached?.extraAC === true;
      const grandTotal = Number(clientData.grandTotal || clientData.totalPrice || cached?.grandTotal || 0);
      const depositAmount = Number(clientData.depositAmount || clientData.depositPaid || cached?.depositAmount || Math.round(grandTotal * 0.3));
      const balanceDue = Number(clientData.balanceDue || cached?.balanceDue || (grandTotal - depositAmount));
      const computedNights = (checkIn && checkOut)
        ? Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)))
        : 1;
      const promoCode = clientData.promoCode || cached?.promoCode || "";
      const discountType = clientData.discountType || cached?.discountType || "";
      const discountValue = clientData.discountValue || cached?.discountValue || "";
      const discountAmount = Number(clientData.discountAmount || cached?.discountAmount || 0);
      const nights = Number(clientData.nights || cached?.nights || computedNights);
      const lang = clientData.lang || cached?.lang || "EN";
      if (cached?.origin) websiteUrl = cached.origin;

      metadata = {
        accommodationId: String(accommodationId || ""),
        accommodationName,
        checkIn,
        checkOut,
        guests: String(guests),
        nights: String(nights),
        guestName,
        guestEmail,
        guestPhone,
        extraBreakfast: String(extraBreakfast),
        extraAC: String(extraAC),
        grandTotal: String(grandTotal),
        totalPrice: String(grandTotal),
        depositAmount: String(depositAmount),
        depositPaid: String(depositAmount),
        balanceDue: String(balanceDue),
        promoCode,
        discountType: String(discountType || ""),
        discountValue: String(discountValue || ""),
        discountAmount: String(discountAmount),
        offerToken: String(clientData.offerToken || cached?.offerToken || ""),
        replacesOctorateId: String(clientData.replacesOctorateId || cached?.replacesOctorateId || ""),
        lang,
        gateway: "ksher"
      };
      paymentIntentId = `KSHER-${session_id}`;
    } else {
      // 1. Retrieve Stripe checkout session
      const session = await stripe.checkout.sessions.retrieve(session_id);

      if (session.payment_status !== "paid") {
        return res.status(400).json({
          paid: false,
          error: "Session is not paid yet",
          status: session.payment_status
        });
      }

      metadata = session.metadata || {};
      paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : "";
      if (session.success_url) {
        try {
          websiteUrl = new URL(session.success_url).origin;
        } catch { }
      }
    }

    if (!metadata.accommodationId || !metadata.checkIn || !metadata.checkOut || !metadata.guestName || !metadata.guestEmail || !metadata.guestPhone) {
      return res.status(422).json({
        paid: true,
        error: "Session paid but booking metadata is incomplete or missing in session",
        metadata
      });
    }

    const result = await finalizeWebsiteBooking({
      sessionId: session_id,
      gateway: isKsher ? "ksher" : "stripe",
      paymentIntentId,
      metadata,
      websiteUrl
    });

    return res.status(200).json(result);
  } catch (error: any) {
    console.error("[Verify API] Checkout session verification failed:", error);
    return res.status(500).json({ error: error.message || "Failed to verify checkout session" });
  }
}
