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


-- ============================================================
-- 20260803000000_security_hardening.sql
-- ============================================================
-- Patel Online Store: security hardening.
--
-- * Orders are created, approved, cancelled and deleted only through server
--   functions. The browser can no longer choose prices, totals or statuses.
-- * Stock changes only through server functions, atomically, never below zero.
-- * Payment proofs are private; only admins can read them (via signed URLs).
-- * Administrator access requires MFA (aal2); sensitive changes require a
--   recent MFA check. Break-glass: UPDATE private.security_config SET require_admin_mfa = false;
-- * Append-only audit log for sensitive actions.
-- * Rate limits for order placement, testimony submission, proof uploads and
--   referral-code lookups.
--
-- Safe to run more than once.

-- ============================================================
-- 0. Private schema (not exposed through the Data API)
-- ============================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
DO $$ BEGIN
  REVOKE ALL ON SCHEMA private FROM anon, authenticated;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS private.security_config (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  require_admin_mfa BOOLEAN NOT NULL DEFAULT TRUE,
  -- How recently an admin must have entered an MFA code before changing
  -- payment accounts, staff accounts or deleting orders.
  sensitive_reauth_minutes INTEGER NOT NULL DEFAULT 15 CHECK (sensitive_reauth_minutes BETWEEN 1 AND 720)
);
INSERT INTO private.security_config (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

-- Current request's JWT claims (works with or without Supabase's auth.jwt()).
CREATE OR REPLACE FUNCTION private.jwt_claims()
RETURNS JSONB LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

CREATE OR REPLACE FUNCTION private.mfa_ok()
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT NOT (SELECT c.require_admin_mfa FROM private.security_config c)
      OR COALESCE(private.jwt_claims()->>'aal', 'aal1') = 'aal2';
$$;

-- TRUE when the session completed an MFA (TOTP) check within the configured window.
CREATE OR REPLACE FUNCTION private.recent_mfa()
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT NOT (SELECT c.require_admin_mfa FROM private.security_config c)
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(private.jwt_claims()->'amr') = 'array'
                    THEN private.jwt_claims()->'amr' ELSE '[]'::jsonb END) AS e
        WHERE e->>'method' IN ('totp', 'mfa/totp', 'phone', 'mfa/phone', 'webauthn', 'mfa/webauthn')
          AND (e->>'timestamp') ~ '^[0-9]+$'
          AND (e->>'timestamp')::bigint >= extract(epoch FROM now())::bigint
                - 60 * (SELECT c.sensitive_reauth_minutes FROM private.security_config c)
      );
$$;

-- Best-effort client IP for rate limiting (Supabase sits behind Cloudflare).
CREATE OR REPLACE FUNCTION private.client_ip()
RETURNS TEXT LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  h JSONB := COALESCE(NULLIF(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  xff TEXT[];
BEGIN
  IF COALESCE(h->>'cf-connecting-ip', '') <> '' THEN RETURN h->>'cf-connecting-ip'; END IF;
  IF COALESCE(h->>'x-real-ip', '') <> '' THEN RETURN h->>'x-real-ip'; END IF;
  IF COALESCE(h->>'x-forwarded-for', '') <> '' THEN
    -- The last hop was added by the trusted proxy; earlier entries can be forged.
    xff := string_to_array(h->>'x-forwarded-for', ',');
    RETURN btrim(xff[array_length(xff, 1)]);
  END IF;
  RETURN 'unknown';
END; $$;

-- ============================================================
-- 1. Rate limiting
-- ============================================================
CREATE TABLE IF NOT EXISTS private.rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key, window_start)
);

CREATE OR REPLACE FUNCTION private.hit_rate_limit(p_bucket TEXT, p_key TEXT, p_max INTEGER, p_window_seconds INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_start TIMESTAMPTZ := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);
  v_hits INTEGER;
BEGIN
  -- Without a client IP all visitors would share one counter; be generous
  -- rather than block the whole store.
  IF COALESCE(p_key, 'unknown') = 'unknown' THEN
    p_max := p_max * 25;
  END IF;
  INSERT INTO private.rate_limits AS r (bucket, key, window_start, hits)
  VALUES (p_bucket, left(COALESCE(p_key, 'unknown'), 200), v_start, 1)
  ON CONFLICT (bucket, key, window_start) DO UPDATE SET hits = r.hits + 1
  RETURNING hits INTO v_hits;

  IF random() < 0.02 THEN
    DELETE FROM private.rate_limits WHERE window_start < now() - interval '2 days';
  END IF;

  IF v_hits > p_max THEN
    RAISE EXCEPTION 'Too many attempts. Please wait a while and try again.' USING ERRCODE = 'P0429';
  END IF;
END; $$;

-- ============================================================
-- 2. Administrator checks (MFA-aware)
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid())
     AND private.mfa_ok();
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid() AND a.role = 'owner')
     AND private.mfa_ok();
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner() TO anon, authenticated;

-- What the admin login screen needs to know before MFA is complete.
CREATE OR REPLACE FUNCTION public.admin_status()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN a.user_id IS NULL THEN jsonb_build_object('is_admin_account', false)
  ELSE jsonb_build_object(
    'is_admin_account', true,
    'role', a.role,
    'name', a.name,
    'mfa_required', (SELECT c.require_admin_mfa FROM private.security_config c),
    'aal', COALESCE(private.jwt_claims()->>'aal', 'aal1'),
    'has_access', private.mfa_ok(),
    'recent_mfa', private.recent_mfa()
  ) END
  FROM (SELECT 1) AS one
  LEFT JOIN public.admin_users a ON a.user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.admin_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_status() TO authenticated;

-- Used by the admin-users Edge Function (service role).
CREATE OR REPLACE FUNCTION public.security_settings()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('require_admin_mfa', c.require_admin_mfa,
                            'sensitive_reauth_minutes', c.sensitive_reauth_minutes)
  FROM private.security_config c;
$$;
REVOKE EXECUTE ON FUNCTION public.security_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.security_settings() TO authenticated;
DO $$ BEGIN
  GRANT EXECUTE ON FUNCTION public.security_settings() TO service_role;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- Ends every session of a user (used after an owner resets a staff password).
-- Only the service role (admin-users Edge Function) may call it.
CREATE OR REPLACE FUNCTION public.revoke_user_sessions(p_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM auth.sessions WHERE user_id = p_user_id;
END; $$;
REVOKE EXECUTE ON FUNCTION public.revoke_user_sessions(UUID) FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  GRANT EXECUTE ON FUNCTION public.revoke_user_sessions(UUID) TO service_role;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- ============================================================
-- 3. Audit log (append-only)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.audit_log (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id UUID,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  result TEXT NOT NULL DEFAULT 'success' CHECK (result IN ('success', 'denied', 'failed')),
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON public.audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_severity_idx ON public.audit_log (severity, created_at DESC);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_log FROM anon, authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
DROP POLICY IF EXISTS "Owners read the audit log" ON public.audit_log;
CREATE POLICY "Owners read the audit log" ON public.audit_log
  FOR SELECT TO authenticated USING (public.is_owner());

CREATE OR REPLACE FUNCTION private.block_audit_changes()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'The audit log cannot be changed or deleted.';
END; $$;
DROP TRIGGER IF EXISTS audit_log_append_only ON public.audit_log;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION private.block_audit_changes();

CREATE OR REPLACE FUNCTION private.write_audit(
  p_action TEXT, p_resource_type TEXT, p_resource_id TEXT,
  p_details JSONB DEFAULT '{}'::jsonb, p_severity TEXT DEFAULT 'info', p_result TEXT DEFAULT 'success')
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_role TEXT;
BEGIN
  SELECT a.email, a.role INTO v_email, v_role FROM public.admin_users a WHERE a.user_id = v_uid;
  IF v_role IS NULL THEN
    v_role := CASE WHEN v_uid IS NULL THEN COALESCE(NULLIF(current_user, 'postgres'), 'system')
                   ELSE 'member' END;
    -- Avoid recording customer emails; the user id is enough to trace.
  END IF;
  INSERT INTO public.audit_log (actor_id, actor_email, actor_role, action, resource_type, resource_id, details, severity, result)
  VALUES (v_uid, v_email, v_role, p_action, p_resource_type, p_resource_id, COALESCE(p_details, '{}'::jsonb), p_severity, p_result);
END; $$;

-- Events the admin app reports itself (exports, receipts, proof views, sign-ins).
CREATE OR REPLACE FUNCTION public.log_admin_event(p_action TEXT, p_resource_type TEXT DEFAULT 'admin', p_resource_id TEXT DEFAULT NULL, p_details JSONB DEFAULT '{}'::jsonb)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('admin_sign_in', 'admin_sign_in_mfa_failed', 'admin_sign_out', 'mfa_enrolled',
                      'export_csv', 'generate_receipt', 'view_payment_proof') THEN
    RAISE EXCEPTION 'Unknown audit action.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.hit_rate_limit('audit_event', auth.uid()::text, 300, 3600);
  PERFORM private.write_audit(p_action, left(COALESCE(p_resource_type, 'admin'), 40), left(p_resource_id, 120),
    CASE WHEN jsonb_typeof(p_details) = 'object' AND length(p_details::text) <= 2000 THEN p_details ELSE '{}'::jsonb END,
    CASE WHEN p_action IN ('export_csv', 'admin_sign_in_mfa_failed') THEN 'warning' ELSE 'info' END);
END; $$;
REVOKE EXECUTE ON FUNCTION public.log_admin_event(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_admin_event(TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- ============================================================
-- 4. Admin accounts: no privilege escalation, never lose the last owner
-- ============================================================
REVOKE INSERT, UPDATE, DELETE ON public.admin_users FROM anon, authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT UPDATE (name, role) ON public.admin_users TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_admin_users()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_remaining_owners INTEGER;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.role = 'owner'
     AND (TG_OP = 'DELETE' OR NEW.role IS DISTINCT FROM 'owner') THEN
    SELECT count(*) INTO v_remaining_owners FROM public.admin_users a
    WHERE a.role = 'owner' AND a.user_id <> OLD.user_id;
    IF v_remaining_owners = 0 THEN
      RAISE EXCEPTION 'The store must keep at least one owner account.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Administrator identity cannot be changed.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL THEN
      IF NEW.user_id = auth.uid() THEN
        RAISE EXCEPTION 'You cannot change your own role.';
      END IF;
      IF NOT private.recent_mfa() THEN
        RAISE EXCEPTION 'REAUTH_REQUIRED: Confirm with your authenticator code before changing roles.' USING ERRCODE = 'P0401';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS admin_users_guard ON public.admin_users;
CREATE TRIGGER admin_users_guard BEFORE INSERT OR UPDATE OR DELETE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION private.guard_admin_users();

CREATE OR REPLACE FUNCTION private.audit_admin_users()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_audit('staff_account_created', 'admin_user', NEW.user_id::text,
      jsonb_build_object('email', NEW.email, 'role', NEW.role), 'critical');
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      PERFORM private.write_audit('staff_role_changed', 'admin_user', NEW.user_id::text,
        jsonb_build_object('email', NEW.email, 'before', OLD.role, 'after', NEW.role), 'critical');
    ELSIF NEW.name IS DISTINCT FROM OLD.name THEN
      PERFORM private.write_audit('staff_profile_updated', 'admin_user', NEW.user_id::text,
        jsonb_build_object('email', NEW.email), 'info');
    END IF;
  ELSE
    PERFORM private.write_audit('staff_account_removed', 'admin_user', OLD.user_id::text,
      jsonb_build_object('email', OLD.email, 'role', OLD.role), 'critical');
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS admin_users_audit ON public.admin_users;
CREATE TRIGGER admin_users_audit AFTER INSERT OR UPDATE OR DELETE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION private.audit_admin_users();

-- ============================================================
-- 5. Products and stock
-- ============================================================
UPDATE public.products SET stock_quantity = 0 WHERE stock_quantity < 0;
UPDATE public.products SET "stockQuantity" = 0 WHERE "stockQuantity" < 0;
UPDATE public.products SET price = 0 WHERE price < 0;
DO $$ BEGIN
  ALTER TABLE public.products ADD CONSTRAINT products_stock_not_negative CHECK (stock_quantity >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.products ADD CONSTRAINT products_price_valid CHECK (price >= 0 AND price < 1000000000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.stock_history ADD COLUMN IF NOT EXISTS actor_id UUID;
ALTER TABLE public.stock_history ADD COLUMN IF NOT EXISTS order_id TEXT;
ALTER TABLE public.stock_history ADD COLUMN IF NOT EXISTS stock_after INTEGER;
ALTER TABLE public.stock_history DROP CONSTRAINT IF EXISTS stock_history_reason_check;
ALTER TABLE public.stock_history ADD CONSTRAINT stock_history_reason_check CHECK (reason IN (
  'order_placed', 'order_approved', 'order_cancelled', 'in_store_sale',
  'manual_admin_adjustment', 'product_created'));

-- Sales volumes are business-sensitive: admins only.
DROP POLICY IF EXISTS "Allow public read access on stock_history" ON public.stock_history;
DROP POLICY IF EXISTS "Admins can insert stock history" ON public.stock_history;
DROP POLICY IF EXISTS "Admins read stock history" ON public.stock_history;
CREATE POLICY "Admins read stock history" ON public.stock_history
  FOR SELECT TO authenticated USING (public.is_admin());
REVOKE ALL ON public.stock_history FROM anon, authenticated;
GRANT SELECT ON public.stock_history TO authenticated;

-- Stock may only change inside the server functions below (which run as the
-- function owner), never through a direct table update from the browser.
CREATE OR REPLACE FUNCTION private.guard_product_stock()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND (NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
          OR NEW."stockQuantity" IS DISTINCT FROM OLD."stockQuantity") THEN
    RAISE EXCEPTION 'Stock can only be changed with the stock tools in the admin dashboard.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
-- Name sorts before products_hide_zero_stock so it runs first.
DROP TRIGGER IF EXISTS products_a_guard_stock ON public.products;
CREATE TRIGGER products_a_guard_stock BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION private.guard_product_stock();

CREATE OR REPLACE FUNCTION private.apply_stock_change(p_product_id TEXT, p_delta INTEGER, p_reason TEXT, p_order_id TEXT DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_current INTEGER;
  v_name TEXT;
  v_new INTEGER;
BEGIN
  SELECT COALESCE(p.stock_quantity, 0), p.name INTO v_current, v_name
  FROM public.products p WHERE p.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product % no longer exists.', p_product_id;
  END IF;
  v_new := v_current + p_delta;
  IF v_new < 0 THEN
    RAISE EXCEPTION 'Not enough stock for "%": % left, % needed.', v_name, v_current, -p_delta USING ERRCODE = 'P0409';
  END IF;
  UPDATE public.products
  SET stock_quantity = v_new, "stockQuantity" = v_new,
      "stockStatus" = CASE WHEN v_new <= 0 THEN 'Out of Stock' ELSE 'In Stock' END
  WHERE id = p_product_id;
  INSERT INTO public.stock_history (product_id, change_amount, reason, actor_id, order_id, stock_after)
  VALUES (p_product_id, p_delta, p_reason, auth.uid(), p_order_id, v_new);
  RETURN v_new;
END; $$;

-- Old stock RPCs could be called from the browser (decrement_stock even without
-- logging in). Stock now changes only through the order and stock functions.
DROP FUNCTION IF EXISTS public.decrement_stock(TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.restore_stock(TEXT, INTEGER);

-- Admin stock adjustment with optimistic locking (p_expected = what the admin saw).
CREATE OR REPLACE FUNCTION public.set_stock_level(p_product_id TEXT, p_quantity INTEGER, p_expected INTEGER DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_current INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 1000000 THEN
    RAISE EXCEPTION 'Stock must be a whole number from 0 to 1,000,000.' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(p.stock_quantity, 0) INTO v_current FROM public.products p WHERE p.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found.'; END IF;
  IF p_expected IS NOT NULL AND p_expected <> v_current THEN
    RAISE EXCEPTION 'Stock changed to % while you were editing. Refresh and try again.', v_current USING ERRCODE = 'P0409';
  END IF;
  IF p_quantity = v_current THEN RETURN v_current; END IF;
  RETURN private.apply_stock_change(p_product_id, p_quantity - v_current, 'manual_admin_adjustment');
END; $$;
REVOKE EXECUTE ON FUNCTION public.set_stock_level(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_stock_level(TEXT, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION private.audit_products()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_changes JSONB := '{}'::jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_audit('product_created', 'product', NEW.id,
      jsonb_build_object('name', NEW.name, 'price', NEW.price, 'stock', NEW.stock_quantity), 'info');
    RETURN NULL;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM private.write_audit('product_deleted', 'product', OLD.id,
      jsonb_build_object('name', OLD.name, 'price', OLD.price, 'stock', OLD.stock_quantity), 'warning');
    RETURN NULL;
  END IF;

  IF NEW.price IS DISTINCT FROM OLD.price THEN
    PERFORM private.write_audit('price_changed', 'product', NEW.id,
      jsonb_build_object('name', NEW.name, 'before', OLD.price, 'after', NEW.price), 'warning');
  END IF;
  IF NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity THEN
    PERFORM private.write_audit('stock_changed', 'product', NEW.id,
      jsonb_build_object('name', NEW.name, 'before', OLD.stock_quantity, 'after', NEW.stock_quantity), 'info');
  END IF;
  IF NEW.name IS DISTINCT FROM OLD.name THEN v_changes := v_changes || jsonb_build_object('name', jsonb_build_array(OLD.name, NEW.name)); END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN v_changes := v_changes || jsonb_build_object('is_active', jsonb_build_array(OLD.is_active, NEW.is_active)); END IF;
  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured THEN v_changes := v_changes || jsonb_build_object('is_featured', jsonb_build_array(OLD.is_featured, NEW.is_featured)); END IF;
  IF NEW.description IS DISTINCT FROM OLD.description OR NEW."warrantyText" IS DISTINCT FROM OLD."warrantyText"
     OR NEW.specs IS DISTINCT FROM OLD.specs OR NEW.image IS DISTINCT FROM OLD.image
     OR NEW.category IS DISTINCT FROM OLD.category OR NEW.brand IS DISTINCT FROM OLD.brand THEN
    v_changes := v_changes || jsonb_build_object('content_changed', true);
  END IF;
  IF v_changes <> '{}'::jsonb THEN
    PERFORM private.write_audit('product_updated', 'product', NEW.id, v_changes, 'info');
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS products_audit ON public.products;
CREATE TRIGGER products_audit AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION private.audit_products();

-- ============================================================
-- 6. Orders: server-side creation, verification and cancellation
-- ============================================================
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS items JSONB;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MWK';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_proof_path TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_recipient JSONB;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS verified_by UUID;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ;
ALTER TABLE public.orders ALTER COLUMN status SET DEFAULT 'Pending Verification';

DO $$ BEGIN
  ALTER TABLE public.orders ADD CONSTRAINT orders_status_valid CHECK (status IN
    ('Pending', 'Pending Verification', 'Paid', 'Shipped', 'Rejected', 'Cancelled')) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.orders ADD CONSTRAINT orders_total_valid CHECK (total >= 0 AND total < 1000000000) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The same mobile-money / bank transaction cannot pay for two live orders.
CREATE UNIQUE INDEX IF NOT EXISTS orders_payment_reference_uidx
  ON public.orders ("paymentMethod", upper(payment_reference))
  WHERE payment_reference IS NOT NULL AND status NOT IN ('Rejected', 'Cancelled');
CREATE UNIQUE INDEX IF NOT EXISTS orders_payment_proof_uidx
  ON public.orders (payment_proof_path) WHERE payment_proof_path IS NOT NULL;

-- No direct writes from the browser; everything goes through the functions below.
DROP POLICY IF EXISTS "Public can create online orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public insert access on orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public update access on orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public read access on orders" ON public.orders;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.orders FROM anon, authenticated;
REVOKE SELECT ON public.orders FROM anon;
GRANT SELECT ON public.orders TO authenticated;

CREATE OR REPLACE FUNCTION private.order_items(o public.orders)
RETURNS TABLE (product_id TEXT, quantity INTEGER) LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT i->>'product_id', (i->>'quantity')::integer
  FROM jsonb_array_elements(COALESCE(o.items, '[]'::jsonb)) AS i
  WHERE jsonb_typeof(o.items) = 'array'
  UNION ALL
  -- Orders from before itemised orders: one unit of the recorded product.
  SELECT COALESCE(o."productId", o.product_id), 1
  WHERE (o.items IS NULL OR jsonb_typeof(o.items) <> 'array')
    AND COALESCE(o."productId", o.product_id) IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION private.order_json(o public.orders)
RETURNS JSONB LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT to_jsonb(o); $$;

CREATE OR REPLACE FUNCTION public.place_order(
  p_items JSONB,
  p_customer_name TEXT,
  p_phone TEXT,
  p_district TEXT,
  p_payment_method TEXT,
  p_payment_reference TEXT,
  p_proof_path TEXT,
  p_referral_code TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name TEXT := btrim(COALESCE(p_customer_name, ''));
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  v_district TEXT := btrim(COALESCE(p_district, ''));
  v_reference TEXT := upper(regexp_replace(COALESCE(p_payment_reference, ''), '\s+', '', 'g'));
  v_method JSONB;
  v_settings JSONB;
  v_currency TEXT;
  v_items JSONB := '[]'::jsonb;
  v_total NUMERIC := 0;
  v_summary TEXT[] := '{}';
  v_count INTEGER := 0;
  v_first_product TEXT;
  v_id TEXT;
  r RECORD;
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
BEGIN
  PERFORM private.hit_rate_limit('place_order_ip', private.client_ip(), 15, 3600);

  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Enter your full name (2–80 characters).' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_phone) NOT BETWEEN 7 AND 10 THEN
    RAISE EXCEPTION 'Enter a phone number of 7–10 digits.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_district) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'Choose your district.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.hit_rate_limit('place_order_phone', v_phone, 6, 3600);

  -- Payment method must be enabled and configured by the owner.
  SELECT s.settings INTO v_settings FROM public.store_settings s WHERE s.id = 'default';
  v_currency := COALESCE(NULLIF(v_settings->>'currencyCode', ''), 'MWK');
  SELECT m INTO v_method
  FROM jsonb_array_elements(COALESCE(v_settings->'paymentMethods', '[]'::jsonb)) AS m
  WHERE m->>'id' = p_payment_method AND COALESCE((m->>'enabled')::boolean, true)
  LIMIT 1;
  IF v_method IS NULL OR COALESCE(btrim(v_method->>'accountNumber'), '') = '' THEN
    RAISE EXCEPTION 'That payment method is not available right now.' USING ERRCODE = '22023';
  END IF;

  IF v_reference !~ '^[A-Z0-9][A-Z0-9./_-]{3,39}$' THEN
    RAISE EXCEPTION 'Enter the transaction ID from your payment confirmation message (4–40 letters or numbers).' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders o
             WHERE o."paymentMethod" = p_payment_method AND upper(o.payment_reference) = v_reference
               AND o.status NOT IN ('Rejected', 'Cancelled')) THEN
    RAISE EXCEPTION 'This transaction ID has already been used for another order. Contact us if this is a mistake.' USING ERRCODE = 'P0409';
  END IF;

  -- The proof must be a file this checkout just uploaded, not reused or invented.
  IF COALESCE(p_proof_path, '') !~ '^payments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$' THEN
    RAISE EXCEPTION 'Upload your proof of payment again.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects so WHERE so.bucket_id = 'payment-proofs' AND so.name = p_proof_path) THEN
    RAISE EXCEPTION 'Upload your proof of payment again.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.payment_proof_path = p_proof_path) THEN
    RAISE EXCEPTION 'This proof of payment is already attached to an order.' USING ERRCODE = 'P0409';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Your cart is empty or too large.' USING ERRCODE = '22023';
  END IF;

  -- Prices and availability always come from the database.
  FOR r IN
    SELECT i->>'product_id' AS product_id, sum((i->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS i
    WHERE jsonb_typeof(i) = 'object'
      AND COALESCE(i->>'product_id', '') <> ''
      AND COALESCE(i->>'quantity', '') ~ '^[0-9]{1,3}$'
    GROUP BY i->>'product_id'
    ORDER BY i->>'product_id'
  LOOP
    IF r.quantity < 1 OR r.quantity > 50 THEN
      RAISE EXCEPTION 'Quantities must be between 1 and 50.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_product FROM public.products p WHERE p.id = r.product_id;
    IF NOT FOUND OR v_product.is_active IS FALSE OR COALESCE(v_product.price, 0) <= 0 THEN
      RAISE EXCEPTION 'A product in your cart is no longer available. Refresh the page and try again.' USING ERRCODE = 'P0409';
    END IF;
    IF COALESCE(v_product."stockStatus", '') <> 'Pre-order' AND COALESCE(v_product.stock_quantity, 0) < r.quantity THEN
      RAISE EXCEPTION 'Only % of "%" left in stock.', COALESCE(v_product.stock_quantity, 0), v_product.name USING ERRCODE = 'P0409';
    END IF;
    v_total := v_total + v_product.price * r.quantity;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'name', v_product.name, 'quantity', r.quantity, 'unit_price', v_product.price));
    v_summary := v_summary || CASE WHEN r.quantity > 1 THEN v_product.name || ' × ' || r.quantity ELSE v_product.name END;
    v_first_product := COALESCE(v_first_product, v_product.id);
    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 OR v_count <> (SELECT count(DISTINCT i->>'product_id') FROM jsonb_array_elements(p_items) AS i) THEN
    RAISE EXCEPTION 'Your cart could not be read. Refresh the page and try again.' USING ERRCODE = '22023';
  END IF;

  v_id := 'ORD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders (
    id, "customerName", product, "productId", product_id, total, "formattedTotal", currency, status, date,
    "phoneNumber", district, "paymentMethod", payment_reference, payment_proof_path, payment_recipient,
    source, items, referral_code, status_changed_at)
  VALUES (
    v_id, v_name, left(array_to_string(v_summary, ', '), 500),
    CASE WHEN v_count = 1 THEN v_first_product END, CASE WHEN v_count = 1 THEN v_first_product END,
    v_total, v_currency || ' ' || to_char(v_total, 'FM999,999,999,990'), v_currency, 'Pending Verification',
    to_char(now() AT TIME ZONE 'Africa/Blantyre', 'YYYY-MM-DD'),
    v_phone, v_district, p_payment_method, v_reference, p_proof_path,
    jsonb_build_object('label', v_method->>'label', 'accountNumber', v_method->>'accountNumber', 'accountName', v_method->>'accountName'),
    'online', v_items, NULLIF(btrim(COALESCE(p_referral_code, '')), ''), now())
  RETURNING * INTO v_order;

  PERFORM private.write_audit('order_placed', 'order', v_id,
    jsonb_build_object('total', v_total, 'items', v_count, 'payment_method', p_payment_method), 'info');

  RETURN jsonb_build_object('id', v_order.id, 'total', v_order.total, 'formattedTotal', v_order."formattedTotal",
                            'product', v_order.product, 'status', v_order.status, 'date', v_order.date);
END; $$;
REVOKE EXECUTE ON FUNCTION public.place_order(JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Approve (after checking the money arrived) or reject a pending online order.
CREATE OR REPLACE FUNCTION public.review_order(p_order_id TEXT, p_action TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  r RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Unknown action.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found.'; END IF;
  IF v_order.status NOT IN ('Pending', 'Pending Verification') THEN
    RAISE EXCEPTION 'Order % is already %.', v_order.id, v_order.status USING ERRCODE = 'P0409';
  END IF;

  IF p_action = 'approve' THEN
    FOR r IN SELECT * FROM private.order_items(v_order) ORDER BY 1 LOOP
      PERFORM private.apply_stock_change(r.product_id, -r.quantity, 'order_approved', v_order.id);
    END LOOP;
    UPDATE public.orders SET status = 'Paid', verified_by = auth.uid(), verified_at = now(), status_changed_at = now()
    WHERE id = v_order.id RETURNING * INTO v_order;
    PERFORM private.write_audit('payment_verified', 'order', v_order.id,
      jsonb_build_object('total', v_order.total, 'payment_method', v_order."paymentMethod",
                         'payment_reference', v_order.payment_reference), 'warning');
  ELSE
    UPDATE public.orders SET status = 'Rejected', verified_by = auth.uid(), verified_at = now(), status_changed_at = now()
    WHERE id = v_order.id RETURNING * INTO v_order;
    PERFORM private.write_audit('payment_rejected', 'order', v_order.id,
      jsonb_build_object('total', v_order.total, 'payment_method', v_order."paymentMethod"), 'info');
  END IF;
  RETURN private.order_json(v_order);
END; $$;

CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_previous TEXT;
  r RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found.'; END IF;
  IF v_order.status IN ('Cancelled', 'Rejected') THEN
    RAISE EXCEPTION 'Order % is already %.', v_order.id, v_order.status USING ERRCODE = 'P0409';
  END IF;
  v_previous := v_order.status;
  -- Stock was only taken when the order was paid, so only then is it returned.
  IF v_order.status IN ('Paid', 'Shipped') THEN
    FOR r IN SELECT * FROM private.order_items(v_order) ORDER BY 1 LOOP
      IF EXISTS (SELECT 1 FROM public.products p WHERE p.id = r.product_id) THEN
        PERFORM private.apply_stock_change(r.product_id, r.quantity, 'order_cancelled', v_order.id);
      END IF;
    END LOOP;
  END IF;
  UPDATE public.orders SET status = 'Cancelled', status_changed_at = now()
  WHERE id = v_order.id RETURNING * INTO v_order;
  PERFORM private.write_audit('order_cancelled', 'order', v_order.id,
    jsonb_build_object('previous_status', v_previous, 'total', v_order.total),
    CASE WHEN v_previous IN ('Paid', 'Shipped') THEN 'warning' ELSE 'info' END);
  RETURN private.order_json(v_order);
END; $$;

CREATE OR REPLACE FUNCTION public.delete_order(p_order_id TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only the owner can delete orders.' USING ERRCODE = '42501';
  END IF;
  IF NOT private.recent_mfa() THEN
    RAISE EXCEPTION 'REAUTH_REQUIRED: Confirm with your authenticator code before deleting orders.' USING ERRCODE = 'P0401';
  END IF;
  DELETE FROM public.orders o WHERE o.id = p_order_id RETURNING * INTO v_order;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found.'; END IF;
  PERFORM private.write_audit('order_deleted', 'order', v_order.id,
    jsonb_build_object('status', v_order.status, 'total', v_order.total, 'product', v_order.product,
                       'source', v_order.source, 'date', v_order.date), 'critical');
END; $$;

CREATE OR REPLACE FUNCTION public.record_in_store_sale(
  p_product_id TEXT, p_quantity INTEGER, p_unit_price NUMERIC,
  p_customer_name TEXT DEFAULT NULL, p_referral_code TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_total NUMERIC;
  v_id TEXT;
  v_currency TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 1000 THEN
    RAISE EXCEPTION 'Quantity must be between 1 and 1,000.' USING ERRCODE = '22023';
  END IF;
  IF p_unit_price IS NULL OR p_unit_price <= 0 OR p_unit_price >= 100000000 THEN
    RAISE EXCEPTION 'Enter a valid sale price.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_product FROM public.products p WHERE p.id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found.'; END IF;
  SELECT COALESCE(NULLIF(s.settings->>'currencyCode', ''), 'MWK') INTO v_currency FROM public.store_settings s WHERE s.id = 'default';
  v_currency := COALESCE(v_currency, 'MWK');

  v_total := round(p_unit_price * p_quantity, 2);
  v_id := 'POS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders (
    id, "customerName", product, "productId", product_id, total, "formattedTotal", currency, status, date,
    "paymentMethod", source, original_catalog_price, items, referral_code,
    created_by, verified_by, verified_at, status_changed_at)
  VALUES (
    v_id, COALESCE(NULLIF(left(btrim(COALESCE(p_customer_name, '')), 80), ''), 'Walk-in customer'),
    CASE WHEN p_quantity > 1 THEN v_product.name || ' × ' || p_quantity ELSE v_product.name END,
    v_product.id, v_product.id, v_total, v_currency || ' ' || to_char(v_total, 'FM999,999,999,990'), v_currency,
    'Paid', to_char(now() AT TIME ZONE 'Africa/Blantyre', 'YYYY-MM-DD'),
    'in_store', 'in_store', v_product.price,
    jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'name', v_product.name,
                                         'quantity', p_quantity, 'unit_price', p_unit_price)),
    NULLIF(btrim(COALESCE(p_referral_code, '')), ''),
    auth.uid(), auth.uid(), now(), now())
  RETURNING * INTO v_order;

  PERFORM private.apply_stock_change(v_product.id, -p_quantity, 'in_store_sale', v_id);

  PERFORM private.write_audit('in_store_sale', 'order', v_id,
    jsonb_build_object('product', v_product.id, 'quantity', p_quantity, 'unit_price', p_unit_price,
                       'catalog_price', v_product.price, 'total', v_total),
    CASE WHEN p_unit_price < v_product.price THEN 'warning' ELSE 'info' END);
  RETURN private.order_json(v_order);
END; $$;

REVOKE EXECUTE ON FUNCTION public.review_order(TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_order(TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.delete_order(TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_in_store_sale(TEXT, INTEGER, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_order(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_order(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_in_store_sale(TEXT, INTEGER, NUMERIC, TEXT, TEXT) TO authenticated;

-- ============================================================
-- 7. Store settings: owner only, recent MFA for payment accounts, audited
-- ============================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.store_settings FROM anon;

CREATE OR REPLACE FUNCTION private.guard_store_settings()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_old JSONB := CASE WHEN TG_OP = 'UPDATE' THEN OLD.settings ELSE '{}'::jsonb END;
  v_url TEXT;
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE(NEW.settings->'paymentMethods', 'null'::jsonb) IS DISTINCT FROM COALESCE(v_old->'paymentMethods', 'null'::jsonb)
     AND NOT private.recent_mfa() THEN
    RAISE EXCEPTION 'REAUTH_REQUIRED: Confirm with your authenticator code before changing payment accounts.' USING ERRCODE = 'P0401';
  END IF;
  -- Links shown to every visitor must be plain web links.
  FOREACH v_url IN ARRAY ARRAY[NEW.settings->>'mapsUrl', NEW.settings->>'logoUrl'] LOOP
    IF COALESCE(v_url, '') <> '' AND v_url !~* '^(https://|/[^/])' THEN
      RAISE EXCEPTION 'Links must start with https://' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF length(NEW.settings::text) > 50000 THEN
    RAISE EXCEPTION 'Settings are too large.' USING ERRCODE = '22023';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS store_settings_guard ON public.store_settings;
CREATE TRIGGER store_settings_guard BEFORE INSERT OR UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION private.guard_store_settings();

CREATE OR REPLACE FUNCTION private.audit_store_settings()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_old JSONB := CASE WHEN TG_OP = 'UPDATE' THEN OLD.settings ELSE '{}'::jsonb END;
  v_changed TEXT[];
BEGIN
  SELECT array_agg(k ORDER BY k) INTO v_changed
  FROM (SELECT jsonb_object_keys(NEW.settings) AS k UNION SELECT jsonb_object_keys(v_old)) keys
  WHERE NEW.settings->k IS DISTINCT FROM v_old->k;
  IF v_changed IS NULL THEN RETURN NULL; END IF;

  IF 'paymentMethods' = ANY (v_changed) THEN
    PERFORM private.write_audit('payment_accounts_changed', 'store_settings', NEW.id,
      jsonb_build_object(
        'before', (SELECT jsonb_agg(jsonb_build_object('id', m->>'id', 'accountNumber', m->>'accountNumber', 'accountName', m->>'accountName', 'enabled', m->'enabled'))
                   FROM jsonb_array_elements(COALESCE(v_old->'paymentMethods', '[]'::jsonb)) m),
        'after', (SELECT jsonb_agg(jsonb_build_object('id', m->>'id', 'accountNumber', m->>'accountNumber', 'accountName', m->>'accountName', 'enabled', m->'enabled'))
                  FROM jsonb_array_elements(COALESCE(NEW.settings->'paymentMethods', '[]'::jsonb)) m)),
      'critical');
  END IF;
  IF array_length(array_remove(v_changed, 'paymentMethods'), 1) > 0 THEN
    PERFORM private.write_audit('settings_changed', 'store_settings', NEW.id,
      jsonb_build_object('fields', to_jsonb(array_remove(v_changed, 'paymentMethods'))), 'warning');
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS store_settings_audit ON public.store_settings;
CREATE TRIGGER store_settings_audit AFTER INSERT OR UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION private.audit_store_settings();

-- ============================================================
-- 8. Storage: private payment proofs, typed and size-limited uploads
-- ============================================================
UPDATE storage.buckets SET public = FALSE WHERE id = 'payment-proofs';
DO $$ BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  WHERE id = 'payment-proofs';
  UPDATE storage.buckets
  SET file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  WHERE id = 'product-images';
EXCEPTION WHEN undefined_column THEN NULL; END $$;

DROP POLICY IF EXISTS "Payment proofs public read" ON storage.objects;
DROP POLICY IF EXISTS "Payment proofs anon insert" ON storage.objects;
DROP POLICY IF EXISTS "Payment proofs anon update" ON storage.objects;
DROP POLICY IF EXISTS "Payment proofs anon delete" ON storage.objects;
DROP POLICY IF EXISTS "Admins read payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Customers upload payment proofs" ON storage.objects;

CREATE OR REPLACE FUNCTION public.allow_payment_proof_upload()
RETURNS BOOLEAN LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.hit_rate_limit('proof_upload_ip', private.client_ip(), 20, 3600);
  RETURN TRUE;
END; $$;
REVOKE EXECUTE ON FUNCTION public.allow_payment_proof_upload() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allow_payment_proof_upload() TO anon, authenticated;

CREATE POLICY "Admins read payment proofs" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'payment-proofs' AND public.is_admin());
-- Random names only (payments/<uuid>.<ext>), no folders, no overwrite (no UPDATE policy).
CREATE POLICY "Customers upload payment proofs" ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND name ~ '^payments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
    AND public.allow_payment_proof_upload()
  );

-- ============================================================
-- 9. Testimonies: public submissions only through a rate-limited function
-- ============================================================
DROP POLICY IF EXISTS "Public submits testimonies for review" ON public.testimonies;
REVOKE INSERT ON public.testimonies FROM anon;

CREATE OR REPLACE FUNCTION public.submit_testimony(
  p_name TEXT, p_message TEXT, p_rating INTEGER DEFAULT 5,
  p_location TEXT DEFAULT NULL, p_product_id TEXT DEFAULT NULL, p_video_url TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name TEXT := btrim(COALESCE(p_name, ''));
  v_message TEXT := btrim(COALESCE(p_message, ''));
  v_video TEXT := NULLIF(btrim(COALESCE(p_video_url, '')), '');
BEGIN
  PERFORM private.hit_rate_limit('testimony_ip', private.client_ip(), 5, 3600);
  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Enter your name.' USING ERRCODE = '22023'; END IF;
  IF char_length(v_message) NOT BETWEEN 10 AND 1200 THEN
    RAISE EXCEPTION 'Your testimony should be 10–1,200 characters.' USING ERRCODE = '22023';
  END IF;
  IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Choose a rating from 1 to 5.' USING ERRCODE = '22023'; END IF;
  IF v_video IS NOT NULL AND (v_video !~* '^https://' OR char_length(v_video) > 500) THEN
    RAISE EXCEPTION 'Video links must start with https://' USING ERRCODE = '22023';
  END IF;
  IF p_product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = p_product_id) THEN
    p_product_id := NULL;
  END IF;
  INSERT INTO public.testimonies (name, location, message, rating, product_id, video_url, is_approved, added_by_admin)
  VALUES (v_name, NULLIF(left(btrim(COALESCE(p_location, '')), 80), ''), v_message, p_rating, p_product_id, v_video, FALSE, FALSE);
END; $$;
REVOKE EXECUTE ON FUNCTION public.submit_testimony(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_testimony(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION private.audit_testimonies()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.is_approved IS DISTINCT FROM OLD.is_approved THEN
    PERFORM private.write_audit(CASE WHEN NEW.is_approved THEN 'testimony_approved' ELSE 'testimony_hidden' END,
      'testimony', NEW.id::text, jsonb_build_object('name', NEW.name), 'info');
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM private.write_audit('testimony_deleted', 'testimony', OLD.id::text, jsonb_build_object('name', OLD.name), 'info');
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS testimonies_audit ON public.testimonies;
CREATE TRIGGER testimonies_audit AFTER UPDATE OR DELETE ON public.testimonies
  FOR EACH ROW EXECUTE FUNCTION private.audit_testimonies();

-- ============================================================
-- 10. Referral code lookup: rate-limited to stop name harvesting
-- ============================================================
DROP FUNCTION IF EXISTS public.lookup_referral_code(TEXT);
CREATE FUNCTION public.lookup_referral_code(p_code TEXT)
RETURNS TEXT LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name TEXT;
BEGIN
  IF upper(btrim(COALESCE(p_code, ''))) !~ '^[A-Z0-9]{6,12}$' THEN RETURN NULL; END IF;
  PERFORM private.hit_rate_limit('referral_lookup_ip', private.client_ip(), 40, 600);
  SELECT split_part(m.full_name, ' ', 1) INTO v_name FROM public.members m WHERE m.referral_code = upper(btrim(p_code)) LIMIT 1;
  RETURN v_name;
END; $$;
REVOKE EXECUTE ON FUNCTION public.lookup_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_referral_code(TEXT) TO anon, authenticated;

-- ============================================================
-- 11. Members: audited deletion; dashboard shows no customer phone numbers
-- ============================================================
CREATE OR REPLACE FUNCTION private.audit_members()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.write_audit('member_deleted', 'member', OLD.user_id::text, '{}'::jsonb, 'warning');
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS members_audit ON public.members;
CREATE TRIGGER members_audit AFTER DELETE ON public.members
  FOR EACH ROW EXECUTE FUNCTION private.audit_members();

-- ============================================================
-- 12. Lock down every function in public that should not be callable
--     anonymously (trigger functions are never called directly).
-- ============================================================
REVOKE EXECUTE ON FUNCTION public.set_order_referral() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  REVOKE EXECUTE ON FUNCTION public.handle_new_member() FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN
  REVOKE EXECUTE ON FUNCTION public.hide_zero_stock_product() FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL; END $$;
DO $$ BEGIN
  REVOKE EXECUTE ON FUNCTION public.generate_referral_code() FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL; END $$;

