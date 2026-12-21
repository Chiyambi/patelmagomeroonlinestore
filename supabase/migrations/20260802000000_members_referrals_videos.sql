-- Patel Online Store: member registration, referral tracking, and video links.
-- Safe to run more than once.

-- ============================================================
-- 1. Members (customers / business partners who register)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.members (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 120),
  phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 20),
  district TEXT CHECK (district IS NULL OR char_length(district) <= 60),
  referral_code TEXT NOT NULL UNIQUE CHECK (referral_code ~ '^[A-Z0-9]{6,12}$'),
  referred_by UUID REFERENCES public.members(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (referred_by IS NULL OR referred_by <> user_id)
);
CREATE INDEX IF NOT EXISTS members_referred_by_idx ON public.members (referred_by);

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read own profile" ON public.members;
CREATE POLICY "Members read own profile" ON public.members
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Admins read members" ON public.members;
CREATE POLICY "Admins read members" ON public.members
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Members update own profile" ON public.members;
CREATE POLICY "Members update own profile" ON public.members
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Admins update members" ON public.members;
CREATE POLICY "Admins update members" ON public.members
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Owners delete members" ON public.members;
CREATE POLICY "Owners delete members" ON public.members
  FOR DELETE TO authenticated USING (public.is_owner());

-- Rows are created only by the signup trigger below. Members may edit their
-- contact details but never their referral code or who referred them.
REVOKE ALL ON public.members FROM anon, authenticated;
GRANT SELECT ON public.members TO authenticated;
GRANT UPDATE (full_name, phone, district) ON public.members TO authenticated;
GRANT DELETE ON public.members TO authenticated;

-- Short, unambiguous codes (no 0/O, 1/I/L).
CREATE OR REPLACE FUNCTION public.generate_referral_code()
RETURNS TEXT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code TEXT;
BEGIN
  LOOP
    code := '';
    FOR i IN 1..7 LOOP
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.members WHERE referral_code = code);
  END LOOP;
  RETURN code;
END; $$;

-- Create the member profile when someone registers on the website.
-- Admin/staff accounts are not marked account_type = 'member', so they are skipped.
CREATE OR REPLACE FUNCTION public.handle_new_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  referrer UUID;
BEGIN
  IF meta->>'account_type' IS DISTINCT FROM 'member' THEN
    RETURN NEW;
  END IF;

  SELECT m.user_id INTO referrer
  FROM public.members m
  WHERE m.referral_code = upper(trim(COALESCE(meta->>'referral_code', '')));

  INSERT INTO public.members (user_id, full_name, phone, district, referral_code, referred_by)
  VALUES (
    NEW.id,
    left(COALESCE(NULLIF(trim(meta->>'full_name'), ''), split_part(NEW.email, '@', 1)), 120),
    NULLIF(left(regexp_replace(COALESCE(meta->>'phone', ''), '[^0-9+]', '', 'g'), 20), ''),
    NULLIF(left(trim(COALESCE(meta->>'district', '')), 60), ''),
    public.generate_referral_code(),
    referrer
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS on_auth_user_created_member ON auth.users;
CREATE TRIGGER on_auth_user_created_member
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_member();

-- Lets the website confirm a referral code and show who shared it (first name only).
CREATE OR REPLACE FUNCTION public.lookup_referral_code(p_code TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT split_part(full_name, ' ', 1) FROM public.members WHERE referral_code = upper(trim(p_code)) LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.lookup_referral_code(TEXT) TO anon, authenticated;

-- ============================================================
-- 2. Orders: who referred the buyer, and which member bought
-- ============================================================
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS referrer_id UUID REFERENCES public.members(user_id) ON DELETE SET NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_user_id UUID REFERENCES public.members(user_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_referrer_idx ON public.orders (referrer_id);
CREATE INDEX IF NOT EXISTS orders_customer_user_idx ON public.orders (customer_user_id);

-- Work out referral credit on the server so the browser cannot assign it to anyone it likes.
CREATE OR REPLACE FUNCTION public.set_order_referral()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  buyer public.members%ROWTYPE;
  code_owner UUID;
BEGIN
  IF NOT public.is_admin() THEN
    -- Customers: ignore any referrer/buyer the browser sent; derive them here.
    NEW.customer_user_id := NULL;
    NEW.referrer_id := NULL;
    SELECT * INTO buyer FROM public.members WHERE user_id = auth.uid();
    IF FOUND THEN
      NEW.customer_user_id := buyer.user_id;
    END IF;
  END IF;
  -- Admins recording in-store sales may set referrer_id/customer_user_id directly,
  -- or just type the referral code.

  NEW.referral_code := NULLIF(upper(trim(COALESCE(NEW.referral_code, ''))), '');
  IF NEW.referrer_id IS NULL AND NEW.referral_code IS NOT NULL THEN
    SELECT user_id INTO code_owner FROM public.members WHERE referral_code = NEW.referral_code;
    IF code_owner IS NOT NULL AND code_owner IS DISTINCT FROM NEW.customer_user_id THEN
      NEW.referrer_id := code_owner;
    END IF;
  END IF;

  -- A registered member who was referred keeps crediting their referrer.
  IF NEW.referrer_id IS NULL AND buyer.referred_by IS NOT NULL THEN
    NEW.referrer_id := buyer.referred_by;
  END IF;

  IF NEW.referrer_id IS NULL THEN
    NEW.referral_code := NULL;
  ELSIF NEW.referral_code IS NULL THEN
    SELECT referral_code INTO NEW.referral_code FROM public.members WHERE user_id = NEW.referrer_id;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS orders_set_referral ON public.orders;
CREATE TRIGGER orders_set_referral
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_referral();

-- ============================================================
-- 3. Member dashboard data (members cannot read the orders table)
-- ============================================================
CREATE OR REPLACE FUNCTION public.my_member_dashboard()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'referred_members', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', split_part(m.full_name, ' ', 1),
        'district', m.district,
        'joined', m.created_at
      ) ORDER BY m.created_at DESC)
      FROM public.members m WHERE m.referred_by = auth.uid()
    ), '[]'::jsonb),
    'referred_orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'customer', split_part(o."customerName", ' ', 1),
        'product', o.product,
        'total', o.total,
        'status', o.status,
        'date', COALESCE(o.date, o.created_at::date::text)
      ) ORDER BY o.created_at DESC)
      FROM public.orders o WHERE o.referrer_id = auth.uid()
    ), '[]'::jsonb),
    'my_orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'product', o.product,
        'total', o.total,
        'status', o.status,
        'date', COALESCE(o.date, o.created_at::date::text)
      ) ORDER BY o.created_at DESC)
      FROM public.orders o WHERE o.customer_user_id = auth.uid()
    ), '[]'::jsonb)
  )
  WHERE auth.uid() IS NOT NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.my_member_dashboard() FROM anon;
GRANT EXECUTE ON FUNCTION public.my_member_dashboard() TO authenticated;

-- ============================================================
-- 4. Video links on success stories and testimonies
-- ============================================================
ALTER TABLE public.success_stories ADD COLUMN IF NOT EXISTS video_url TEXT
  CHECK (video_url IS NULL OR (video_url ~* '^https://' AND char_length(video_url) <= 500));
ALTER TABLE public.testimonies ADD COLUMN IF NOT EXISTS video_url TEXT
  CHECK (video_url IS NULL OR (video_url ~* '^https://' AND char_length(video_url) <= 500));
-- Testimonies added by the store itself can be longer than customer submissions allow.
ALTER TABLE public.testimonies ADD COLUMN IF NOT EXISTS added_by_admin BOOLEAN NOT NULL DEFAULT FALSE;

-- Public submissions must stay unapproved and cannot claim to be from the store.
DROP POLICY IF EXISTS "Public submits testimonies for review" ON public.testimonies;
CREATE POLICY "Public submits testimonies for review" ON public.testimonies
  FOR INSERT WITH CHECK (is_approved = FALSE AND added_by_admin = FALSE);
DROP POLICY IF EXISTS "Admins add testimonies" ON public.testimonies;
CREATE POLICY "Admins add testimonies" ON public.testimonies
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.members; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
