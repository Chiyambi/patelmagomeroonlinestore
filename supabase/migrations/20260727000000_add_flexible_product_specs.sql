-- Add the category-independent product specification store.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specs JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specifications JSONB DEFAULT '{}'::jsonb;

-- Preserve every legacy structured value while allowing existing JSON values
-- and any explicitly saved specs to win on key collisions.
UPDATE public.products
SET specs = jsonb_strip_nulls(jsonb_build_object(
  'Processor', NULLIF(cpu, ''),
  'RAM', NULLIF(ram, ''),
  'Storage', NULLIF(ssd, ''),
  'Display', NULLIF(screen, '')
)) || COALESCE(specifications, '{}'::jsonb) || COALESCE(specs, '{}'::jsonb);
