-- Administrator accounts are managed by the admin-users Edge Function. Passwords
-- live exclusively in Supabase Auth; this table only records authorised admins.
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- An administrator can see the administrator directory, but account creation and
-- deletion are deliberately performed only by the Edge Function with service-role
-- credentials.
DROP POLICY IF EXISTS "Administrators can view admin accounts" ON public.admin_users;
CREATE POLICY "Administrators can view admin accounts"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
