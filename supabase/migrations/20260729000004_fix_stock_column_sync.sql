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
