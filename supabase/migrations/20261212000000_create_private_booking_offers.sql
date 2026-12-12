-- Private Booking Offers for custom negotiated rates / overbooking replacements
CREATE TABLE IF NOT EXISTS public.private_booking_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  guest_phone TEXT DEFAULT '',
  accommodation_id INTEGER NOT NULL,
  room_name TEXT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  nights INTEGER NOT NULL,
  adults INTEGER NOT NULL DEFAULT 2,
  children INTEGER NOT NULL DEFAULT 0,
  room_base_nightly NUMERIC(10, 2) NOT NULL,
  discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  room_discounted_nightly NUMERIC(10, 2) NOT NULL,
  breakfast_count INTEGER NOT NULL DEFAULT 0,
  breakfast_unit_price NUMERIC(10, 2) NOT NULL DEFAULT 150,
  total_amount NUMERIC(10, 2) NOT NULL,
  deposit_percent NUMERIC(5, 2) NOT NULL DEFAULT 30,
  deposit_amount NUMERIC(10, 2) NOT NULL,
  replaces_octorate_id TEXT,
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired', 'cancelled')),
  redeemed_session_id TEXT,
  redeemed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_private_booking_offers_token ON public.private_booking_offers(token);
CREATE INDEX IF NOT EXISTS idx_private_booking_offers_status ON public.private_booking_offers(status);

ALTER TABLE public.private_booking_offers ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.private_booking_offers TO service_role;
