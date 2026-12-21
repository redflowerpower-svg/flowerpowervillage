import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  buildKsherFinalizeMetadata,
  extractKsherOrderNo
} from "../../api/_handlers/payments-admin.js";
import type { PendingBookingRecord } from "../../api/_helpers/pending-bookings.js";

describe("Reparto /pagamenti — Blindatura Webhook Ksher, Offerte Private & Split-Stay", () => {
  it("buildKsherFinalizeMetadata preserva offerToken, replacesOctorateId, AC e totali senza perdite", () => {
    const samplePending: PendingBookingRecord = {
      sessionId: "FPBK61906956",
      gateway: "ksher",
      accommodationId: 495980,
      accommodationName: "Jungle Villa Right",
      checkIn: "2027-02-05",
      checkOut: "2027-02-22",
      nights: 17,
      guests: 4,
      guestName: "Dana Korandova",
      guestEmail: "dana.paseka@seznam.cz",
      guestPhone: "+420123456789",
      extraBreakfast: true,
      extraAC: true,
      acType: "portable",
      acPricePerNight: 400,
      acTotal: 6800,
      grandTotal: 49017,
      depositAmount: 15293,
      balanceDue: 34312,
      promoCode: "VIP10",
      discountType: "percentage",
      discountValue: 10,
      discountAmount: 4900,
      offerToken: "tok_dana_split_123",
      replacesOctorateId: "125367120",
      lang: "EN",
      origin: "https://www.flowerpowervillage.com",
      status: "pending",
      createdAt: Date.now()
    };

    const meta = buildKsherFinalizeMetadata(samplePending);
    assert.equal(meta.offerToken, "tok_dana_split_123");
    assert.equal(meta.replacesOctorateId, "125367120");
    assert.equal(meta.acType, "portable");
    assert.equal(meta.acPricePerNight, "400");
    assert.equal(meta.acTotal, "6800");
    assert.equal(meta.depositAmount, "15293");
    assert.equal(meta.depositPaid, "15293");
    assert.equal(meta.balanceDue, "34312");
    assert.equal(meta.grandTotal, "49017");
    assert.equal(meta.totalPrice, "49017");
    assert.equal(meta.extraBreakfast, "true");
    assert.equal(meta.extraAC, "true");
    assert.equal(meta.gateway, "ksher");
  });

  it("extractKsherOrderNo estrae mch_order_no da JSON, stringa data, form-urlencoded e query", () => {
    assert.equal(extractKsherOrderNo({ body: { mch_order_no: "FPBK11111111" }, query: {} } as any), "FPBK11111111");
    assert.equal(
      extractKsherOrderNo({ body: { data: JSON.stringify({ mch_order_no: "FPBK22222222" }) }, query: {} } as any),
      "FPBK22222222"
    );
    assert.equal(
      extractKsherOrderNo({ body: "mch_code=FPBK33333333&result=SUCCESS", query: {} } as any),
      "FPBK33333333"
    );
    assert.equal(
      extractKsherOrderNo({ body: {}, query: { order_no: "FPBK44444444" } } as any),
      "FPBK44444444"
    );
  });

  it("contratto sorgente: webhook, riconciliazione, recovery e visibilità anomalie sono blindati", () => {
    const paymentsAdminSrc = readFileSync(resolve("api/_handlers/payments-admin.ts"), "utf8");
    const verifySrc = readFileSync(resolve("api/_handlers/verify.ts"), "utf8");
    const checkoutSrc = readFileSync(resolve("api/_handlers/checkout.ts"), "utf8");
    const pendingSrc = readFileSync(resolve("api/_helpers/pending-bookings.ts"), "utf8");
    const offerPageSrc = readFileSync(resolve("src/booking/pages/PrivateOfferPage.tsx"), "utf8");

    // payments-admin.ts
    assert.ok(paymentsAdminSrc.includes("buildKsherFinalizeMetadata(pending)"), "finalizePendingKsherBooking deve usare buildKsherFinalizeMetadata");
    assert.ok(paymentsAdminSrc.includes("offerToken: pending.offerToken || \"\""), "buildKsherFinalizeMetadata deve includere offerToken");
    assert.ok(paymentsAdminSrc.includes("replacesOctorateId: pending.replacesOctorateId || \"\""), "buildKsherFinalizeMetadata deve includere replacesOctorateId");
    assert.ok(paymentsAdminSrc.includes("action === \"ksher-recover-order\""), "payments-admin deve esporre ksher-recover-order");
    assert.ok(paymentsAdminSrc.includes("return res.status(200).json({ success: true, transactions: txList, anomalies });"), "get-transactions deve restituire anomalies separate");

    // verify.ts
    assert.ok(verifySrc.includes("metadata?.offerToken || existingRecord?.offerToken"), "verify.ts deve recuperare offerToken da Supabase come fallback");
    assert.ok(verifySrc.includes("if (effectiveOfferToken && octorateReservationId && sb)"), "markPrivateOfferRedeemed deve essere eseguito solo dopo la creazione su Octorate");
    assert.ok(verifySrc.includes("if (isStripe)"), "stripe.checkout.sessions.update deve girare solo per Stripe (mai PayPal)");
    assert.ok(verifySrc.includes("allowRetryOverbookingBlocked"), "verify.ts deve permettere self-healing solo per offerte private attive");

    // checkout.ts (Stripe metadata + persistence)
    const stripeBlock = checkoutSrc.slice(checkoutSrc.indexOf("if (paymentMethod === 'stripe')"), checkoutSrc.indexOf("if (paymentMethod === 'bank_transfer')"));
    assert.ok(stripeBlock.includes("offerToken: String(activePrivateOffer?.token || \"\")"), "Stripe metadata deve includere offerToken");
    assert.ok(stripeBlock.includes("replacesOctorateId: String(activePrivateOffer?.replacesOctorateId || \"\")"), "Stripe metadata deve includere replacesOctorateId");
    assert.ok(stripeBlock.includes("savePendingBookingAsync(pendingStripeRecord, supabase)"), "Stripe deve persistere pending_booking su Supabase");

    // pending-bookings.ts
    assert.ok(pendingSrc.includes("offerToken: seed?.offerToken ?? null"), "buildFallbackPendingRecord deve preservare offerToken");
    assert.ok(pendingSrc.includes("allowRetryOverbookingBlocked"), "claimPendingBookingForProcessingAsync deve supportare retry controllato");

    // PrivateOfferPage.tsx
    assert.ok(offerPageSrc.includes("pending_booking_${data.sessionId}"), "PrivateOfferPage deve salvare pending_booking prima del redirect");
  });
});
