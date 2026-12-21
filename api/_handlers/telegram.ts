import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import {
  processBookingInquiry,
  refineReplyWithFeedback,
  classifyTelegramIntent,
  processKnowledgeUpdate,
  isTransportOrTravelInquiry,
  isAccommodationInquiry,
  isAlreadyBookedOrArriving
} from "../_helpers/ai-booking-concierge.js";
import { saveMemoryItem } from "../_helpers/concierge-memory.js";
import { identifyTargetTab, recordTelegramUpdateToKnowledge } from "../_helpers/google-sheets-sync.js";
import {
  getTelegramCredentials,
  updateTelegramCredentials,
  buildContactLines,
  getSupabaseClient,
  formatAllDatesToDMY,
  formatDateDMY,
  PIZZA_TOPICS,
  VILLAGE_TOPICS,
  resolvePaymentDetails,
  isPizzaDiningOrder,
  formatPizzaItemsText,
  buildPizzaPricingLines
} from "../_helpers/telegram.js";
import {
  verifyOmiseOrderPayment,
  isOmisePizzaOrder,
  OmiseOrderVerification
} from "../_helpers/omise.js";
import {
  createOctClient,
  searchOctorateReservations,
  fetchReservationDetail,
  findAvailableTargetRooms,
  executeOctorateMove,
  getRoomOptionByMotherId,
  toThailandDateStr,
  DIRECT_CHANNEL_IDS
} from "../_helpers/octorate-move.js";
import {
  getActiveJungleSource,
  switchActiveJungleStructure,
  JungleSourceStructureId
} from "../_helpers/octorate-jungle-mirror.js";
import {
  ALL_OCTORATE_STRUCTURE_IDS,
  OCTORATE_STRUCTURES
} from "../_helpers/octorate-structures.js";
import {
  PRIVATE_OFFER_ROOMS,
  EXTRA_GUEST_NIGHTLY_PRICE,
  PrivateBookingOffer,
  findPrivateOfferRoom,
  normalizeOfferDateStr,
  resolveLiveWebsiteNightlyPrice,
  createPrivateOfferRecord,
  classifyOfferSegments,
  updatePrivateOfferContact,
  parseTelegramOfferCommand,
  savePrivateOffer
} from "../_helpers/private-offers.js";

function buildOfferContactKeyboard(token: string) {
  return {
    inline_keyboard: [
      [
        { text: '✏️ Cambia Email', callback_data: `po:ed:e:${token}` },
        { text: '📱 Cambia Telefono', callback_data: `po:ed:p:${token}` }
      ]
    ]
  };
}

function formatOfferSummaryMsg(offer: PrivateBookingOffer): string {
  const url = `https://www.flowerpowervillage.com/village/offer/${offer.token}`;
  const emailDisplay = offer.guestEmail
    ? `<code>${escapeHtml(offer.guestEmail)}</code>`
    : '<i>da inserire al checkout</i>';
  const phoneLine = offer.guestPhone ? ` · 📞 ${escapeHtml(offer.guestPhone)}` : '';
  const expiryStr = offer.expiresAt ? formatDateDMY(offer.expiresAt.slice(0, 10)) : '';

  if (offer.segments && offer.segments.length >= 2) {
    const mode = classifyOfferSegments(offer.segments);
    const modeLabel =
      mode === 'concurrent'
        ? `👨‍👩‍👧‍👦 ${offer.segments.length} camere in contemporanea · ${offer.segments[0].nights} notti`
        : mode === 'contiguous'
          ? `🔀 Split-Stay contiguo · ${offer.nights} notti totali`
          : `🗂️ Offerta multi-camera (${offer.segments.length} alloggi)`;
    const segLines = offer.segments.map((s, idx) => {
      const bfText = s.breakfastCount > 0 ? ` · 🍳 ${s.breakfastCount}×${s.breakfastUnitPrice}` : '';
      const acText = s.extraAC && (s.acNightlyPrice || 0) > 0 ? ` · ❄️ +${s.acNightlyPrice}/n` : '';
      const discText = s.discountPercent > 0 ? ` (<s>${s.roomBaseNightly}</s> -${s.discountPercent}%)` : '';
      return (
        `${idx + 1}. <b>${escapeHtml(s.roomName)}</b> · ${formatDateDMY(s.checkIn)} → ${formatDateDMY(s.checkOut)} (${s.nights}n)\n` +
        `   ${s.roomDiscountedNightly.toLocaleString('en')} THB/n${discText}${bfText}${acText} · sub: <b>${s.subtotal.toLocaleString('en')} THB</b>`
      );
    }).join('\n');
    return (
      `🎟️ <b>Link Prenotazione Privata Pronto!</b>\n\n` +
      `👤 <b>${escapeHtml(offer.guestName)}</b> (${emailDisplay}${phoneLine})\n` +
      `${modeLabel}\n\n` +
      `${segLines}\n\n` +
      `💰 <b>Totale: ${offer.totalAmount.toLocaleString('en')} THB</b>\n` +
      `💳 <b>Deposito (${offer.depositPercent}%): ${offer.depositAmount.toLocaleString('en')} THB</b> (+ fee gateway)\n` +
      (expiryStr ? `⏳ <b>Valido fino al: ${expiryStr}</b>\n` : '') +
      `\n🔗 <b>Link da inviare al cliente:</b>\n${url}`
    );
  }

  const extraGuestLine =
    (offer.extraGuestNightly || 0) > 0
      ? `\n➕ Ospiti extra: <b>${Number(offer.extraGuestNightly).toLocaleString('en')} THB/notte</b>`
      : '';
  const bfLine =
    offer.breakfastCount > 0
      ? `\n🍳 Colazioni: <b>${offer.breakfastCount} × ${offer.breakfastUnitPrice} THB</b> (${offer.breakfastCount * offer.breakfastUnitPrice} THB/notte)`
      : '';
  const acLine =
    offer.extraAC && (offer.acNightlyPrice || 0) > 0
      ? `\n❄️ Aria Condizionata: <b>Inclusa (+${Number(offer.acNightlyPrice).toLocaleString('en')} THB/notte)</b>`
      : `\n❄️ Aria Condizionata: <b>A consumo (40 THB/kWh · ~20 THB/ora)</b>`;
  return (
    `🎟️ <b>Link Prenotazione Privata Pronto!</b>\n\n` +
    `👤 <b>${escapeHtml(offer.guestName)}</b> (${emailDisplay}${phoneLine})\n` +
    `🏡 <b>${escapeHtml(offer.roomName)}</b>\n` +
    `📅 <b>${formatDateDMY(offer.checkIn)} → ${formatDateDMY(offer.checkOut)}</b> (${offer.nights} notti)\n` +
    `👥 Ospiti: <b>${offer.adults} Adulti${offer.children > 0 ? ` + ${offer.children} Bambini` : ''}</b>\n` +
    `🏷️ Stanza: <b>${offer.roomDiscountedNightly.toLocaleString('en')} THB/notte</b>` +
    (offer.discountPercent > 0 ? ` (<s>${offer.roomBaseNightly}</s> -${offer.discountPercent}%)` : '') +
    extraGuestLine +
    bfLine +
    acLine +
    `\n💰 <b>Totale: ${offer.totalAmount.toLocaleString('en')} THB</b>\n` +
    `💳 <b>Deposito (${offer.depositPercent}%): ${offer.depositAmount.toLocaleString('en')} THB</b> (+ fee gateway)\n` +
    (expiryStr ? `⏳ <b>Valido fino al: ${expiryStr}</b>\n` : '') +
    `\n🔗 <b>Link da inviare al cliente:</b>\n${url}`
  );
}

function buildOfferDiscountPreview(state: any): { text: string; replyMarkup: any } {
  const expDays = Number(state.expiresInDays || 14);
  const emailDisplay = state.guestEmail
    ? `<code>${escapeHtml(state.guestEmail)}</code>`
    : '<i>da inserire al checkout</i>';
  const phoneDisplay = state.guestPhone ? ` · 📞 ${escapeHtml(state.guestPhone)}` : '';
  const segs: any[] = Array.isArray(state.segments) ? state.segments : [];

  if (segs.length >= 2) {
    const segSummary = segs.map((s, i) => {
      const rm = findPrivateOfferRoom(s.accommodationId);
      const extraGuests = rm ? Math.max(0, (Number(s.adults || 2) + Number(s.children || 0)) - rm.baseGuests) : 0;
      const bfTxt = Number(s.breakfastCount || 0) > 0 ? ` · 🍳 ${s.breakfastCount}×${s.breakfastUnitPrice}` : '';
      const acTxt = s.extraAC && Number(s.acNightlyPrice || 0) > 0 ? ` · ❄️ +${s.acNightlyPrice}/n` : '';
      const exTxt = extraGuests > 0 ? ` · +${extraGuests * EXTRA_GUEST_NIGHTLY_PRICE}/n extra` : '';
      return (
        `${i + 1}. <b>${escapeHtml(s.roomName)}</b> · ${formatDateDMY(s.checkIn)} → ${formatDateDMY(s.checkOut)}\n` +
        `   Base: <b>${Number(s.roomBaseNightly).toLocaleString('en')} THB/n</b> · 👥 ${Number(s.adults || 2) + Number(s.children || 0)}${exTxt}${bfTxt}${acTxt}`
      );
    }).join('\n');
    return {
      text:
        `📋 <b>Riepilogo multi-camera prima dello sconto:</b>\n` +
        `👤 <b>${escapeHtml(state.guestName)}</b> (${emailDisplay}${phoneDisplay})\n\n` +
        `${segSummary}\n\n` +
        `⏳ Validità link: <b>${expDays} giorn${expDays === 1 ? 'o' : 'i'}</b>` +
        `\n\n🏷️ <b>Vuoi applicare lo sconto del 10% su tutte le camere?</b>`,
      replyMarkup: {
        inline_keyboard: [
          [{ text: '✅ Sì — Applica 10% sconto sito', callback_data: 'po:disc:10' }],
          [{ text: '❌ No — Prezzo pieno (0%)', callback_data: 'po:disc:0' }],
          [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
        ]
      }
    };
  }

  const single = segs[0] || state;
  const room = findPrivateOfferRoom(single.accommodationId);
  const baseNightly = Number(single.roomBaseNightly || room?.basePriceHigh || 0);
  const totalGuests = Number(single.adults || 2) + Number(single.children || 0);
  const extraGuestsCount = room ? Math.max(0, totalGuests - room.baseGuests) : 0;
  const extraGuestNightly = extraGuestsCount * EXTRA_GUEST_NIGHTLY_PRICE;
  const acNightly = single.extraAC ? Number(single.acNightlyPrice || room?.acNightlyPrice || 0) : 0;
  const bfUnit = Number(single.breakfastUnitPrice || 0);
  const bfCount = Number(single.breakfastCount || 0);

  return {
    text:
      `📋 <b>Riepilogo prima dello sconto:</b>\n` +
      `🏡 <b>${escapeHtml(single.roomName)}</b> · ${formatDateDMY(single.checkIn)} → ${formatDateDMY(single.checkOut)}\n` +
      `👤 <b>${escapeHtml(state.guestName)}</b> (${emailDisplay}${phoneDisplay})\n` +
      `👥 Ospiti: <b>${totalGuests}</b>\n` +
      `🏷️ Tariffa sito rilevata: <b>${baseNightly.toLocaleString('en')} THB/notte</b>` +
      (extraGuestNightly > 0 ? `\n➕ Ospiti extra: <b>+${extraGuestNightly.toLocaleString('en')} THB/notte</b>` : '') +
      (bfCount > 0 ? `\n🍳 Colazioni: <b>${bfCount} × ${bfUnit} THB/giorno</b>` : '') +
      (acNightly > 0
        ? `\n❄️ Aria Condizionata: <b>+${acNightly.toLocaleString('en')} THB/notte</b>`
        : '\n❄️ Aria Condizionata: A consumo (40 THB/kWh)') +
      `\n⏳ Validità link: <b>${expDays} giorn${expDays === 1 ? 'o' : 'i'}</b>` +
      `\n\n🏷️ <b>10/10 · Vuoi applicare lo sconto del 10% del sito?</b>`,
    replyMarkup: {
      inline_keyboard: [
        [{ text: '✅ Sì — Applica 10% sconto sito', callback_data: 'po:disc:10' }],
        [{ text: '❌ No — Prezzo pieno (0%)', callback_data: 'po:disc:0' }],
        [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
      ]
    }
  };
}
import {
  sendPizzaOrderEmail,
  extractOrderMetadata
} from "../_helpers/pizza-order-email.js";
import {
  parseTableReservationFromOrder,
  AREA_LABELS,
  escapeHtml
} from "../_helpers/table-reservation-parser.js";
import {
  PRICE_ROOM_GROUPS,
  buildPriceConfirmMessage,
  buildPriceSelectionKeyboard,
  buildPriceSelectionText,
  clearPriceSessionState,
  executeTelegramBasePriceUpdate,
  getPriceRoomByKey,
  loadPriceSessionState,
  parseDatesAndPriceInput,
  parsePriceOneLiner,
  prepareTelegramPricePlan,
  savePriceSessionState
} from "../_helpers/telegram-price.js";
import { clearOctorateGridCache } from "./octorate.js";

// Initialize Supabase Client
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null as any;

function buildSwitchVillasPrompt(currentActive: JungleSourceStructureId): {
  text: string;
  replyMarkup: any;
  targetStructure: JungleSourceStructureId;
} {
  const is807Active = currentActive === '807324';
  const targetStructure: JungleSourceStructureId = is807Active ? '366879' : '807324';
  const currentLabel = is807Active
    ? '🌴 Jungle Villas (807324)'
    : '🌺 Flower Power Village (366879)';
  const targetLabel = is807Active
    ? '🌺 Flower Power Village (366879)'
    : '🌴 Jungle Villas (807324)';
  const standbyRuleNote = targetStructure === '366879'
    ? "• <b>Jungle Villas (807324)</b> passerà in <b>Standby Protetto</b> (Stop Sell 100% Ago–Giu + Keep-Alive solo Luglio con Prezzo 2x e MinStay 14 notti)."
    : "• <b>Flower Power Village (366879)</b> passerà in <b>Standby Protetto</b> (Stop Sell 100% tutto l'anno sulle 4 ville).";

  const text = [
    '🔄 <b>SWITCH STRUTTURA 4 VILLE (PROTOCOLLO BLINDATO A 6 CANCELLI)</b>',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🟢 <b>Attualmente in Produzione (Vendite Aperte):</b>',
    `   <b>${currentLabel}</b>`,
    '',
    '🛡️ <b>Attualmente in Standby (Protetta):</b>',
    `   <b>${targetLabel}</b>`,
    '━━━━━━━━━━━━━━━━━━━━━━',
    '🎯 <b>OPERAZIONE PROPOSTA:</b>',
    `Passaggio da <b>${currentLabel}</b> ➔ a <b>${targetLabel}</b>`,
    '',
    '📋 <b>Cosa farà il sistema in automatico:</b>',
    `1️⃣ Metterà in <b>Stop Sell</b> le 4 ville su <b>${currentLabel}</b> e verificherà che siano chiuse.`,
    `2️⃣ Verificherà e allineerà al 100% tutte le prenotazioni (con loghi e colori OTA) e le 52 tariffe su <b>${targetLabel}</b> a porte chiuse.`,
    `3️⃣ Aprirà le vendite ufficiali su <b>${targetLabel}</b> e verificherà l'apertura.`,
    standbyRuleNote,
    '',
    '❓ <b>Sei sicuro di voler procedere con lo switch?</b>'
  ].join('\n');

  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: `✅ SÌ, CONFERMA SWITCH ➔ ${is807Active ? 'FPV (366879)' : 'Jungle (807324)'}`,
          callback_data: `swv:confirm:${targetStructure}`
        }
      ],
      [
        { text: '❌ Annulla', callback_data: 'swv:cancel' }
      ]
    ]
  };

  return { text, replyMarkup, targetStructure };
}

function buildOrderInlineKeyboard(order: any, isDining: boolean) {
  if (isDining) {
    return {
      inline_keyboard: [
        [
          { text: "🟢 Confirm / ยืนยัน", callback_data: `prepare_${order.id}` },
          { text: "✖ Reject / ยกเลิก", callback_data: `reject_${order.id}` }
        ],
        [
          { text: "🍽️ Served at Table / เสิร์ฟที่โต๊ะแล้ว", callback_data: `complete_${order.id}` }
        ]
      ]
    };
  }

  const rows: any[][] = [
    [
      { text: "🟢 Confirm / ยืนยัน", callback_data: `prepare_${order.id}` },
      { text: "✖ Reject / ยกเลิก", callback_data: `reject_${order.id}` }
    ],
    [
      {
        text: order?.tracking_active ? "🛵 GPS Active / กำลังแชร์" : "🛵 Rider Departed / ไรเดอร์ออกแล้ว",
        callback_data: `start_track_${order.id}`
      },
      { text: "🏁 Delivered / ถึงแล้ว", callback_data: `stop_track_${order.id}` }
    ]
  ];

  if (isOmisePizzaOrder(order)) {
    rows.push([
      { text: "🏦 Verify Omise / เช็คยอด Omise", callback_data: `verify_omise_${order.id}` }
    ]);
  }

  return { inline_keyboard: rows };
}

function formatReceiptLine(order: any, omiseCheck: OmiseOrderVerification | null): string | null {
  if (omiseCheck) {
    return omiseCheck.summaryHtml;
  }
  const receipt = String(order?.receipt_url || "").trim();
  if (receipt && /^https?:\/\//i.test(receipt)) {
    return `📎 <a href="${receipt}">View Receipt / ดูสลิปโอนเงิน</a>`;
  }
  if (receipt.startsWith("chrg_")) {
    return `🔖 Charge ID: <code>${receipt}</code>`;
  }
  return null;
}

function shouldPersistDiscoveredChargeId(order: any, omiseCheck: OmiseOrderVerification | null): boolean {
  if (!omiseCheck?.chargeId) return false;
  const currentReceipt = String(order?.receipt_url || "").trim();
  if (currentReceipt.startsWith("chrg_")) return false;
  if (currentReceipt.includes("/storage/v1/object/public/receipts")) return false;
  return true;
}

// 1. handleTelegramNotify
export async function handleTelegramNotify(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { orderId } = req.body;
  if (!orderId) {
    return res.status(400).json({ error: "Missing orderId parameter" });
  }

  // 🛡️ LOCAL SANDBOX BACKEND SHIELD: Block Telegram messages on localhost
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const isLocalHost = host.includes('localhost') || host.includes('127.0.0.1');
  if (isLocalHost || String(orderId).startsWith('sb-') || String(orderId).startsWith('sandbox-')) {
    console.log(`[LOCAL SANDBOX SHIELD] Telegram notification blocked for order ${orderId} on localhost.`);
    return res.status(200).json({ success: true, bypassed: 'localhost_sandbox' });
  }

  const { botToken, chatId } = await getTelegramCredentials('pizza');

  if (!botToken || !chatId) {
    console.warn("[Telegram Notification] Bot token or Chat ID is missing. Skipping notification.");
    return res.status(200).json({ message: "Telegram configuration missing, notification skipped." });
  }

  try {
    const { data: order, error: fetchError } = await supabase
      .from("pizza_orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (fetchError || !order) {
      console.error("[Telegram Notification] Order not found in database:", fetchError);
      return res.status(404).json({ error: "Order not found" });
    }

    if (order.telegram_notified) {
      console.log(`[Telegram Notification] Order ${orderId} was already notified. Skipping.`);
      return res.status(200).json({ success: true, skipped: true, message: "Already notified" });
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const itemsText = formatPizzaItemsText(items);

    const meta = extractOrderMetadata(order.address);
    const cleanAddress = meta.cleanAddress;
    const customerEmail = meta.customerEmail;
    const deliveryNotes = meta.deliveryNotes;
    const isHotelGuest = meta.isHotelGuest;

    const isDining = isPizzaDiningOrder(order);

    const targetThreadId = isDining ? PIZZA_TOPICS.RESTAURANT : PIZZA_TOPICS.WEBSITE;

    const headerTitle = isDining
      ? `🍽️ <b>NEW DINE-IN ORDER / ออเดอร์ที่โต๊ะ</b>`
      : `📦 <b>NEW PIZZA ORDER / ออเดอร์พิซซ่าใหม่</b>`;

    const payDetails = resolvePaymentDetails(order);
    const omiseCheck = await verifyOmiseOrderPayment(order);

    const messageText = [
      headerTitle,
      omiseCheck?.overrideStatusBanner ?? payDetails.statusBanner,
      isHotelGuest ? `🏨 <b>LOCATION NOTE:</b> Guest at known hotel/resort / ลูกค้าพักที่โรงแรม/สถานที่ที่เคยส่ง` : null,
      ``,
      `<b>Customer / ลูกค้า:</b> ${order.customer_name}`,
      ...buildContactLines(order.phone, order.has_whatsapp, order.has_line),
      customerEmail ? `📧 <b>Email / อีเมล:</b> ${customerEmail}` : null,
      `<b>Address / ที่อยู่:</b> ${cleanAddress}`,
      deliveryNotes ? `📝 <b>Note / หมายเหตุ:</b> <i>${deliveryNotes}</i>` : null,
      ``,
      `<b>Items / รายการอาหาร:</b>`,
      itemsText,
      ``,
      ...buildPizzaPricingLines(order, items, meta),
      payDetails.paymentLine,
      payDetails.riderNote,
      formatReceiptLine(order, omiseCheck),
      ``,
      order.latitude && order.longitude
        ? `📍 <a href="https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}">Open Google Maps / เปิด Google Maps</a>`
        : `📍 No GPS coordinates / ไม่มีพิกัด GPS`
    ]
      .filter((line) => line !== null)
      .join("\n");

    const inlineKeyboard = buildOrderInlineKeyboard(order, isDining);

    const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const response = await fetch(telegramUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: targetThreadId,
        text: formatAllDatesToDMY(messageText),
        parse_mode: "HTML",
        reply_markup: inlineKeyboard,
        disable_web_page_preview: false
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      console.error("[Telegram API Error] Failed to send message to Telegram:", result);
      return res.status(500).json({ error: "Telegram API error", details: result });
    }

    const notifyUpdate: Record<string, any> = {
      telegram_notified: true,
      telegram_message_id: result.result?.message_id
    };
    if (shouldPersistDiscoveredChargeId(order, omiseCheck) && omiseCheck?.chargeId) {
      notifyUpdate.receipt_url = omiseCheck.chargeId;
    }

    await supabase
      .from("pizza_orders")
      .update(notifyUpdate)
      .eq("id", order.id);

    // Asynchronously send order received & payment receipt email to customer in their language
    sendPizzaOrderEmail(order, "received").catch(err => {
      console.error("[Telegram Notify] Failed sending order confirmation email to customer:", err);
    });

    return res.status(200).json({ success: true, messageId: result.result?.message_id });
  } catch (err: any) {
    console.error("[Telegram Notification Server Error]:", err);
    return res.status(500).json({ error: "Internal Server Error", message: err.message });
  }
}

// 2. handleTelegramUpdateStatus
export async function handleTelegramUpdateStatus(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { orderId, status, action } = req.body || {};

  if (!orderId) {
    return res.status(400).json({ error: "orderId is required." });
  }

  // 🛡️ LOCAL SANDBOX BACKEND SHIELD: Block Supabase updates on localhost for sandbox orders
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const isLocalHost = host.includes('localhost') || host.includes('127.0.0.1');
  if (isLocalHost || String(orderId).startsWith('sb-') || String(orderId).startsWith('sandbox-')) {
    console.log(`[LOCAL SANDBOX SHIELD] Status update/delete for order ${orderId} handled locally on localhost.`);
    return res.status(200).json({ success: true, bypassed: 'localhost_sandbox', orderId, status });
  }

  // 0. If action is delete, remove directly with service_role
  if (action === "delete") {
    try {
      const { error: delError } = await supabase
        .from("pizza_orders")
        .delete()
        .eq("id", orderId);
      if (delError) {
        console.error("[Order Delete] Error deleting order from db:", delError);
        return res.status(500).json({ error: "Failed to delete order", details: delError });
      }
      return res.status(200).json({ success: true, deleted: true, orderId });
    } catch (e: any) {
      console.error("[Order Delete] Exception deleting order:", e);
      return res.status(500).json({ error: "Internal error deleting order", message: e.message });
    }
  }

  if (!status) {
    return res.status(400).json({ error: "status is required." });
  }

  try {
    // 1. Crucial: ALWAYS update the database status using service_role credentials
    const updatePayload: any = { status };

    // If cancelling or rejecting, ensure table reservation addresses get the cancellation tag
    if (status === "cancelled" || status === "rejected") {
      try {
        const { data: existing } = await supabase
          .from("pizza_orders")
          .select("address")
          .eq("id", orderId)
          .single();
        if (existing?.address && (existing.address.includes("[TABLE_RESERVATION]") || existing.address.includes("[DATE:"))) {
          if (!existing.address.includes("[CANCELLED")) {
            updatePayload.address = existing.address + " [CANCELLED:true]";
          }
        }
      } catch (e) { }
    }

    const { data: order, error: updateError } = await supabase
      .from("pizza_orders")
      .update(updatePayload)
      .eq("id", orderId)
      .select("*")
      .single();

    if (updateError || !order) {
      console.error("[Order Update] Failed to update order in database:", updateError);
      return res.status(500).json({ error: "Database update error", details: updateError });
    }

    console.log(`[Order Update] Order #${orderId} status successfully updated to "${status}" in database.`);

    // Send customer status update email asynchronously
    if (["preparing", "delivering", "completed"].includes(status)) {
      sendPizzaOrderEmail(order, status as any).catch(err => {
        console.error(`[Order Update] Failed sending ${status} email to customer:`, err);
      });
    }

    // 2. Sync to Telegram staff channel if configured
    const creds = await getTelegramCredentials('pizza');
    if (!creds) {
      console.warn("[Telegram Update] No Telegram credentials configured, DB updated successfully.");
      return res.status(200).json({ success: true, order, telegram: "no_credentials" });
    }

    const { botToken, chatId } = creds;

    if (!order.telegram_message_id) {
      console.log(`[Telegram Update] No telegram_message_id tracked for order ${orderId}, DB updated successfully.`);
      return res.status(200).json({ success: true, order, telegram: "no_tracked_message" });
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const itemsText = formatPizzaItemsText(items);

    const meta = extractOrderMetadata(order.address);
    const cleanAddress = meta.cleanAddress;
    const customerEmail = meta.customerEmail;
    const deliveryNotes = meta.deliveryNotes;

    const payDetails = resolvePaymentDetails(order);
    const isDining = isPizzaDiningOrder(order);
    const omiseCheck = await verifyOmiseOrderPayment(order);

    let messageText = [
      isDining ? `🍽️ <b>NEW DINE-IN ORDER / ออเดอร์ที่โต๊ะ</b>` : `📦 <b>NEW PIZZA ORDER / ออเดอร์พิซซ่าใหม่</b>`,
      omiseCheck?.overrideStatusBanner ?? payDetails.statusBanner,
      ``,
      `<b>Customer / ลูกค้า:</b> ${order.customer_name}`,
      ...buildContactLines(order.phone, order.has_whatsapp, order.has_line),
      customerEmail ? `📧 <b>Email / อีเมล:</b> ${customerEmail}` : null,
      `<b>Address / ที่อยู่:</b> ${cleanAddress}`,
      deliveryNotes ? `📝 <b>Note / หมายเหตุ:</b> <i>${deliveryNotes}</i>` : null,
      ``,
      `<b>Items / รายการอาหาร:</b>`,
      itemsText,
      ``,
      ...buildPizzaPricingLines(order, items, meta),
      payDetails.paymentLine,
      payDetails.riderNote,
      formatReceiptLine(order, omiseCheck),
      ``,
      order.latitude && order.longitude
        ? `📍 <a href="https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}">Open Google Maps / เปิด Google Maps</a>`
        : `📍 No GPS coordinates / ไม่มีพิกัด GPS`
    ]
      .filter((line) => line !== null)
      .join("\n");

    const actor = "Flower Power Pizza Ranong";
    let statusText = "";
    let actorText = "";
    if (status === "preparing") {
      statusText = `\n\n👨‍🍳 <b>Status: In Preparation / กำลังอบ & เตรียมอาหาร</b>`;
      actorText = `\n<i>Confirmed by / ยืนยันโดย ${actor}</i>`;
    } else if (status === "delivering") {
      statusText = `\n\n🛵 <b>Status: Out for Delivery / กำลังจัดส่ง (ไรเดอร์ออกเดินทาง)</b>`;
      actorText = `\n<i>Dispatched by / จัดส่งโดย ${actor}</i>`;
    } else if (status === "completed") {
      statusText = `\n\n✅ <b>Status: Delivered & Completed / จัดส่งเรียบร้อยแล้ว</b>`;
      actorText = `\n<i>Completed by / สำเร็จโดย ${actor}</i>`;
    } else if (status === "rejected" || status === "cancelled") {
      statusText = `\n\n❌ <b>Status: Cancelled / ยกเลิกออเดอร์</b>`;
      actorText = `\n<i>Cancelled by / ยกเลิกโดย ${actor}</i>`;
    }

    messageText += statusText + actorText;

    const inlineKeyboard = buildOrderInlineKeyboard(order, isDining);

    const editUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
    const editResponse = await fetch(editUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: order.telegram_message_id,
        text: messageText,
        parse_mode: "HTML",
        reply_markup: inlineKeyboard,
        disable_web_page_preview: false
      })
    });

    const editResult = await editResponse.json();
    return res.status(200).json({ success: editResult.ok, result: editResult });
  } catch (err: any) {
    console.error("[Telegram Update Server Error]:", err);
    return res.status(500).json({ error: "Internal Server Error", message: err.message });
  }
}

// 3. handleTelegramWebhook
export async function handleTelegramWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const update = req.body;

  const locMessage = update.message || update.edited_message;
  if (locMessage && locMessage.location) {
    const { latitude, longitude } = locMessage.location;
    console.log(`[Telegram Webhook] Received location update: lat=${latitude}, lng=${longitude}`);

    const { error: locError } = await supabase
      .from("pizza_orders")
      .update({
        driver_latitude: latitude,
        driver_longitude: longitude
      })
      .eq("tracking_active", true);

    if (locError) {
      console.error("[Telegram Webhook] Error updating driver location:", locError);
    }

    return res.status(200).json({ status: "location_updated", latitude, longitude });
  }
  // 3b. AI Booking Concierge message handling (Village Supergroup)
  const incomingMsg = update.message;
  if (incomingMsg && incomingMsg.text) {
    const deptQuery = String(req.query?.dept || '').toLowerCase();
    const isVillage = deptQuery === 'village' || String(incomingMsg.chat?.id) === '-1004329392611';

    if (isVillage || deptQuery === 'village') {
      const { botToken: vBotToken } = await getTelegramCredentials('village');
      if (vBotToken) {
        const msgText = incomingMsg.text.trim();
        const chatId = incomingMsg.chat.id;
        const threadId = incomingMsg.message_thread_id;
        const messageId = incomingMsg.message_id;

        // ── /price — Modifica rapida Prezzo Base + Cascata Last-Minute & Scudo Manuali ──
        // Attivo in Booking Editor (569) e in qualunque topic del Supergruppo Villaggio
        const priceCmdLower = msgText.toLowerCase();
        const isPriceCmd =
          priceCmdLower === '/price' ||
          priceCmdLower.startsWith('/price ') ||
          priceCmdLower.startsWith('/price@');

        const sendPriceMsg = async (text: string, replyMarkup?: any) => {
          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId,
              ...(replyMarkup ? { reply_markup: replyMarkup } : {})
            })
          });
        };

        if (isPriceCmd) {
          const priceArgs = msgText.replace(/^\/price(@\S+)?\s*/i, '').trim();
          if (!priceArgs) {
            await savePriceSessionState(supabase, chatId, threadId, {
              step: 'selecting_rooms',
              roomKeys: [],
              updatedAt: new Date().toISOString()
            });
            await sendPriceMsg(
              buildPriceSelectionText([]),
              buildPriceSelectionKeyboard([])
            );
            return res.status(200).json({ status: 'price_menu_sent' });
          }

          const parsed = parsePriceOneLiner(priceArgs);
          if (!parsed.ok) {
            await sendPriceMsg(`⚠️ ${parsed.error}`);
            return res.status(200).json({ status: 'price_parse_error' });
          }

          const prepared = await prepareTelegramPricePlan(
            supabase,
            parsed.roomKeys,
            parsed.dateFrom,
            parsed.dateTo,
            parsed.basePrice
          );
          if (!prepared.ok) {
            await sendPriceMsg(`❌ <b>Impossibile preparare l'aggiornamento:</b>\n${escapeHtml(prepared.error)}`);
            return res.status(200).json({ status: 'price_plan_error' });
          }

          await savePriceSessionState(supabase, chatId, threadId, {
            step: 'awaiting_confirm',
            roomKeys: parsed.roomKeys,
            dateFrom: parsed.dateFrom,
            dateTo: parsed.dateTo,
            basePrice: parsed.basePrice,
            updatedAt: new Date().toISOString()
          });

          const confirm = buildPriceConfirmMessage(
            parsed.roomKeys,
            parsed.dateFrom,
            parsed.dateTo,
            parsed.basePrice,
            prepared.plan
          );
          await sendPriceMsg(confirm.text, confirm.replyMarkup);
          return res.status(200).json({ status: 'price_preview_sent' });
        }

        if (!msgText.startsWith('/')) {
          const activePriceState = await loadPriceSessionState(supabase, chatId, threadId);
          if (activePriceState && activePriceState.step === 'awaiting_dates_price' && activePriceState.roomKeys.length > 0) {
            const parsedDP = parseDatesAndPriceInput(msgText);
            if (!parsedDP.ok) {
              await sendPriceMsg(
                `⚠️ ${parsedDP.error}\n\nRiprova scrivendo ad esempio <code>01/12 10/12 1490</code> oppure scrivi <code>/cancel</code> per annullare.`
              );
              return res.status(200).json({ status: 'price_dates_retry' });
            }

            const prepared = await prepareTelegramPricePlan(
              supabase,
              activePriceState.roomKeys,
              parsedDP.dateFrom,
              parsedDP.dateTo,
              parsedDP.basePrice
            );
            if (!prepared.ok) {
              await clearPriceSessionState(supabase, chatId, threadId);
              await sendPriceMsg(`❌ <b>Impossibile preparare l'aggiornamento:</b>\n${escapeHtml(prepared.error)}`);
              return res.status(200).json({ status: 'price_plan_error' });
            }

            await savePriceSessionState(supabase, chatId, threadId, {
              step: 'awaiting_confirm',
              roomKeys: activePriceState.roomKeys,
              dateFrom: parsedDP.dateFrom,
              dateTo: parsedDP.dateTo,
              basePrice: parsedDP.basePrice,
              updatedAt: new Date().toISOString()
            });

            const confirm = buildPriceConfirmMessage(
              activePriceState.roomKeys,
              parsedDP.dateFrom,
              parsedDP.dateTo,
              parsedDP.basePrice,
              prepared.plan
            );
            await sendPriceMsg(confirm.text, confirm.replyMarkup);
            return res.status(200).json({ status: 'price_preview_sent' });
          }
        }

        // ── Booking Editor Topic (ID: 569) — Gestione /sposta da mobile ──
        if (threadId === VILLAGE_TOPICS.BOOKING_EDITOR) {
          const editorStateKey = `booking_editor_state_${chatId}_${threadId}`;
          const sendEditorMsg = async (text: string, replyMarkup?: any) => {
            await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text,
                parse_mode: 'HTML',
                message_thread_id: threadId,
                reply_to_message_id: messageId,
                ...(replyMarkup ? { reply_markup: replyMarkup } : {})
              })
            });
          };

          const showAvailableRoomsForHit = async (hit: {
            id: string;
            structureId: string;
            structureName: string;
            structureEmoji: string;
            guestName: string;
            roomName: string;
            productId: string;
            checkIn: string;
            checkOut: string;
            channelName: string;
          }) => {
            const availableRooms = await findAvailableTargetRooms(hit.checkIn, hit.checkOut, hit.productId, supabase);
            if (availableRooms.length === 0) {
              await sendEditorMsg(
                `❌ Nessun altro alloggio disponibile su Octorate per le date <b>${formatDateDMY(hit.checkIn)} → ${formatDateDMY(hit.checkOut)}</b>.`
              );
              return;
            }
            const keyboardRows: any[][] = [];
            for (let i = 0; i < availableRooms.length; i += 2) {
              const pair = availableRooms.slice(i, i + 2).map(rm => ({
                text: `${rm.emoji} ${rm.shortName}`,
                callback_data: `mv:r:${hit.id}:${hit.structureId}:${rm.motherId}`
              }));
              keyboardRows.push(pair);
            }
            keyboardRows.push([{ text: '❌ Annulla', callback_data: 'mv:cancel' }]);

            await sendEditorMsg(
              `📋 <b>Prenotazione Trovata</b>\n` +
              `👤 <b>${escapeHtml(hit.guestName)}</b> (<code>#${hit.id}</code>)\n` +
              `🏨 Attuale: ${hit.structureEmoji} <b>${escapeHtml(hit.roomName)}</b>\n` +
              `📅 Date: <b>${formatDateDMY(hit.checkIn)} → ${formatDateDMY(hit.checkOut)}</b>\n` +
              `🌐 Canale: <b>${escapeHtml(hit.channelName)}</b>\n\n` +
              `👇 <b>Seleziona l'alloggio di destinazione</b> (solo alloggi liberi):`,
              { inline_keyboard: keyboardRows }
            );
          };

          const cmdLower = msgText.toLowerCase();
          if (cmdLower === '/start' || cmdLower === '/help' || cmdLower === '/menu' || cmdLower.startsWith('/start@') || cmdLower.startsWith('/help@') || cmdLower.startsWith('/menu@')) {
            await sendEditorMsg(
              `🛠️ <b>Booking Editor — Comandi Disponibili</b>\n\n` +
              `• <b>/verifica Codice</b> — Verifica live su Octorate (3 strutture) camera, prezzo e ultimo aggiornamento di una prenotazione Booking/OTA\n` +
              `• <b>/sposta</b> — Sposta una prenotazione su un altro alloggio (anche tra strutture diverse)\n` +
              `• <b>/sposta Nome o ID</b> — Cerca subito la prenotazione\n` +
              `• <b>/price</b> — Modifica al volo il prezzo base (con Last-Minute a cascata automatico e protezione date manuali)\n` +
              `• <b>/booking</b> — Genera un link di prenotazione privata con pagamento deposito per il cliente\n` +
              `• <b>/switchvillas</b> — Verifica quale struttura è attiva e passa le 4 ville tra Jungle Villas (807324) e Flower Power Village (366879)\n` +
              `• <b>/cancel</b> — Annulla l'operazione in corso\n` +
              `• <b>/menu</b> — Mostra questo elenco di comandi`
            );
            return res.status(200).json({ status: 'booking_editor_help' });
          }

          if (cmdLower === '/verifica' || cmdLower.startsWith('/verifica ') || cmdLower.startsWith('/verifica@')) {
            const verifyCode = msgText.replace(/^\/verifica(@\S+)?\s*/i, '').trim();
            if (!verifyCode) {
              await sendEditorMsg(`🔍 Usa: <code>/verifica 6397538413</code> (codice Booking.com, OTA o ID Octorate).`);
              return res.status(200).json({ status: 'booking_editor_verifica_usage' });
            }
            const { octFetch } = await createOctClient(supabase);
            const foundById = new Map<string, { item: any; structId: string }>();

            await Promise.all(
              ALL_OCTORATE_STRUCTURE_IDS.map(async (structId) => {
                try {
                  const resRef = await octFetch(`https://api.octorate.com/connect/rest/v1/reservation/${structId}?refer=${encodeURIComponent(verifyCode)}`);
                  if (resRef.ok) {
                    const j = await resRef.json();
                    const list = Array.isArray(j?.data) ? j.data : (Array.isArray(j) ? j : []);
                    for (const item of list) {
                      const idStr = String(item?.id || '');
                      if (!idStr) continue;
                      const ownerId = item?.accommodation?.id ? String(item.accommodation.id) : structId;
                      if (!foundById.has(idStr) || structId === ownerId) {
                        foundById.set(idStr, { item, structId: ownerId });
                      }
                    }
                  }
                } catch { /* non-blocking */ }
              })
            );

            if (foundById.size === 0 && /^\d{6,14}$/.test(verifyCode)) {
              await Promise.all(
                ALL_OCTORATE_STRUCTURE_IDS.map(async (structId) => {
                  try {
                    const resId = await octFetch(`https://api.octorate.com/connect/rest/v1/reservation/${structId}/${verifyCode}`);
                    if (resId.ok) {
                      const item = await resId.json();
                      if (item?.id) {
                        const ownerId = item?.accommodation?.id ? String(item.accommodation.id) : structId;
                        foundById.set(String(item.id), { item, structId: ownerId });
                      }
                    }
                  } catch { /* non-blocking */ }
                })
              );
            }

            const matches = Array.from(foundById.values()).slice(0, 5);
            if (matches.length === 0) {
              await sendEditorMsg(
                `❌ Nessuna prenotazione trovata su Octorate per <code>${escapeHtml(verifyCode)}</code> su nessuna delle 3 strutture.`
              );
              return res.status(200).json({ status: 'booking_editor_verifica', found: 0 });
            }

            const formatThaiTimestamp = (raw?: string) => {
              if (!raw) return 'N/D';
              const clean = String(raw).replace(/\[.*?\]/g, '');
              const d = new Date(clean);
              if (isNaN(d.getTime())) return String(raw);
              return new Intl.DateTimeFormat('it-IT', {
                timeZone: 'Asia/Bangkok',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              }).format(d) + ' (UTC+7)';
            };

            const cards = await Promise.all(matches.map(async ({ item, structId }) => {
              const structCfg = OCTORATE_STRUCTURES.find(s => s.id === structId);
              const structLabel = structCfg ? `${structCfg.badgeEmoji} ${structCfg.name}` : structId;
              const guest = `${item.firstName || ''} ${item.lastName || ''}`.trim() || item.guestsList || 'Ospite';
              const cin = toThailandDateStr(item.checkin);
              const cout = toThailandDateStr(item.checkout);
              const otaCode = item.channelRefer || item.refer || '-';
              const amount = Number(item.totalGross ?? item.roomGross ?? 0);
              const pmsProd = String(item.pmsProduct || item.product || '');

              let overlapNote = '';
              if (cin && cout && pmsProd && !['CANCELLED', 'CANCELED', 'DELETED', 'VOID', 'REJECTED'].includes(String(item.status || '').toUpperCase())) {
                try {
                  const ovRes = await octFetch(`https://api.octorate.com/connect/rest/v1/reservation/${structId}?type=STAY&startDate=${cin}&endDate=${cout}&size=50&page=0`);
                  if (ovRes.ok) {
                    const ovJson = await ovRes.json();
                    const ovList = Array.isArray(ovJson?.data) ? ovJson.data : (Array.isArray(ovJson) ? ovJson : []);
                    const conflicts = ovList.filter((other: any) => {
                      if (String(other.id) === String(item.id)) return false;
                      const st = String(other.status || '').toUpperCase();
                      if (['CANCELLED', 'CANCELED', 'DELETED', 'VOID', 'REJECTED'].includes(st) || other.cancelled) return false;
                      if (String(other.privateNotes || '').includes('[MIRROR_SYNC]') || String(other.refer || '').startsWith('MIRROR-')) return false;
                      const otherPms = String(other.pmsProduct || other.product || '');
                      if (otherPms !== pmsProd) return false;
                      const oIn = toThailandDateStr(other.checkin);
                      const oOut = toThailandDateStr(other.checkout);
                      return oIn < cout && cin < oOut;
                    });
                    if (conflicts.length > 0) {
                      overlapNote = `\n⚠️ <b>Sovrapposizione rilevata</b> con: ${conflicts.map((c: any) => `#${c.id} (${escapeHtml(`${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Ospite')})`).join(', ')}`;
                    }
                  }
                } catch { /* non-blocking */ }
              }

              return (
                `🏨 <b>${escapeHtml(structLabel)}</b>\n` +
                `👤 <b>${escapeHtml(guest)}</b> • Stato: <b>${escapeHtml(String(item.status || 'N/D'))}</b>\n` +
                `🆔 Octorate: <code>#${item.id}</code> | OTA: <code>${escapeHtml(String(otaCode))}</code>\n` +
                `🛏️ Alloggio: <b>${escapeHtml(String(item.roomName || '-'))}</b> (prod: <code>${escapeHtml(String(item.product || '-'))}</code>)\n` +
                `📅 Date: <b>${formatDateDMY(cin)} → ${formatDateDMY(cout)}</b>\n` +
                `💰 Totale Octorate: <b>${amount.toLocaleString('it-IT')} ${escapeHtml(String(item.currency || 'THB'))}</b>\n` +
                `🕒 Ultimo agg. Octorate: <b>${escapeHtml(formatThaiTimestamp(item.updateTime))}</b>${overlapNote}`
              );
            }));

            await sendEditorMsg(
              `🔍 <b>Verifica Live Octorate</b> (<code>${escapeHtml(verifyCode)}</code>)\n\n${cards.join('\n\n──────────\n\n')}`
            );
            return res.status(200).json({ status: 'booking_editor_verifica', found: matches.length });
          }

          if (msgText === '/switchvillas' || msgText.startsWith('/switchvillas@') || msgText.startsWith('/switchvillas ')) {
            const currentActive = await getActiveJungleSource(supabase);
            const prompt = buildSwitchVillasPrompt(currentActive);
            await sendEditorMsg(prompt.text, prompt.replyMarkup);
            return res.status(200).json({
              status: 'booking_editor_switchvillas_prompt',
              currentActive,
              targetStructure: prompt.targetStructure
            });
          }

          const offerWizardKey = `offer_wizard_${chatId}_${threadId}`;

          if (msgText === '/cancel' || msgText.startsWith('/cancel@')) {
            if (supabase) {
              await supabase.from('telegram_config').delete().eq('id', editorStateKey);
              await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
              await clearPriceSessionState(supabase, chatId, threadId);
            }
            await sendEditorMsg('❌ Operazione annullata. Scrivi /sposta, /price o /booking quando vuoi iniziare.');
            return res.status(200).json({ status: 'booking_editor_cancelled' });
          }

          const isOffertaCmd =
            cmdLower === '/booking' ||
            cmdLower.startsWith('/booking ') ||
            cmdLower.startsWith('/booking@') ||
            cmdLower === '/offerta' ||
            cmdLower.startsWith('/offerta ') ||
            cmdLower.startsWith('/offerta@');
          if (isOffertaCmd) {
            const inlineArgs = msgText.replace(/^\/(?:booking|offerta)(@\S+)?\s*/i, '').trim();
            if (!inlineArgs) {
              const roomRows: any[][] = [];
              for (let i = 0; i < PRIVATE_OFFER_ROOMS.length; i += 2) {
                roomRows.push(
                  PRIVATE_OFFER_ROOMS.slice(i, i + 2).map(rm => ({
                    text: rm.name,
                    callback_data: `po:r:${rm.id}`
                  }))
                );
              }
              roomRows.push([{ text: '❌ Annulla', callback_data: 'po:cancel' }]);
              await sendEditorMsg(
                `🎟️ <b>Nuova Prenotazione Privata (/booking)</b>\n\n` +
                `👇 <b>1/10 · Seleziona l'alloggio</b> per iniziare la procedura guidata:`,
                { inline_keyboard: roomRows }
              );
              return res.status(200).json({ status: 'private_offer_room_picker' });
            }

            const parsed = parseTelegramOfferCommand(msgText);
            if (!parsed.ok) {
              await sendEditorMsg(
                `⚠️ ${escapeHtml(parsed.error)}\n\n` +
                `Esempio:\n<code>/booking Room 4 | 06/01/2027 11/01/2027 | 1690 -10% | 2+2 | 4x150 | Andrea Mittag | andinomine@hotmail.com</code>`
              );
              return res.status(200).json({ status: 'private_offer_parse_error' });
            }
            const offer = createPrivateOfferRecord(parsed.input);
            await savePrivateOffer(offer, supabase);
            await sendEditorMsg(formatOfferSummaryMsg(offer));
            return res.status(200).json({ status: 'private_offer_created', token: offer.token });
          }

          const isSpostaCmd = msgText === '/sposta' || msgText.startsWith('/sposta ') || msgText.startsWith('/sposta@');
          let searchQuery = '';

          if (isSpostaCmd) {
            searchQuery = msgText.replace(/^\/sposta(@\S+)?\s*/i, '').trim();
            if (!searchQuery) {
              if (supabase) {
                await supabase.from('telegram_config').upsert({
                  id: editorStateKey,
                  bot_token: 'awaiting_move_query',
                  chat_id: String(chatId),
                  updated_at: new Date().toISOString()
                });
              }
              await sendEditorMsg(
                `🔄 <b>Sposta Prenotazione</b>\n\n` +
                `Quale prenotazione vuoi spostare?\n` +
                `Scrivi qui il <b>nome dell'ospite</b> oppure l'<b>ID prenotazione</b> (es. <code>Pozdeev</code> oppure <code>130371809</code>):`,
                { force_reply: true, selective: true }
              );
              return res.status(200).json({ status: 'booking_editor_awaiting_query' });
            }
          } else {
            // Wizard guidato passo-passo per /booking
            if (supabase) {
              const { data: owData } = await supabase
                .from('telegram_config')
                .select('bot_token')
                .eq('id', offerWizardKey)
                .maybeSingle();
              if (owData?.bot_token) {
                let wizardState: any = null;
                try {
                  wizardState = JSON.parse(owData.bot_token);
                } catch {}

                const saveWizardState = async (nextState: any) => {
                  await supabase.from('telegram_config').upsert({
                    id: offerWizardKey,
                    bot_token: JSON.stringify(nextState),
                    chat_id: String(chatId),
                    updated_at: new Date().toISOString()
                  });
                };

                if (wizardState?.step === 'awaiting_checkin') {
                  const checkIn = normalizeOfferDateStr(msgText);
                  if (!checkIn) {
                    await sendEditorMsg(
                      `⚠️ Data di arrivo non valida. Scrivi nel formato <code>GG/MM/AAAA</code> (es. <code>06/01/2027</code>) oppure <code>/cancel</code>:`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_checkin_retry' });
                  }
                  await saveWizardState({ ...wizardState, step: 'awaiting_checkout', checkIn });
                  await sendEditorMsg(
                    `📅 Arrivo: <b>${formatDateDMY(checkIn)}</b>\n\n` +
                    `<b>3/10 · Inserisci la data di partenza</b> (es. <code>11/01/2027</code>):`,
                    { force_reply: true, selective: true }
                  );
                  return res.status(200).json({ status: 'po_awaiting_checkout' });
                }

                if (wizardState?.step === 'awaiting_checkout') {
                  const checkOut = normalizeOfferDateStr(msgText);
                  if (!checkOut || checkOut <= wizardState.checkIn) {
                    await sendEditorMsg(
                      `⚠️ Data di partenza non valida (deve essere successiva al ${formatDateDMY(wizardState.checkIn)}). Riprova (es. <code>11/01/2027</code>) oppure <code>/cancel</code>:`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_checkout_retry' });
                  }
                  const room = findPrivateOfferRoom(wizardState.accommodationId);
                  if (!room) {
                    await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
                    await sendEditorMsg('❌ Alloggio non trovato. Scrivi /booking per ricominciare.');
                    return res.status(200).json({ status: 'po_room_missing' });
                  }
                  const priceInfo = await resolveLiveWebsiteNightlyPrice(
                    room,
                    wizardState.checkIn,
                    checkOut,
                    supabase
                  );
                  const hasPriorSegments = Array.isArray(wizardState.segments) && wizardState.segments.length > 0;
                  if (hasPriorSegments && wizardState.guestName) {
                    await saveWizardState({
                      ...wizardState,
                      step: 'awaiting_breakfast',
                      checkOut,
                      roomBaseNightly: priceInfo.nightlyPrice,
                      priceSource: priceInfo.source
                    });
                    await sendEditorMsg(
                      `📅 <b>${formatDateDMY(wizardState.checkIn)} → ${formatDateDMY(checkOut)}</b>\n` +
                      `💡 Tariffa online rilevata per <b>${escapeHtml(room.name)}</b>: <b>${priceInfo.nightlyPrice.toLocaleString('en')} THB/notte</b>\n\n` +
                      `🍳 <b>Colazioni incluse per ${escapeHtml(room.name)}?</b>`,
                      {
                        inline_keyboard: [
                          [{ text: '❌ No colazioni', callback_data: 'po:bf:0' }],
                          [{ text: '🍳 Sì — 200 THB/cad. (Listino Sito)', callback_data: 'po:bf:200' }],
                          [{ text: '🍳 Sì — 150 THB/cad. (Speciale)', callback_data: 'po:bf:150' }],
                          [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                        ]
                      }
                    );
                    return res.status(200).json({ status: 'po_awaiting_breakfast' });
                  }
                  await saveWizardState({
                    ...wizardState,
                    step: 'awaiting_guest_name',
                    checkOut,
                    roomBaseNightly: priceInfo.nightlyPrice,
                    priceSource: priceInfo.source
                  });
                  await sendEditorMsg(
                    `📅 <b>${formatDateDMY(wizardState.checkIn)} → ${formatDateDMY(checkOut)}</b>\n` +
                    `💡 Tariffa online rilevata per <b>${escapeHtml(room.name)}</b>: <b>${priceInfo.nightlyPrice.toLocaleString('en')} THB/notte</b>\n\n` +
                    `👤 <b>4/10 · Inserisci Nome e Cognome del cliente</b> (es. <code>Andrea Mittag</code>):`,
                    { force_reply: true, selective: true }
                  );
                  return res.status(200).json({ status: 'po_awaiting_guest_name' });
                }

                if (wizardState?.step === 'awaiting_guest_name') {
                  const guestName = msgText.trim();
                  if (guestName.length < 2) {
                    await sendEditorMsg(
                      `⚠️ Inserisci almeno Nome e Cognome del cliente (es. <code>Andrea Mittag</code>):`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_guest_name_retry' });
                  }
                  await saveWizardState({ ...wizardState, step: 'awaiting_breakfast', guestName });
                  await sendEditorMsg(
                    `👤 Cliente: <b>${escapeHtml(guestName)}</b>\n\n` +
                    `🍳 <b>5/10 · Vuole le colazioni incluse?</b>`,
                    {
                      inline_keyboard: [
                        [{ text: '❌ No colazioni', callback_data: 'po:bf:0' }],
                        [{ text: '🍳 Sì — 200 THB/cad. (Listino Sito)', callback_data: 'po:bf:200' }],
                        [{ text: '🍳 Sì — 150 THB/cad. (Speciale)', callback_data: 'po:bf:150' }],
                        [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                      ]
                    }
                  );
                  return res.status(200).json({ status: 'po_awaiting_breakfast' });
                }

                if (wizardState?.step === 'awaiting_guests') {
                  const gm = msgText.trim().match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
                  if (!gm || Number(gm[1]) < 1) {
                    await sendEditorMsg(
                      `⚠️ Scrivi semplicemente il numero di ospiti (es. <code>2</code>, <code>3</code>, <code>4</code>):`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_guests_retry' });
                  }
                  const adults = Number(gm[1]);
                  const children = gm[2] ? Number(gm[2]) : 0;
                  const totalGuests = adults + children;
                  const breakfastCount = Number(wizardState.breakfastUnitPrice || 0) > 0 ? totalGuests : 0;
                  const currentSeg = {
                    accommodationId: Number(wizardState.accommodationId),
                    roomName: String(wizardState.roomName || ''),
                    checkIn: String(wizardState.checkIn),
                    checkOut: String(wizardState.checkOut),
                    adults,
                    children,
                    roomBaseNightly: Number(wizardState.roomBaseNightly || 0),
                    extraAC: Boolean(wizardState.extraAC),
                    acNightlyPrice: Number(wizardState.acNightlyPrice || 0),
                    breakfastCount,
                    breakfastUnitPrice: Number(wizardState.breakfastUnitPrice || 0)
                  };
                  const segments = [...(Array.isArray(wizardState.segments) ? wizardState.segments : []), currentSeg];
                  await saveWizardState({
                    ...wizardState,
                    step: 'awaiting_more_rooms',
                    adults,
                    children,
                    breakfastCount,
                    segments
                  });
                  const segList = segments
                    .map((s: any, i: number) => `${i + 1}. <b>${escapeHtml(s.roomName)}</b> · ${formatDateDMY(s.checkIn)} → ${formatDateDMY(s.checkOut)} (${Number(s.adults) + Number(s.children)} ospiti)`)
                    .join('\n');
                  await sendEditorMsg(
                    `👥 Ospiti per <b>${escapeHtml(currentSeg.roomName)}</b>: <b>${totalGuests}</b>\n\n` +
                    `🏡 <b>Camere selezionate finora (${segments.length}):</b>\n${segList}\n\n` +
                    `Vuoi aggiungere un'altra camera (contigua o contemporanea) oppure procedere con i dati cliente?`,
                    {
                      inline_keyboard: [
                        [{ text: "➕ Aggiungi un'altra camera", callback_data: 'po:seg:add' }],
                        [{ text: '✅ Prosegui con i dati cliente', callback_data: 'po:seg:done' }],
                        [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                      ]
                    }
                  );
                  return res.status(200).json({ status: 'po_awaiting_more_rooms' });
                }

                if (wizardState?.step === 'awaiting_edit_email' && wizardState?.editToken) {
                  const emailMatch = msgText.trim().match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
                  if (!emailMatch) {
                    await sendEditorMsg(
                      `⚠️ Email non valida. Scrivi un indirizzo email corretto (es. <code>cliente@email.com</code>) oppure <code>/cancel</code>:`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_edit_email_retry' });
                  }
                  const updated = await updatePrivateOfferContact(wizardState.editToken, { guestEmail: emailMatch[0].trim() }, supabase);
                  await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
                  if (!updated) {
                    await sendEditorMsg('❌ Offerta non trovata.');
                    return res.status(200).json({ status: 'po_edit_not_found' });
                  }
                  await sendEditorMsg(`✅ Email aggiornata!\n\n${formatOfferSummaryMsg(updated)}`, buildOfferContactKeyboard(updated.token));
                  return res.status(200).json({ status: 'po_edit_email_done', token: updated.token });
                }

                if (wizardState?.step === 'awaiting_edit_phone' && wizardState?.editToken) {
                  const guestPhone = msgText.trim();
                  if (guestPhone.length < 5) {
                    await sendEditorMsg(
                      `⚠️ Numero troppo corto. Scrivi il telefono completo (es. <code>+420 608 130 018</code>) oppure <code>/cancel</code>:`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_edit_phone_retry' });
                  }
                  const updated = await updatePrivateOfferContact(wizardState.editToken, { guestPhone }, supabase);
                  await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
                  if (!updated) {
                    await sendEditorMsg('❌ Offerta non trovata.');
                    return res.status(200).json({ status: 'po_edit_not_found' });
                  }
                  await sendEditorMsg(`✅ Telefono aggiornato!\n\n${formatOfferSummaryMsg(updated)}`, buildOfferContactKeyboard(updated.token));
                  return res.status(200).json({ status: 'po_edit_phone_done', token: updated.token });
                }

                if (wizardState?.step === 'awaiting_email') {
                  const emailMatch = msgText.trim().match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
                  if (!emailMatch) {
                    await sendEditorMsg(
                      `⚠️ Email non valida. Scrivi un indirizzo email corretto (es. <code>cliente@email.com</code>):`,
                      { force_reply: true, selective: true }
                    );
                    return res.status(200).json({ status: 'po_email_retry' });
                  }
                  const guestEmail = emailMatch[0].trim();
                  await saveWizardState({
                    ...wizardState,
                    step: 'awaiting_phone',
                    guestEmail
                  });
                  await sendEditorMsg(
                    `📧 Email: <code>${escapeHtml(guestEmail)}</code>\n\n` +
                    `📞 <b>9/10 · Inserisci il numero di telefono / WhatsApp del cliente</b> (es. <code>+4915736606402</code>), oppure clicca <b>Salta</b>:`,
                    {
                      inline_keyboard: [
                        [{ text: '⏭️ Salta (lo inserisce il cliente)', callback_data: 'po:phone:skip' }],
                        [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                      ]
                    }
                  );
                  return res.status(200).json({ status: 'po_awaiting_phone' });
                }

                if (wizardState?.step === 'awaiting_phone') {
                  const guestPhone = msgText.trim();
                  if (guestPhone.length < 5) {
                    await sendEditorMsg(
                      `⚠️ Numero troppo corto. Scrivi il telefono completo (es. <code>+393331234567</code>) oppure clicca <b>Salta</b>:`,
                      {
                        inline_keyboard: [
                          [{ text: '⏭️ Salta (lo inserisce il cliente)', callback_data: 'po:phone:skip' }],
                          [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                        ]
                      }
                    );
                    return res.status(200).json({ status: 'po_phone_retry' });
                  }
                  await saveWizardState({
                    ...wizardState,
                    step: 'awaiting_expiry',
                    guestPhone
                  });
                  await sendEditorMsg(
                    `📞 Telefono: <b>${escapeHtml(guestPhone)}</b>\n\n` +
                    `⏳ <b>Scadenza · Quanti giorni di validità deve avere il link?</b>\nScegli un pulsante oppure scrivi un numero di giorni (es. <code>2</code>, <code>5</code>, <code>10</code>):`,
                    {
                      inline_keyboard: [
                        [
                          { text: '1 giorno', callback_data: 'po:exp:1' },
                          { text: '3 giorni', callback_data: 'po:exp:3' }
                        ],
                        [
                          { text: '7 giorni', callback_data: 'po:exp:7' },
                          { text: '14 giorni', callback_data: 'po:exp:14' }
                        ],
                        [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                      ]
                    }
                  );
                  return res.status(200).json({ status: 'po_awaiting_expiry' });
                }

                if (wizardState?.step === 'awaiting_expiry') {
                  const daysMatch = msgText.trim().match(/^(\d{1,3})$/);
                  const expiresInDays = daysMatch ? Number(daysMatch[1]) : NaN;
                  if (Number.isNaN(expiresInDays) || expiresInDays < 1 || expiresInDays > 365) {
                    await sendEditorMsg(
                      `⚠️ Scrivi un numero intero tra <code>1</code> e <code>365</code> giorni (es. <code>3</code>) oppure usa i pulsanti:`,
                      {
                        inline_keyboard: [
                          [
                            { text: '1 giorno', callback_data: 'po:exp:1' },
                            { text: '3 giorni', callback_data: 'po:exp:3' }
                          ],
                          [
                            { text: '7 giorni', callback_data: 'po:exp:7' },
                            { text: '14 giorni', callback_data: 'po:exp:14' }
                          ],
                          [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
                        ]
                      }
                    );
                    return res.status(200).json({ status: 'po_expiry_retry' });
                  }
                  const nextState = {
                    ...wizardState,
                    step: 'awaiting_discount',
                    expiresInDays
                  };
                  await saveWizardState(nextState);
                  const preview = buildOfferDiscountPreview(nextState);
                  await sendEditorMsg(preview.text, preview.replyMarkup);
                  return res.status(200).json({ status: 'po_awaiting_discount' });
                }

                if (wizardState?.step === 'awaiting_details' && wizardState?.accommodationId) {
                  const room = findPrivateOfferRoom(wizardState.accommodationId);
                  if (room) {
                    const parsed = parseTelegramOfferCommand(msgText, room);
                    if (!parsed.ok) {
                      await sendEditorMsg(
                        `⚠️ ${escapeHtml(parsed.error)}\n\n` +
                        `Riprova scrivendo ad es.:\n` +
                        `<code>06/01/2027 11/01/2027 | 1690 -10% | 2+2 | 4x150 | Nome Cognome | email@esempio.com</code>\n` +
                        `Oppure scrivi <code>/cancel</code> per annullare.`
                      );
                      return res.status(200).json({ status: 'private_offer_wizard_retry' });
                    }
                    const offer = createPrivateOfferRecord(parsed.input);
                    await savePrivateOffer(offer, supabase);
                    await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
                    await sendEditorMsg(formatOfferSummaryMsg(offer));
                    return res.status(200).json({ status: 'private_offer_wizard_created', token: offer.token });
                  }
                }
              }
            }

            // Controlla se siamo in attesa di risposta per /sposta
            let awaiting = false;
            if (supabase) {
              const { data: stData } = await supabase
                .from('telegram_config')
                .select('bot_token')
                .eq('id', editorStateKey)
                .maybeSingle();
              if (stData?.bot_token === 'awaiting_move_query') {
                awaiting = true;
                await supabase.from('telegram_config').delete().eq('id', editorStateKey);
              }
            }
            if (!awaiting) {
              return res.status(200).json({ status: 'booking_editor_ignored_non_command' });
            }
            searchQuery = msgText;
          }

          // Esegui ricerca su tutte e 3 le strutture
          const hits = await searchOctorateReservations(searchQuery, supabase);
          if (hits.length === 0) {
            await sendEditorMsg(
              `🔍 Nessuna prenotazione attiva trovata per "<code>${escapeHtml(searchQuery)}</code>".\nScrivi /sposta per riprovare.`
            );
            return res.status(200).json({ status: 'booking_editor_no_hits' });
          }

          if (hits.length === 1) {
            await showAvailableRoomsForHit(hits[0]);
            return res.status(200).json({ status: 'booking_editor_single_hit' });
          }

          const pickButtons = hits.slice(0, 8).map(h => ([{
            text: `${h.structureEmoji} ${h.guestName} · ${h.roomName} (${formatDateDMY(h.checkIn).slice(0, 5)}→${formatDateDMY(h.checkOut).slice(0, 5)})`,
            callback_data: `mv:p:${h.id}:${h.structureId}`
          }]));
          pickButtons.push([{ text: '❌ Annulla', callback_data: 'mv:cancel' }]);

          await sendEditorMsg(
            `🔍 Trovate <b>${hits.length}</b> prenotazioni per "<code>${escapeHtml(searchQuery)}</code>".\nScegli quale vuoi spostare:`,
            { inline_keyboard: pickButtons }
          );
          return res.status(200).json({ status: 'booking_editor_multi_hits' });
        }

        // Auto-persist active topic thread_id for Concierge Bot
        if (threadId && supabase) {
          supabase
            .from('telegram_config')
            .upsert({
              id: 'village_concierge_topic_id',
              bot_token: String(threadId),
              chat_id: String(chatId),
              updated_at: new Date().toISOString()
            })
            .then(() => { })
            .catch(() => { });
        }

        // /start, /help or /menu
        const cmdLower = msgText.toLowerCase();
        if (cmdLower === '/start' || cmdLower === '/help' || cmdLower === '/menu' || cmdLower.startsWith('/start@') || cmdLower.startsWith('/help@') || cmdLower.startsWith('/menu@')) {
          let welcomeText = '';

          if (threadId === VILLAGE_TOPICS.BOOKINGS) {
            welcomeText = [
              '🛏️ <b>Topic: Prenotazioni (Bookings)</b>',
              '',
              'Questo topic riceve le notifiche in tempo reale delle nuove prenotazioni.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.',
              '• <i>Comandi AI Concierge:</i> <b>/messaggio</b>, <b>/richiesta</b>, <b>/mod</b>, <b>/mod2</b>, <b>/input</b>, <b>/dati</b>, <b>/cancel</b>'
            ].join('\n');
          } else if (threadId === VILLAGE_TOPICS.MODIFICATIONS_CANCELLATIONS) {
            welcomeText = [
              '🔄 <b>Topic: Modifiche & Cancellazioni</b>',
              '',
              'Questo topic riceve gli aggiornamenti su modifiche e cancellazioni da Octorate.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.',
              '• <i>Comandi AI Concierge:</i> <b>/messaggio</b>, <b>/richiesta</b>, <b>/mod</b>, <b>/mod2</b>, <b>/input</b>, <b>/dati</b>, <b>/cancel</b>'
            ].join('\n');
          } else if (threadId === VILLAGE_TOPICS.ALERTS_OVERBOOKING) {
            welcomeText = [
              '🚨 <b>Topic: Alert & Overbooking</b>',
              '',
              'Questo topic riceve gli avvisi critici di disponibilità e overbooking.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.',
              '• <i>Comandi AI Concierge:</i> <b>/messaggio</b>, <b>/richiesta</b>, <b>/mod</b>, <b>/mod2</b>, <b>/input</b>, <b>/dati</b>, <b>/cancel</b>'
            ].join('\n');
          } else if (threadId === VILLAGE_TOPICS.DAILY_REPORT) {
            welcomeText = [
              '📊 <b>Topic: Daily Report</b>',
              '',
              'Questo topic riceve il riepilogo giornaliero di arrivi, partenze e occupazione.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.',
              '• <i>Comandi AI Concierge:</i> <b>/messaggio</b>, <b>/richiesta</b>, <b>/mod</b>, <b>/mod2</b>, <b>/input</b>, <b>/dati</b>, <b>/cancel</b>'
            ].join('\n');
          } else {
            welcomeText = [
              '🌺 <b>Flower Power Village — AI Booking Concierge</b>',
              '',
              'Benvenuto nel topic <b>Concierge Bot</b>!',
              'Incolla qui qualsiasi richiesta ricevuta dai clienti via WhatsApp, Email o Social (in qualunque lingua).',
              '',
              '🤖 <b>Comandi e Funzioni:</b>',
              '• <b>/messaggio o /richiesta:</b> elabora la richiesta cliente (oppure incolla direttamente il testo!).',
              '• <b>/mod:</b> modifica la risposta e propone di <b>memorizzare la regola permanente</b> per il futuro.',
              '• <b>/mod2:</b> modifica estemporanea <b>solo per questa risposta</b> (senza apprendere alcuna regola).',
              '• <b>/input o /dati:</b> inserisce direttamente informazioni e nozioni nella Knowledge Base.',
              '• <b>/cancel:</b> annulla qualsiasi modalità attiva.',
              '• <b>/menu:</b> mostra questo elenco di comandi.'
            ].join('\n');
          }

          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: welcomeText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'welcome_sent' });
        }

        // /cancel - Annulla modalità di input o modifica
        const stateKey = `concierge_input_state_${chatId}_${threadId || '0'}`;
        const lastReplyKey = `concierge_last_reply_${chatId}_${threadId || '0'}`;
        if (msgText === '/cancel' || msgText.startsWith('/cancel@')) {
          if (supabase) {
            try {
              await supabase.from('telegram_config').delete().in('id', [stateKey, `${stateKey}_context`]);
              await clearPriceSessionState(supabase, chatId, threadId);
            } catch (e) { }
          }
          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: '❌ <i>Operazione annullata.</i>',
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'input_cancelled' });
        }

        // /mod o /modifica - Modalità esplicita per correggere o perfezionare l'ultima risposta del bot (con proposta di memorizzazione regola)
        const isModCmd = msgText === '/mod' || msgText.startsWith('/mod@') || msgText === '/modifica' || msgText.startsWith('/modifica@');
        const hasInlineMod = msgText.startsWith('/mod ') || msgText.startsWith('/modifica ');

        // /mod2 - Modifica una-tantum (senza memorizzazione di regole per il futuro)
        const isMod2Cmd = msgText === '/mod2' || msgText.startsWith('/mod2@');
        const hasInlineMod2 = msgText.startsWith('/mod2 ');

        if (isMod2Cmd && !hasInlineMod2) {
          if (supabase) {
            await supabase.from('telegram_config').upsert({
              id: stateKey,
              bot_token: 'awaiting_modification_onetime',
              chat_id: String(incomingMsg.from?.id || ''),
              updated_at: new Date().toISOString()
            });
          }

          const promptText = [
            '⚡ <b>MODALITÀ MODIFICA VOLANTE (/mod2) ATTIVA</b> 📝',
            '',
            'Dimmi cosa desideri modificare solo per questo cliente!',
            '',
            '🛡️ <i>Nota: Questa modifica verrà applicata solo adesso e <b>NON verrà memorizzata</b> per il futuro.</i>',
            '',
            '<i>(Invia /cancel per annullare)</i>'
          ].join('\n');

          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: promptText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to: messageId
            })
          });
          return res.status(200).json({ status: 'awaiting_modification_onetime' });
        }

        if (isModCmd && !hasInlineMod) {
          if (supabase) {
            await supabase.from('telegram_config').upsert({
              id: stateKey,
              bot_token: 'awaiting_modification',
              chat_id: String(incomingMsg.from?.id || ''),
              updated_at: new Date().toISOString()
            });
          }

          const promptText = [
            '✏️ <b>MODALITÀ MODIFICA RISPOSTA ATTIVA</b> 🧠',
            '',
            'Dimmi cosa desideri correggere o modificare nella risposta!',
            '',
            '⚡ <b>Esempi di modifiche che puoi scrivermi:</b>',
            '• <i>"Aggiungi che abbiamo anche scooter a noleggio a 250 THB/giorno"</i>',
            '• <i>"Togli la parte sul traghetto, vuole solo sapere la camera"</i>',
            '• <i>"Offrigli la Villa A e fai un preventivo di 4 notti invece di 5"</i>',
            '• <i>"Rispondi in tedesco/francese/italiano"</i>',
            '',
            '<i>Rigenererò subito il testo WhatsApp perfezionato e ti mostrerò il pulsante per memorizzare la regola!</i>',
            '',
            '<i>(Invia /cancel per annullare)</i>'
          ].join('\n');

          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: promptText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'awaiting_modification' });
        }

        // /input o /dati - Attiva la modalità conversazionale per assorbire informazioni
        const isInputCmd = msgText === '/input' || msgText.startsWith('/input@') || msgText === '/dati' || msgText.startsWith('/dati@');
        const hasInlineInput = msgText.startsWith('/input ') || msgText.startsWith('/dati ');

        if (isInputCmd && !hasInlineInput) {
          if (supabase) {
            await supabase.from('telegram_config').upsert({
              id: stateKey,
              bot_token: 'awaiting_data_input',
              chat_id: String(incomingMsg.from?.id || ''),
              updated_at: new Date().toISOString()
            });
          }

          const promptText = [
            '📥 <b>MODALITÀ ACQUISIZIONE DATI ATTIVA</b> 🧠',
            '',
            'Sono pronto! ✍️',
            'Invia pure adesso il messaggio con le informazioni o i dati da assorbire (testi, orari, prezzi, elenchi, descrizioni alloggi o servizi).',
            '',
            '<i>Non serve alcun prefisso: il tuo prossimo messaggio verrà trattato al 100% come informazione aziendale da memorizzare e inserire nella Knowledge Base!</i>',
            '',
            '<i>(Invia /cancel se desideri annullare)</i>'
          ].join('\n');

          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: promptText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'awaiting_data_input' });
        }

        // /messaggio o /richiesta - Modalità per inserire la richiesta di un cliente
        const isMsgCmd = msgText === '/messaggio' || msgText.startsWith('/messaggio@') || msgText === '/richiesta' || msgText.startsWith('/richiesta@');
        const hasInlineMsg = msgText.startsWith('/messaggio ') || msgText.startsWith('/richiesta ');

        if (isMsgCmd && !hasInlineMsg) {
          if (supabase) {
            await supabase.from('telegram_config').upsert({
              id: stateKey,
              bot_token: 'awaiting_guest_message',
              chat_id: String(incomingMsg.from?.id || ''),
              updated_at: new Date().toISOString()
            });
          }

          const promptText = [
            '💬 <b>MODALITÀ RICHIESTA CLIENTE ATTIVA</b> 🌴',
            '',
            'Incolla pure adesso il messaggio ricevuto dall\'ospite (da WhatsApp, Email, Booking, ecc. in qualunque lingua).',
            '',
            '⚡ <b>Cosa farò per te:</b>',
            '• Verificherò date, soggiorno minimo e disponibilità live su Octorate PMS.',
            '• Calcolerò le tariffe e gli sconti sito web (-10%, -15%, -20%).',
            '• Compilerò la risposta perfetta con tutte le info (A/C, pizza, come arrivare, link al calendario).',
            '• Ti fornirò il <b>blocco WhatsApp formattato con emoji e spazi pronto da copiare con 1 tocco</b>!',
            '',
            '<i>(Invia /cancel se desideri annullare)</i>'
          ].join('\n');

          await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: promptText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'awaiting_guest_message' });
        }

        const replyTo = incomingMsg.reply_to_message;
        const isReplyFeedback = Boolean(replyTo && replyTo.text && replyTo.text.length > 5);

        // Controlla se l'utente si trova in stato di attesa modifica (attivato da /mod o dal pulsante inline)
        let isAwaitingModification = false;
        let isAwaitingOneTimeMod = false;
        let pendingContextText = '';
        let pendingContextUrl = 'https://flowerpowervillage.com/calendar';

        if (supabase) {
          try {
            const { data: modState } = await supabase
              .from('telegram_config')
              .select('bot_token, updated_at')
              .eq('id', stateKey)
              .maybeSingle();

            if (modState?.bot_token === 'awaiting_modification') {
              const diffMinutes = (Date.now() - new Date(modState.updated_at).getTime()) / (1000 * 60);
              if (diffMinutes < 30) {
                isAwaitingModification = true;
              }
              try {
                await supabase.from('telegram_config').delete().eq('id', stateKey);
              } catch (delErr) { }
            } else if (modState?.bot_token === 'awaiting_modification_onetime') {
              const diffMinutes = (Date.now() - new Date(modState.updated_at).getTime()) / (1000 * 60);
              if (diffMinutes < 30) {
                isAwaitingModification = true;
                isAwaitingOneTimeMod = true;
              }
              try {
                await supabase.from('telegram_config').delete().eq('id', stateKey);
              } catch (delErr2) { }
            }

            // Recupera l'ultimo messaggio/proposta per questa chat/topic
            const { data: lastCtx } = await supabase
              .from('telegram_config')
              .select('chat_id')
              .eq('id', lastReplyKey)
              .maybeSingle();
            if (lastCtx?.chat_id) {
              try {
                const parsedCtx = JSON.parse(lastCtx.chat_id);
                pendingContextText = parsedCtx.text || '';
                pendingContextUrl = parsedCtx.calendarUrl || pendingContextUrl;
              } catch { }
            }
          } catch (e) { }
        }

        const isExplicitModTrigger = hasInlineMod || hasInlineMod2 || isAwaitingModification;
        const isFeedbackAction = (isReplyFeedback && msgText.length >= 2 && !msgText.startsWith('/')) || isExplicitModTrigger;
        const isOneTime = hasInlineMod2 || isAwaitingOneTimeMod || msgText.toLowerCase().includes('/mod2') || msgText.toLowerCase().includes('bot 2') || msgText.toLowerCase().includes('mod 2');

        // 3c. Human-in-the-Loop Feedback & Modifiche: Marco invia correzioni (/mod, /mod2, reply o bottone)
        if (isFeedbackAction) {
          // Send typing indicator
          fetch(`https://api.telegram.org/bot${vBotToken}/sendChatAction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              action: 'typing',
              ...(threadId ? { message_thread_id: threadId } : {})
            })
          }).catch(() => { });

          try {
            let feedbackText = msgText.trim();
            if (hasInlineMod2) {
              feedbackText = msgText.replace(/^\/mod2\s+/i, '').trim();
            } else if (hasInlineMod) {
              feedbackText = msgText.replace(/^(\/mod|\/modifica)\s+/i, '').trim();
            }

            const contextText = replyTo?.text || pendingContextText || '';
            const urlMatch = contextText.match(/https:\/\/(www\.)?flowerpowervillage\.com\/calendar[^\s<"]*/i);
            const calendarUrl = (urlMatch && urlMatch[0].length > pendingContextUrl.length)
              ? urlMatch[0]
              : (pendingContextUrl && pendingContextUrl.includes('?'))
                ? pendingContextUrl
                : urlMatch
                  ? urlMatch[0]
                  : 'https://flowerpowervillage.com/calendar';

            const refined = await refineReplyWithFeedback({
              originalInquiry: contextText,
              currentReply: contextText,
              userFeedback: feedbackText,
              calendarUrl
            });

            const targetTabInfo = identifyTargetTab(feedbackText);

            // Se NON è una modifica una-tantum (/mod2), salva la regola pendente per il pulsante
            const pendingKey = `pending_rule_${messageId}`;
            if (supabase) {
              if (!isOneTime && !hasInlineMod2) {
                try {
                  await supabase
                    .from('telegram_config')
                    .upsert({
                      id: pendingKey,
                      bot_token: 'pending_rule',
                      chat_id: JSON.stringify({
                        title: refined.suggestedRuleTitle,
                        content: refined.suggestedRuleContent,
                        category: targetTabInfo.tabKey,
                        tabTitle: targetTabInfo.tabTitle,
                        rawFeedback: feedbackText,
                        timestamp: Date.now()
                      }),
                      updated_at: new Date().toISOString()
                    });
                } catch (saveRuleErr) {
                  console.warn('[pending_rule upsert warning]:', saveRuleErr);
                }
              }

              // Aggiorna anche lastReplyKey con la risposta appena raffinata
              try {
                await supabase.from('telegram_config').upsert({
                  id: lastReplyKey,
                  bot_token: 'last_proposal',
                  chat_id: JSON.stringify({
                    text: refined.refinedWhatsApp,
                    calendarUrl
                  }),
                  updated_at: new Date().toISOString()
                });
              } catch (saveLastErr) {
                console.warn('[last_proposal upsert warning]:', saveLastErr);
              }
            }

            const headerTitle = (isOneTime || hasInlineMod2)
              ? '⚡ <b>AI CONCIERGE — RISPOSTA PERSONALIZZATA (MODIFICA VOLANTE)</b>'
              : '🌺 <b>AI CONCIERGE — RISPOSTA PERFEZIONATA</b>';

            const ruleSectionLines = (isOneTime || hasInlineMod2)
              ? [
                '🛡️ <i>Modifica applicata esclusivamente a questa risposta (nessuna regola registrata).</i>'
              ]
              : [
                '🧠 <b>Nuova Direttiva per la Knowledge Base:</b>',
                `• <b>${escapeHtml(refined.suggestedRuleTitle)}:</b>`,
                `  <i>"${escapeHtml(refined.suggestedRuleContent)}"</i>`,
                `📂 <b>Scheda Google Sheet:</b> <code>${escapeHtml(targetTabInfo.tabTitle)}</code> (${escapeHtml(targetTabInfo.tabKey)})`,
                '',
                '👉 <i>Vuoi memorizzare questa istruzione per tutte le future risposte del bot?</i>'
              ];

            const feedbackLower = (feedbackText || '').toLowerCase();
            const feedbackWantsTravel = isTransportOrTravelInquiry(feedbackText) ||
              feedbackLower.includes('viaggi') || feedbackLower.includes('arriv') || feedbackLower.includes('orari') ||
              feedbackLower.includes('motoscafo') || feedbackLower.includes('barc') || feedbackLower.includes('taxi') ||
              feedbackLower.includes('gong') || feedbackLower.includes('traghetto') || feedbackLower.includes('ferry') ||
              feedbackLower.includes('non parlare di allogg') || feedbackLower.includes('non parlare di camer') ||
              feedbackLower.includes('togli allogg') || feedbackLower.includes('togli camer') ||
              feedbackLower.includes('elimina allogg') || feedbackLower.includes('elimina camer');

            const isPureTravel = Boolean(refined.isTravelLogistics) || feedbackWantsTravel;
            const hasRoomContext = !feedbackWantsTravel && Boolean(contextText.match(/\d{4}-\d{2}-\d{2}/));

            const linkFooterLines = isPureTravel
              ? [
                '🧭 <b>Guida Ufficiale Come Arrivare:</b>',
                '<a href="https://www.flowerpowervillage.com/village/how-to-get-here">https://www.flowerpowervillage.com/village/how-to-get-here</a>'
              ]
              : [
                '🔗 <b>Link Calendario:</b>',
                `<a href="${calendarUrl}">${calendarUrl}</a>`
              ];

            const mainButtons: any[] = [];
            if (isPureTravel) {
              mainButtons.push([{ text: '🧭 Guida Come Arrivare', url: 'https://www.flowerpowervillage.com/village/how-to-get-here' }]);
            } else {
              mainButtons.push([{ text: '🌐 Apri Calendario Live', url: calendarUrl }]);
            }

            const replyHtml = [
              headerTitle,
              `<i>✨ Modifiche applicate: ${escapeHtml(refined.summaryOfChanges)}</i>`,
              '',
              '💬 <b>Nuova Risposta WhatsApp Pronta</b> <i>(Tocca il blocco qui sotto per copiare con 1 click)</i>:',
              '',
              `<pre><code class="language-whatsapp">${escapeHtml(refined.refinedWhatsApp)}</code></pre>`,
              '',
              ...ruleSectionLines,
              '',
              ...linkFooterLines
            ].join('\n');

            const inlineKeyboard = {
              inline_keyboard: [
                ...((!isOneTime && !hasInlineMod2) ? [
                  [
                    { text: '💾 Memorizza Regola Permanente', callback_data: `save_rule_${messageId}` }
                  ]
                ] : []),
                ...mainButtons,
                [
                  { text: '💾 Modifica Definitiva', callback_data: `mod_def_${messageId}` },
                  { text: '⚡ Modifica Temporanea', callback_data: `mod_temp_${messageId}` }
                ]
              ]
            };

            const sendRes = await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: replyHtml,
                parse_mode: 'HTML',
                disable_web_page_preview: false,
                reply_markup: inlineKeyboard,
                ...(threadId ? { message_thread_id: threadId } : {}),
                reply_to_message_id: messageId
              })
            });

            const sendJson = await sendRes.json();
            return res.status(200).json({ status: 'concierge_refined', ok: sendJson.ok });
          } catch (refineErr) {
            console.error('[AI Concierge Feedback Refine Error]:', refineErr);
            await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: `⚠️ <b>AI Concierge:</b> Errore durante l'applicazione del feedback: ${escapeHtml(refineErr.message)}`,
                parse_mode: 'HTML',
                ...(threadId ? { message_thread_id: threadId } : {}),
                reply_to_message_id: messageId
              })
            }).catch(() => { });
            return res.status(200).json({ status: 'concierge_refine_error', error: refineErr.message });
          }
        }

        // Only process inquiries of at least 4 characters that are not isolated slash commands
        if (msgText.length >= 4 && (!msgText.startsWith('/') || msgText.includes(' '))) {
          // Send typing indicator
          fetch(`https://api.telegram.org/bot${vBotToken}/sendChatAction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              action: 'typing',
              ...(threadId ? { message_thread_id: threadId } : {})
            })
          }).catch(() => { });

          // Check if there is an active awaiting input state for this user/topic
          let isAwaitingInput = false;
          if (supabase) {
            try {
              const { data: st } = await supabase
                .from('telegram_config')
                .select('bot_token, updated_at')
                .eq('id', stateKey)
                .maybeSingle();
              if (st?.bot_token === 'awaiting_data_input') {
                const diffMinutes = (Date.now() - new Date(st.updated_at).getTime()) / (1000 * 60);
                if (diffMinutes < 30) {
                  isAwaitingInput = true;
                }
                await supabase.from('telegram_config').delete().eq('id', stateKey);
              } else if (st?.bot_token === 'awaiting_guest_message') {
                await supabase.from('telegram_config').delete().eq('id', stateKey);
              }
            } catch (e) { }
          }

          // Auto-Intent Classification: Guest Inquiry vs Knowledge / Template Update
          let intent: ConciergeIntent = 'GUEST_INQUIRY';
          let rawKnowledgeText = msgText;

          if (hasInlineInput) {
            intent = 'KNOWLEDGE_UPDATE';
            rawKnowledgeText = msgText.replace(/^(\/input|\/dati)\s+/i, '');
          } else if (isAwaitingInput) {
            intent = 'KNOWLEDGE_UPDATE';
          } else {
            intent = await classifyTelegramIntent(msgText);
          }

          if (intent === 'KNOWLEDGE_UPDATE') {
            try {
              const kResult = await processKnowledgeUpdate(rawKnowledgeText);

              const replyHtml = [
                kResult.isTemplate
                  ? '📋 <b>AI CONCIERGE — NUOVO TEMPLATE ACQUISITO!</b>'
                  : '🌿 <b>AI CONCIERGE — NUOVA NOZIONE ACQUISITA!</b>',
                '',
                `📌 <b>Titolo:</b> <code>${escapeHtml(kResult.title)}</code>`,
                `📂 <b>Scheda Google Sheet:</b> <code>${escapeHtml(kResult.categoryTitle)}</code>`,
                '',
                '📝 <b>Contenuto Memorizzato:</b>',
                `<i>"${escapeHtml(kResult.content)}"</i>`,
                '',
                `✨ <i>${escapeHtml(kResult.summary)}</i>`,
                '',
                '⚡ <b>Stato:</b> Attivo istantaneamente per le risposte del bot Telegram e per il Chatbot del sito web!'
              ].join('\n');

              const sendRes = await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: chatId,
                  text: replyHtml,
                  parse_mode: 'HTML',
                  disable_web_page_preview: true,
                  ...(threadId ? { message_thread_id: threadId } : {}),
                  reply_to_message_id: messageId
                })
              });
              const sendJson = await sendRes.json();
              return res.status(200).json({ status: 'concierge_knowledge_saved', ok: sendJson.ok, result: kResult });
            } catch (kErr: any) {
              console.error('[processKnowledgeUpdate Error]:', kErr);
              await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: chatId,
                  text: `⚠️ <b>Errore memorizzazione nozione:</b> ${escapeHtml(kErr.message)}`,
                  parse_mode: 'HTML',
                  ...(threadId ? { message_thread_id: threadId } : {}),
                  reply_to_message_id: messageId
                })
              }).catch(() => { });
              return res.status(200).json({ status: 'knowledge_error', error: kErr.message });
            }
          }

          try {
            const inquiryResult = await processBookingInquiry({
              text: msgText,
              currentDate: new Date()
            });

            const langBadge = inquiryResult.detectedLanguage || 'EN';
            const datesText = (inquiryResult.checkInDate && inquiryResult.checkOutDate)
              ? `${inquiryResult.checkInDate} ➔ ${inquiryResult.checkOutDate} (${inquiryResult.numNights || '?'} notti)`
              : (inquiryResult.targetMonth ? `Mese target: ${inquiryResult.targetMonth}` : 'Date flessibili');

            const roomText = inquiryResult.accommodationSlug || inquiryResult.requestedAccommodation || 'Qualsiasi / Non specificato';
            const guestsText = inquiryResult.numGuests ? `${inquiryResult.numGuests} persone` : 'Non specificato';
            const guestName = inquiryResult.guestName ? inquiryResult.guestName : 'Ospite';

            const pmsBadgeLines = inquiryResult.livePms?.checked
              ? [
                '',
                '⚡ <b>Disponibilità Octorate PMS Live:</b>',
                `• 🟢 Libere: <b>${inquiryResult.livePms.availableNames.join(', ') || 'Nessuna'}</b>`,
                ...(inquiryResult.livePms.occupiedCount > 0 ? [`• 🔴 Occupate: <i>${inquiryResult.livePms.occupiedNames.join(', ')}</i>`] : [])
              ]
              : [];

            const isPureTravel = Boolean(inquiryResult.isTravelLogistics) ||
              isAlreadyBookedOrArriving(msgText) ||
              (isTransportOrTravelInquiry(msgText) && !isAccommodationInquiry(msgText));

            const headerTitle = isPureTravel
              ? '🧭 <b>AI CONCIERGE — INFO VIAGGIO & TRASPORTI</b>'
              : '🌺 <b>AI CONCIERGE — OFFERTA PRONTA</b>';

            const periodDisplay = isPureTravel ? 'Informazioni di Viaggio / Logistica' : datesText;
            const roomDisplay = isPureTravel ? 'Motoscafi, Taxi & Transfer' : escapeHtml(roomText);

            const linkFooterLines = isPureTravel
              ? [
                '🧭 <b>Guida Ufficiale Come Arrivare:</b>',
                '<a href="https://www.flowerpowervillage.com/village/how-to-get-here">https://www.flowerpowervillage.com/village/how-to-get-here</a>'
              ]
              : [
                '🔗 <b>Link Calendario Live:</b>',
                `<a href="${inquiryResult.calendarUrl}">${inquiryResult.calendarUrl}</a>`
              ];

            const mainButtons: any[] = [];
            if (isPureTravel) {
              mainButtons.push([{ text: '🧭 Guida Come Arrivare', url: 'https://www.flowerpowervillage.com/village/how-to-get-here' }]);
            } else {
              mainButtons.push([{ text: '🌐 Apri Calendario Live', url: inquiryResult.calendarUrl }]);
            }

            const replyHtml = [
              headerTitle,
              '',
              '📌 <b>Dati Rilevati:</b>',
              `• 🌍 <b>Lingua:</b> ${langBadge}`,
              `• 👤 <b>Cliente:</b> ${escapeHtml(guestName)}`,
              `• 📅 <b>Periodo:</b> ${periodDisplay}`,
              `• 🏠 <b>Alloggio:</b> ${roomDisplay}`,
              `• 👥 <b>Ospiti:</b> ${guestsText}`,
              ...pmsBadgeLines,
              '',
              '💬 <b>Risposta WhatsApp Pronta</b> <i>(Tocca il blocco qui sotto per copiare con 1 click)</i>:',
              '',
              `<pre><code class="language-whatsapp">${escapeHtml(inquiryResult.politeReplyWhatsApp)}</code></pre>`,
              '',
              ...linkFooterLines,
              '',
              '💡 <i>Per correggere o personalizzare, rispondi direttamente a questo messaggio (Reply)!</i>'
            ].join('\n');

            // Salva l'ultima proposta generata per consentire il perfezionamento tramite /mod o pulsante
            if (supabase) {
              try {
                await supabase.from('telegram_config').upsert({
                  id: lastReplyKey,
                  bot_token: 'last_proposal',
                  chat_id: JSON.stringify({
                    text: inquiryResult.politeReplyWhatsApp,
                    calendarUrl: isPureTravel ? 'https://www.flowerpowervillage.com/village/how-to-get-here' : inquiryResult.calendarUrl,
                    guestName,
                    datesText,
                    isTravelLogistics: isPureTravel
                  }),
                  updated_at: new Date().toISOString()
                });
              } catch (saveLastInqErr) {
                console.warn('[last_proposal inq upsert warning]:', saveLastInqErr);
              }
            }

            const inlineKeyboard = {
              inline_keyboard: [
                ...mainButtons,
                [
                  { text: '💾 Modifica Definitiva', callback_data: `mod_def_${messageId}` },
                  { text: '⚡ Modifica Temporanea', callback_data: `mod_temp_${messageId}` }
                ]
              ]
            };

            const sendRes = await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: replyHtml,
                parse_mode: 'HTML',
                disable_web_page_preview: false,
                reply_markup: inlineKeyboard,
                ...(threadId ? { message_thread_id: threadId } : {}),
                reply_to_message_id: messageId
              })
            });

            const sendJson = await sendRes.json();
            return res.status(200).json({ status: 'concierge_replied', ok: sendJson.ok });
          } catch (inqErr) {
            console.error('[AI Concierge Error]:', inqErr);
            await fetch(`https://api.telegram.org/bot${vBotToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: `⚠️ <b>AI Concierge:</b> Impossibile interpretare la richiesta: ${escapeHtml(inqErr.message)}`,
                parse_mode: 'HTML',
                ...(threadId ? { message_thread_id: threadId } : {}),
                reply_to_message_id: messageId
              })
            }).catch(() => { });
            return res.status(200).json({ status: 'concierge_error', error: inqErr.message });
          }
        }
      }
    } else {
      // Canale Pizza o altri canali/topic
      const msgText = incomingMsg.text.trim();
      const chatId = incomingMsg.chat.id;
      const threadId = incomingMsg.message_thread_id;
      const messageId = incomingMsg.message_id;

      const cmdLower = msgText.toLowerCase();
      if (cmdLower === '/menu' || cmdLower === '/start' || cmdLower === '/help' || cmdLower.startsWith('/menu@') || cmdLower.startsWith('/start@') || cmdLower.startsWith('/help@')) {
        const { botToken: pBotToken } = await getTelegramCredentials('pizza');
        if (pBotToken) {
          let menuText = '';
          if (threadId === PIZZA_TOPICS.RESTAURANT) {
            menuText = [
              '🍽️ <b>Topic: Order Restaurant (Tavoli &amp; Dining)</b>',
              '',
              'Questo topic riceve in tempo reale gli ordini ai tavoli e le prenotazioni ristorante.',
              'Usa i pulsanti inline sotto ogni notifica per confermare o gestire gli ordini.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.'
            ].join('\n');
          } else if (threadId === PIZZA_TOPICS.WEBSITE) {
            menuText = [
              '🍕 <b>Topic: Order Website (Delivery &amp; Asporto)</b>',
              '',
              'Questo topic riceve in tempo reale gli ordini dal sito web.',
              'Usa i pulsanti inline sotto ogni notifica per accettare, preparare o completare gli ordini.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.'
            ].join('\n');
          } else {
            menuText = [
              '🍕 <b>Flower Power Pizza — Menu Comandi</b>',
              '',
              'Questo topic è attivo per le notifiche del canale.',
              '',
              '🤖 <b>Comandi disponibili in questo topic:</b>',
              '• <b>/menu</b> — Mostra questo riepilogo.'
            ].join('\n');
          }

          await fetch(`https://api.telegram.org/bot${pBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: menuText,
              parse_mode: 'HTML',
              ...(threadId ? { message_thread_id: threadId } : {}),
              reply_to_message_id: messageId
            })
          });
          return res.status(200).json({ status: 'pizza_menu_sent' });
        }
      }
    }
  }

  if (!update.callback_query) {
    return res.status(200).json({ status: "skipped" });
  }

  const { botToken, chatId: configuredChatId } = await getTelegramCredentials('pizza');

  if (!botToken) {
    console.error("[Telegram Webhook] TELEGRAM_BOT_TOKEN is missing.");
    return res.status(500).json({ error: "Configuration missing" });
  }

  const callbackQuery = update.callback_query;
  const callbackQueryId = callbackQuery.id;
  const message = callbackQuery.message;
  const messageChatId = message.chat.id;
  const messageId = message.message_id;
  const callbackData = callbackQuery.data;

  // ── Booking Editor Private Offer Inline Actions (po:...) ──
  if (callbackData && callbackData.startsWith('po:')) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || botToken;
    const messageThreadId = message.message_thread_id || 0;
    const offerWizardKey = `offer_wizard_${messageChatId}_${messageThreadId}`;
    const answerCb = (text?: string) =>
      fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) })
      }).catch(() => { });

    const editOfferMsg = (text: string, replyMarkup?: any) =>
      fetch(`https://api.telegram.org/bot${targetToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        })
      });

    if (callbackData === 'po:cancel') {
      if (supabase) {
        await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
      }
      await answerCb('Annullato');
      await editOfferMsg('❌ Creazione prenotazione privata annullata. Scrivi /booking per ricominciare.');
      return res.status(200).json({ status: 'po_cancelled' });
    }

    if (callbackData === 'po:seg:add') {
      const state = await loadWizard();
      if (!state || !Array.isArray(state.segments) || state.segments.length === 0) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      await saveWizard({ ...state, step: 'awaiting_room' });
      await answerCb('Scegli la prossima camera');
      const roomRows: any[][] = [];
      for (let i = 0; i < PRIVATE_OFFER_ROOMS.length; i += 2) {
        roomRows.push(
          PRIVATE_OFFER_ROOMS.slice(i, i + 2).map(rm => ({
            text: rm.name,
            callback_data: `po:r:${rm.id}`
          }))
        );
      }
      roomRows.push([{ text: '❌ Annulla', callback_data: 'po:cancel' }]);
      await editOfferMsg(
        `➕ <b>Aggiungi camera #${state.segments.length + 1}</b>\n\n👇 Seleziona il prossimo alloggio:`,
        { inline_keyboard: roomRows }
      );
      return res.status(200).json({ status: 'po_seg_room_picker' });
    }

    if (callbackData === 'po:seg:done') {
      const state = await loadWizard();
      if (!state) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      await saveWizard({ ...state, step: 'awaiting_email' });
      await answerCb('Dati cliente');
      await editOfferMsg(
        `📧 <b>8/10 · Inserisci l'email del cliente</b> (dove riceverà la conferma PDF), oppure clicca <b>Salta</b>:`,
        {
          inline_keyboard: [
            [{ text: '⏭️ Salta email (la inserisce il cliente)', callback_data: 'po:email:skip' }],
            [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
          ]
        }
      );
      return res.status(200).json({ status: 'po_awaiting_email' });
    }

    if (callbackData === 'po:email:skip') {
      const state = await loadWizard();
      if (!state) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      await saveWizard({ ...state, step: 'awaiting_phone', guestEmail: '' });
      await answerCb('Email saltata');
      await editOfferMsg(
        `📧 Email: <i>la inserirà il cliente al checkout</i>\n\n` +
        `📞 <b>9/10 · Inserisci il numero di telefono / WhatsApp del cliente</b> (es. <code>+4915736606402</code>), oppure clicca <b>Salta</b>:`,
        {
          inline_keyboard: [
            [{ text: '⏭️ Salta (lo inserisce il cliente)', callback_data: 'po:phone:skip' }],
            [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
          ]
        }
      );
      return res.status(200).json({ status: 'po_awaiting_phone' });
    }

    if (callbackData.startsWith('po:r:')) {
      const roomId = callbackData.split(':')[2];
      const room = findPrivateOfferRoom(roomId);
      if (!room) {
        await answerCb('Alloggio non trovato');
        return res.status(200).json({ status: 'po_room_not_found' });
      }
      const existing = await loadWizard();
      const priorSegments = Array.isArray(existing?.segments) ? existing.segments : [];
      if (priorSegments.length > 0 && existing?.step === 'awaiting_room') {
        const firstSeg = priorSegments[0];
        const lastSeg = priorSegments[priorSegments.length - 1];
        await saveWizard({
          step: 'awaiting_date_mode',
          guestName: existing.guestName,
          segments: priorSegments,
          accommodationId: room.id,
          roomName: room.name
        });
        await answerCb(`Selezionato: ${room.name}`);
        await editOfferMsg(
          `🏡 <b>Camera #${priorSegments.length + 1}: ${escapeHtml(room.name)}</b>\n\n` +
          `📅 Che date vuoi usare per questa camera?`,
          {
            inline_keyboard: [
              [{ text: `📅 Stesse date (${formatDateDMY(firstSeg.checkIn)} → ${formatDateDMY(firstSeg.checkOut)})`, callback_data: 'po:dt:same' }],
              [{ text: `➡️ Dopo check-out (dal ${formatDateDMY(lastSeg.checkOut)})`, callback_data: 'po:dt:next' }],
              [{ text: '✏️ Date personalizzate', callback_data: 'po:dt:custom' }],
              [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
            ]
          }
        );
        return res.status(200).json({ status: 'po_awaiting_date_mode', roomId: room.id });
      }
      if (supabase) {
        await supabase.from('telegram_config').upsert({
          id: offerWizardKey,
          bot_token: JSON.stringify({
            step: 'awaiting_checkin',
            accommodationId: room.id,
            roomName: room.name
          }),
          chat_id: String(messageChatId),
          updated_at: new Date().toISOString()
        });
      }
      await answerCb(`Selezionato: ${room.name}`);
      await editOfferMsg(
        `🏡 <b>Alloggio selezionato: ${escapeHtml(room.name)}</b>\n\n` +
        `📅 <b>2/10 · Inserisci la data di arrivo</b> (es. <code>06/01/2027</code>):`
      );
      return res.status(200).json({ status: 'po_awaiting_checkin', roomId: room.id });
    }

    if (callbackData.startsWith('po:dt:')) {
      const mode = callbackData.split(':')[2];
      const state = await loadWizard();
      const priorSegments: any[] = Array.isArray(state?.segments) ? state.segments : [];
      const room = state?.accommodationId ? findPrivateOfferRoom(state.accommodationId) : undefined;
      if (!state || !room || priorSegments.length === 0) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      if (mode === 'same') {
        const refSeg = priorSegments[0];
        const priceInfo = await resolveLiveWebsiteNightlyPrice(room, refSeg.checkIn, refSeg.checkOut, supabase);
        await saveWizard({
          ...state,
          step: 'awaiting_breakfast',
          checkIn: refSeg.checkIn,
          checkOut: refSeg.checkOut,
          roomBaseNightly: priceInfo.nightlyPrice,
          priceSource: priceInfo.source
        });
        await answerCb('Stesse date (contemporanea)');
        await editOfferMsg(
          `📅 <b>${formatDateDMY(refSeg.checkIn)} → ${formatDateDMY(refSeg.checkOut)}</b> (contemporanea)\n` +
          `💡 Tariffa online rilevata per <b>${escapeHtml(room.name)}</b>: <b>${priceInfo.nightlyPrice.toLocaleString('en')} THB/notte</b>\n\n` +
          `🍳 <b>Colazioni incluse per ${escapeHtml(room.name)}?</b>`,
          {
            inline_keyboard: [
              [{ text: '❌ No colazioni', callback_data: 'po:bf:0' }],
              [{ text: '🍳 Sì — 200 THB/cad. (Listino Sito)', callback_data: 'po:bf:200' }],
              [{ text: '🍳 Sì — 150 THB/cad. (Speciale)', callback_data: 'po:bf:150' }],
              [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
            ]
          }
        );
        return res.status(200).json({ status: 'po_awaiting_breakfast' });
      }
      if (mode === 'next') {
        const lastSeg = priorSegments[priorSegments.length - 1];
        await saveWizard({
          ...state,
          step: 'awaiting_checkout',
          checkIn: lastSeg.checkOut
        });
        await answerCb(`Arrivo: ${formatDateDMY(lastSeg.checkOut)}`);
        await editOfferMsg(
          `📅 Arrivo automatico (contiguo): <b>${formatDateDMY(lastSeg.checkOut)}</b>\n\n` +
          `Inserisci la <b>data di partenza</b> per <b>${escapeHtml(room.name)}</b> (es. <code>22/02/2027</code>):`
        );
        return res.status(200).json({ status: 'po_awaiting_checkout' });
      }
      await saveWizard({ ...state, step: 'awaiting_checkin' });
      await answerCb('Date personalizzate');
      await editOfferMsg(
        `🏡 <b>${escapeHtml(room.name)}</b>\n\n📅 Inserisci la <b>data di arrivo</b> (es. <code>10/02/2027</code>):`
      );
      return res.status(200).json({ status: 'po_awaiting_checkin' });
    }

    if (callbackData.startsWith('po:ed:')) {
      const [, , field, token] = callbackData.split(':');
      if (!token || (field !== 'e' && field !== 'p')) {
        await answerCb('Comando non valido');
        return res.status(200).json({ status: 'po_edit_invalid' });
      }
      await saveWizard({
        step: field === 'e' ? 'awaiting_edit_email' : 'awaiting_edit_phone',
        editToken: token
      });
      await answerCb(field === 'e' ? 'Scrivi la nuova email' : 'Scrivi il nuovo telefono');
      await fetch(`https://api.telegram.org/bot${targetToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          text:
            field === 'e'
              ? `✏️ Scrivi la nuova <b>email</b> per l'offerta <code>${escapeHtml(token)}</code> (oppure <code>/cancel</code>):`
              : `📱 Scrivi il nuovo <b>telefono / WhatsApp</b> per l'offerta <code>${escapeHtml(token)}</code> (oppure <code>/cancel</code>):`,
          parse_mode: 'HTML',
          reply_markup: { force_reply: true, selective: true }
        })
      }).catch(() => {});
      return res.status(200).json({ status: field === 'e' ? 'po_awaiting_edit_email' : 'po_awaiting_edit_phone' });
    }

    const loadWizard = async () => {
      if (!supabase) return null;
      const { data } = await supabase
        .from('telegram_config')
        .select('bot_token')
        .eq('id', offerWizardKey)
        .maybeSingle();
      if (!data?.bot_token) return null;
      try {
        return JSON.parse(data.bot_token);
      } catch {
        return null;
      }
    };

    const saveWizard = async (nextState: any) => {
      if (!supabase) return;
      await supabase.from('telegram_config').upsert({
        id: offerWizardKey,
        bot_token: JSON.stringify(nextState),
        chat_id: String(messageChatId),
        updated_at: new Date().toISOString()
      });
    };

    if (callbackData.startsWith('po:bf:')) {
      const unitPrice = Number(callbackData.split(':')[2] || 0);
      const state = await loadWizard();
      const room = state?.accommodationId ? findPrivateOfferRoom(state.accommodationId) : undefined;
      if (!state || !room) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      await answerCb(unitPrice > 0 ? `Colazioni ${unitPrice} THB` : 'No colazioni');

      if (room.acNightlyPrice > 0) {
        await saveWizard({ ...state, step: 'awaiting_ac', breakfastUnitPrice: unitPrice });
        await editOfferMsg(
          `🍳 Colazioni: <b>${unitPrice > 0 ? `${unitPrice} THB/persona` : 'Non incluse'}</b>\n\n` +
          `❄️ <b>6/10 · Vuole l'Aria Condizionata inclusa?</b>`,
          {
            inline_keyboard: [
              [{ text: '❌ No (a consumo 40 THB/unità)', callback_data: 'po:ac:0' }],
              [{ text: `❄️ Sì (+${room.acNightlyPrice} THB/notte)`, callback_data: 'po:ac:1' }],
              [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
            ]
          }
        );
        return res.status(200).json({ status: 'po_awaiting_ac' });
      }

      await saveWizard({
        ...state,
        step: 'awaiting_guests',
        breakfastUnitPrice: unitPrice,
        extraAC: false,
        acNightlyPrice: 0
      });
      await editOfferMsg(
        `🍳 Colazioni: <b>${unitPrice > 0 ? `${unitPrice} THB/persona` : 'Non incluse'}</b>\n` +
        `❄️ Aria Condizionata: non disponibile in questo alloggio\n\n` +
        `👥 <b>7/10 · Quanti ospiti?</b>\nScrivi semplicemente un numero (es. <code>2</code>, <code>3</code>, <code>4</code>):`
      );
      return res.status(200).json({ status: 'po_awaiting_guests' });
    }

    if (callbackData.startsWith('po:ac:')) {
      const includeAc = callbackData.split(':')[2] === '1';
      const state = await loadWizard();
      const room = state?.accommodationId ? findPrivateOfferRoom(state.accommodationId) : undefined;
      if (!state || !room) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      const acNightlyPrice = includeAc ? room.acNightlyPrice : 0;
      await saveWizard({
        ...state,
        step: 'awaiting_guests',
        extraAC: includeAc,
        acNightlyPrice
      });
      await answerCb(includeAc ? `AC inclusa (+${acNightlyPrice} THB)` : 'AC a consumo');
      await editOfferMsg(
        `❄️ Aria Condizionata: <b>${includeAc ? `Inclusa (+${acNightlyPrice} THB/notte)` : 'A consumo (40 THB/unità)'}</b>\n\n` +
        `👥 <b>7/10 · Quanti ospiti?</b>\nScrivi semplicemente un numero (es. <code>2</code>, <code>3</code>, <code>4</code>):`
      );
      return res.status(200).json({ status: 'po_awaiting_guests' });
    }

    if (callbackData === 'po:phone:skip') {
      const state = await loadWizard();
      if (!state) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      await saveWizard({
        ...state,
        step: 'awaiting_expiry',
        guestPhone: ''
      });
      await answerCb('Telefono saltato');
      await editOfferMsg(
        `📞 Telefono: <i>lo inserirà il cliente al pagamento</i>\n\n` +
        `⏳ <b>Scadenza · Quanti giorni di validità deve avere il link?</b>\nScegli un pulsante oppure scrivi un numero di giorni (es. <code>2</code>, <code>5</code>, <code>10</code>):`,
        {
          inline_keyboard: [
            [
              { text: '1 giorno', callback_data: 'po:exp:1' },
              { text: '3 giorni', callback_data: 'po:exp:3' }
            ],
            [
              { text: '7 giorni', callback_data: 'po:exp:7' },
              { text: '14 giorni', callback_data: 'po:exp:14' }
            ],
            [{ text: '❌ Annulla', callback_data: 'po:cancel' }]
          ]
        }
      );
      return res.status(200).json({ status: 'po_awaiting_expiry' });
    }

    if (callbackData.startsWith('po:exp:')) {
      const expiresInDays = Math.max(1, Number(callbackData.split(':')[2] || 14));
      const state = await loadWizard();
      if (!state) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }
      const nextState = {
        ...state,
        step: 'awaiting_discount',
        expiresInDays
      };
      await saveWizard(nextState);
      await answerCb(`Validità: ${expiresInDays} giorni`);
      const preview = buildOfferDiscountPreview(nextState);
      await editOfferMsg(preview.text, preview.replyMarkup);
      return res.status(200).json({ status: 'po_awaiting_discount' });
    }

    if (callbackData.startsWith('po:disc:')) {
      const discountPercent = Number(callbackData.split(':')[2] || 0);
      const state = await loadWizard();
      const segs: any[] = Array.isArray(state?.segments) ? state.segments : [];
      if (!state || !state.guestName || (segs.length === 0 && (!state.accommodationId || !state.checkIn || !state.checkOut))) {
        await answerCb('Sessione scaduta');
        await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
        return res.status(200).json({ status: 'po_session_expired' });
      }

      let offer: PrivateBookingOffer;
      if (segs.length >= 2) {
        const mappedSegs = segs.map((s) => {
          const rm = findPrivateOfferRoom(s.accommodationId);
          const totalG = Number(s.adults || 2) + Number(s.children || 0);
          const extraG = rm ? Math.max(0, totalG - rm.baseGuests) * EXTRA_GUEST_NIGHTLY_PRICE : 0;
          return {
            accommodationId: Number(s.accommodationId),
            roomName: String(s.roomName),
            checkIn: String(s.checkIn),
            checkOut: String(s.checkOut),
            adults: Number(s.adults || 2),
            children: Number(s.children || 0),
            roomBaseNightly: Number(s.roomBaseNightly),
            discountPercent,
            extraGuestNightly: extraG,
            extraAC: Boolean(s.extraAC),
            acNightlyPrice: Number(s.acNightlyPrice || 0),
            breakfastCount: Number(s.breakfastCount || 0),
            breakfastUnitPrice: Number(s.breakfastUnitPrice || 0)
          };
        });
        offer = createPrivateOfferRecord({
          guestName: state.guestName,
          guestEmail: state.guestEmail || '',
          guestPhone: state.guestPhone || '',
          accommodationId: mappedSegs[0].accommodationId,
          roomName: mappedSegs[0].roomName,
          checkIn: mappedSegs[0].checkIn,
          checkOut: mappedSegs[mappedSegs.length - 1].checkOut,
          adults: mappedSegs[0].adults,
          children: mappedSegs[0].children,
          roomBaseNightly: mappedSegs[0].roomBaseNightly,
          discountPercent,
          breakfastCount: mappedSegs[0].breakfastCount,
          breakfastUnitPrice: mappedSegs[0].breakfastUnitPrice,
          segments: mappedSegs,
          depositPercent: 30,
          expiresInDays: Number(state.expiresInDays || 14)
        });
      } else {
        const single = segs[0] || state;
        const room = findPrivateOfferRoom(single.accommodationId);
        if (!room || !single.checkIn || !single.checkOut) {
          await answerCb('Sessione scaduta');
          await editOfferMsg('⚠️ Sessione scaduta. Scrivi /booking per ricominciare.');
          return res.status(200).json({ status: 'po_session_expired' });
        }
        offer = createPrivateOfferRecord({
          guestName: state.guestName,
          guestEmail: state.guestEmail || '',
          guestPhone: state.guestPhone || '',
          accommodationId: room.id,
          roomName: room.name,
          checkIn: single.checkIn,
          checkOut: single.checkOut,
          adults: Number(single.adults || 2),
          children: Number(single.children || 0),
          roomBaseNightly: Number(single.roomBaseNightly),
          discountPercent,
          useWebsiteExtraGuestFee: true,
          extraAC: Boolean(single.extraAC),
          acNightlyPrice: Number(single.acNightlyPrice || 0),
          breakfastCount: Number(single.breakfastCount || 0),
          breakfastUnitPrice: Number(single.breakfastUnitPrice || 0),
          depositPercent: 30,
          expiresInDays: Number(state.expiresInDays || 14)
        });
      }
      await savePrivateOffer(offer, supabase);
      if (supabase) {
        await supabase.from('telegram_config').delete().eq('id', offerWizardKey);
      }
      await answerCb(`Offerta creata (-${discountPercent}%)`);
      await editOfferMsg(formatOfferSummaryMsg(offer), buildOfferContactKeyboard(offer.token));
      return res.status(200).json({ status: 'po_wizard_completed', token: offer.token });
    }
  }

  // ── Booking Editor Topic Inline Actions (mv:...) ──
  if (callbackData && callbackData.startsWith('mv:')) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || botToken;
    const answerCb = (text?: string) =>
      fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) })
      }).catch(() => { });

    const editEditorMsg = (text: string, replyMarkup?: any) =>
      fetch(`https://api.telegram.org/bot${targetToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        })
      });

    if (callbackData === 'mv:cancel') {
      await answerCb('Annullato');
      await editEditorMsg('❌ Operazione annullata. Scrivi /sposta per iniziare.');
      return res.status(200).json({ status: 'mv_cancelled' });
    }

    const parts = callbackData.split(':');
    const action = parts[1];

    if (action === 'p') {
      // mv:p:<resId>:<srcStruct>
      const resId = parts[2];
      const srcStruct = parts[3];
      await answerCb('Verifica disponibilità...');
      const detail = await fetchReservationDetail(resId, srcStruct, supabase);
      if (!detail) {
        await editEditorMsg(`❌ Prenotazione #${resId} non trovata su Octorate.`);
        return res.status(200).json({ status: 'mv_not_found' });
      }
      const { orig, sourceStructureId } = detail;
      const checkIn = toThailandDateStr(orig.checkin || orig.check_in);
      const checkOut = toThailandDateStr(orig.checkout || orig.check_out);
      const guestName = `${orig.firstName || ''} ${orig.lastName || ''}`.trim() || orig.guestsList || 'Ospite';
      const roomName = orig.roomName || String(orig.product || '');
      const availableRooms = await findAvailableTargetRooms(checkIn, checkOut, orig.product, supabase);
      if (availableRooms.length === 0) {
        await editEditorMsg(`❌ Nessun alloggio disponibile su Octorate per le date <b>${formatDateDMY(checkIn)} → ${formatDateDMY(checkOut)}</b>.`);
        return res.status(200).json({ status: 'mv_no_rooms' });
      }
      const keyboardRows: any[][] = [];
      for (let i = 0; i < availableRooms.length; i += 2) {
        keyboardRows.push(
          availableRooms.slice(i, i + 2).map(rm => ({
            text: `${rm.emoji} ${rm.shortName}`,
            callback_data: `mv:r:${resId}:${sourceStructureId}:${rm.motherId}`
          }))
        );
      }
      keyboardRows.push([{ text: '❌ Annulla', callback_data: 'mv:cancel' }]);
      await editEditorMsg(
        `📋 <b>Prenotazione Selezionata</b>\n` +
        `👤 <b>${escapeHtml(guestName)}</b> (<code>#${resId}</code>)\n` +
        `🏨 Attuale: <b>${escapeHtml(roomName)}</b>\n` +
        `📅 Date: <b>${formatDateDMY(checkIn)} → ${formatDateDMY(checkOut)}</b>\n` +
        `🌐 Canale: <b>${escapeHtml(orig.channelName || 'Direct')}</b>\n\n` +
        `👇 <b>Seleziona l'alloggio di destinazione</b> (solo alloggi liberi):`,
        { inline_keyboard: keyboardRows }
      );
      return res.status(200).json({ status: 'mv_rooms_shown' });
    }

    if (action === 'r') {
      // mv:r:<resId>:<srcStruct>:<targetProductId>
      const resId = parts[2];
      const srcStruct = parts[3];
      const targetProdId = Number(parts[4]);
      await answerCb();
      const detail = await fetchReservationDetail(resId, srcStruct, supabase);
      const targetRoom = getRoomOptionByMotherId(targetProdId);
      if (!detail || !targetRoom) {
        await editEditorMsg(`❌ Dati prenotazione o alloggio non trovati.`);
        return res.status(200).json({ status: 'mv_invalid_selection' });
      }
      const { orig, sourceStructureId } = detail;
      const checkIn = toThailandDateStr(orig.checkin || orig.check_in);
      const checkOut = toThailandDateStr(orig.checkout || orig.check_out);
      const guestName = `${orig.firstName || ''} ${orig.lastName || ''}`.trim() || orig.guestsList || 'Ospite';
      const roomName = orig.roomName || String(orig.product || '');
      const chId = Number(orig.channelId || 0);
      const isDirect = !chId || DIRECT_CHANNEL_IDS.has(chId);
      const isCross = sourceStructureId !== targetRoom.structureId;

      const confirmRows: any[][] = [];
      if (isDirect || !isCross) {
        confirmRows.push([{
          text: '✅ Conferma Spostamento',
          callback_data: `mv:g:${resId}:${sourceStructureId}:${targetProdId}:del`
        }]);
      } else {
        confirmRows.push([{
          text: '✅ Conferma (Solo Nota su OTA)',
          callback_data: `mv:g:${resId}:${sourceStructureId}:${targetProdId}:note`
        }]);
        if (sourceStructureId === '366879') {
          confirmRows.push([{
            text: '🔄 Conferma + Parcheggia OTA su Fake 1',
            callback_data: `mv:g:${resId}:${sourceStructureId}:${targetProdId}:fake`
          }]);
        }
      }
      confirmRows.push([{ text: '❌ Annulla', callback_data: 'mv:cancel' }]);

      const origPolicyText = !isCross
        ? 'Aggiornamento diretto nella stessa struttura.'
        : isDirect
          ? '🗑️ Prenotazione diretta/manuale: verrà cancellata dalla vecchia struttura.'
          : '🌐 Prenotazione OTA: scegli come gestire la prenotazione originale.';

      await editEditorMsg(
        `🔎 <b>Riepilogo Spostamento</b>\n\n` +
        `👤 Ospite: <b>${escapeHtml(guestName)}</b> (<code>#${resId}</code>)\n` +
        `📅 Date: <b>${formatDateDMY(checkIn)} → ${formatDateDMY(checkOut)}</b>\n` +
        `📤 Da: <b>${escapeHtml(roomName)}</b>\n` +
        `📥 A: ${targetRoom.emoji} <b>${escapeHtml(targetRoom.name)}</b> (<i>${escapeHtml(targetRoom.structureName)}</i>)\n\n` +
        `${origPolicyText}`,
        { inline_keyboard: confirmRows }
      );
      return res.status(200).json({ status: 'mv_confirm_shown' });
    }

    if (action === 'g') {
      // mv:g:<resId>:<srcStruct>:<targetProductId>:<mode>
      const resId = parts[2];
      const srcStruct = parts[3];
      const targetProdId = Number(parts[4]);
      const mode = parts[5] || 'note';
      await answerCb('Spostamento su Octorate in corso...');
      await editEditorMsg('⏳ <b>Spostamento su Octorate in corso...</b>');

      const result = await executeOctorateMove({
        reservationId: resId,
        sourceStructureId: srcStruct,
        targetProductId: targetProdId,
        otaSourceAction: mode === 'fake' ? 'move_to_fake' : 'note_only'
      }, supabase);

      if (!result.body?.success) {
        await editEditorMsg(`❌ <b>Spostamento fallito:</b>\n${escapeHtml(result.body?.error || 'Errore sconosciuto')}`);
        return res.status(200).json({ status: 'mv_failed' });
      }

      const targetRoom = getRoomOptionByMotherId(targetProdId);
      await editEditorMsg(
        `✅ <b>Spostamento Completato su Octorate!</b>\n\n` +
        `📥 Destinazione: ${targetRoom?.emoji || ''} <b>${escapeHtml(targetRoom?.name || String(targetProdId))}</b>\n` +
        `🆔 Nuovo ID Octorate: <code>#${result.body.newReservationId}</code>\n` +
        `⚙️ Origine: <b>${escapeHtml(String(result.body.sourceAction || ''))}</b>` +
        (result.body.warning ? `\n\n⚠️ ${escapeHtml(result.body.warning)}` : '')
      );
      return res.status(200).json({ status: 'mv_executed' });
    }
  }

  // ── Switch Villas Remote Actions (swv:...) ──
  if (callbackData && callbackData.startsWith('swv:')) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || botToken;
    const answerCb = (text?: string) =>
      fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) })
      }).catch(() => { });

    const editEditorMsg = (text: string, replyMarkup?: any) =>
      fetch(`https://api.telegram.org/bot${targetToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        })
      });

    const messageThreadId = message.message_thread_id;
    const sendSwitchNotice = (text: string, replyMarkup?: any) =>
      fetch(`https://api.telegram.org/bot${targetToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          ...(messageThreadId ? { message_thread_id: messageThreadId } : {}),
          reply_to_message_id: messageId,
          text,
          parse_mode: 'HTML',
          disable_notification: false,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        })
      }).catch(() => { });

    if (callbackData === 'swv:cancel') {
      const currentActive = await getActiveJungleSource(supabase);
      const activeName = currentActive === '807324'
        ? '🌴 Jungle Villas (807324)'
        : '🌺 Flower Power Village (366879)';
      await answerCb('Switch annullato');
      await editEditorMsg(
        `❌ <b>Switch annullato.</b>\nNessuna modifica effettuata: resta regolarmente in produzione <b>${activeName}</b>.`
      );
      return res.status(200).json({ status: 'swv_cancelled', currentActive });
    }

    if (callbackData === 'swv:menu') {
      const currentActive = await getActiveJungleSource(supabase);
      const prompt = buildSwitchVillasPrompt(currentActive);
      await answerCb();
      await editEditorMsg(prompt.text, prompt.replyMarkup);
      return res.status(200).json({ status: 'swv_menu_shown', currentActive, targetStructure: prompt.targetStructure });
    }

    if (callbackData.startsWith('swv:confirm:')) {
      const targetRaw = callbackData.split(':')[2];
      if (targetRaw !== '807324' && targetRaw !== '366879') {
        await answerCb('Struttura non valida');
        await editEditorMsg('❌ <b>Struttura di destinazione non valida.</b> Riprova con /switchvillas.');
        return res.status(200).json({ status: 'swv_invalid_target' });
      }
      const targetStructure = targetRaw as JungleSourceStructureId;

      await answerCb('⏳ Avvio Switch Blindato a 6 Cancelli...');
      await editEditorMsg(
        '⏳ <b>SWITCH IN CORSO (Protocollo Blindato a 6 Cancelli)...</b>\n' +
        '<i>Attendere 15–30 secondi... Riceverai un messaggio di avviso appena completato!</i>'
      );

      try {
        const octClient = await createOctClient(supabase);
        await octClient.octFetch('https://api.octorate.com/connect/rest/v1/accommodation/366879');
        const accessToken = octClient.getAccessToken();
        const swRes = await switchActiveJungleStructure(supabase, accessToken, targetStructure);

        const activeLabel = swRes.active === '807324'
          ? '🌴 Jungle Villas (807324)'
          : '🌺 Flower Power Village (366879)';
        const standbyLabel = swRes.outgoing === '807324'
          ? '🌴 Jungle Villas (807324) (Stop Sell 11 mesi + Keep-Alive solo Luglio: Prezzo 2x + MinStay 14 notti)'
          : '🌺 Flower Power Village (366879) (Stop Sell 100%)';

        await editEditorMsg(
          '✅ <b>SWITCH COMPLETATO E CERTIFICATO A 6 CANCELLI!</b>\n' +
          '━━━━━━━━━━━━━━━━━━━━━━\n' +
          `🟢 <b>Ora in Produzione (Vendite Aperte):</b> <b>${activeLabel}</b>\n` +
          `🛡️ <b>Ora in Standby (Protetta):</b> <b>${standbyLabel}</b>\n` +
          `📋 <b>Prenotazioni verificate:</b> <code>${swRes.reservationSync?.checked ?? 'OK'}</code> (create: <code>${swRes.reservationSync?.repairedCreated ?? 0}</code>, rimosse orfane: <code>${swRes.reservationSync?.repairedCancelled ?? 0}</code>)\n` +
          `📊 <b>52 Tariffe sincronizzate:</b> <code>${swRes.syncedEntries}</code> celle (Blocchi Fase 1: <code>${swRes.phase1Blocks}</code>, Fase 2: <code>${swRes.phase2Blocks}</code>)\n` +
          `🔒 <b>Verifica Finale Incrociata (Cancello 6):</b> <b>SUPERATA (${swRes.verificationAttempts} letture live GET /calendar)</b>`
        );
        await sendSwitchNotice(
          `🔔 <b>AVVISO: SWITCH COMPLETATO!</b>\n` +
          `🟢 <b>In Produzione:</b> <b>${activeLabel}</b>\n` +
          `🛡️ <b>In Standby:</b> <b>${swRes.outgoing === '807324' ? '🌴 Jungle Villas (807324)' : '🌺 Flower Power Village (366879)'}</b>\n\n` +
          `✅ <b>Tutto pronto: ora puoi andare a verificare!</b>`
        );
        return res.status(200).json({ status: 'swv_executed', active: swRes.active, outgoing: swRes.outgoing });
      } catch (swErr: any) {
        await editEditorMsg(
          `❌ <b>Switch bloccato dal Cancello di Sicurezza:</b>\n` +
          `<code>${escapeHtml(swErr?.message || 'Errore sconosciuto')}</code>\n\n` +
          `🛡️ <i>Le strutture sono rimaste protette contro qualsiasi overbooking.</i>`,
          {
            inline_keyboard: [
              [{ text: '🔄 Riprova / Verifica Stato', callback_data: 'swv:menu' }]
            ]
          }
        );
        await sendSwitchNotice(
          `❗️❗️❗️❗️❗️❗️❗️❗️❗️❗️\n` +
          `🚨 <b>AVVISO: Switch bloccato dal Cancello di Sicurezza!</b>\n` +
          `Controlla i dettagli nel messaggio qui sopra.`
        );
        return res.status(200).json({ status: 'swv_blocked', error: swErr?.message || 'Unknown error' });
      }
    }
  }

  // ── Price Remote Actions (pr:...) ──
  if (callbackData && callbackData.startsWith('pr:')) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || botToken;
    const messageThreadId = message.message_thread_id;

    const answerCb = (text?: string) =>
      fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, ...(text ? { text } : {}) })
      }).catch(() => { });

    const editPriceMsg = (text: string, replyMarkup?: any) =>
      fetch(`https://api.telegram.org/bot${targetToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {})
        })
      });

    if (callbackData === 'pr:cancel') {
      await clearPriceSessionState(supabase, messageChatId, messageThreadId);
      await answerCb('Annullato');
      await editPriceMsg('❌ <b>Aggiornamento prezzi annullato.</b> Nessuna modifica effettuata su Octorate.');
      return res.status(200).json({ status: 'pr_cancelled' });
    }

    if (callbackData === 'pr:clear') {
      await savePriceSessionState(supabase, messageChatId, messageThreadId, {
        step: 'selecting_rooms',
        roomKeys: [],
        updatedAt: new Date().toISOString()
      });
      await answerCb('Selezione azzerata');
      await editPriceMsg(buildPriceSelectionText([]), buildPriceSelectionKeyboard([]));
      return res.status(200).json({ status: 'pr_cleared' });
    }

    if (callbackData.startsWith('pr:t:')) {
      const roomKey = callbackData.slice('pr:t:'.length);
      const st = await loadPriceSessionState(supabase, messageChatId, messageThreadId);
      const current = new Set<string>(st?.roomKeys || []);
      if (current.has(roomKey)) {
        current.delete(roomKey);
      } else if (getPriceRoomByKey(roomKey)) {
        current.add(roomKey);
      }
      const nextKeys = Array.from(current);
      await savePriceSessionState(supabase, messageChatId, messageThreadId, {
        step: 'selecting_rooms',
        roomKeys: nextKeys,
        updatedAt: new Date().toISOString()
      });
      await answerCb();
      await editPriceMsg(buildPriceSelectionText(nextKeys), buildPriceSelectionKeyboard(nextKeys));
      return res.status(200).json({ status: 'pr_toggled', roomKey, count: nextKeys.length });
    }

    if (callbackData.startsWith('pr:g:')) {
      const groupId = callbackData.slice('pr:g:'.length);
      const group = PRICE_ROOM_GROUPS.find(g => g.id === groupId);
      const st = await loadPriceSessionState(supabase, messageChatId, messageThreadId);
      const current = new Set<string>(st?.roomKeys || []);
      if (group) {
        const allSelected = group.roomKeys.every(k => current.has(k));
        if (allSelected) {
          for (const k of group.roomKeys) current.delete(k);
        } else {
          for (const k of group.roomKeys) current.add(k);
        }
      }
      const nextKeys = Array.from(current);
      await savePriceSessionState(supabase, messageChatId, messageThreadId, {
        step: 'selecting_rooms',
        roomKeys: nextKeys,
        updatedAt: new Date().toISOString()
      });
      await answerCb(group ? group.label : undefined);
      await editPriceMsg(buildPriceSelectionText(nextKeys), buildPriceSelectionKeyboard(nextKeys));
      return res.status(200).json({ status: 'pr_group_toggled', groupId, count: nextKeys.length });
    }

    if (callbackData === 'pr:next') {
      const st = await loadPriceSessionState(supabase, messageChatId, messageThreadId);
      const roomKeys = st?.roomKeys || [];
      if (roomKeys.length === 0) {
        await answerCb('Seleziona almeno un alloggio');
        return res.status(200).json({ status: 'pr_next_empty' });
      }
      await savePriceSessionState(supabase, messageChatId, messageThreadId, {
        step: 'awaiting_dates_price',
        roomKeys,
        updatedAt: new Date().toISOString()
      });
      const roomsLabel = roomKeys
        .map(k => getPriceRoomByKey(k))
        .filter(Boolean)
        .map(r => `${r!.emoji} <b>${escapeHtml(r!.shortName)}</b>`)
        .join(', ');

      await answerCb();
      await editPriceMsg(
        `💰 <b>Alloggi selezionati (${roomKeys.length}):</b> ${roomsLabel}\n\n` +
        `📅 <i>Attendo date e nuovo prezzo base nel tuo prossimo messaggio...</i>`
      );
      await fetch(`https://api.telegram.org/bot${targetToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: messageChatId,
          ...(messageThreadId ? { message_thread_id: messageThreadId } : {}),
          text:
            `📅 <b>Inserisci Date e Nuovo Prezzo Base (THB)</b>\n\n` +
            `Scrivi <code>GG/MM GG/MM PREZZO</code> (es. <code>01/12 10/12 1490</code>)\n` +
            `oppure <code>GG/MM PREZZO</code> per una sola notte (es. <code>05/12 1290</code>).\n\n` +
            `<i>Scrivi /cancel per annullare.</i>`,
          parse_mode: 'HTML',
          reply_markup: { force_reply: true, selective: true }
        })
      });
      return res.status(200).json({ status: 'pr_awaiting_dates' });
    }

    if (callbackData === 'pr:confirm') {
      const st = await loadPriceSessionState(supabase, messageChatId, messageThreadId);
      if (!st || st.step !== 'awaiting_confirm' || !st.dateFrom || !st.dateTo || !st.basePrice || st.roomKeys.length === 0) {
        await answerCb('Sessione scaduta');
        await editPriceMsg('⚠️ <b>Sessione scaduta o già completata.</b> Riprova con <code>/price</code>.');
        return res.status(200).json({ status: 'pr_session_expired' });
      }

      await answerCb('Aggiornamento su Octorate in corso...');
      await editPriceMsg('⏳ <b>Aggiornamento prezzi base su Octorate in corso...</b>\n<i>Applicazione cascata Last-Minute e verifica scudo date manuali.</i>');

      const execRes = await executeTelegramBasePriceUpdate(
        supabase,
        st.roomKeys,
        st.dateFrom,
        st.dateTo,
        st.basePrice,
        () => clearOctorateGridCache()
      );
      await clearPriceSessionState(supabase, messageChatId, messageThreadId);

      if (!execRes.ok) {
        await editPriceMsg(
          `❌ <b>Errore durante l'aggiornamento su Octorate:</b>\n<code>${escapeHtml(execRes.error)}</code>`
        );
        return res.status(200).json({ status: 'pr_exec_error', error: execRes.error });
      }

      const { plan } = execRes;
      const roomsLabel = st.roomKeys
        .map(k => getPriceRoomByKey(k))
        .filter(Boolean)
        .map(r => `${r!.emoji} <b>${escapeHtml(r!.shortName)}</b>`)
        .join(', ');

      const summaryLines = [
        `✅ <b>PREZZO BASE AGGIORNATO SU OCTORATE!</b>`,
        `━━━━━━━━━━━━━━━━━━━━━━`,
        `🏨 <b>Alloggi:</b> ${roomsLabel}`,
        `📅 <b>Periodo:</b> <b>${formatDateDMY(st.dateFrom)}</b> → <b>${formatDateDMY(st.dateTo)}</b>`,
        `🏷️ <b>Nuovo Prezzo Base:</b> <b>${Math.round(st.basePrice).toLocaleString('it-IT')} ฿</b>`,
        `📊 <b>Notti-alloggio aggiornate:</b> <b>${plan.updatedRoomNights}</b> (blocchi Octorate: ${plan.bulkPayload.length})`
      ];

      if (plan.stageBreakdown.length > 0) {
        summaryLines.push('', '⚡ <b>Prezzi attivi applicati:</b>');
        for (const sb of plan.stageBreakdown) {
          const lbl = sb.discountPct > 0 ? `Cascata -${sb.discountPct}%` : 'Base pieno';
          summaryLines.push(`▫️ <i>${lbl}</i>: <b>${sb.effectivePrice.toLocaleString('it-IT')} ฿</b> (${sb.dates.length} gg)`);
        }
      }

      if (plan.skippedManual.length > 0) {
        summaryLines.push(
          '',
          `🛡️ <b>Protette e NON sovrascritte (${plan.skippedManual.length} date manuali):</b>`
        );
        for (const sk of plan.skippedManual.slice(0, 6)) {
          summaryLines.push(
            `▫️ ${escapeHtml(sk.roomName)} · ${formatDateDMY(sk.date).slice(0, 5)} (resta <b>${sk.protectedPrice.toLocaleString('it-IT')} ฿</b>)`
          );
        }
        if (plan.skippedManual.length > 6) {
          summaryLines.push(`▫️ <i>...e altre ${plan.skippedManual.length - 6} date protette</i>`);
        }
      }

      await editPriceMsg(summaryLines.join('\n'));
      return res.status(200).json({
        status: 'pr_executed',
        updatedRoomNights: plan.updatedRoomNights,
        skippedManualCount: plan.skippedManual.length
      });
    }
  }

  // ── Village Bot AI Concierge Actions (e.g. Save Rule) ──
  if (callbackData && callbackData.startsWith('save_rule_')) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || (await getTelegramCredentials('pizza')).botToken;
    const ruleKey = `pending_rule_${callbackData.replace('save_rule_', '')}`;

    let ruleTitle = 'Direttiva Gestione';
    let ruleContent = '';
    let ruleCategory = 'rule';
    let tabTitle = 'Regole & FAQ';
    let rawFeedback = '';

    if (supabase) {
      const { data: pData } = await supabase
        .from('telegram_config')
        .select('chat_id')
        .eq('id', ruleKey)
        .maybeSingle();

      if (pData?.chat_id) {
        try {
          const parsed = JSON.parse(pData.chat_id);
          ruleTitle = parsed.title || ruleTitle;
          ruleContent = parsed.content || '';
          ruleCategory = parsed.category || 'rule';
          tabTitle = parsed.tabTitle || 'Regole & FAQ';
          rawFeedback = parsed.rawFeedback || ruleContent;
        } catch { }
      }
    }

    if (ruleContent) {
      // 1. Memorizza nel database delle regole
      await saveMemoryItem({
        title: ruleTitle,
        content: ruleContent,
        category: (ruleCategory as any) || 'rule'
      });

      // 2. Registra l'aggiornamento nella scheda Google Sheet
      await recordTelegramUpdateToKnowledge({
        rawFeedback: rawFeedback || ruleContent,
        extractedTitle: ruleTitle,
        extractedContent: ruleContent
      });
    }

    await fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: `✅ Regola memorizzata per sempre! Registrata nella scheda [${tabTitle}] di Google Sheet.`,
        show_alert: true
      })
    }).catch(() => { });

    const updatedKeyboard = {
      inline_keyboard: [
        [
          { text: '✅ Regola Memorizzata & Attiva', callback_data: 'noop_rule' }
        ],
        ...(message.reply_markup?.inline_keyboard?.slice(1) || [])
      ]
    };

    await fetch(`https://api.telegram.org/bot${targetToken}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: messageChatId,
        message_id: messageId,
        reply_markup: updatedKeyboard
      })
    }).catch(() => { });

    return res.status(200).json({ status: 'rule_saved', title: ruleTitle });
  }

  if (callbackData === 'noop_rule') {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || (await getTelegramCredentials('pizza')).botToken;
    await fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: 'Questa direttiva è già memorizzata ed è attiva in produzione!',
        show_alert: false
      })
    }).catch(() => { });
    return res.status(200).json({ status: 'already_saved' });
  }

  // ── Village Bot AI Concierge Modification Callbacks (mod_def_*, mod_temp_*, mod_reply_*) ──
  const isModDef = callbackData && callbackData.startsWith('mod_def_');
  const isModTemp = callbackData && callbackData.startsWith('mod_temp_');
  const isLegacyModReply = callbackData && callbackData.startsWith('mod_reply_');

  if (isModDef || isModTemp || isLegacyModReply) {
    const { botToken: vBotToken } = await getTelegramCredentials('village');
    const targetToken = vBotToken || (await getTelegramCredentials('pizza')).botToken;
    const threadId = (message as any).message_thread_id;
    const stateKey = `concierge_input_state_${messageChatId}_${threadId || '0'}`;
    const lastReplyKey = `concierge_last_reply_${messageChatId}_${threadId || '0'}`;
    const targetMode = isModTemp ? 'awaiting_modification_onetime' : 'awaiting_modification';

    if (supabase) {
      try {
        await supabase.from('telegram_config').upsert({
          id: stateKey,
          bot_token: targetMode,
          chat_id: String(callbackQuery.from?.id || ''),
          updated_at: new Date().toISOString()
        });

        // Se il messaggio originale conteneva testo, salvalo come contesto
        if (message.text) {
          const calendarMatch = message.text.match(/https:\/\/(www\.)?flowerpowervillage\.com\/calendar[^\s<"]*/i);
          const preservedCalendarUrl = calendarMatch ? calendarMatch[0] : 'https://flowerpowervillage.com/calendar';
          const isTravelMsg = isTransportOrTravelInquiry(message.text);

          await supabase.from('telegram_config').upsert({
            id: lastReplyKey,
            bot_token: 'last_proposal',
            chat_id: JSON.stringify({
              text: message.text,
              calendarUrl: preservedCalendarUrl,
              isTravelLogistics: isTravelMsg
            }),
            updated_at: new Date().toISOString()
          });
        }
      } catch (upsertModErr) {
        console.warn('[mod callback upsert warning]:', upsertModErr);
      }
    }

    const toastText = isModTemp
      ? '⚡ Modalità modifica temporanea (una-tantum) attiva!'
      : '💾 Modalità modifica definitiva (con memorizzazione) attiva!';

    await fetch(`https://api.telegram.org/bot${targetToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: toastText,
        show_alert: false
      })
    }).catch(() => { });

    const promptText = isModTemp
      ? [
        '⚡ <b>MODALITÀ MODIFICA TEMPORANEA ATTIVA</b> 📝',
        '',
        'Scrivimi le modifiche da applicare <b>esclusivamente a questo cliente</b>.',
        '',
        '🛡️ <i>Nessuna regola verrà memorizzata per il futuro.</i>',
        '',
        '<i>(Invia /cancel per annullare)</i>'
      ].join('\n')
      : [
        '💾 <b>MODALITÀ MODIFICA DEFINITIVA ATTIVA</b> 🧠',
        '',
        'Scrivimi le correzioni da applicare a questa risposta.',
        '',
        '✨ <i>Rigenererò il testo e ti proporrò il pulsante per memorizzare la regola permanente nella Knowledge Base!</i>',
        '',
        '<i>(Invia /cancel per annullare)</i>'
      ].join('\n');

    await fetch(`https://api.telegram.org/bot${targetToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: messageChatId,
        text: promptText,
        parse_mode: 'HTML',
        ...(threadId ? { message_thread_id: threadId } : {}),
        reply_to_message_id: messageId
      })
    }).catch(() => { });

    return res.status(200).json({ status: 'modification_mode_activated', mode: targetMode });
  }

  if (configuredChatId && String(messageChatId) !== String(configuredChatId)) {
    console.warn(`[Telegram Webhook] Rejecting query from unauthorized chat ID: ${messageChatId}`);
    return res.status(200).json({ status: "unauthorized" });
  }

  const match = callbackData.match(/^(prepare|deliver|reject|complete|start_track|stop_track|approve_table|reject_table|verify_omise)_(.+)$/);
  if (!match) {
    console.warn(`[Telegram Webhook] Invalid callback data: ${callbackData}`);
    return res.status(200).json({ status: "invalid_data" });
  }

  const [, action, orderId] = match;

  const actor = callbackQuery.from?.username
    ? `@${callbackQuery.from.username}`
    : callbackQuery.from?.first_name || "Sconosciuto";

  try {
    // ── Table Reservation Actions ──
    if (action === "approve_table" || action === "reject_table") {
      const isApproved = action === "approve_table";
      const answerText = isApproved
        ? "Prenotazione tavolo confermata! 🟢 / ยืนยันการจองโต๊ะแล้ว"
        : "Prenotazione tavolo annullata ✖ / ยกเลิกการจองโต๊ะแล้ว";

      const { data: existingRes } = await supabase
        .from("pizza_orders")
        .select("*")
        .eq("id", orderId)
        .single();

      let updatedAddr = existingRes?.address || '';
      if (!isApproved && !updatedAddr.includes('[CANCELLED]')) {
        updatedAddr += ' [CANCELLED:true]';
      } else if (isApproved && updatedAddr.includes('[CANCELLED')) {
        updatedAddr = updatedAddr.replace(/\s*\[CANCELLED:[^\]]+\]/gi, '').replace(/\s*\[CANCELLED\]/gi, '');
      }

      await supabase
        .from("pizza_orders")
        .update({
          status: 'completed',
          address: updatedAddr
        })
        .eq("id", orderId);

      const answerUrl = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
      await fetch(answerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: answerText,
          show_alert: false
        })
      });

      const { data: resOrder } = await supabase
        .from("pizza_orders")
        .select("*")
        .eq("id", orderId)
        .single();

      if (resOrder && resOrder.telegram_message_id) {
        const resData = parseTableReservationFromOrder(resOrder);
        const seatingLabel = AREA_LABELS[resData.seating_area] || resData.seating_area;

        let text = `🍽️ <b>PRENOTAZIONE TAVOLO / CAPANNA</b>\n`;
        text += `━━━━━━━━━━━━━━━━━━━━━━\n`;
        text += `📌 <b>ID Prenotazione</b>: <code>#${resData.id}</code>\n`;
        text += `👤 <b>Cliente</b>: <b>${escapeHtml(resData.customer_name)}</b>\n`;
        text += `📞 <b>Contatto (LINE / Tel)</b>: <code>${escapeHtml(resData.contact)}</code>\n`;
        if (resData.email) {
          text += `✉️ <b>Email</b>: <code>${escapeHtml(resData.email)}</code>\n`;
        }
        text += `👥 <b>Ospiti</b>: <b>${resData.guests} persone</b>\n`;
        text += `📅 <b>Data</b>: <b>${resData.reservation_date}</b>\n`;
        text += `🕒 <b>Orario</b>: <b>${resData.reservation_time}</b>\n`;
        text += `🛖 <b>Ambiente</b>: <b>${seatingLabel}</b>\n`;
        if (resData.occasion) {
          text += `🎉 <b>Occasione</b>: ${escapeHtml(resData.occasion)}\n`;
        }
        if (resData.notes) {
          text += `📝 <b>Note Speciali</b>: <i>${escapeHtml(resData.notes)}</i>\n`;
        }
        text += `━━━━━━━━━━━━━━━━━━━━━━\n`;
        if (isApproved) {
          text += `✅ <b>STATO: PRENOTAZIONE CONFERMATA / ยืนยันแล้ว</b>\n`;
          text += `👤 <i>Approvato dallo staff via Telegram (${actor})</i>`;
        } else {
          text += `❌ <b>STATO: PRENOTAZIONE ANNULLATA / ยกเลิกแล้ว</b>\n`;
          text += `👤 <i>Rifiutato da ${actor}</i>`;
        }

        const inlineKeyboard = isApproved ? {
          inline_keyboard: [
            [
              { text: "✖ Annulla / ยกเลิก", callback_data: `reject_table_${orderId}` }
            ]
          ]
        } : {
          inline_keyboard: [
            [
              { text: "🟢 Ri-approva / ยืนยันอีกครั้ง", callback_data: `approve_table_${orderId}` }
            ]
          ]
        };

        const editUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
        await fetch(editUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: messageChatId,
            message_id: resOrder.telegram_message_id,
            text,
            parse_mode: "HTML",
            reply_markup: inlineKeyboard
          })
        });
      }

      return res.status(200).json({ status: "table_reservation_updated", reservationStatus: isApproved ? 'confirmed' : 'cancelled' });
    }

    // ── Delivery Pizza Order Actions ──
    if (action === "verify_omise") {
      const { data: order } = await supabase
        .from("pizza_orders")
        .select("*")
        .eq("id", orderId)
        .single();

      const omiseCheck = order ? await verifyOmiseOrderPayment(order) : null;

      if (order && shouldPersistDiscoveredChargeId(order, omiseCheck) && omiseCheck?.chargeId) {
        await supabase
          .from("pizza_orders")
          .update({ receipt_url: omiseCheck.chargeId })
          .eq("id", order.id);
        order.receipt_url = omiseCheck.chargeId;
      }

      const answerUrl = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
      await fetch(answerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: omiseCheck ? omiseCheck.alertText : "Not an Omise order / ไม่ใช่ออเดอร์ Omise",
          show_alert: true
        })
      });

      if (order) {
        const items = Array.isArray(order.items) ? order.items : [];
        const itemsText = formatPizzaItemsText(items);
        const meta = extractOrderMetadata(order.address);
        const payDetails = resolvePaymentDetails(order);
        const isDining = isPizzaDiningOrder(order);

        let messageText = [
          isDining ? `🍽️ <b>NEW DINE-IN ORDER / ออเดอร์ที่โต๊ะ</b>` : `📦 <b>NEW PIZZA ORDER / ออเดอร์พิซซ่าใหม่</b>`,
          omiseCheck?.overrideStatusBanner ?? payDetails.statusBanner,
          ``,
          `<b>Customer / ลูกค้า:</b> ${order.customer_name}`,
          ...buildContactLines(order.phone, order.has_whatsapp, order.has_line),
          meta.customerEmail ? `📧 <b>Email / อีเมล:</b> ${meta.customerEmail}` : null,
          `<b>Address / ที่อยู่:</b> ${meta.cleanAddress}`,
          meta.deliveryNotes ? `📝 <b>Note / หมายเหตุ:</b> <i>${meta.deliveryNotes}</i>` : null,
          ``,
          `<b>Items / รายการอาหาร:</b>`,
          itemsText,
          ``,
          ...buildPizzaPricingLines(order, items, meta),
          payDetails.paymentLine,
          payDetails.riderNote,
          formatReceiptLine(order, omiseCheck),
          ``,
          order.latitude && order.longitude
            ? `📍 <a href="https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}">Open Google Maps / เปิด Google Maps</a>`
            : `📍 No GPS coordinates / ไม่มีพิกัด GPS`
        ]
          .filter((line) => line !== null)
          .join("\n");

        let statusText = "";
        if (order.status === "preparing") {
          statusText = `\n\n👨‍🍳 <b>Status: In Preparation / กำลังอบ & เตรียมอาหาร</b>`;
        } else if (order.status === "delivering") {
          statusText = `\n\n🛵 <b>Status: Out for Delivery / กำลังจัดส่ง (ไรเดอร์ออกเดินทาง)</b>`;
        } else if (order.status === "completed") {
          statusText = `\n\n✅ <b>Status: Delivered & Completed / จัดส่งเรียบร้อยแล้ว</b>`;
        } else if (order.status === "rejected") {
          statusText = `\n\n❌ <b>Status: Cancelled / ยกเลิกออเดอร์</b>`;
        }

        const trackingText = order.tracking_active
          ? `\n📡 <b>GPS Tracking / ติดตามตำแหน่ง: ACTIVE 🛫 / กำลังเปิดแชร์</b>`
          : "";
        const checkedNote = `\n<i>Checked via Omise by ${actor}</i>`;
        messageText += statusText + trackingText + checkedNote;

        const editUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
        try {
          const editRes = await fetch(editUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: messageChatId,
              message_id: messageId,
              text: messageText,
              parse_mode: "HTML",
              reply_markup: buildOrderInlineKeyboard(order, isDining),
              disable_web_page_preview: false
            })
          });
          const editJson = await editRes.json().catch(() => null);
          if (editJson && !editJson.ok && !String(editJson.description || "").includes("message is not modified")) {
            console.warn("[Telegram Webhook] editMessageText warning on verify_omise:", editJson.description);
          }
        } catch (editErr) {
          console.warn("[Telegram Webhook] editMessageText error on verify_omise:", editErr);
        }
      }

      return res.status(200).json({ status: "verified_omise", orderId, state: omiseCheck?.state || null });
    }

    let targetStatus: "preparing" | "delivering" | "rejected" | "completed" | null = null;
    let answerText = "";
    let isTrackingAction = false;

    if (action === "prepare") {
      targetStatus = "preparing";
      answerText = "Order confirmed! 🟢 / ยืนยันออเดอร์แล้ว";
    } else if (action === "deliver") {
      targetStatus = "delivering";
      answerText = "Delivery started! 🛵 / กำลังไปส่ง";
    } else if (action === "reject") {
      targetStatus = "rejected";
      answerText = "Order cancelled! ✖ / ยกเลิกออเดอร์แล้ว";
    } else if (action === "complete") {
      targetStatus = "completed";
      answerText = "Order completed! 🏁 / จัดส่งสำเร็จ";
    } else if (action === "start_track") {
      isTrackingAction = true;
      answerText = "Live GPS tracking started! 🛵 / เริ่มแชร์ตำแหน่ง GPS";
    } else if (action === "stop_track") {
      isTrackingAction = true;
      answerText = "Live GPS tracking stopped! 🛬 / หยุดแชร์ตำแหน่ง GPS";
    }

    if (isTrackingAction) {
      const isStart = action === "start_track";
      await supabase
        .from("pizza_orders")
        .update({ tracking_active: isStart })
        .eq("id", orderId);
    } else if (targetStatus) {
      await supabase
        .from("pizza_orders")
        .update({ status: targetStatus })
        .eq("id", orderId);
    }

    const answerUrl = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
    await fetch(answerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: answerText,
        show_alert: false
      })
    });

    const { data: order } = await supabase
      .from("pizza_orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (order) {
      // Trigger customer email notification asynchronously for relevant status transitions
      if (targetStatus && ["preparing", "delivering", "completed"].includes(targetStatus)) {
        sendPizzaOrderEmail(order, targetStatus).catch(err => {
          console.error(`[Telegram Webhook] Failed sending ${targetStatus} email:`, err);
        });
      } else if (action === "start_track") {
        sendPizzaOrderEmail(order, "delivering").catch(err => {
          console.error("[Telegram Webhook] Failed sending delivering email on start_track:", err);
        });
      }

      const items = Array.isArray(order.items) ? order.items : [];
      const itemsText = formatPizzaItemsText(items);

      const meta = extractOrderMetadata(order.address);
      const cleanAddress = meta.cleanAddress;
      const customerEmail = meta.customerEmail;
      const deliveryNotes = meta.deliveryNotes;

      const payDetails = resolvePaymentDetails(order);
      const isDining = isPizzaDiningOrder(order);
      const omiseCheck = await verifyOmiseOrderPayment(order);

      let messageText = [
        isDining ? `🍽️ <b>NEW DINE-IN ORDER / ออเดอร์ที่โต๊ะ</b>` : `📦 <b>NEW PIZZA ORDER / ออเดอร์พิซซ่าใหม่</b>`,
        omiseCheck?.overrideStatusBanner ?? payDetails.statusBanner,
        ``,
        `<b>Customer / ลูกค้า:</b> ${order.customer_name}`,
        ...buildContactLines(order.phone, order.has_whatsapp, order.has_line),
        customerEmail ? `📧 <b>Email / อีเมล:</b> ${customerEmail}` : null,
        `<b>Address / ที่อยู่:</b> ${cleanAddress}`,
        deliveryNotes ? `📝 <b>Note / หมายเหตุ:</b> <i>${deliveryNotes}</i>` : null,
        ``,
        `<b>Items / รายการอาหาร:</b>`,
        itemsText,
        ``,
        ...buildPizzaPricingLines(order, items, meta),
        payDetails.paymentLine,
        payDetails.riderNote,
        formatReceiptLine(order, omiseCheck),
        ``,
        order.latitude && order.longitude
          ? `📍 <a href="https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}">Open Google Maps / เปิด Google Maps</a>`
          : `📍 No GPS coordinates / ไม่มีพิกัด GPS`
      ]
        .filter((line) => line !== null)
        .join("\n");

      let statusText = "";
      let actorText = `\n<i>Updated by / อัปเดตโดย ${actor}</i>`;

      if (order.status === "preparing") {
        statusText = `\n\n👨‍🍳 <b>Status: In Preparation / กำลังอบ & เตรียมอาหาร</b>`;
      } else if (order.status === "delivering") {
        statusText = `\n\n🛵 <b>Status: Out for Delivery / กำลังจัดส่ง (ไรเดอร์ออกเดินทาง)</b>`;
      } else if (order.status === "completed") {
        statusText = `\n\n✅ <b>Status: Delivered & Completed / จัดส่งเรียบร้อยแล้ว</b>`;
      } else if (order.status === "rejected") {
        statusText = `\n\n❌ <b>Status: Cancelled / ยกเลิกออเดอร์</b>`;
      }

      let trackingText = "";
      if (order.tracking_active) {
        trackingText = `\n📡 <b>GPS Tracking / ติดตามตำแหน่ง: ACTIVE 🛫 / กำลังเปิดแชร์</b>`;
      }

      messageText += statusText + trackingText + actorText;

      const inlineKeyboard = buildOrderInlineKeyboard(order, isDining);

      const editUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
      await fetch(editUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: messageChatId,
          message_id: messageId,
          text: messageText,
          parse_mode: "HTML",
          reply_markup: inlineKeyboard,
          disable_web_page_preview: false
        })
      });
    }

    return res.status(200).json({ status: "processed", action, orderId });
  } catch (err: any) {
    console.error("[Telegram Webhook Server Error]:", err);
    return res.status(500).json({ error: "Internal Server Error", message: err.message });
  }
}

// 4. handleSyncTelegramWebhook
export async function handleSyncTelegramWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: "Unauthorized: Missing Authorization header" });
  }

  try {
    const client = getSupabaseClient(authHeader);
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) {
      return res.status(401).json({ error: "Unauthorized: Invalid session" });
    }
  } catch (err) {
    console.error("[Sync Webhook Auth Error]:", err);
    return res.status(401).json({ error: "Unauthorized: Authentication check failed" });
  }

  // Handle GET: retrieve current config & bot status for a department
  if (req.method === "GET") {
    const department = (req.query?.department as string) === 'village' ? 'village' : 'pizza';
    const creds = await getTelegramCredentials(department, req.headers.authorization);
    let botInfo: any = null;
    if (creds.botToken) {
      try {
        const meRes = await fetch(`https://api.telegram.org/bot${creds.botToken}/getMe`);
        const meJson = await meRes.json();
        if (meJson.ok) {
          botInfo = meJson.result;
        }
      } catch (e) {
        console.warn("[Sync Webhook GET getMe warning]:", e);
      }
    }
    return res.status(200).json({
      department,
      configured: Boolean(creds.botToken && creds.chatId),
      botToken: creds.botToken || '',
      chatId: creds.chatId || '',
      botInfo
    });
  }

  const { botToken, chatId, webhookUrl, department = 'pizza', testMessage = false } = req.body || {};

  if (!botToken) {
    return res.status(400).json({ error: "TELEGRAM_BOT_TOKEN is missing." });
  }

  // Verify Bot Token with Telegram
  let botInfo: any = null;
  try {
    const meRes = await fetch(`https://api.telegram.org/bot${botToken.trim()}/getMe`);
    const meJson = await meRes.json();
    if (!meJson.ok) {
      return res.status(400).json({
        error: `Token Bot non valido su Telegram: ${meJson.description || 'Errore autenticazione'}`
      });
    }
    botInfo = meJson.result;
  } catch (err: any) {
    return res.status(500).json({ error: `Impossibile contattare le API di Telegram: ${err.message}` });
  }

  const targetDept = department === 'village' ? 'village' : 'pizza';
  const saveSuccess = await updateTelegramCredentials(
    botToken.trim(),
    chatId?.trim() || "",
    targetDept,
    req.headers.authorization
  );
  if (!saveSuccess) {
    console.warn(`[Sync Webhook] Could not save bot credentials to Supabase for ${targetDept}.`);
  }

  let testMessageSent = false;
  let testMessageError: string | null = null;

  // Send a test message if requested and chatId is provided
  if (testMessage && chatId?.trim()) {
    try {
      const testMsgText = targetDept === 'village'
        ? `🌿 <b>[Flower Power Village · Koh Phayam]</b>\n` +
        `✅ <b>Bot Telegram collegato con successo!</b>\n\n` +
        `Questo gruppo riceverà tutte le notifiche del <b>Villaggio</b>:\n` +
        `• Nuove prenotazioni alloggi\n` +
        `• Protezione Auto-Shielding Overbooking\n` +
        `• Sincronizzazione tariffe Octorate PMS\n\n` +
        `🛡️ <i>Reparto Stagno 100% indipendente dalla Pizzeria di Ranong.</i>`
        : `🍕 <b>[Flower Power Pizza · Ranong]</b>\n` +
        `✅ <b>Bot Telegram collegato con successo!</b>\n` +
        `Canale dedicato alle ordinazioni della Pizzeria e gestione consegne.`;

      const testRes = await fetch(`https://api.telegram.org/bot${botToken.trim()}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId.trim(),
          text: testMsgText,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      });
      const testJson = await testRes.json();
      testMessageSent = testJson.ok === true;
      if (!testMessageSent) {
        testMessageError = testJson.description || 'Impossibile inviare il messaggio al gruppo.';
      }
    } catch (tErr: any) {
      testMessageError = tErr.message;
    }
  }

  // Set webhook if pizza or explicitly requested
  let targetWebhookUrl: string | null = null;
  if (targetDept === 'pizza' || targetDept === 'village' || webhookUrl) {
    try {
      targetWebhookUrl = webhookUrl;
      if (!targetWebhookUrl) {
        const host = req.headers.host || "";
        const isLocal = host.includes("localhost") || host.includes("127.0.0.1") || host.startsWith("192.168.");
        const protocol = isLocal ? "http" : "https";
        targetWebhookUrl = targetDept === "village" ? `${protocol}://${host}/api/telegram-webhook?dept=village` : `${protocol}://${host}/api/telegram-webhook`;
      }

      console.log(`[Sync Webhook] Registering webhook URL: ${targetWebhookUrl}`);
      const telegramUrl = `https://api.telegram.org/bot${botToken.trim()}/setWebhook?url=${encodeURIComponent(targetWebhookUrl)}`;
      const response = await fetch(telegramUrl);
      const result = await response.json();

      if (!response.ok || !result.ok) {
        console.error("[Sync Webhook] Telegram API error response:", result);
        return res.status(500).json({
          success: false,
          error: "Telegram API rejected the webhook configuration",
          webhookUrl: targetWebhookUrl,
          details: result
        });
      }
    } catch (whErr: any) {
      console.warn("[Sync Webhook] Webhook registration warning:", whErr);
    }
  }

  return res.status(200).json({
    success: true,
    department: targetDept,
    botInfo,
    testMessageSent,
    testMessageError,
    webhookUrl: targetWebhookUrl
  });
}
