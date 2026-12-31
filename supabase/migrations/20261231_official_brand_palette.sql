-- Align Duklo platform_settings default brand colors with the official logo palette
-- Primary: Green (#0C831F), Secondary: Orange (#FF6B00)
ALTER TABLE public.platform_settings
  ALTER COLUMN primary_color SET DEFAULT '#0C831F',
  ALTER COLUMN secondary_color SET DEFAULT '#FF6B00';

UPDATE public.platform_settings
SET primary_color = '#0C831F',
    secondary_color = '#FF6B00',
    updated_at = now()
WHERE id = 1
  AND upper(coalesce(primary_color, '')) = '#FF6B00'
  AND upper(coalesce(secondary_color, '')) = '#0C831F';
