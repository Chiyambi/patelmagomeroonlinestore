ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS original_catalog_price NUMERIC;
