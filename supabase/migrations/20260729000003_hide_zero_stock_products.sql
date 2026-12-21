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
