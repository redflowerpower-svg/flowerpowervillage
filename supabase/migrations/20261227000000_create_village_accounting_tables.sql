-- Isolated Accounting Village Compartment Tables (Phase 1)
-- Strictly NO foreign keys to orders, bookings, menu_items, acc_pizza_*, or auth tables.
-- Idempotent migration: safe to re-run in Supabase SQL Editor.

-- 1. Season configuration & parameters
CREATE TABLE IF NOT EXISTS public.acc_village_config (
  season TEXT PRIMARY KEY,
  exchange_rate_eur NUMERIC(10,4) NOT NULL DEFAULT 37.2000,
  energy_cost_per_kwh NUMERIC(10,4) NOT NULL DEFAULT 21.4000,
  water_cost_per_unit NUMERIC(10,4) NOT NULL DEFAULT 20.0000,
  breakfast_cost NUMERIC(10,2) NOT NULL DEFAULT 180.00,
  restaurant_bnb_rate NUMERIC(10,2) NOT NULL DEFAULT 150.00,
  food_staff_rate NUMERIC(10,2) NOT NULL DEFAULT 100.00,
  ac_booking_cost NUMERIC(10,2) NOT NULL DEFAULT 180.00,
  ac_extra_price_divisor NUMERIC(10,4) NOT NULL DEFAULT 40.0000,
  diesel_taniche_default NUMERIC(10,2) NOT NULL DEFAULT 6.00,
  ota_commissions JSONB NOT NULL DEFAULT '{"private":0,"booking":17.2,"agoda":18,"airbnb":15,"expedia":15,"ctrip":15,"website":0}'::jsonb,
  partner_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled_modules JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_shortcuts JSONB NOT NULL DEFAULT '[]'::jsonb,
  kbank_suppliers JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Multi-structure bookings ledger (FP / GH / JV)
CREATE TABLE IF NOT EXISTS public.acc_village_bookings (
  id TEXT PRIMARY KEY,
  season TEXT NOT NULL,
  structure TEXT NOT NULL,
  room_code TEXT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  nights INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL,
  rate_plan TEXT NOT NULL DEFAULT '',
  breakfast_pax INTEGER NOT NULL DEFAULT 0,
  has_ac BOOLEAN NOT NULL DEFAULT FALSE,
  extra_bed INTEGER NOT NULL DEFAULT 0,
  pax INTEGER NOT NULL DEFAULT 2,
  octorate_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  gross_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_gain NUMERIC(12,2) NOT NULL DEFAULT 0,
  commission_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  booking_code TEXT NOT NULL DEFAULT '',
  guest_name TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  exclude_from_wee BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'manual',
  manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_village_bookings_season_structure ON public.acc_village_bookings(season, structure);
CREATE INDEX IF NOT EXISTS idx_acc_village_bookings_dates ON public.acc_village_bookings(check_in, check_out);

-- 3. Daily operational entries (Restaurant, Extra, Activities, Market)
CREATE TABLE IF NOT EXISTS public.acc_village_daily (
  entry_date DATE PRIMARY KEY,
  season TEXT NOT NULL,
  period TEXT NOT NULL,
  restaurant JSONB NOT NULL DEFAULT '{}'::jsonb,
  extra JSONB NOT NULL DEFAULT '{}'::jsonb,
  activities JSONB NOT NULL DEFAULT '{}'::jsonb,
  market JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_village_daily_season_period ON public.acc_village_daily(season, period);

-- 4. Costs & partner transfers (17 codes + NOMINEE-FP / PUBLIC-2)
CREATE TABLE IF NOT EXISTS public.acc_village_costs (
  id TEXT PRIMARY KEY,
  season TEXT NOT NULL,
  period TEXT NOT NULL,
  entry_date DATE NOT NULL,
  code TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  quantity NUMERIC(10,2),
  partner_tag TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_village_costs_season_period ON public.acc_village_costs(season, period);
CREATE INDEX IF NOT EXISTS idx_acc_village_costs_code ON public.acc_village_costs(code);

-- 5. Monthly electricity meter readings (17 meters + baseline)
CREATE TABLE IF NOT EXISTS public.acc_village_energy (
  period TEXT PRIMARY KEY,
  season TEXT NOT NULL,
  reading_date DATE,
  meters JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_baseline BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_village_energy_season ON public.acc_village_energy(season);

-- 6. Staff roster (FP / JV / SPA)
CREATE TABLE IF NOT EXISTS public.acc_village_staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'FP',
  role TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Monthly salaries & loans
CREATE TABLE IF NOT EXISTS public.acc_village_salaries (
  period TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  season TEXT NOT NULL,
  staff_name TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT 'FP',
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  loan NUMERIC(12,2) NOT NULL DEFAULT 0,
  status_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (period, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_acc_village_salaries_season_period ON public.acc_village_salaries(season, period);

-- 8. Official Partner Invoices & perpetual ledger (PON / WEE / SPA)
CREATE TABLE IF NOT EXISTS public.acc_village_partner_invoices (
  partner TEXT NOT NULL,
  period TEXT NOT NULL,
  season TEXT NOT NULL,
  invoice_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  opening_cash_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_net_gain NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_transfers_net NUMERIC(12,2) NOT NULL DEFAULT 0,
  closing_cash_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  pdf_exported_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (partner, period)
);

-- 9. Development investments & nominee exemption tracking (REGOLE)
CREATE TABLE IF NOT EXISTS public.acc_village_dev_investments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'DEV-FP',
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  recovered_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  start_period TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Multi-season historical archive (2016-2026 ROOM, Confr REST/EXTRA, partner opening balances)
CREATE TABLE IF NOT EXISTS public.acc_village_history (
  id TEXT PRIMARY KEY,
  dataset TEXT NOT NULL,
  season TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_village_history_dataset_season ON public.acc_village_history(dataset, season);

-- Row Level Security (NO anon access)
ALTER TABLE public.acc_village_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_energy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_partner_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_dev_investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_history ENABLE ROW LEVEL SECURITY;

-- Policies (idempotent drop-if-exists + create)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'acc_village_config',
    'acc_village_bookings',
    'acc_village_daily',
    'acc_village_costs',
    'acc_village_energy',
    'acc_village_staff',
    'acc_village_salaries',
    'acc_village_partner_invoices',
    'acc_village_dev_investments',
    'acc_village_history'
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
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_config TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_bookings TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_daily TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_costs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_energy TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_staff TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_salaries TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_partner_invoices TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_dev_investments TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_history TO authenticated, service_role;
