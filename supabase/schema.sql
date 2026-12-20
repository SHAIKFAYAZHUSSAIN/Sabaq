-- Sabaq (سبق) Feedback & Dynamic Review System
-- Idempotent PostgreSQL schema for Supabase with strict constraints & RLS.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authorized administrators table (never exposed publicly)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read own admin record" ON public.admin_users;
CREATE POLICY "Admins can read own admin record"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Helper function to check whether current caller is an authorized admin
CREATE OR REPLACE FUNCTION public.is_sabaq_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()
  );
$$;

-- 2. Main feedback table
CREATE TABLE IF NOT EXISTS public.feedback (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rating              SMALLINT NOT NULL,
  message             TEXT,
  name                TEXT,
  email               TEXT,
  publication_consent BOOLEAN NOT NULL DEFAULT FALSE,
  is_approved         BOOLEAN NOT NULL DEFAULT FALSE,
  status              TEXT NOT NULL DEFAULT 'new',
  source              TEXT NOT NULL DEFAULT 'website',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Database-level constraints
  CONSTRAINT feedback_rating_range CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT feedback_message_length CHECK (message IS NULL OR char_length(message) <= 2000),
  CONSTRAINT feedback_name_length CHECK (name IS NULL OR char_length(name) <= 100),
  CONSTRAINT feedback_email_valid CHECK (
    email IS NULL
    OR btrim(email) = ''
    OR email ~* '^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$'
  ),
  CONSTRAINT feedback_low_rating_requires_message CHECK (
    rating >= 4
    OR (message IS NOT NULL AND char_length(btrim(message)) >= 10)
  ),
  CONSTRAINT feedback_status_valid CHECK (status IN ('new', 'reviewed', 'resolved')),
  CONSTRAINT feedback_approval_guard CHECK (
    is_approved = FALSE
    OR (
      rating >= 4
      AND publication_consent = TRUE
      AND message IS NOT NULL
      AND char_length(btrim(message)) >= 1
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON public.feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_public ON public.feedback (is_approved, rating, publication_consent);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON public.feedback (status);

-- Keep updated_at fresh on updates
CREATE OR REPLACE FUNCTION public.touch_feedback_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_feedback_updated_at ON public.feedback;
CREATE TRIGGER trg_feedback_updated_at
  BEFORE UPDATE ON public.feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_feedback_updated_at();

-- 3. Row Level Security on feedback
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

-- Table-level grants (RLS policies below still enforce strict per-row access)
GRANT SELECT ON public.admin_users TO authenticated;
GRANT INSERT ON public.feedback TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.feedback TO authenticated;

-- Anonymous visitors can INSERT only valid new unapproved feedback
DROP POLICY IF EXISTS "Public can submit feedback" ON public.feedback;
CREATE POLICY "Public can submit feedback"
  ON public.feedback
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    is_approved = FALSE
    AND status = 'new'
    AND rating BETWEEN 1 AND 5
    AND (rating >= 4 OR (message IS NOT NULL AND char_length(btrim(message)) >= 10))
  );

-- Only authorized admins can SELECT/UPDATE/DELETE raw feedback (incl. emails & 1–3 star private items)
DROP POLICY IF EXISTS "Admins can read all feedback" ON public.feedback;
CREATE POLICY "Admins can read all feedback"
  ON public.feedback
  FOR SELECT
  TO authenticated
  USING (public.is_sabaq_admin());

DROP POLICY IF EXISTS "Admins can update feedback" ON public.feedback;
CREATE POLICY "Admins can update feedback"
  ON public.feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_sabaq_admin())
  WITH CHECK (public.is_sabaq_admin());

DROP POLICY IF EXISTS "Admins can delete feedback" ON public.feedback;
CREATE POLICY "Admins can delete feedback"
  ON public.feedback
  FOR DELETE
  TO authenticated
  USING (public.is_sabaq_admin());

-- 4. Public-safe view (exposes ONLY approved 4–5★ written reviews with consent; NEVER emails)
CREATE OR REPLACE VIEW public.public_reviews AS
SELECT
  id,
  rating,
  message,
  COALESCE(NULLIF(btrim(name), ''), 'Anonymous') AS display_name,
  created_at
FROM public.feedback
WHERE is_approved = TRUE
  AND publication_consent = TRUE
  AND rating >= 4
  AND message IS NOT NULL
  AND char_length(btrim(message)) > 0
ORDER BY created_at DESC;

GRANT SELECT ON public.public_reviews TO anon, authenticated;

-- 5. Aggregate rating summary across ALL valid ratings (1–5 stars, no private text/emails)
CREATE OR REPLACE FUNCTION public.get_rating_summary()
RETURNS JSON
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT json_build_object(
    'total', COUNT(*),
    'average', COALESCE(ROUND(AVG(rating)::numeric, 2), 0),
    'stars_5', COUNT(*) FILTER (WHERE rating = 5),
    'stars_4', COUNT(*) FILTER (WHERE rating = 4),
    'stars_3', COUNT(*) FILTER (WHERE rating = 3),
    'stars_2', COUNT(*) FILTER (WHERE rating = 2),
    'stars_1', COUNT(*) FILTER (WHERE rating = 1)
  )
  FROM public.feedback;
$$;

GRANT EXECUTE ON FUNCTION public.get_rating_summary() TO anon, authenticated;
