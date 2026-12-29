-- Isolated Google Ads & Maps Marketing Compartment Tables (Phase 2)
-- Strictly NO foreign keys to orders, bookings, menu_items, accounting, or auth tables.
-- Idempotent migration: safe to re-run in Supabase SQL Editor.

-- 1. Marketing campaigns (Google Ads, Google Maps / GBP, TikTok, Meta)
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL DEFAULT 'pizza',            -- 'pizza' | 'village'
  platform TEXT NOT NULL DEFAULT 'google_ads',    -- 'google_ads' | 'google_maps' | 'tiktok' | 'meta'
  channel TEXT NOT NULL DEFAULT 'delivery',       -- 'dine_in' | 'delivery' | 'hotel' | 'general'
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',           -- 'draft' | 'active' | 'paused' | 'ended'
  promo_code TEXT,                                -- e.g. 'MAPS10', 'TIKTOK10'
  landing_url TEXT,                               -- e.g. 'https://www.flowerpowerpizza.com/?promo=MAPS10'
  budget_thb NUMERIC(12,2) NOT NULL DEFAULT 0,
  external_account_id TEXT,                       -- e.g. MCC '702-239-9693' or customer ID
  external_campaign_id TEXT,                      -- Google Ads / GBP external identifier
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_brand_platform ON public.marketing_campaigns(brand, platform);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_promo_code ON public.marketing_campaigns(promo_code);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_status ON public.marketing_campaigns(status);

-- 2. Daily metrics imported from Google Ads API & Business Profile Performance API
CREATE TABLE IF NOT EXISTS public.marketing_metrics_daily (
  id BIGSERIAL PRIMARY KEY,
  metric_date DATE NOT NULL,
  brand TEXT NOT NULL DEFAULT 'pizza',            -- 'pizza' | 'village'
  source TEXT NOT NULL,                           -- 'google_ads' | 'google_business'
  external_campaign_id TEXT NOT NULL DEFAULT '',  -- '' for account/location-level GBP metrics
  campaign_name TEXT NOT NULL DEFAULT '',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  cost_thb NUMERIC(12,2) NOT NULL DEFAULT 0,
  conversions NUMERIC(10,2) NOT NULL DEFAULT 0,
  direction_requests INTEGER NOT NULL DEFAULT 0,  -- GBP Maps direction clicks
  call_clicks INTEGER NOT NULL DEFAULT 0,         -- GBP Maps phone clicks
  website_clicks INTEGER NOT NULL DEFAULT 0,      -- GBP Maps website clicks
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_marketing_metrics_daily UNIQUE (metric_date, source, external_campaign_id)
);

CREATE INDEX IF NOT EXISTS idx_marketing_metrics_daily_date_brand ON public.marketing_metrics_daily(metric_date DESC, brand);
CREATE INDEX IF NOT EXISTS idx_marketing_metrics_daily_source ON public.marketing_metrics_daily(source);

-- 3. Promo code attribution events (MAPS10, TIKTOK10, etc.) for exact ROI tracking
CREATE TABLE IF NOT EXISTS public.promo_attribution_events (
  id BIGSERIAL PRIMARY KEY,
  brand TEXT NOT NULL DEFAULT 'pizza',            -- 'pizza' | 'village'
  promo_code TEXT NOT NULL,                       -- upper-case e.g. 'MAPS10'
  source_channel TEXT NOT NULL DEFAULT 'unknown', -- 'google_maps' | 'google_ads' | 'tiktok' | 'direct'
  order_ref TEXT,                                 -- external order reference (no FK)
  order_type TEXT NOT NULL DEFAULT 'delivery',    -- 'delivery' | 'pickup' | 'dine_in' | 'hotel'
  subtotal_thb NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_thb NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_total_thb NUMERIC(12,2) NOT NULL DEFAULT 0,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promo_attribution_promo_date ON public.promo_attribution_events(promo_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_promo_attribution_brand_channel ON public.promo_attribution_events(brand, source_channel);
CREATE INDEX IF NOT EXISTS idx_promo_attribution_order_ref ON public.promo_attribution_events(order_ref);

-- Row Level Security (NO anon access to internal marketing/ROI tables)
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_metrics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_attribution_events ENABLE ROW LEVEL SECURITY;

-- Policies (idempotent drop-if-exists + create)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'marketing_campaigns',
    'marketing_metrics_daily',
    'promo_attribution_events'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_authenticated_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      tbl || '_authenticated_all', tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_service_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      tbl || '_service_all', tbl
    );
  END LOOP;
END $$;

-- Explicit Data API GRANTS (mandatory per red-vibe-core rule 7 — NO anon)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.marketing_campaigns TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.marketing_metrics_daily TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.promo_attribution_events TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.marketing_metrics_daily_id_seq TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.promo_attribution_events_id_seq TO authenticated, service_role;
