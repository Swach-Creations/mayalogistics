/*
# Create Maya Logistics operations data layer

1. New Tables
- `inquiries` stores quote, pickup, and contact submissions from customers. It includes the customer’s contact details, route and parcel information, a staff workflow status, and a reference code shown after submission.
- `shipments` stores only customer-safe tracking information: a tracking number, public status, last update time, visibility flag, and public tracking events.
- `staff_profiles` links provisioned Supabase Auth users to Maya staff roles. It is intentionally not seeded; the owner must add approved staff users after account setup.
- `site_content` stores editable content entries as JSON, with a draft or published state for the staff publishing workflow.

2. Security
- Row Level Security is enabled on every new table.
- Anonymous visitors may insert inquiry requests but cannot read or update them.
- Public tracking can read only visible, customer-safe shipment fields.
- Staff policies use the server-side `is_staff()` function and `auth.uid()`; staff access is not controlled by a client-provided role.
- Staff-only write grants are limited to authenticated users, and the staff function cannot be called by anonymous users.
- Four separate CRUD policies are defined for each table. Delete grants are intentionally omitted because the launch dashboard does not delete operational records.

3. Important Notes
- Customer accounts are not required for the launch flow.
- Staff accounts are provisioned in Supabase Auth and then linked in `staff_profiles` by the Maya owner.
- The public tracking source is not connected yet; the table and safe result shape are ready for the approved provider.
- Content changes are saved as drafts until a staff member marks an entry published.
*/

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

CREATE TABLE IF NOT EXISTS public.staff_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'staff' CHECK (role IN ('staff', 'owner')),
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

ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_profiles
    WHERE user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

GRANT INSERT ON public.inquiries TO anon, authenticated;
GRANT SELECT, UPDATE ON public.inquiries TO authenticated;
GRANT SELECT ON public.shipments TO anon, authenticated;
GRANT INSERT, UPDATE ON public.shipments TO authenticated;
GRANT SELECT ON public.staff_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.site_content TO authenticated;
GRANT SELECT ON public.site_content TO anon;

DROP POLICY IF EXISTS "Anyone can submit an inquiry" ON public.inquiries;
CREATE POLICY "Anyone can submit an inquiry" ON public.inquiries FOR INSERT TO anon, authenticated WITH CHECK (kind IN ('quote', 'pickup', 'contact'));
DROP POLICY IF EXISTS "Staff can read inquiries" ON public.inquiries;
CREATE POLICY "Staff can read inquiries" ON public.inquiries FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff can update inquiries" ON public.inquiries;
CREATE POLICY "Staff can update inquiries" ON public.inquiries FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS "Staff cannot delete inquiries" ON public.inquiries;
CREATE POLICY "Staff cannot delete inquiries" ON public.inquiries FOR DELETE TO authenticated USING (false);

DROP POLICY IF EXISTS "Public can read visible shipment status" ON public.shipments;
CREATE POLICY "Public can read visible shipment status" ON public.shipments FOR SELECT TO anon, authenticated USING (is_visible = true);
DROP POLICY IF EXISTS "Staff can add shipments" ON public.shipments;
CREATE POLICY "Staff can add shipments" ON public.shipments FOR INSERT TO authenticated WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS "Staff can update shipments" ON public.shipments;
CREATE POLICY "Staff can update shipments" ON public.shipments FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS "Staff cannot delete shipments" ON public.shipments;
CREATE POLICY "Staff cannot delete shipments" ON public.shipments FOR DELETE TO authenticated USING (false);

DROP POLICY IF EXISTS "Staff can read own profile" ON public.staff_profiles;
CREATE POLICY "Staff can read own profile" ON public.staff_profiles FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Staff cannot insert profiles" ON public.staff_profiles;
CREATE POLICY "Staff cannot insert profiles" ON public.staff_profiles FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "Staff cannot update profiles" ON public.staff_profiles;
CREATE POLICY "Staff cannot update profiles" ON public.staff_profiles FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "Staff cannot delete profiles" ON public.staff_profiles;
CREATE POLICY "Staff cannot delete profiles" ON public.staff_profiles FOR DELETE TO authenticated USING (false);

DROP POLICY IF EXISTS "Public can read published content" ON public.site_content;
CREATE POLICY "Public can read published content" ON public.site_content FOR SELECT TO anon, authenticated USING (is_published = true);
DROP POLICY IF EXISTS "Staff can manage content" ON public.site_content;
CREATE POLICY "Staff can manage content" ON public.site_content FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff can add content" ON public.site_content;
CREATE POLICY "Staff can add content" ON public.site_content FOR INSERT TO authenticated WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS "Staff can update content" ON public.site_content;
CREATE POLICY "Staff can update content" ON public.site_content FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS "Staff cannot delete content" ON public.site_content;
CREATE POLICY "Staff cannot delete content" ON public.site_content FOR DELETE TO authenticated USING (false);

INSERT INTO public.site_content (slug, content, is_published)
VALUES
  ('home_intro', '{"title":"Move what matters, with Maya.","body":"Domestic and international courier services from Mangalore."}'::jsonb, true),
  ('contact_details', '{"whatsapp":"+91 91873 07510","phone":"","email":"","address":""}'::jsonb, false)
ON CONFLICT (slug) DO NOTHING;
