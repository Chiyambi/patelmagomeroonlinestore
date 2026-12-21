-- Patel Online Store: content tables, storage hardening and store rebrand.
-- Safe to run more than once.

-- ============================================================
-- 1. Success stories (Business > Success Stories)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.success_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  person_name TEXT NOT NULL CHECK (char_length(person_name) BETWEEN 1 AND 120),
  location TEXT,
  story TEXT NOT NULL CHECK (char_length(story) BETWEEN 1 AND 8000),
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. Wellness topics (Health & Wellness)
--    General, educational content only. Not linked to products.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.wellness_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  icon TEXT,
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. Testimonies — customers submit, admins approve before display
-- ============================================================
CREATE TABLE IF NOT EXISTS public.testimonies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  location TEXT CHECK (location IS NULL OR char_length(location) <= 80),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1200),
  rating SMALLINT NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS testimonies_approved_idx ON public.testimonies (is_approved, created_at DESC);

-- ============================================================
-- 4. FAQs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL CHECK (char_length(question) BETWEEN 1 AND 300),
  answer TEXT NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 4000),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 5. Row Level Security
-- ============================================================
ALTER TABLE public.success_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wellness_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;

-- Success stories
DROP POLICY IF EXISTS "Public reads published success stories" ON public.success_stories;
CREATE POLICY "Public reads published success stories" ON public.success_stories
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage success stories" ON public.success_stories;
CREATE POLICY "Admins manage success stories" ON public.success_stories
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Wellness topics
DROP POLICY IF EXISTS "Public reads published wellness topics" ON public.wellness_topics;
CREATE POLICY "Public reads published wellness topics" ON public.wellness_topics
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage wellness topics" ON public.wellness_topics;
CREATE POLICY "Admins manage wellness topics" ON public.wellness_topics
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Testimonies: anyone may submit, but only as unapproved; only approved ones are public.
DROP POLICY IF EXISTS "Public reads approved testimonies" ON public.testimonies;
CREATE POLICY "Public reads approved testimonies" ON public.testimonies
  FOR SELECT USING (is_approved);
DROP POLICY IF EXISTS "Admins read all testimonies" ON public.testimonies;
CREATE POLICY "Admins read all testimonies" ON public.testimonies
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Public submits testimonies for review" ON public.testimonies;
CREATE POLICY "Public submits testimonies for review" ON public.testimonies
  FOR INSERT WITH CHECK (is_approved = FALSE);
DROP POLICY IF EXISTS "Admins update testimonies" ON public.testimonies;
CREATE POLICY "Admins update testimonies" ON public.testimonies
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins delete testimonies" ON public.testimonies;
CREATE POLICY "Admins delete testimonies" ON public.testimonies
  FOR DELETE TO authenticated USING (public.is_admin());

-- FAQs
DROP POLICY IF EXISTS "Public reads published faqs" ON public.faqs;
CREATE POLICY "Public reads published faqs" ON public.faqs
  FOR SELECT USING (is_published);
DROP POLICY IF EXISTS "Admins manage faqs" ON public.faqs;
CREATE POLICY "Admins manage faqs" ON public.faqs
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.success_stories, public.wellness_topics, public.testimonies, public.faqs TO anon, authenticated;
GRANT INSERT ON public.testimonies TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.success_stories, public.wellness_topics, public.testimonies, public.faqs TO authenticated;

-- ============================================================
-- 6. Storage hardening
--    Product images: anyone can view, only admins can add/change/remove.
--    Payment proofs: customers can upload, nobody but admins can change/remove.
-- ============================================================
DROP POLICY IF EXISTS "Product images anon insert" ON storage.objects;
DROP POLICY IF EXISTS "Product images anon update" ON storage.objects;
DROP POLICY IF EXISTS "Product images anon delete" ON storage.objects;
DROP POLICY IF EXISTS "Admins insert product images" ON storage.objects;
CREATE POLICY "Admins insert product images" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
DROP POLICY IF EXISTS "Admins update product images" ON storage.objects;
CREATE POLICY "Admins update product images" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
DROP POLICY IF EXISTS "Admins delete product images" ON storage.objects;
CREATE POLICY "Admins delete product images" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "Payment proofs anon update" ON storage.objects;
DROP POLICY IF EXISTS "Payment proofs anon delete" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete payment proofs" ON storage.objects;
CREATE POLICY "Admins delete payment proofs" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'payment-proofs' AND public.is_admin());

-- ============================================================
-- 7. Rebrand store settings (only replaces the old MDzo defaults,
--    never settings the owner has already edited).
-- ============================================================
INSERT INTO public.store_settings (id, settings)
VALUES ('default', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

UPDATE public.store_settings
SET settings = '{
  "businessName": "Patel Online Store",
  "heroBadge": "Natural wellness, delivered",
  "heroTitle": "Natural health products you can trust",
  "heroDescription": "Herbal and natural wellness products, sold with honest information and delivered across Malawi.",
  "aboutText": "Patel Online Store is a Malawian business that sells herbal and natural wellness products. We stock genuine products from known suppliers, explain clearly what is in them and how to use them, and deliver across the country.",
  "addressLines": ["Blantyre, Malawi"],
  "phone": "",
  "whatsapp": "",
  "email": "",
  "logoUrl": "/patel-logo.svg",
  "currencyCode": "MWK",
  "currencyName": "Malawian Kwacha",
  "deliveryZones": ["Lilongwe", "Blantyre", "Zomba", "Mzuzu", "Mangochi", "Dedza", "Salima"],
  "deliveryPromise": "Delivery across Malawi",
  "warrantyText": "Genuine, sealed products",
  "mapsUrl": "",
  "paymentMethods": [
    {"id": "airtel", "label": "Airtel Money", "logoUrl": "/airtel.jpg", "accountLabel": "Code", "accountNumber": "", "accountName": "", "enabled": true},
    {"id": "mpamba", "label": "TNM Mpamba", "logoUrl": "/tnm.jpg", "accountLabel": "Code", "accountNumber": "", "accountName": "", "enabled": true},
    {"id": "bank", "label": "Bank Transfer", "accountLabel": "Account Number", "accountNumber": "", "accountName": "", "instructions": "", "enabled": true}
  ]
}'::jsonb,
    updated_at = now()
WHERE id = 'default'
  AND (settings = '{}'::jsonb OR settings->>'businessName' ILIKE 'MDzo%');

-- ============================================================
-- 8. Starter content (owner can edit or remove all of it in admin)
-- ============================================================
INSERT INTO public.faqs (question, answer, sort_order)
SELECT q, a, o FROM (VALUES
  ('How do I place an order?', 'Add the products you want to your cart, tap Checkout, and choose Airtel Money, TNM Mpamba or bank transfer. Send the payment, upload a screenshot or photo of the confirmation, and we will confirm your order.', 1),
  ('Which payment methods do you accept?', 'Airtel Money, TNM Mpamba and bank transfer. The account details are shown at checkout.', 2),
  ('Where do you deliver?', 'We deliver across Malawi. Delivery times and costs depend on your district; we confirm them with you after you order.', 3),
  ('How long does delivery take?', 'Most orders are dispatched within one to two working days after payment is confirmed. We will tell you the expected delivery date for your district.', 4),
  ('Are your products genuine?', 'Yes. We buy from known suppliers and sell products in their original sealed packaging.', 5),
  ('Are these products medicines?', 'No. Our products are natural and herbal wellness products and food supplements. They are not medicines and are not meant to diagnose, treat, cure or prevent any disease.', 6),
  ('Can I take these products with my medicine?', 'Some natural products can interact with medicines. If you take any medicine, have a long-term illness, or are pregnant or breastfeeding, talk to your doctor or pharmacist before you start. Never stop prescribed treatment, such as ARVs, diabetes or blood pressure medicine, without your doctor''s advice.', 7),
  ('Can I return a product?', 'Unopened products in their original packaging can be returned within 7 days of delivery. Contact us on WhatsApp to arrange a return.', 8),
  ('How do I track my order?', 'After you order, we contact you on the phone number you gave. You can also message us on WhatsApp with your order number at any time.', 9)
) AS seed(q, a, o)
WHERE NOT EXISTS (SELECT 1 FROM public.faqs);

INSERT INTO public.wellness_topics (slug, title, summary, body, icon, sort_order)
SELECT s, t, su, b, i, o FROM (VALUES
  ('healthy-eating', 'Healthy eating', 'Why a varied diet with plenty of fruit and vegetables matters.',
   'A varied diet is the foundation of good health. Try to eat fruit and vegetables of different colours every day, choose whole grains such as nsima made from whole maize flour, and include beans, groundnuts, fish or eggs for protein.

Limit sugary drinks, very salty food and deep-fried snacks. Supplements can add to a good diet, but they cannot replace one.', 'nutrition', 1),
  ('antioxidants', 'Antioxidants and fruit extracts', 'What antioxidants are and where you find them.',
   'Antioxidants are natural substances found in many fruits, vegetables, nuts and seeds, for example pomegranate, berries, grapes and green leafy vegetables. They help protect the body''s cells from everyday damage.

Fruit-extract supplements are a convenient way to add some of these compounds to your diet. They work best alongside healthy eating, exercise and good sleep, not instead of them.', 'eco', 2),
  ('energy-and-rest', 'Energy and rest', 'Simple habits that help you feel less tired.',
   'Feeling tired all the time is common, and the causes are usually everyday ones: too little sleep, not drinking enough water, skipping meals or stress.

Aim for 7 to 9 hours of sleep, drink clean water through the day, eat regular meals and move your body. If tiredness goes on for weeks, or you also lose weight, have a fever or feel short of breath, see a health worker, because it can be a sign of an illness such as anaemia, malaria, diabetes or HIV that needs proper testing and treatment.', 'bolt', 3),
  ('immune-support', 'Supporting your immune system', 'Everyday ways to help your body''s natural defences.',
   'Your immune system works best when the basics are in place: a balanced diet with enough protein, fruit and vegetables, regular sleep, physical activity, and not smoking.

Wash your hands, keep your vaccinations up to date and sleep under a treated mosquito net. No product can replace these steps or protect you completely from infection.', 'shield', 4),
  ('healthy-ageing', 'Healthy ageing and skin', 'Looking after your body and skin as you get older.',
   'Staying active, eating well, protecting your skin from strong sun, drinking enough water and not smoking all help you age well.

Regular check-ups become more important as you get older. Blood pressure and blood sugar problems often have no symptoms at first, so have them checked at a clinic or pharmacy.', 'self_improvement', 5),
  ('when-to-see-a-doctor', 'When to see a doctor', 'Signs that need a health worker, not a supplement.',
   'Natural products can support general wellbeing, but they are not a treatment for illness. See a doctor or go to the nearest health facility if you have:

- Chest pain, difficulty breathing, or sudden weakness on one side of the body
- A fever, especially in a child, or signs of malaria
- Unexplained weight loss, a lump, or bleeding that is not normal for you
- A wound that will not heal, very high thirst, or passing urine very often

If you are on treatment for HIV, diabetes, high blood pressure, TB, cancer or any other condition, keep taking it as prescribed. Tell your doctor about any supplement you take.', 'medical_services', 6)
) AS seed(s, t, su, b, i, o)
WHERE NOT EXISTS (SELECT 1 FROM public.wellness_topics);

-- ============================================================
-- 9. Orders hold customers' names, phone numbers and payment proofs:
--    only admins may read them. Customers can still place orders.
-- ============================================================
DROP POLICY IF EXISTS "Allow public read access on orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can read orders" ON public.orders;
CREATE POLICY "Admins can read orders" ON public.orders
  FOR SELECT TO authenticated USING (public.is_admin());

-- ============================================================
-- 10. Remove the sample laptops seeded by the original MDzo migration
--     (only if no order refers to them).
-- ============================================================
DELETE FROM public.products p
WHERE p.id IN ('lenovo-x1-gen11', 'dell-xps-15')
  AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o."productId" = p.id);

ALTER TABLE public.products ALTER COLUMN category SET DEFAULT 'Uncategorized';

-- ============================================================
-- 11. Realtime: the storefront and admin listen for live changes.
-- ============================================================
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.products; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.orders; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.testimonies; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
