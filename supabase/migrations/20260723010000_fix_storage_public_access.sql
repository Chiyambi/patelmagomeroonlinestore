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
