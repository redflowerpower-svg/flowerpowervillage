-- Isolated Accounting Compartment Tables (/admin?dept=accounting)
-- Strictly NO foreign keys to orders, bookings, menu_items, or auth tables.

-- 1. Village menu dishes (91 dishes from red-utilities-apps/data/menu_database.json)
CREATE TABLE IF NOT EXISTS public.acc_village_menu_dishes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  category TEXT NOT NULL,
  tier TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Village monthly supplier residuals (period format YYYY-MM)
CREATE TABLE IF NOT EXISTS public.acc_village_monthly_residuals (
  period TEXT PRIMARY KEY,
  taxable_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  applied_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  applied_supplier_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  residual_for_next_month NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Accounting Pizza staff roster
CREATE TABLE IF NOT EXISTS public.acc_pizza_staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  joined_period TEXT NOT NULL DEFAULT '',
  exited_period TEXT NOT NULL DEFAULT '',
  joined_date TEXT NOT NULL DEFAULT '',
  exited_date TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Accounting Pizza monthly records (JSONB preserves exact fidelity including source="telegram", daily_breakdown, loyverse_import)
CREATE TABLE IF NOT EXISTS public.acc_pizza_months (
  period TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  is_seeded_historical BOOLEAN NOT NULL DEFAULT FALSE,
  costs JSONB NOT NULL DEFAULT '[]'::jsonb,
  historical_costs_by_method JSONB,
  daily_hot_spring JSONB NOT NULL DEFAULT '{}'::jsonb,
  daily_breakdown JSONB,
  historical_walking_street_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  lineman JSONB NOT NULL DEFAULT '{"gross":0,"commission":0,"net":0}'::jsonb,
  shopee JSONB NOT NULL DEFAULT '{"gross":0,"commission":0,"net":0}'::jsonb,
  loyverse_import JSONB,
  salaries JSONB NOT NULL DEFAULT '[]'::jsonb,
  historical_salary_total NUMERIC(12,2),
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_pizza_months_year_month ON public.acc_pizza_months(year, month);
CREATE INDEX IF NOT EXISTS idx_acc_pizza_staff_active ON public.acc_pizza_staff(active);

-- Row Level Security
ALTER TABLE public.acc_village_menu_dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_village_monthly_residuals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_pizza_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acc_pizza_months ENABLE ROW LEVEL SECURITY;

-- Policies (drop-if-exists for idempotency)
DROP POLICY IF EXISTS "acc_village_menu_dishes_authenticated_all" ON public.acc_village_menu_dishes;
CREATE POLICY "acc_village_menu_dishes_authenticated_all"
  ON public.acc_village_menu_dishes
  FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_village_menu_dishes_service_all" ON public.acc_village_menu_dishes;
CREATE POLICY "acc_village_menu_dishes_service_all"
  ON public.acc_village_menu_dishes
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_village_monthly_residuals_authenticated_all" ON public.acc_village_monthly_residuals;
CREATE POLICY "acc_village_monthly_residuals_authenticated_all"
  ON public.acc_village_monthly_residuals
  FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_village_monthly_residuals_service_all" ON public.acc_village_monthly_residuals;
CREATE POLICY "acc_village_monthly_residuals_service_all"
  ON public.acc_village_monthly_residuals
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_pizza_staff_authenticated_all" ON public.acc_pizza_staff;
CREATE POLICY "acc_pizza_staff_authenticated_all"
  ON public.acc_pizza_staff
  FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_pizza_staff_service_all" ON public.acc_pizza_staff;
CREATE POLICY "acc_pizza_staff_service_all"
  ON public.acc_pizza_staff
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_pizza_months_authenticated_all" ON public.acc_pizza_months;
CREATE POLICY "acc_pizza_months_authenticated_all"
  ON public.acc_pizza_months
  FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "acc_pizza_months_service_all" ON public.acc_pizza_months;
CREATE POLICY "acc_pizza_months_service_all"
  ON public.acc_pizza_months
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Explicit Data API GRANTS (mandatory per red-vibe-core rule 7)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_menu_dishes TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_village_monthly_residuals TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_pizza_staff TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.acc_pizza_months TO authenticated, service_role;
