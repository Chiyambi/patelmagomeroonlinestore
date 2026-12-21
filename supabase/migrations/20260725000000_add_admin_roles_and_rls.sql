ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Administrator';

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'staff'
  CHECK (role IN ('owner', 'staff'));

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()); $$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'owner'); $$;

GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;

DROP POLICY IF EXISTS "Allow public insert access on products" ON public.products;
DROP POLICY IF EXISTS "Allow public update access on products" ON public.products;
DROP POLICY IF EXISTS "Allow public delete access on products" ON public.products;
CREATE POLICY "Admins can insert products" ON public.products FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update products" ON public.products FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Owners can delete products" ON public.products FOR DELETE TO authenticated USING (public.is_owner());

DROP POLICY IF EXISTS "Allow public update access on orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public insert access on orders" ON public.orders;
CREATE POLICY "Public can create online orders" ON public.orders FOR INSERT TO anon, authenticated
  WITH CHECK (COALESCE(source, 'online') = 'online' OR public.is_admin());
CREATE POLICY "Admins can update orders" ON public.orders FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Administrators can view admin accounts" ON public.admin_users;
CREATE POLICY "Administrators can view admin accounts" ON public.admin_users FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Owners can manage admin profiles" ON public.admin_users FOR UPDATE TO authenticated USING (public.is_owner()) WITH CHECK (public.is_owner());
