-- Update Duklo official platform tagline default and existing row (when still set to legacy default)
ALTER TABLE public.platform_settings
  ALTER COLUMN brand_tagline SET DEFAULT 'Smart QR Ordering for Every Shop & Restaurant';

UPDATE public.platform_settings
SET brand_tagline = 'Smart QR Ordering for Every Shop & Restaurant',
    updated_at = now()
WHERE id = 1
  AND (
    brand_tagline IS NULL
    OR trim(brand_tagline) = ''
    OR lower(trim(brand_tagline)) IN (
      'smart qr menu & local ordering',
      'smart qr menu & ordering'
    )
  );
