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
