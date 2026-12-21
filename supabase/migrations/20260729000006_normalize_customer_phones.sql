UPDATE public.orders
SET "phoneNumber" = LEFT(regexp_replace("phoneNumber", '[^0-9]', '', 'g'), 10)
WHERE "phoneNumber" IS NOT NULL;
