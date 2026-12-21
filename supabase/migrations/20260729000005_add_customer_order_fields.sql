ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "productId" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS district TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS "paymentProofUrl" TEXT;
