import crypto from 'crypto';

/**
 * Helper for Private Booking Offers (/village/offer/:token).
 * Persists in `private_booking_offers` table when migrated, with automatic
 * fallback to `telegram_config` KV store (`private_offer_<token>`) so offers
 * work immediately across Vercel lambdas without manual SQL push.
 */

export interface PrivateOfferRoomOption {
  id: number;
  name: string;
  category: string;
  defaultAdults: number;
  baseGuests: number;
  basePriceHigh: number;
  basePriceLow: number;
  acNightlyPrice: number;
}

export const EXTRA_GUEST_NIGHTLY_PRICE = 200;

export const PRIVATE_OFFER_ROOMS: PrivateOfferRoomOption[] = [
  { id: 529784, name: 'Jungle Villa', category: 'VILLE', defaultAdults: 4, baseGuests: 8, basePriceHigh: 4800, basePriceLow: 1200, acNightlyPrice: 800 },
  { id: 495807, name: 'Jungle Villa Left', category: 'VILLE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 2400, basePriceLow: 600, acNightlyPrice: 400 },
  { id: 495980, name: 'Jungle Villa Right', category: 'VILLE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 2400, basePriceLow: 600, acNightlyPrice: 400 },
  { id: 495566, name: 'Peace & Love Villa', category: 'VILLE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 2400, basePriceLow: 600, acNightlyPrice: 400 },
  { id: 449348, name: 'Villa Penthouse', category: 'VILLE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 2400, basePriceLow: 600, acNightlyPrice: 800 },
  { id: 449385, name: 'Yellow Bungalow', category: 'BUNGALOW', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1800, basePriceLow: 750, acNightlyPrice: 500 },
  { id: 449422, name: 'Red Bungalow', category: 'BUNGALOW', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1800, basePriceLow: 750, acNightlyPrice: 500 },
  { id: 449668, name: 'Green Bungalow', category: 'BUNGALOW', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1800, basePriceLow: 790, acNightlyPrice: 500 },
  { id: 449675, name: 'Camel Tent Bungalow', category: 'TENDE GLAMPING', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1400, basePriceLow: 350, acNightlyPrice: 0 },
  { id: 449674, name: 'Lagoon Tent Bungalow', category: 'TENDE GLAMPING', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1400, basePriceLow: 350, acNightlyPrice: 0 },
  { id: 449742, name: 'Internal Room', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 0 },
  { id: 449678, name: 'Room 1', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 500 },
  { id: 449684, name: 'Room 2', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 500 },
  { id: 449699, name: 'Room 3', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 500 },
  { id: 449724, name: 'Room 4', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 500 },
  { id: 449730, name: 'Room 5', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 2, basePriceHigh: 1000, basePriceLow: 250, acNightlyPrice: 500 },
  { id: 449736, name: 'Lodge 1', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 1600, basePriceLow: 400, acNightlyPrice: 500 },
  { id: 923905, name: 'Lodge 2', category: 'THE HUB GUESTHOUSE', defaultAdults: 2, baseGuests: 4, basePriceHigh: 1600, basePriceLow: 400, acNightlyPrice: 500 }
];

export interface PrivateOfferSegment {
  accommodationId: number;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomBaseNightly: number;
  discountPercent: number;
  roomDiscountedNightly: number;
  extraGuestNightly?: number;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount: number;
  breakfastUnitPrice: number;
  subtotal: number;
}

export interface PrivateBookingOffer {
  token: string;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  accommodationId: number;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomBaseNightly: number;
  discountPercent: number;
  roomDiscountedNightly: number;
  extraGuestNightly?: number;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount: number;
  breakfastUnitPrice: number;
  segments?: PrivateOfferSegment[];
  totalAmount: number;
  depositPercent: number;
  depositAmount: number;
  replacesOctorateId?: string | null;
  notes?: string;
  status: 'active' | 'redeemed' | 'expired' | 'cancelled';
  redeemedSessionId?: string | null;
  redeemedAt?: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface CreatePrivateOfferSegmentInput {
  accommodationId: number;
  roomName: string;
  checkIn: string;
  checkOut: string;
  adults?: number;
  children?: number;
  roomBaseNightly: number;
  discountPercent?: number;
  extraGuestNightly?: number;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount?: number;
  breakfastUnitPrice?: number;
}

export interface CreatePrivateOfferInput {
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  accommodationId: number;
  roomName: string;
  checkIn: string;
  checkOut: string;
  adults?: number;
  children?: number;
  roomBaseNightly: number;
  discountPercent?: number;
  extraGuestNightly?: number;
  useWebsiteExtraGuestFee?: boolean;
  extraAC?: boolean;
  acNightlyPrice?: number;
  breakfastCount?: number;
  breakfastUnitPrice?: number;
  segments?: CreatePrivateOfferSegmentInput[];
  depositPercent?: number;
  replacesOctorateId?: string | null;
  notes?: string;
  expiresInDays?: number;
}

const KV_PREFIX = 'private_offer_';

export function findPrivateOfferRoom(queryOrId: string | number): PrivateOfferRoomOption | undefined {
  const num = Number(queryOrId);
  if (!Number.isNaN(num) && num > 0) {
    const byId = PRIVATE_OFFER_ROOMS.find(r => r.id === num);
    if (byId) return byId;
  }
  const q = String(queryOrId || '').toLowerCase().trim();
  if (!q) return undefined;
  const exact = PRIVATE_OFFER_ROOMS.find(r => r.name.toLowerCase() === q);
  if (exact) return exact;
  // Longest-name-first substring match so "Jungle Villa Left" beats "Jungle Villa"
  return [...PRIVATE_OFFER_ROOMS]
    .sort((a, b) => b.name.length - a.name.length)
    .find(r => r.name.toLowerCase().includes(q) || q.includes(r.name.toLowerCase()));
}

export function normalizeOfferDateStr(raw: string): string | null {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const y = iso[1];
    const m = iso[2].padStart(2, '0');
    const d = iso[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const dmy = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    const y = dmy[3];
    return `${y}-${m}-${d}`;
  }
  return null;
}

export async function resolveLiveWebsiteNightlyPrice(
  room: PrivateOfferRoomOption,
  checkIn: string,
  checkOut: string,
  supabase: any
): Promise<{ nightlyPrice: number; source: 'octorate_live' | 'website_fallback' }> {
  try {
    const { verifyLiveAvailabilityForCheckout } = await import('./octorate-availability-guard.js');
    const guard = await verifyLiveAvailabilityForCheckout({
      accommodationId: room.id,
      roomNameHint: room.name,
      checkIn,
      checkOut,
      lang: 'EN',
      supabaseAdmin: supabase,
      skipSoftHoldCheck: true
    });
    if (guard.averageNightlyPrice && guard.averageNightlyPrice > 0) {
      return {
        nightlyPrice: Math.round(guard.averageNightlyPrice),
        source: 'octorate_live'
      };
    }
  } catch (err) {
    console.warn(`[PrivateOffers] Live Octorate price lookup fallback for ${room.name}:`, err);
  }

  const startMonth = new Date(`${checkIn.slice(0, 10)}T00:00:00Z`).getUTCMonth();
  const endMonth = new Date(`${checkOut.slice(0, 10)}T00:00:00Z`).getUTCMonth();
  const lowMonths = [4, 5, 6, 7, 8, 9];
  const isLow = lowMonths.includes(startMonth) || lowMonths.includes(endMonth);
  return {
    nightlyPrice: isLow ? room.basePriceLow : room.basePriceHigh,
    source: 'website_fallback'
  };
}

export function createPrivateOfferRecord(input: CreatePrivateOfferInput): PrivateBookingOffer {
  const token = crypto.randomBytes(12).toString('hex');
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + Number(input.expiresInDays ?? 14) * 24 * 60 * 60 * 1000
  ).toISOString();
  const depositPercent = Number(input.depositPercent ?? 30);

  if (Array.isArray(input.segments) && input.segments.length >= 2) {
    const normalizedSegments: PrivateOfferSegment[] = input.segments.map((seg) => {
      const sStart = new Date(`${seg.checkIn.slice(0, 10)}T00:00:00Z`);
      const sEnd = new Date(`${seg.checkOut.slice(0, 10)}T00:00:00Z`);
      const sNights = Math.max(1, Math.ceil((sEnd.getTime() - sStart.getTime()) / (1000 * 60 * 60 * 24)));
      const sRoomCfg = findPrivateOfferRoom(seg.accommodationId) || findPrivateOfferRoom(seg.roomName);
      const sAdults = Math.max(1, Number(seg.adults ?? input.adults ?? 2));
      const sChildren = Math.max(0, Number(seg.children ?? input.children ?? 0));
      const sBaseNightly = Number(seg.roomBaseNightly);
      const sDiscPct = Number(seg.discountPercent ?? input.discountPercent ?? 10);
      const sDiscountedNightly = Math.round(sBaseNightly * (1 - sDiscPct / 100));
      const sExtraGuestNightly = Math.max(0, Number(seg.extraGuestNightly ?? 0));
      const sExtraAC = Boolean(seg.extraAC);
      const sAcNightlyPrice = sExtraAC
        ? Math.max(0, Number(seg.acNightlyPrice ?? sRoomCfg?.acNightlyPrice ?? 0))
        : 0;
      const sBreakfastCount = Math.max(0, Number(seg.breakfastCount ?? input.breakfastCount ?? 0));
      const sBreakfastUnitPrice = Math.max(0, Number(seg.breakfastUnitPrice ?? input.breakfastUnitPrice ?? 150));
      const sSubtotal =
        sDiscountedNightly * sNights +
        sExtraGuestNightly * sNights +
        sBreakfastCount * sBreakfastUnitPrice * sNights +
        (sExtraAC ? sAcNightlyPrice * sNights : 0);

      return {
        accommodationId: Number(seg.accommodationId),
        roomName: String(seg.roomName).trim(),
        checkIn: seg.checkIn.slice(0, 10),
        checkOut: seg.checkOut.slice(0, 10),
        nights: sNights,
        adults: sAdults,
        children: sChildren,
        roomBaseNightly: sBaseNightly,
        discountPercent: sDiscPct,
        roomDiscountedNightly: sDiscountedNightly,
        extraGuestNightly: sExtraGuestNightly,
        extraAC: sExtraAC,
        acNightlyPrice: sAcNightlyPrice,
        breakfastCount: sBreakfastCount,
        breakfastUnitPrice: sBreakfastUnitPrice,
        subtotal: sSubtotal
      };
    });

    const sortedCheckIns = normalizedSegments.map((s) => s.checkIn).sort();
    const sortedCheckOuts = normalizedSegments.map((s) => s.checkOut).sort();
    const first = normalizedSegments[0];
    const totalNights = normalizedSegments.reduce((acc, s) => acc + s.nights, 0);
    const totalAmount = normalizedSegments.reduce((acc, s) => acc + s.subtotal, 0);
    const depositAmount = Math.round(totalAmount * (depositPercent / 100));
    const combinedRoomName = normalizedSegments.map((s) => s.roomName).join(' + ');

    return {
      token,
      guestName: String(input.guestName).trim(),
      guestEmail: String(input.guestEmail).trim(),
      guestPhone: String(input.guestPhone || '').trim(),
      accommodationId: first.accommodationId,
      roomName: combinedRoomName,
      checkIn: sortedCheckIns[0],
      checkOut: sortedCheckOuts[sortedCheckOuts.length - 1],
      nights: totalNights,
      adults: first.adults,
      children: first.children,
      roomBaseNightly: first.roomBaseNightly,
      discountPercent: first.discountPercent,
      roomDiscountedNightly: first.roomDiscountedNightly,
      extraGuestNightly: first.extraGuestNightly || 0,
      extraAC: normalizedSegments.some((s) => s.extraAC),
      acNightlyPrice: first.acNightlyPrice || 0,
      breakfastCount: first.breakfastCount,
      breakfastUnitPrice: first.breakfastUnitPrice,
      segments: normalizedSegments,
      totalAmount,
      depositPercent,
      depositAmount,
      replacesOctorateId: input.replacesOctorateId ? String(input.replacesOctorateId) : null,
      notes: String(input.notes || ''),
      status: 'active',
      expiresAt,
      createdAt: now.toISOString()
    };
  }

  const start = new Date(`${input.checkIn.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${input.checkOut.slice(0, 10)}T00:00:00Z`);
  const nights = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));

  const roomCfg = findPrivateOfferRoom(input.accommodationId) || findPrivateOfferRoom(input.roomName);
  const adults = Math.max(1, Number(input.adults ?? 2));
  const children = Math.max(0, Number(input.children ?? 0));
  const totalGuests = adults + children;

  const baseNightly = Number(input.roomBaseNightly);
  const discPct = Number(input.discountPercent ?? 10);
  const discountedNightly = Math.round(baseNightly * (1 - discPct / 100));

  const computedExtraGuestNightly =
    input.extraGuestNightly !== undefined
      ? Math.max(0, Number(input.extraGuestNightly))
      : input.useWebsiteExtraGuestFee && roomCfg
      ? Math.max(0, totalGuests - roomCfg.baseGuests) * EXTRA_GUEST_NIGHTLY_PRICE
      : 0;

  const extraAC = Boolean(input.extraAC);
  const acNightlyPrice = extraAC
    ? Math.max(0, Number(input.acNightlyPrice ?? roomCfg?.acNightlyPrice ?? 0))
    : 0;

  const breakfastCount = Math.max(0, Number(input.breakfastCount ?? 0));
  const breakfastUnitPrice = Math.max(0, Number(input.breakfastUnitPrice ?? 150));

  const roomTotal = discountedNightly * nights;
  const extraGuestTotal = computedExtraGuestNightly * nights;
  const breakfastTotal = breakfastCount * breakfastUnitPrice * nights;
  const acTotal = extraAC ? acNightlyPrice * nights : 0;
  const totalAmount = roomTotal + extraGuestTotal + breakfastTotal + acTotal;
  const depositAmount = Math.round(totalAmount * (depositPercent / 100));

  return {
    token,
    guestName: String(input.guestName).trim(),
    guestEmail: String(input.guestEmail).trim(),
    guestPhone: String(input.guestPhone || '').trim(),
    accommodationId: Number(input.accommodationId),
    roomName: String(input.roomName).trim(),
    checkIn: input.checkIn.slice(0, 10),
    checkOut: input.checkOut.slice(0, 10),
    nights,
    adults,
    children,
    roomBaseNightly: baseNightly,
    discountPercent: discPct,
    roomDiscountedNightly: discountedNightly,
    extraGuestNightly: computedExtraGuestNightly,
    extraAC,
    acNightlyPrice,
    breakfastCount,
    breakfastUnitPrice,
    totalAmount,
    depositPercent,
    depositAmount,
    replacesOctorateId: input.replacesOctorateId ? String(input.replacesOctorateId) : null,
    notes: String(input.notes || ''),
    status: 'active',
    expiresAt,
    createdAt: now.toISOString()
  };
}

/**
 * Parses Telegram `/booking` (or `/offerta`) details either with an explicit room (1-line shortcut)
 * or with a pre-selected room from the interactive wizard.
 *
 * Supported pipe-separated segments (optional segments can be omitted):
 *   With room:    `Room 4 | 06/01/2027 11/01/2027 | 1690 -10% | 2+2 | 4x150 | Andrea Mittag | andinomine@hotmail.com`
 *   Without room: `06/01/2027 11/01/2027 | 1690 | Andrea Mittag | andinomine@hotmail.com`
 */
export function parseTelegramOfferCommand(
  rawText: string,
  roomOverride?: PrivateOfferRoomOption
): { ok: true; input: CreatePrivateOfferInput } | { ok: false; error: string } {
  const cleaned = String(rawText || '').trim().replace(/^\/(?:booking|offerta)(@\S+)?\s*/i, '').trim();
  const parts = cleaned.split('|').map(p => p.trim()).filter(Boolean);
  if (parts.length < 4) {
    return {
      ok: false,
      error: 'Formato non completo. Servono almeno: Date | Prezzo | Nome Cognome | Email'
    };
  }

  let idx = 0;
  let room = roomOverride;
  if (!room) {
    room = findPrivateOfferRoom(parts[0]);
    if (!room) {
      return {
        ok: false,
        error: `Alloggio "${parts[0]}" non riconosciuto. Usa ad es. Room 4, Villa Penthouse, Green Bungalow.`
      };
    }
    idx = 1;
  }

  const remaining = parts.slice(idx);
  if (remaining.length < 4) {
    return {
      ok: false,
      error: 'Servono almeno: Check-in Check-out | Prezzo | Nome Cognome | Email'
    };
  }

  const dateMatches = remaining[0].match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/g) || [];
  if (dateMatches.length < 2) {
    return {
      ok: false,
      error: `Date non valide in "${remaining[0]}". Scrivi due date tipo 06/01/2027 11/01/2027.`
    };
  }
  const checkIn = normalizeOfferDateStr(dateMatches[0]);
  const checkOut = normalizeOfferDateStr(dateMatches[1]);
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    return {
      ok: false,
      error: 'La data di partenza deve essere successiva alla data di arrivo.'
    };
  }

  const priceTokens = remaining[1].match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?)\s*%|\s+(\d+(?:\.\d+)?)\s*%)?/);
  const roomBaseNightly = priceTokens ? Number(priceTokens[1]) : NaN;
  if (Number.isNaN(roomBaseNightly) || roomBaseNightly <= 0) {
    return {
      ok: false,
      error: `Prezzo non valido in "${remaining[1]}". Inserisci un importo numerico (es. 1690 o 1690 -10%).`
    };
  }
  const explicitDisc = priceTokens?.[2] ?? priceTokens?.[3];
  const discountPercent = explicitDisc !== undefined ? Number(explicitDisc) : 10;

  const emailSeg = remaining[remaining.length - 1];
  const emailMatch = emailSeg.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (!emailMatch) {
    return {
      ok: false,
      error: `Email non valida in "${emailSeg}". L'ultimo blocco deve contenere l'email del cliente.`
    };
  }
  const guestEmail = emailMatch[0].trim();
  const guestName = remaining[remaining.length - 2].trim();
  if (guestName.length < 2) {
    return { ok: false, error: 'Inserisci Nome e Cognome del cliente.' };
  }

  let adults = room.defaultAdults;
  let children = 0;
  let breakfastCount = 0;
  let breakfastUnitPrice = 150;
  const middle = remaining.slice(2, remaining.length - 2);
  for (const seg of middle) {
    const bfMatch = seg.match(/^(\d+)\s*[x*]\s*(\d+(?:\.\d+)?)$/i);
    if (bfMatch) {
      breakfastCount = Number(bfMatch[1]);
      breakfastUnitPrice = Number(bfMatch[2]);
      continue;
    }
    const guestsMatch = seg.match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
    if (guestsMatch) {
      adults = Number(guestsMatch[1]);
      children = guestsMatch[2] ? Number(guestsMatch[2]) : 0;
    }
  }

  return {
    ok: true,
    input: {
      guestName,
      guestEmail,
      accommodationId: room.id,
      roomName: room.name,
      checkIn,
      checkOut,
      adults,
      children,
      roomBaseNightly,
      discountPercent,
      breakfastCount,
      breakfastUnitPrice,
      depositPercent: 30
    }
  };
}

function mapRowToOffer(row: any): PrivateBookingOffer {
  return {
    token: row.token,
    guestName: row.guest_name,
    guestEmail: row.guest_email,
    guestPhone: row.guest_phone || '',
    accommodationId: Number(row.accommodation_id),
    roomName: row.room_name,
    checkIn: String(row.check_in).slice(0, 10),
    checkOut: String(row.check_out).slice(0, 10),
    nights: Number(row.nights),
    adults: Number(row.adults),
    children: Number(row.children),
    roomBaseNightly: Number(row.room_base_nightly),
    discountPercent: Number(row.discount_percent),
    roomDiscountedNightly: Number(row.room_discounted_nightly),
    extraGuestNightly: Number(row.extra_guest_nightly || 0),
    extraAC: Boolean(row.extra_ac),
    acNightlyPrice: Number(row.ac_nightly_price || 0),
    breakfastCount: Number(row.breakfast_count),
    breakfastUnitPrice: Number(row.breakfast_unit_price),
    totalAmount: Number(row.total_amount),
    depositPercent: Number(row.deposit_percent),
    depositAmount: Number(row.deposit_amount),
    replacesOctorateId: row.replaces_octorate_id || null,
    notes: row.notes || '',
    status: row.status || 'active',
    redeemedSessionId: row.redeemed_session_id || null,
    redeemedAt: row.redeemed_at || null,
    expiresAt: row.expires_at,
    createdAt: row.created_at
  };
}

function applyEffectiveExpiry(offer: PrivateBookingOffer): PrivateBookingOffer {
  const isExpired = offer.expiresAt && new Date(offer.expiresAt).getTime() < Date.now();
  return offer.status === 'active' && isExpired ? { ...offer, status: 'expired' } : offer;
}

export async function getPrivateOffer(
  token: string,
  supabase: any
): Promise<PrivateBookingOffer | null> {
  if (!token || !supabase) return null;
  const cleanToken = String(token).trim();

  try {
    const { data, error } = await supabase
      .from('private_booking_offers')
      .select('*')
      .eq('token', cleanToken)
      .maybeSingle();

    if (!error && data) {
      return mapRowToOffer(data);
    }
  } catch {
    // Fallback to KV below
  }

  try {
    const { data, error } = await supabase
      .from('telegram_config')
      .select('bot_token')
      .eq('id', `${KV_PREFIX}${cleanToken}`)
      .maybeSingle();

    if (!error && data?.bot_token) {
      const parsed = JSON.parse(data.bot_token) as PrivateBookingOffer;
      return {
        ...parsed,
        extraGuestNightly: Number(parsed.extraGuestNightly || 0),
        extraAC: Boolean(parsed.extraAC),
        acNightlyPrice: Number(parsed.acNightlyPrice || 0)
      };
    }
  } catch (err) {
    console.warn('[PrivateOffers] KV read error:', err);
  }

  return null;
}

export async function listPrivateOffers(
  supabase: any,
  limit = 30
): Promise<PrivateBookingOffer[]> {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('private_booking_offers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map(mapRowToOffer).map(applyEffectiveExpiry);
    }
  } catch {
    // Fallback to KV below
  }

  try {
    const { data, error } = await supabase
      .from('telegram_config')
      .select('bot_token')
      .like('id', `${KV_PREFIX}%`)
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (!error && Array.isArray(data)) {
      const parsed: PrivateBookingOffer[] = [];
      for (const row of data) {
        try {
          if (row?.bot_token) parsed.push(applyEffectiveExpiry(JSON.parse(row.bot_token)));
        } catch {
          // ignore malformed row
        }
      }
      return parsed.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    }
  } catch (err) {
    console.warn('[PrivateOffers] KV list error:', err);
  }

  return [];
}

export async function savePrivateOffer(
  offer: PrivateBookingOffer,
  supabase: any
): Promise<{ ok: boolean; storage: 'table' | 'kv' }> {
  if (!supabase) throw new Error('Supabase client missing');

  // Split-stay offers store segments[] inside the KV JSON so no SQL column migration is required.
  if (!offer.segments || offer.segments.length === 0) {
    try {
      const { error } = await supabase.from('private_booking_offers').upsert(
        {
          token: offer.token,
          guest_name: offer.guestName,
          guest_email: offer.guestEmail,
          guest_phone: offer.guestPhone || '',
          accommodation_id: offer.accommodationId,
          room_name: offer.roomName,
          check_in: offer.checkIn,
          check_out: offer.checkOut,
          nights: offer.nights,
          adults: offer.adults,
          children: offer.children,
          room_base_nightly: offer.roomBaseNightly,
          discount_percent: offer.discountPercent,
          room_discounted_nightly: offer.roomDiscountedNightly,
          breakfast_count: offer.breakfastCount,
          breakfast_unit_price: offer.breakfastUnitPrice,
          total_amount: offer.totalAmount,
          deposit_percent: offer.depositPercent,
          deposit_amount: offer.depositAmount,
          replaces_octorate_id: offer.replacesOctorateId || null,
          notes: offer.notes || '',
          status: offer.status,
          redeemed_session_id: offer.redeemedSessionId || null,
          redeemed_at: offer.redeemedAt || null,
          expires_at: offer.expiresAt,
          created_at: offer.createdAt,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'token' }
      );

      if (!error) {
        return { ok: true, storage: 'table' };
      }
    } catch {
      // Fallback to KV below
    }
  }

  const { error: kvErr } = await supabase.from('telegram_config').upsert({
    id: `${KV_PREFIX}${offer.token}`,
    bot_token: JSON.stringify(offer),
    chat_id: offer.status,
    updated_at: new Date().toISOString()
  });

  if (kvErr) {
    throw new Error(`Failed to persist private offer: ${kvErr.message}`);
  }

  return { ok: true, storage: 'kv' };
}

export async function cancelPrivateOffer(
  token: string,
  supabase: any
): Promise<PrivateBookingOffer | null> {
  if (!token || !supabase) return null;
  const existing = await getPrivateOffer(token, supabase);
  if (!existing) return null;
  const updated: PrivateBookingOffer = {
    ...existing,
    status: 'cancelled'
  };
  await savePrivateOffer(updated, supabase);
  return updated;
}

export function classifyOfferSegments(
  segments?: PrivateOfferSegment[]
): 'single' | 'contiguous' | 'concurrent' | 'mixed' {
  if (!segments || segments.length < 2) return 'single';
  const sameDates = segments.every(
    (s) => s.checkIn === segments[0].checkIn && s.checkOut === segments[0].checkOut
  );
  if (sameDates) return 'concurrent';
  const sorted = [...segments].sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const isContiguous = sorted.every(
    (s, i) => i === 0 || s.checkIn === sorted[i - 1].checkOut
  );
  return isContiguous ? 'contiguous' : 'mixed';
}

export async function updatePrivateOfferContact(
  token: string,
  patch: { guestEmail?: string; guestPhone?: string },
  supabase: any
): Promise<PrivateBookingOffer | null> {
  if (!token || !supabase) return null;
  const existing = await getPrivateOffer(token, supabase);
  if (!existing) return null;
  const updated: PrivateBookingOffer = {
    ...existing,
    guestEmail: patch.guestEmail !== undefined ? String(patch.guestEmail).trim() : existing.guestEmail,
    guestPhone: patch.guestPhone !== undefined ? String(patch.guestPhone).trim() : (existing.guestPhone || '')
  };
  await savePrivateOffer(updated, supabase);
  return updated;
}

export async function markPrivateOfferRedeemed(
  token: string,
  sessionId: string,
  supabase: any
): Promise<void> {
  if (!token || !supabase) return;
  const existing = await getPrivateOffer(token, supabase);
  if (!existing) return;

  const updated: PrivateBookingOffer = {
    ...existing,
    status: 'redeemed',
    redeemedSessionId: sessionId,
    redeemedAt: new Date().toISOString()
  };

  await savePrivateOffer(updated, supabase).catch((err) => {
    console.warn('[PrivateOffers] Failed to mark offer redeemed:', err);
  });
}
