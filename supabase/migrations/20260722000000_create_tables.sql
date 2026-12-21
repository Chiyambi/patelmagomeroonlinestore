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
