/**
 * Helper for Private Booking Offers (/village/offer/:token).
 * Persists in `private_booking_offers` table when migrated, with automatic
 * fallback to `telegram_config` KV store (`private_offer_<token>`) so offers
 * work immediately across Vercel lambdas without manual SQL push.
 */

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
  breakfastCount: number;
  breakfastUnitPrice: number;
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

const KV_PREFIX = 'private_offer_';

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

export async function getPrivateOffer(
  token: string,
  supabase: any
): Promise<PrivateBookingOffer | null> {
  if (!token || !supabase) return null;
  const cleanToken = String(token).trim();

  // 1. Try dedicated table first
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

  // 2. Fallback to telegram_config KV store
  try {
    const { data, error } = await supabase
      .from('telegram_config')
      .select('bot_token')
      .eq('id', `${KV_PREFIX}${cleanToken}`)
      .maybeSingle();

    if (!error && data?.bot_token) {
      return JSON.parse(data.bot_token) as PrivateBookingOffer;
    }
  } catch (err) {
    console.warn('[PrivateOffers] KV read error:', err);
  }

  return null;
}

export async function savePrivateOffer(
  offer: PrivateBookingOffer,
  supabase: any
): Promise<{ ok: boolean; storage: 'table' | 'kv' }> {
  if (!supabase) throw new Error('Supabase client missing');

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
