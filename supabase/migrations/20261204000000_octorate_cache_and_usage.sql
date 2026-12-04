-- ============================================================================
-- Octorate API Cost-Reduction Layer: Shared Mirror Cache + Live Usage Telemetry
-- Created: 2026-12-04
-- Purpose: Eliminate redundant Octorate API calls (€0.01/call from 02/12/2026)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.octorate_cache_store (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_octorate_cache_store_updated_at
  ON public.octorate_cache_store (updated_at DESC);

CREATE TABLE IF NOT EXISTS public.octorate_api_usage (
  usage_date DATE NOT NULL,
  caller TEXT NOT NULL,
  endpoint_group TEXT NOT NULL,
  calls_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usage_date, caller, endpoint_group)
);

CREATE INDEX IF NOT EXISTS idx_octorate_api_usage_date
  ON public.octorate_api_usage (usage_date DESC);

-- Atomic increment helper for concurrent serverless invocations
CREATE OR REPLACE FUNCTION public.increment_octorate_api_usage(
  p_usage_date DATE,
  p_caller TEXT,
  p_endpoint_group TEXT,
  p_calls INTEGER DEFAULT 1,
  p_errors INTEGER DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.octorate_api_usage (
    usage_date, caller, endpoint_group, calls_count, error_count, updated_at
  )
  VALUES (
    p_usage_date,
    COALESCE(NULLIF(trim(p_caller), ''), 'unknown'),
    COALESCE(NULLIF(trim(p_endpoint_group), ''), 'other'),
    GREATEST(p_calls, 0),
    GREATEST(p_errors, 0),
    now()
  )
  ON CONFLICT (usage_date, caller, endpoint_group)
  DO UPDATE SET
    calls_count = public.octorate_api_usage.calls_count + EXCLUDED.calls_count,
    error_count = public.octorate_api_usage.error_count + EXCLUDED.error_count,
    updated_at = now();
END;
$$;

-- RLS Policies
ALTER TABLE public.octorate_cache_store ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.octorate_api_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "octorate_cache_store_service_all" ON public.octorate_cache_store;
CREATE POLICY "octorate_cache_store_service_all"
  ON public.octorate_cache_store
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "octorate_cache_store_auth_read" ON public.octorate_cache_store;
CREATE POLICY "octorate_cache_store_auth_read"
  ON public.octorate_cache_store
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "octorate_api_usage_service_all" ON public.octorate_api_usage;
CREATE POLICY "octorate_api_usage_service_all"
  ON public.octorate_api_usage
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "octorate_api_usage_auth_read" ON public.octorate_api_usage;
CREATE POLICY "octorate_api_usage_auth_read"
  ON public.octorate_api_usage
  FOR SELECT
  TO authenticated
  USING (true);

-- Explicit Supabase Data API Grants (Mandatory Project Rule)
GRANT SELECT ON public.octorate_cache_store TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.octorate_cache_store TO service_role;

GRANT SELECT ON public.octorate_api_usage TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.octorate_api_usage TO service_role;

GRANT EXECUTE ON FUNCTION public.increment_octorate_api_usage(DATE, TEXT, TEXT, INTEGER, INTEGER) TO service_role;
