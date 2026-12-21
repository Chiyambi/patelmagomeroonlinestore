-- Patel Online Store — complete database setup
--
-- GENERATED FILE: all files in supabase/migrations, in order. Do not edit by hand;
-- change a migration and run `npm run db:schema` instead.
--
-- How to use on a NEW Supabase project: SQL Editor > New query > paste this whole file > Run.
-- Run it once. To update an existing database, run only the new migration files.

-- ============================================================
-- 20260722000000_create_tables.sql
-- ============================================================
-- MDzo Computers - Migration: Create Products and Orders Tables

-- 1. Create Products Table
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  price NUMERIC NOT NULL,
  "formattedPrice" TEXT,
  ram TEXT,
  ssd TEXT,
  cpu TEXT,
  screen TEXT,
  condition TEXT DEFAULT 'New',
  badge TEXT,
  image TEXT,
  "galleryImages" TEXT[],
  description TEXT,
  "stockStatus" TEXT DEFAULT 'In Stock',
  rating NUMERIC DEFAULT 5.0,
  "reviewsCount" INT DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Create Orders Table
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  "customerName" TEXT NOT NULL,
  product TEXT NOT NULL,
  total NUMERIC NOT NULL,
  "formattedTotal" TEXT,
  status TEXT DEFAULT 'Paid',
  date TEXT,
  "paymentProofUrl" TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Enable Row Level Security (RLS) and Set Access Policies
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Laptop';
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Product Policies
DROP POLICY IF EXISTS "Allow public read access on products" ON public.products;
CREATE POLICY "Allow public read access on products" ON public.products FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public insert access on products" ON public.products;
CREATE POLICY "Allow public insert access on products" ON public.products FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update access on products" ON public.products;
CREATE POLICY "Allow public update access on products" ON public.products FOR UPDATE USING (true);

-- Order Policies
DROP POLICY IF EXISTS "Allow public read access on orders" ON public.orders;
CREATE POLICY "Allow public read access on orders" ON public.orders FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public insert access on orders" ON public.orders;
CREATE POLICY "Allow public insert access on orders" ON public.orders FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update access on orders" ON public.orders;
CREATE POLICY "Allow public update access on orders" ON public.orders FOR UPDATE USING (true);

-- Initial Data Seed
INSERT INTO public.products (id, name, brand, price, "formattedPrice", ram, ssd, cpu, condition, badge, image, "stockStatus")
VALUES
  ('lenovo-x1-gen11', 'Lenovo ThinkPad X1 Carbon Gen 11', 'Lenovo', 1850000, 'MWK 1,850,000', '16GB LPDDR5', '512GB NVMe', 'Intel Core i7-1365U', 'New', 'HOT', 'https://lh3.googleusercontent.com/aida-public/AB6AXuBxRxdcK900yxUmxCRkTYLKcvO5GL5-mO331mDkLb3i4iKsqFsVv3iH7_Hbd_PUqdDMYVb682BuCvf8YSXiyJ2pZw6EhHyaQ-fGuAoABnZIaHeQ13vEsGy0UmoAWrpTxnlj1MVx5NWAYXsJ49NbYYNixvjSByCaXbXKEnJZfDErVxVscCLYkgoYxXvrkk1a6VXDG7E1qTDHzdNUY4PeuTSKW2Zt31MH_Y7tQYQ4uzTLmv7JoRT3OtGWqw', 'In Stock'),
  ('dell-xps-15', 'Dell XPS 15 9530 Touch', 'Dell', 2200000, 'MWK 2,200,000', '32GB DDR5', '1TB NVMe SSD', 'Intel Core i9-13900H', 'New', 'NEW', 'https://lh3.googleusercontent.com/aida-public/AB6AXuC9iYt792zSpt6RkO3BAn1C40C52zZhhG0d3-8Aas0O212C3GgQ7G0A4LdE72B5aXfQv90-p79m90qJkK79hA99C-m70-3Q', 'In Stock')
ON CONFLICT (id) DO NOTHING;


-- ============================================================
-- 20260722000001_backfill_product_columns.sql
-- ============================================================
-- Columns the app and later migrations rely on that the original project
-- created outside the migration history. Needed for a brand-new project.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS "stockQuantity" INTEGER DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS "warrantyText" TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS specs JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;


-- ============================================================
-- 20260723000000_add_stock_management.sql
-- ============================================================
-- MDzo Computers - Migration: Add stock quantity, audit history, and atomic stock RPCs

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock_quantity INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS product_id TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS original_catalog_price NUMERIC;

CREATE TABLE IF NOT EXISTS public.stock_history (
  id BIGSERIAL PRIMARY KEY,
  product_id TEXT NOT NULL,
  change_amount INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('order_placed', 'order_cancelled', 'manual_admin_adjustment')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.stock_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access on stock_history" ON public.stock_history;
CREATE POLICY "Allow public read access on stock_history" ON public.stock_history FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public insert access on stock_history" ON public.stock_history;
CREATE POLICY "Allow public insert access on stock_history" ON public.stock_history FOR INSERT WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.decrement_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current_stock INTEGER;
  v_new_stock INTEGER;
BEGIN
  IF p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN
    RETURN FALSE;
  END IF;

  SELECT stock_quantity
    INTO v_current_stock
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF v_current_stock IS NULL THEN
    RETURN FALSE;
  END IF;

  IF v_current_stock < p_qty THEN
    RETURN FALSE;
  END IF;

  v_new_stock := v_current_stock - p_qty;

  UPDATE public.products
  SET stock_quantity = v_new_stock,
      "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END
  WHERE id = p_product_id;

  INSERT INTO public.stock_history (product_id, change_amount, reason)
  VALUES (p_product_id, -p_qty, 'order_placed');

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current_stock INTEGER;
  v_new_stock INTEGER;
BEGIN
  IF p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN
    RETURN FALSE;
  END IF;

  SELECT stock_quantity
    INTO v_current_stock
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF v_current_stock IS NULL THEN
    RETURN FALSE;
  END IF;

  v_new_stock := v_current_stock + p_qty;

  UPDATE public.products
  SET stock_quantity = v_new_stock,
      "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END
  WHERE id = p_product_id;

  INSERT INTO public.stock_history (product_id, change_amount, reason)
  VALUES (p_product_id, p_qty, 'order_cancelled');

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.decrement_stock(TEXT, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_stock(TEXT, INTEGER) TO anon, authenticated;

UPDATE public.products
SET stock_quantity = CASE
  WHEN id = 'lenovo-x1-gen11' THEN 5
  WHEN id = 'dell-xps-15' THEN 2
  ELSE 0
END,
"stockStatus" = CASE
  WHEN id = 'lenovo-x1-gen11' THEN 'In Stock'
  WHEN id = 'dell-xps-15' THEN 'In Stock'
  ELSE 'Out of Stock'
END
WHERE id IN ('lenovo-x1-gen11', 'dell-xps-15');


-- ============================================================
-- 20260723010000_fix_storage_public_access.sql
-- ============================================================
-- MDzo Computers - Storage Access Fix
-- Makes product and payment proof buckets publicly readable and ensures the app
-- can serve uploaded images across devices via shared public URLs.

INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-proofs', 'payment-proofs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Public read access for product photos
DROP POLICY IF EXISTS "Product images public read" ON storage.objects;
CREATE POLICY "Product images public read"
ON storage.objects FOR SELECT
USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Product images anon insert" ON storage.objects;
CREATE POLICY "Product images anon insert"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Product images anon update" ON storage.objects;
CREATE POLICY "Product images anon update"
ON storage.objects FOR UPDATE
USING (bucket_id = 'product-images')
WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Product images anon delete" ON storage.objects;
CREATE POLICY "Product images anon delete"
ON storage.objects FOR DELETE
USING (bucket_id = 'product-images');

-- Public read access for payment proof uploads
DROP POLICY IF EXISTS "Payment proofs public read" ON storage.objects;
CREATE POLICY "Payment proofs public read"
ON storage.objects FOR SELECT
USING (bucket_id = 'payment-proofs');

DROP POLICY IF EXISTS "Payment proofs anon insert" ON storage.objects;
CREATE POLICY "Payment proofs anon insert"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'payment-proofs');

DROP POLICY IF EXISTS "Payment proofs anon update" ON storage.objects;
CREATE POLICY "Payment proofs anon update"
ON storage.objects FOR UPDATE
USING (bucket_id = 'payment-proofs')
WITH CHECK (bucket_id = 'payment-proofs');

DROP POLICY IF EXISTS "Payment proofs anon delete" ON storage.objects;
CREATE POLICY "Payment proofs anon delete"
ON storage.objects FOR DELETE
USING (bucket_id = 'payment-proofs');


-- ============================================================
-- 20260724000000_add_admin_users.sql
-- ============================================================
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


-- ============================================================
-- 20260724000001_seed_admin_user.sql
-- ============================================================
-- Diagnostic query - run this first to check the current state
SELECT 
  (SELECT id FROM auth.users WHERE email = 'admin@mdzocomputers.com') as auth_user_id,
  (SELECT user_id FROM public.admin_users WHERE email = 'admin@mdzocomputers.com') as admin_user_id;

-- If auth_user_id is NULL, the user doesn't exist in Auth
-- If admin_user_id is NULL, the user isn't in admin_users table

-- After checking, run this to add the user (if auth_user_id exists):
INSERT INTO public.admin_users (user_id, email)
SELECT id, 'admin@mdzocomputers.com'
FROM auth.users
WHERE email = 'admin@mdzocomputers.com'
ON CONFLICT (email) DO UPDATE SET user_id = excluded.user_id;


-- ============================================================
-- 20260724000002_add_order_sale_metadata.sql
-- ============================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS original_catalog_price NUMERIC;


-- ============================================================
-- 20260725000000_add_admin_roles_and_rls.sql
-- ============================================================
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


-- ============================================================
-- 20260726000000_add_product_specifications.sql
-- ============================================================
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;


-- ============================================================
-- 20260727000000_add_flexible_product_specs.sql
-- ============================================================
-- Add the category-independent product specification store.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specs JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;

-- Preserve every legacy structured value while allowing existing JSON values
-- and any explicitly saved specs to win on key collisions.
UPDATE public.products
SET specs = jsonb_strip_nulls(jsonb_build_object(
  'Processor', NULLIF(cpu, ''),
  'RAM', NULLIF(ram, ''),
  'Storage', NULLIF(ssd, ''),
  'Display', NULLIF(screen, '')
)) || COALESCE(specifications, '{}'::jsonb) || COALESCE(specs, '{}'::jsonb);


-- ============================================================
-- 20260728000000_add_store_settings.sql
-- ============================================================
CREATE TABLE IF NOT EXISTS public.store_settings (
  id TEXT PRIMARY KEY,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read store settings" ON public.store_settings;
CREATE POLICY "Public can read store settings"
  ON public.store_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "Administrators can manage store settings" ON public.store_settings;
CREATE POLICY "Administrators can manage store settings"
  ON public.store_settings FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.store_settings (id, settings)
VALUES ('default', '{
  "businessName": "MDzo Computers Malawi",
  "heroBadge": "MDzo Computers",
  "heroTitle": "Power your digital journey",
  "heroDescription": "Browse the products currently available in our catalog.",
  "addressLines": ["Top Floor, Shop No. 6", "Amarsi Odhavji Plaza", "Blantyre, Malawi"],
  "phone": "+265 881 723 030",
  "whatsapp": "265881723030",
  "email": "electronicsmdzo@gmail.com",
  "logoUrl": "/mdzo-logo.jpg",
  "currencyCode": "MWK",
  "currencyName": "Malawian Kwacha",
  "deliveryZones": ["Lilongwe", "Blantyre", "Zomba", "Mzuzu", "Mangochi", "Dedza", "Salima"],
  "deliveryPromise": "Delivery availability is confirmed for the selected destination at checkout.",
  "warrantyText": "Warranty coverage is provided according to the product listing and purchase terms.",
  "mapsUrl": "https://maps.google.com/?q=Amarsi+Odhavji+Plaza+Blantyre",
  "paymentMethods": [
    {"id": "airtel", "label": "Airtel Money", "logoUrl": "/airtel.jpg", "accountLabel": "Merchant Code", "accountNumber": "10097040", "accountName": "Madalitso Mtonyo", "enabled": true},
    {"id": "mpamba", "label": "TNM Mpamba", "logoUrl": "/tnm.jpg", "accountLabel": "Merchant Code", "accountNumber": "4221511", "accountName": "Madalitso Mtonyo", "enabled": true},
    {"id": "bank", "label": "Bank Transfer", "accountLabel": "National Bank", "accountNumber": "1010893883", "accountName": "Madalitso Mtonyo", "enabled": true}
  ]
}'::jsonb)
ON CONFLICT (id) DO NOTHING;

ALTER PUBLICATION supabase_realtime ADD TABLE public.store_settings;


-- ============================================================
-- 20260729000000_harden_admin_rls.sql
-- ============================================================
-- Role enforcement for every browser/API path. Service-role Edge Functions
-- remain the only path that can create/delete Auth users.

DROP POLICY IF EXISTS "Allow public insert access on products" ON public.products;
DROP POLICY IF EXISTS "Allow public update access on products" ON public.products;
DROP POLICY IF EXISTS "Allow public delete access on products" ON public.products;
DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
DROP POLICY IF EXISTS "Admins can update products" ON public.products;
DROP POLICY IF EXISTS "Owners can delete products" ON public.products;
CREATE POLICY "Admins can insert products" ON public.products FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update products" ON public.products FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Owners can delete products" ON public.products FOR DELETE TO authenticated USING (public.is_owner());

DROP POLICY IF EXISTS "Administrators can manage store settings" ON public.store_settings;
CREATE POLICY "Owners can manage store settings" ON public.store_settings FOR ALL TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS "Allow public insert access on stock_history" ON public.stock_history;
CREATE POLICY "Admins can insert stock history" ON public.stock_history FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.decrement_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_current_stock INTEGER; v_new_stock INTEGER;
BEGIN
  IF NOT public.is_admin() OR p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN RETURN FALSE; END IF;
  SELECT stock_quantity INTO v_current_stock FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF v_current_stock IS NULL OR v_current_stock < p_qty THEN RETURN FALSE; END IF;
  v_new_stock := v_current_stock - p_qty;
  UPDATE public.products SET stock_quantity = v_new_stock,
    "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END WHERE id = p_product_id;
  INSERT INTO public.stock_history (product_id, change_amount, reason) VALUES (p_product_id, -p_qty, 'order_placed');
  RETURN TRUE;
END; $$;

CREATE OR REPLACE FUNCTION public.restore_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_current_stock INTEGER; v_new_stock INTEGER;
BEGIN
  IF NOT public.is_admin() OR p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN RETURN FALSE; END IF;
  SELECT stock_quantity INTO v_current_stock FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF v_current_stock IS NULL THEN RETURN FALSE; END IF;
  v_new_stock := v_current_stock + p_qty;
  UPDATE public.products SET stock_quantity = v_new_stock,
    "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END WHERE id = p_product_id;
  INSERT INTO public.stock_history (product_id, change_amount, reason) VALUES (p_product_id, p_qty, 'order_cancelled');
  RETURN TRUE;
END; $$;

REVOKE EXECUTE ON FUNCTION public.decrement_stock(TEXT, INTEGER) FROM anon;
REVOKE EXECUTE ON FUNCTION public.restore_stock(TEXT, INTEGER) FROM anon;
GRANT EXECUTE ON FUNCTION public.decrement_stock(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_stock(TEXT, INTEGER) TO authenticated;


-- ============================================================
-- 20260729000001_link_legacy_owner.sql
-- ============================================================
-- Compatibility for the original account created before the in-app admin
-- management flow. This does not set or expose its password.
INSERT INTO public.admin_users (user_id, email, name, role)
SELECT id, lower(email), 'Business Owner', 'owner'
FROM auth.users
WHERE lower(email) = 'admin@mdzocomputers.com'
ON CONFLICT (user_id) DO UPDATE
SET email = EXCLUDED.email,
    name = CASE WHEN public.admin_users.name = 'Administrator' THEN EXCLUDED.name ELSE public.admin_users.name END,
    role = 'owner';


-- ============================================================
-- 20260729000002_restore_public_checkout_stock.sql
-- ============================================================
GRANT EXECUTE ON FUNCTION public.decrement_stock(TEXT, INTEGER) TO anon;

CREATE OR REPLACE FUNCTION public.decrement_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_current_stock INTEGER; v_new_stock INTEGER;
BEGIN
  IF (auth.uid() IS NOT NULL AND NOT public.is_admin()) OR p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN RETURN FALSE; END IF;
  SELECT stock_quantity INTO v_current_stock FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF v_current_stock IS NULL OR v_current_stock < p_qty THEN RETURN FALSE; END IF;
  v_new_stock := v_current_stock - p_qty;
  UPDATE public.products SET stock_quantity = v_new_stock,
    "stockQuantity" = v_new_stock,
    "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END WHERE id = p_product_id;
  INSERT INTO public.stock_history (product_id, change_amount, reason) VALUES (p_product_id, -p_qty, 'order_placed');
  RETURN TRUE;
END; $$;


-- ============================================================
-- 20260729000003_hide_zero_stock_products.sql
-- ============================================================
CREATE OR REPLACE FUNCTION public.hide_zero_stock_product()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.stock_quantity <= 0 THEN
    NEW.is_active := FALSE;
    NEW.is_featured := FALSE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_hide_zero_stock ON public.products;
CREATE TRIGGER products_hide_zero_stock
BEFORE INSERT OR UPDATE OF stock_quantity ON public.products
FOR EACH ROW EXECUTE FUNCTION public.hide_zero_stock_product();

UPDATE public.products
SET is_active = FALSE, is_featured = FALSE
WHERE stock_quantity <= 0;


-- ============================================================
-- 20260729000004_fix_stock_column_sync.sql
-- ============================================================
-- The app historically uses camelCase "stockQuantity" while the stock RPCs
-- use stock_quantity. Keep both columns synchronized during the transition.
UPDATE public.products
SET stock_quantity = COALESCE("stockQuantity", stock_quantity, 0),
    is_active = CASE WHEN COALESCE("stockQuantity", stock_quantity, 0) > 0 THEN TRUE ELSE FALSE END,
    is_featured = CASE WHEN COALESCE("stockQuantity", stock_quantity, 0) > 0 THEN is_featured ELSE FALSE END;

CREATE OR REPLACE FUNCTION public.hide_zero_stock_product()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_stock INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity THEN
    v_stock := COALESCE(NEW.stock_quantity, 0);
  ELSE
    v_stock := COALESCE(NEW."stockQuantity", NEW.stock_quantity, 0);
  END IF;
  NEW.stock_quantity := v_stock;
  NEW."stockQuantity" := v_stock;
  IF v_stock <= 0 THEN
    NEW.is_active := FALSE;
    NEW.is_featured := FALSE;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS products_hide_zero_stock ON public.products;
CREATE TRIGGER products_hide_zero_stock
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.hide_zero_stock_product();

CREATE OR REPLACE FUNCTION public.restore_stock(p_product_id TEXT, p_qty INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_current_stock INTEGER; v_new_stock INTEGER;
BEGIN
  IF NOT public.is_admin() OR p_product_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN RETURN FALSE; END IF;
  SELECT stock_quantity INTO v_current_stock FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF v_current_stock IS NULL THEN RETURN FALSE; END IF;
  v_new_stock := v_current_stock + p_qty;
  UPDATE public.products SET stock_quantity = v_new_stock, "stockQuantity" = v_new_stock,
    "stockStatus" = CASE WHEN v_new_stock <= 0 THEN 'Out of Stock' ELSE 'In Stock' END WHERE id = p_product_id;
  INSERT INTO public.stock_history (product_id, change_amount, reason) VALUES (p_product_id, p_qty, 'order_cancelled');
  RETURN TRUE;
END; $$;


-- ============================================================
-- 20260729000005_add_customer_order_fields.sql
-- ============================================================
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "productId" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS district TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "paymentProofUrl" TEXT;


-- ============================================================
-- 20260729000006_normalize_customer_phones.sql
-- ============================================================
UPDATE public.orders
SET "phoneNumber" = LEFT(regexp_replace("phoneNumber", '[^0-9]', '', 'g'), 10)
WHERE "phoneNumber" IS NOT NULL;


-- ============================================================
-- 20260801000000_patel_wellness_content.sql
-- ============================================================
-- Patel Online Store: content tables, storage hardening and store rebrand.
-- Safe to run more than once.

-- ============================================================
-- 1. Success stories (Business > Success Stories)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.success_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  person_name TEXT NOT NULL CHECK (char_length(person_name) BETWEEN 1 AND 120),
  location TEXT,
  story TEXT NOT NULL CHECK (char_length(story) BETWEEN 1 AND 8000),
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. Wellness topics (Health & Wellness)
--    General, educational content only. Not linked to products.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.wellness_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  icon TEXT,
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. Testimonies — customers submit, admins approve before display
-- ============================================================
CREATE TABLE IF NOT EXISTS public.testimonies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  location TEXT CHECK (location IS NULL OR char_length(location) <= 80),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1200),
  rating SMALLINT NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS testimonies_approved_idx ON public.testimonies (is_approved, created_at DESC);

-- ============================================================
-- 4. FAQs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL CHECK (char_length(question) BETWEEN 1 AND 300),
  answer TEXT NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 4000),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 5. Row Level Security
-- ============================================================
ALTER TABLE public.success_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wellness_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;

-- Success stories
DROP POLICY IF EXISTS "Public reads published success stories" ON public.success_stories;
CREATE POLICY "Public reads published success stories" ON public.success_stories
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage success stories" ON public.success_stories;
CREATE POLICY "Admins manage success stories" ON public.success_stories
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Wellness topics
DROP POLICY IF EXISTS "Public reads published wellness topics" ON public.wellness_topics;
CREATE POLICY "Public reads published wellness topics" ON public.wellness_topics
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage wellness topics" ON public.wellness_topics;
CREATE POLICY "Admins manage wellness topics" ON public.wellness_topics
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Testimonies: anyone may submit, but only as unapproved; only approved ones are public.
DROP POLICY IF EXISTS "Public reads approved testimonies" ON public.testimonies;
CREATE POLICY "Public reads approved testimonies" ON public.testimonies
  FOR SELECT USING (is_approved);
DROP POLICY IF EXISTS "Admins read all testimonies" ON public.testimonies;
CREATE POLICY "Admins read all testimonies" ON public.testimonies
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Public submits testimonies for review" ON public.testimonies;
CREATE POLICY "Public submits testimonies for review" ON public.testimonies
  FOR INSERT WITH CHECK (is_approved = FALSE);
DROP POLICY IF EXISTS "Admins update testimonies" ON public.testimonies;
CREATE POLICY "Admins update testimonies" ON public.testimonies
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins delete testimonies" ON public.testimonies;
CREATE POLICY "Admins delete testimonies" ON public.testimonies
  FOR DELETE TO authenticated USING (public.is_admin());

-- FAQs
DROP POLICY IF EXISTS "Public reads published faqs" ON public.faqs;
CREATE POLICY "Public reads published faqs" ON public.faqs
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage faqs" ON public.faqs;
CREATE POLICY "Admins manage faqs" ON public.faqs
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.success_stories, public.wellness_topics, public.testimonies, public.faqs TO anon, authenticated;
GRANT INSERT ON public.testimonies TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.success_stories, public.wellness_topics, public.testimonies, public.faqs TO authenticated;

-- ============================================================
-- 6. Storage hardening
--    Product images: anyone can view, only admins can add/change/remove.
--    Payment proofs: customers can upload, nobody but admins can change/remove.
-- ============================================================
DROP POLICY IF EXISTS "Product images anon insert" ON storage.objects;
DROP POLICY IF EXISTS "Product images anon update" ON storage.objects;
DROP POLICY IF EXISTS "Product images anon delete" ON storage.objects;
DROP POLICY IF EXISTS "Admins insert product images" ON storage.objects;
CREATE POLICY "Admins insert product images" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
DROP POLICY IF EXISTS "Admins update product images" ON storage.objects;
CREATE POLICY "Admins update product images" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
DROP POLICY IF EXISTS "Admins delete product images" ON storage.objects;
CREATE POLICY "Admins delete product images" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "Payment proofs anon update" ON storage.objects;
DROP POLICY IF EXISTS "Payment proofs anon delete" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete payment proofs" ON storage.objects;
CREATE POLICY "Admins delete payment proofs" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'payment-proofs' AND public.is_admin());

-- ============================================================
-- 7. Rebrand store settings (only replaces the old MDzo defaults,
--    never settings the owner has already edited).
-- ============================================================
INSERT INTO public.store_settings (id, settings)
VALUES ('default', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

UPDATE public.store_settings
SET settings = '{
  "businessName": "Patel Online Store",
  "heroBadge": "Natural wellness, delivered",
  "heroTitle": "Natural health products you can trust",
  "heroDescription": "Herbal and natural wellness products, sold with honest information and delivered across Malawi.",
  "aboutText": "Patel Online Store is a Malawian business that sells herbal and natural wellness products. We stock genuine products from known suppliers, explain clearly what is in them and how to use them, and deliver across the country.",
  "addressLines": ["Blantyre, Malawi"],
  "phone": "",
  "whatsapp": "",
  "email": "",
  "logoUrl": "/patel-logo.svg",
  "currencyCode": "MWK",
  "currencyName": "Malawian Kwacha",
  "deliveryZones": ["Lilongwe", "Blantyre", "Zomba", "Mzuzu", "Mangochi", "Dedza", "Salima"],
  "deliveryPromise": "Delivery across Malawi",
  "warrantyText": "Genuine, sealed products",
  "mapsUrl": "",
  "paymentMethods": [
    {"id": "airtel", "label": "Airtel Money", "logoUrl": "/airtel.jpg", "accountLabel": "Code", "accountNumber": "", "accountName": "", "enabled": true},
    {"id": "mpamba", "label": "TNM Mpamba", "logoUrl": "/tnm.jpg", "accountLabel": "Code", "accountNumber": "", "accountName": "", "enabled": true},
    {"id": "bank", "label": "Bank Transfer", "accountLabel": "Account Number", "accountNumber": "", "accountName": "", "instructions": "", "enabled": true}
  ]
}'::jsonb,
    updated_at = now()
WHERE id = 'default'
  AND (settings = '{}'::jsonb OR settings->>'businessName' ILIKE 'MDzo%');

-- ============================================================
-- 8. Starter content (owner can edit or remove all of it in admin)
-- ============================================================
INSERT INTO public.faqs (question, answer, sort_order)
SELECT q, a, o FROM (VALUES
  ('How do I place an order?', 'Add the products you want to your cart, tap Checkout, and choose Airtel Money, TNM Mpamba or bank transfer. Send the payment, upload a screenshot or photo of the confirmation, and we will confirm your order.', 1),
  ('Which payment methods do you accept?', 'Airtel Money, TNM Mpamba and bank transfer. The account details are shown at checkout.', 2),
  ('Where do you deliver?', 'We deliver across Malawi. Delivery times and costs depend on your district; we confirm them with you after you order.', 3),
  ('How long does delivery take?', 'Most orders are dispatched within one to two working days after payment is confirmed. We will tell you the expected delivery date for your district.', 4),
  ('Are your products genuine?', 'Yes. We buy from known suppliers and sell products in their original sealed packaging.', 5),
  ('Are these products medicines?', 'No. Our products are natural and herbal wellness products and food supplements. They are not medicines and are not meant to diagnose, treat, cure or prevent any disease.', 6),
  ('Can I take these products with my medicine?', 'Some natural products can interact with medicines. If you take any medicine, have a long-term illness, or are pregnant or breastfeeding, talk to your doctor or pharmacist before you start. Never stop prescribed treatment, such as ARVs, diabetes or blood pressure medicine, without your doctor''s advice.', 7),
  ('Can I return a product?', 'Unopened products in their original packaging can be returned within 7 days of delivery. Contact us on WhatsApp to arrange a return.', 8),
  ('How do I track my order?', 'After you order, we contact you on the phone number you gave. You can also message us on WhatsApp with your order number at any time.', 9)
) AS seed(q, a, o)
WHERE NOT EXISTS (SELECT 1 FROM public.faqs);

INSERT INTO public.wellness_topics (slug, title, summary, body, icon, sort_order)
SELECT s, t, su, b, i, o FROM (VALUES
  ('healthy-eating', 'Healthy eating', 'Why a varied diet with plenty of fruit and vegetables matters.',
   'A varied diet is the foundation of good health. Try to eat fruit and vegetables of different colours every day, choose whole grains such as nsima made from whole maize flour, and include beans, groundnuts, fish or eggs for protein.

Limit sugary drinks, very salty food and deep-fried snacks. Supplements can add to a good diet, but they cannot replace one.', 'nutrition', 1),
  ('antioxidants', 'Antioxidants and fruit extracts', 'What antioxidants are and where you find them.',
   'Antioxidants are natural substances found in many fruits, vegetables, nuts and seeds, for example pomegranate, berries, grapes and green leafy vegetables. They help protect the body''s cells from everyday damage.

Fruit-extract supplements are a convenient way to add some of these compounds to your diet. They work best alongside healthy eating, exercise and good sleep, not instead of them.', 'eco', 2),
  ('energy-and-rest', 'Energy and rest', 'Simple habits that help you feel less tired.',
   'Feeling tired all the time is common, and the causes are usually everyday ones: too little sleep, not drinking enough water, skipping meals or stress.

Aim for 7 to 9 hours of sleep, drink clean water through the day, eat regular meals and move your body. If tiredness goes on for weeks, or you also lose weight, have a fever or feel short of breath, see a health worker, because it can be a sign of an illness such as anaemia, malaria, diabetes or HIV that needs proper testing and treatment.', 'bolt', 3),
  ('immune-support', 'Supporting your immune system', 'Everyday ways to help your body''s natural defences.',
   'Your immune system works best when the basics are in place: a balanced diet with enough protein, fruit and vegetables, regular sleep, physical activity, and not smoking.

Wash your hands, keep your vaccinations up to date and sleep under a treated mosquito net. No product can replace these steps or protect you completely from infection.', 'shield', 4),
  ('healthy-ageing', 'Healthy ageing and skin', 'Looking after your body and skin as you get older.',
   'Staying active, eating well, protecting your skin from strong sun, drinking enough water and not smoking all help you age well.

Regular check-ups become more important as you get older. Blood pressure and blood sugar problems often have no symptoms at first, so have them checked at a clinic or pharmacy.', 'self_improvement', 5),
  ('when-to-see-a-doctor', 'When to see a doctor', 'Signs that need a health worker, not a supplement.',
   'Natural products can support general wellbeing, but they are not a treatment for illness. See a doctor or go to the nearest health facility if you have:

- Chest pain, difficulty breathing, or sudden weakness on one side of the body
- A fever, especially in a child, or signs of malaria
- Unexplained weight loss, a lump, or bleeding that is not normal for you
- A wound that will not heal, very high thirst, or passing urine very often

If you are on treatment for HIV, diabetes, high blood pressure, TB, cancer or any other condition, keep taking it as prescribed. Tell your doctor about any supplement you take.', 'medical_services', 6)
) AS seed(s, t, su, b, i, o)
WHERE NOT EXISTS (SELECT 1 FROM public.wellness_topics);

-- ============================================================
-- 9. Orders hold customers' names, phone numbers and payment proofs:
--    only admins may read them. Customers can still place orders.
-- ============================================================
DROP POLICY IF EXISTS "Allow public read access on orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can read orders" ON public.orders;
CREATE POLICY "Admins can read orders" ON public.orders
  FOR SELECT TO authenticated USING (public.is_admin());

-- ============================================================
-- 10. Remove the sample laptops seeded by the original MDzo migration
--     (only if no order refers to them).
-- ============================================================
DELETE FROM public.products p
WHERE p.id IN ('lenovo-x1-gen11', 'dell-xps-15')
  AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o."productId" = p.id);

ALTER TABLE public.products ALTER COLUMN category SET DEFAULT 'Uncategorized';

-- ============================================================
-- 11. Realtime: the storefront and admin listen for live changes.
-- ============================================================
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.products; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.orders; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.testimonies; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;


-- ============================================================
-- 20260802000000_members_referrals_videos.sql
-- ============================================================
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

