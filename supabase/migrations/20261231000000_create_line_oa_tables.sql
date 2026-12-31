-- LINE Official Account (LINE OA) Integration for Flower Power Pizza (Ranong)
-- Idempotent migration: safe to re-run in Supabase SQL Editor.

-- 1. Table: public.line_users
CREATE TABLE IF NOT EXISTS public.line_users (
  line_user_id TEXT PRIMARY KEY,
  display_name TEXT,
  picture_url TEXT,
  is_following BOOLEAN NOT NULL DEFAULT true,
  first_order_discount_used BOOLEAN NOT NULL DEFAULT false,
  first_order_coupon_code TEXT,
  source TEXT NOT NULL DEFAULT 'organic',          -- 'qr_lineman_box' | 'organic' | 'website' | 'liff'
  last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_line_users_following ON public.line_users(is_following);
CREATE INDEX IF NOT EXISTS idx_line_users_first_order_unused
  ON public.line_users(is_following, first_order_discount_used, created_at DESC)
  WHERE is_following = true AND first_order_discount_used = false;
CREATE INDEX IF NOT EXISTS idx_line_users_source ON public.line_users(source);

-- 2. Table: public.line_push_usage_monthly (tracks Free Tier Push quota, separate from unlimited Reply API)
CREATE TABLE IF NOT EXISTS public.line_push_usage_monthly (
  year_month TEXT PRIMARY KEY,                     -- format: 'YYYY-MM' (Asia/Bangkok)
  push_count INTEGER NOT NULL DEFAULT 0,
  push_limit INTEGER NOT NULL DEFAULT 300,         -- LINE OA Thailand Free Tier default
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic RPC helper to increment push counter safely
CREATE OR REPLACE FUNCTION public.increment_line_push_usage(p_year_month TEXT, p_delta INTEGER DEFAULT 1)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_count INTEGER;
BEGIN
  INSERT INTO public.line_push_usage_monthly (year_month, push_count, updated_at)
  VALUES (p_year_month, GREATEST(p_delta, 0), NOW())
  ON CONFLICT (year_month)
  DO UPDATE SET
    push_count = public.line_push_usage_monthly.push_count + GREATEST(p_delta, 0),
    updated_at = NOW()
  RETURNING push_count INTO v_new_count;

  RETURN v_new_count;
END;
$$;

-- 3. Extend existing public.pizza_orders with nullable FK to line_users
ALTER TABLE public.pizza_orders
  ADD COLUMN IF NOT EXISTS line_user_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'pizza_orders_line_user_id_fkey'
  ) THEN
    ALTER TABLE public.pizza_orders
      ADD CONSTRAINT pizza_orders_line_user_id_fkey
      FOREIGN KEY (line_user_id)
      REFERENCES public.line_users(line_user_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pizza_orders_line_user_id
  ON public.pizza_orders(line_user_id)
  WHERE line_user_id IS NOT NULL;

-- 4. Row Level Security (NO anon access to protect LINE customer profiles)
ALTER TABLE public.line_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.line_push_usage_monthly ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS line_users_authenticated_all ON public.line_users;
CREATE POLICY line_users_authenticated_all ON public.line_users
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_users_service_all ON public.line_users;
CREATE POLICY line_users_service_all ON public.line_users
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_push_usage_monthly_authenticated_all ON public.line_push_usage_monthly;
CREATE POLICY line_push_usage_monthly_authenticated_all ON public.line_push_usage_monthly
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_push_usage_monthly_service_all ON public.line_push_usage_monthly;
CREATE POLICY line_push_usage_monthly_service_all ON public.line_push_usage_monthly
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 5. Explicit Data API GRANTS (NO anon)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.line_users TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.line_push_usage_monthly TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_line_push_usage(TEXT, INTEGER) TO service_role;
