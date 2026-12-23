export type ThemeCategory = 'retail' | 'restaurant' | 'bakery' | 'medical' | 'lifestyle';
export type ThemeCardStyle = 'grid' | 'list';
export type ThemeHeroStyle = 'gradient' | 'full-bleed' | 'split' | 'minimal';

export interface StoreThemeTemplate {
  id: string;
  name: string;
  category: ThemeCategory;
  description: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  cardStyle: ThemeCardStyle;
  heroStyle: ThemeHeroStyle;
  borderRadius: 'sharp' | 'rounded' | 'soft';
}

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  retail: 'Retail & Kirana',
  restaurant: 'Restaurant & Cafe',
  bakery: 'Bakery & Sweets',
  medical: 'Medical & Pharmacy',
  lifestyle: 'Lifestyle & Boutique',
};

export const THEME_TEMPLATES: StoreThemeTemplate[] = [
  // Retail (3)
  {
    id: 'retail-fresh-market',
    name: 'Fresh Market',
    category: 'retail',
    description: 'Crisp emerald grocery grid with high-contrast pricing and fast add controls.',
    primaryColor: '#0C831F',
    accentColor: '#16A34A',
    backgroundColor: '#F5F8F6',
    surfaceColor: '#FFFFFF',
    textColor: '#111827',
    cardStyle: 'grid',
    heroStyle: 'full-bleed',
    borderRadius: 'rounded',
  },
  {
    id: 'retail-daily-bazaar',
    name: 'Daily Bazaar',
    category: 'retail',
    description: 'Warm saffron and slate catalog built for neighborhood provision stores.',
    primaryColor: '#D97706',
    accentColor: '#0F172A',
    backgroundColor: '#FAF8F5',
    surfaceColor: '#FFFFFF',
    textColor: '#1C1917',
    cardStyle: 'grid',
    heroStyle: 'gradient',
    borderRadius: 'rounded',
  },
  {
    id: 'retail-express-list',
    name: 'Express Pantry List',
    category: 'retail',
    description: 'Compact single-column list for quick bulk reorders and staples.',
    primaryColor: '#0B6E4F',
    accentColor: '#0284C7',
    backgroundColor: '#F7F8FA',
    surfaceColor: '#FFFFFF',
    textColor: '#0F172A',
    cardStyle: 'list',
    heroStyle: 'minimal',
    borderRadius: 'sharp',
  },

  // Restaurant (3)
  {
    id: 'restaurant-tandoor-craft',
    name: 'Tandoor Craft',
    category: 'restaurant',
    description: 'Rich chili crimson banner designed for dining menus and table QR ordering.',
    primaryColor: '#C83E2B',
    accentColor: '#F59E0B',
    backgroundColor: '#FBF7F5',
    surfaceColor: '#FFFFFF',
    textColor: '#1C1917',
    cardStyle: 'grid',
    heroStyle: 'full-bleed',
    borderRadius: 'rounded',
  },
  {
    id: 'restaurant-kulhad-cafe',
    name: 'Kulhad Cafe',
    category: 'restaurant',
    description: 'Warm roasted amber split hero ideal for chai spots, cafes, and quick bites.',
    primaryColor: '#B45309',
    accentColor: '#78350F',
    backgroundColor: '#FAF7F2',
    surfaceColor: '#FFFFFF',
    textColor: '#1F2937',
    cardStyle: 'list',
    heroStyle: 'split',
    borderRadius: 'soft',
  },
  {
    id: 'restaurant-midnight-bistro',
    name: 'Coastal Bistro',
    category: 'restaurant',
    description: 'Deep slate editorial header paired with clean dish cards for modern kitchens.',
    primaryColor: '#1E293B',
    accentColor: '#E11D48',
    backgroundColor: '#F8FAFC',
    surfaceColor: '#FFFFFF',
    textColor: '#0F172A',
    cardStyle: 'grid',
    heroStyle: 'gradient',
    borderRadius: 'sharp',
  },

  // Bakery (3)
  {
    id: 'bakery-artisan-oven',
    name: 'Artisan Oven',
    category: 'bakery',
    description: 'Caramel crust tones and soft rounded cards for breads, cakes, and pastries.',
    primaryColor: '#9A3412',
    accentColor: '#D97706',
    backgroundColor: '#FCF8F4',
    surfaceColor: '#FFFFFF',
    textColor: '#292524',
    cardStyle: 'grid',
    heroStyle: 'split',
    borderRadius: 'soft',
  },
  {
    id: 'bakery-velvet-patisserie',
    name: 'Velvet Patisserie',
    category: 'bakery',
    description: 'Berry rose accents with generous photography for celebration cakes and desserts.',
    primaryColor: '#9D174D',
    accentColor: '#EC4899',
    backgroundColor: '#FDF7F9',
    surfaceColor: '#FFFFFF',
    textColor: '#1F2937',
    cardStyle: 'grid',
    heroStyle: 'full-bleed',
    borderRadius: 'soft',
  },
  {
    id: 'bakery-mithai-express',
    name: 'Mithai Express',
    category: 'bakery',
    description: 'Festive maroon and marigold compact list for sweet boxes and bulk orders.',
    primaryColor: '#881337',
    accentColor: '#CA8A04',
    backgroundColor: '#FAF8F5',
    surfaceColor: '#FFFFFF',
    textColor: '#1C1917',
    cardStyle: 'list',
    heroStyle: 'gradient',
    borderRadius: 'rounded',
  },

  // Medical (2)
  {
    id: 'medical-care-pharmacy',
    name: 'Care Pharmacy',
    category: 'medical',
    description: 'Clean clinical teal list built for rapid medicine lookup and clear dosing units.',
    primaryColor: '#0F766E',
    accentColor: '#0284C7',
    backgroundColor: '#F3F8F8',
    surfaceColor: '#FFFFFF',
    textColor: '#0F172A',
    cardStyle: 'list',
    heroStyle: 'minimal',
    borderRadius: 'rounded',
  },
  {
    id: 'medical-clinic-essentials',
    name: 'MedPlus Direct',
    category: 'medical',
    description: 'Trust-first sapphire blue grid for OTC essentials, wellness, and baby care.',
    primaryColor: '#1D4ED8',
    accentColor: '#0D9488',
    backgroundColor: '#F4F7FC',
    surfaceColor: '#FFFFFF',
    textColor: '#0F172A',
    cardStyle: 'grid',
    heroStyle: 'gradient',
    borderRadius: 'sharp',
  },

  // Lifestyle (2)
  {
    id: 'lifestyle-studio-minimal',
    name: 'Studio Minimal',
    category: 'lifestyle',
    description: 'Gallery-style monochrome frame for apparel, gifting, stationery, and decor.',
    primaryColor: '#18181B',
    accentColor: '#4F46E5',
    backgroundColor: '#FAFAFA',
    surfaceColor: '#FFFFFF',
    textColor: '#18181B',
    cardStyle: 'grid',
    heroStyle: 'split',
    borderRadius: 'sharp',
  },
  {
    id: 'lifestyle-botanical-house',
    name: 'Botanical House',
    category: 'lifestyle',
    description: 'Muted forest green aesthetic suited for skincare, candles, and organic goods.',
    primaryColor: '#365314',
    accentColor: '#65A30D',
    backgroundColor: '#F7F8F5',
    surfaceColor: '#FFFFFF',
    textColor: '#1A2E05',
    cardStyle: 'grid',
    heroStyle: 'full-bleed',
    borderRadius: 'soft',
  },
];

export function getThemeTemplateById(id?: string | null): StoreThemeTemplate | undefined {
  if (!id) return undefined;
  return THEME_TEMPLATES.find((t) => t.id === id);
}

export function getThemesByCategory(category: ThemeCategory | 'all'): StoreThemeTemplate[] {
  if (category === 'all') return THEME_TEMPLATES;
  return THEME_TEMPLATES.filter((t) => t.category === category);
}

export function getDefaultThemeForBusinessType(
  businessType: 'retail' | 'restaurant'
): StoreThemeTemplate {
  return businessType === 'restaurant'
    ? THEME_TEMPLATES.find((t) => t.id === 'restaurant-tandoor-craft')!
    : THEME_TEMPLATES.find((t) => t.id === 'retail-fresh-market')!;
}
