CREATE TABLE IF NOT EXISTS public.inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('quote', 'pickup', 'contact')),
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  shipment_type text,
  origin text,
  destination text,
  contents text,
  approximate_weight text,
  dimensions text,
  pickup_address text,
  pickup_pincode text,
  message text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'confirmed', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_number text NOT NULL UNIQUE,
  public_status text NOT NULL,
  last_updated timestamptz NOT NULL DEFAULT now(),
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inquiries_created_at_idx ON public.inquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS inquiries_status_idx ON public.inquiries (status);
CREATE INDEX IF NOT EXISTS shipments_tracking_number_idx ON public.shipments (tracking_number);
CREATE INDEX IF NOT EXISTS site_content_published_idx ON public.site_content (is_published);

INSERT INTO public.site_content (slug, content, is_published)
VALUES
  ('home_intro', '{"title":"Move what matters, with Maya.","body":"Domestic and international courier services from Mangalore."}'::jsonb, true),
  ('contact_details', '{"whatsapp":"+91 91873 07510","phone":"","email":"","address":""}'::jsonb, false)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS maya_staff (
  email text PRIMARY KEY, password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS maya_sessions (
  digest text PRIMARY KEY, email text NOT NULL REFERENCES maya_staff ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS maya_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id uuid NOT NULL UNIQUE REFERENCES inquiries(id),
  sent_at timestamptz, attempts integer NOT NULL DEFAULT 0, retry_at timestamptz NOT NULL DEFAULT now()
);
