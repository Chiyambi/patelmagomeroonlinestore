CREATE TABLE IF NOT EXISTS public.store_settings (
  id TEXT PRIMARY KEY,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read store settings" ON public.store_settings;
CREATE POLICY "Public can read store settings"
  ON public.store_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "Administrators can manage store settings" ON public.store_settings;
CREATE POLICY "Administrators can manage store settings"
  ON public.store_settings FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.store_settings (id, settings)
VALUES ('default', '{
  "businessName": "MDzo Computers Malawi",
  "heroBadge": "MDzo Computers",
  "heroTitle": "Power your digital journey",
  "heroDescription": "Browse the products currently available in our catalog.",
  "addressLines": ["Top Floor, Shop No. 6", "Amarsi Odhavji Plaza", "Blantyre, Malawi"],
  "phone": "+265 881 723 030",
  "whatsapp": "265881723030",
  "email": "electronicsmdzo@gmail.com",
  "logoUrl": "/mdzo-logo.jpg",
  "currencyCode": "MWK",
  "currencyName": "Malawian Kwacha",
  "deliveryZones": ["Lilongwe", "Blantyre", "Zomba", "Mzuzu", "Mangochi", "Dedza", "Salima"],
  "deliveryPromise": "Delivery availability is confirmed for the selected destination at checkout.",
  "warrantyText": "Warranty coverage is provided according to the product listing and purchase terms.",
  "mapsUrl": "https://maps.google.com/?q=Amarsi+Odhavji+Plaza+Blantyre",
  "paymentMethods": [
    {"id": "airtel", "label": "Airtel Money", "logoUrl": "/airtel.jpg", "accountLabel": "Merchant Code", "accountNumber": "10097040", "accountName": "Madalitso Mtonyo", "enabled": true},
    {"id": "mpamba", "label": "TNM Mpamba", "logoUrl": "/tnm.jpg", "accountLabel": "Merchant Code", "accountNumber": "4221511", "accountName": "Madalitso Mtonyo", "enabled": true},
    {"id": "bank", "label": "Bank Transfer", "accountLabel": "National Bank", "accountNumber": "1010893883", "accountName": "Madalitso Mtonyo", "enabled": true}
  ]
}'::jsonb)
ON CONFLICT (id) DO NOTHING;

ALTER PUBLICATION supabase_realtime ADD TABLE public.store_settings;
