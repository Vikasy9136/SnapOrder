-- Dynamic KM-wise Delivery Charge Engine + Free Delivery Threshold + Product Variants
-- Safe & idempotent: can be re-run without error in Supabase SQL Editor.

-- 1. Extend public.delivery_settings with dynamic distance pricing columns
ALTER TABLE public.delivery_settings
  ADD COLUMN IF NOT EXISTS pricing_mode text NOT NULL DEFAULT 'flat';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'delivery_settings_pricing_mode_check'
  ) THEN
    ALTER TABLE public.delivery_settings
      ADD CONSTRAINT delivery_settings_pricing_mode_check
      CHECK (pricing_mode IN ('flat', 'slabs', 'per_km'));
  END IF;
END $$;

ALTER TABLE public.delivery_settings
  ADD COLUMN IF NOT EXISTS delivery_slabs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS base_delivery_fee numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_km_charge numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS base_included_km numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_delivery_km numeric;

-- 2. Extend public.products with dynamic variants JSONB (Half/Full Plate, 250g/500g/1kg, ml, pcs)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS variants jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Notify PostgREST schema cache to reload immediately
NOTIFY pgrst, 'reload schema';
