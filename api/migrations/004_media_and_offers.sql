CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_backend text NOT NULL DEFAULT 'postgres' CHECK (storage_backend IN ('postgres', 'r2')),
  object_key text UNIQUE,
  filename text NOT NULL,
  mime_type text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image', 'video')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  data bytea,
  uploaded_by text REFERENCES maya_staff(email) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  short_description text NOT NULL DEFAULT '',
  detailed_text text NOT NULL DEFAULT '',
  validity_text text NOT NULL DEFAULT '',
  media_type text NOT NULL DEFAULT 'none' CHECK (media_type IN ('none', 'image', 'video')),
  media_url text NOT NULL DEFAULT '',
  media_alt text NOT NULL DEFAULT '',
  cta_text text NOT NULL DEFAULT '',
  cta_url text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  start_date date,
  end_date date,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS offers_public_idx
  ON public.offers (is_published, is_enabled, display_order ASC, created_at DESC);
