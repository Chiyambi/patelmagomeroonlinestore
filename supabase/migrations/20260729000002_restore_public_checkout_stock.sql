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
