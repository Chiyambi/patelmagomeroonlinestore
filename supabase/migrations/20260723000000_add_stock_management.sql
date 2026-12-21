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
