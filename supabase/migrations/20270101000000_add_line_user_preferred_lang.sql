-- Add preferred_lang column to public.line_users for TH / EN auto-detection & persistence.
-- Idempotent migration: safe to re-run in Supabase SQL Editor.

ALTER TABLE public.line_users
  ADD COLUMN IF NOT EXISTS preferred_lang TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'line_users_preferred_lang_check'
  ) THEN
    ALTER TABLE public.line_users
      ADD CONSTRAINT line_users_preferred_lang_check
      CHECK (preferred_lang IS NULL OR preferred_lang IN ('th', 'en'));
  END IF;
END $$;
