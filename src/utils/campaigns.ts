import type { Campaign, QRDesignConfig, Shop } from '../types';

export function getDefaultQRDesign(
  shop: Pick<Shop, 'name' | 'themeColor' | 'businessType'> & Partial<Pick<Shop, 'themeConfig'>>
): QRDesignConfig {
  const isRestaurant = shop.businessType === 'restaurant';
  const dynamicLogoUrl = shop.themeConfig?.logoUrl?.trim() || undefined;
  return {
    presetId: isRestaurant ? 'terracotta-spice' : 'emerald-bazaar',
    fgColor: isRestaurant ? '#B83227' : '#0B6E4F',
    bgColor: isRestaurant ? '#FFFBF5' : '#FFFFFF',
    frameColor: isRestaurant ? '#8C231A' : '#084C37',
    accentColor: isRestaurant ? '#EAB308' : '#D97706',
    patternStyle: isRestaurant ? 'diamond' : 'rounded',
    frameStyle: 'poster',
    welcomeLine: isRestaurant ? '★ WELCOME TO OUR TABLE ★' : '✦ YOUR NEIGHBORHOOD STORE ✦',
    headerText: isRestaurant ? 'SCAN FOR LIVE MENU' : 'SCAN TO ORDER FRESH',
    ctaText: isRestaurant ? 'Dine-In · Pickup · Hot Delivery' : 'Fast Delivery · 0% Fee Direct UPI',
    logoStyle: dynamicLogoUrl ? 'image' : 'icon',
    logoImageUrl: dynamicLogoUrl,
    iconName: isRestaurant ? 'utensils' : 'store',
    showCenterLogo: true,
    showStoreName: true,
    showUpiNote: true,
    showDecorations: true,
  };
}

export function resolveQRDesignForShop(
  shop: Pick<Shop, 'name' | 'themeColor' | 'businessType'> &
    Partial<Pick<Shop, 'themeConfig' | 'qrDesign'>>
): QRDesignConfig {
  const base = getDefaultQRDesign(shop);
  const dynamicLogoUrl = shop.themeConfig?.logoUrl?.trim() || undefined;
  if (!shop.qrDesign) return base;

  const saved = shop.qrDesign;
  const merged: QRDesignConfig = { ...base, ...saved };

  if (dynamicLogoUrl && !saved.logoImageUrl) {
    // When a store has a dynamic logo and hasn't saved a separate QR image,
    // use the dynamic store logo unless the user deliberately chose monogram.
    if (saved.logoStyle === 'image' || !saved.logoStyle || saved.logoStyle === 'icon') {
      merged.logoStyle = 'image';
      merged.logoImageUrl = dynamicLogoUrl;
    }
  } else if (!saved.logoImageUrl && !dynamicLogoUrl && saved.logoStyle === 'image') {
    merged.logoStyle = 'icon';
    merged.logoImageUrl = undefined;
  }

  return merged;
}

export function getActiveCampaigns(campaigns: Campaign[], now: Date = new Date()): Campaign[] {
  const today = now.toISOString().slice(0, 10);
  return [...campaigns]
    .filter((c) => {
      if (!c.isActive) return false;
      if (c.startDate && c.startDate > today) return false;
      if (c.endDate && c.endDate < today) return false;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function computeCampaignBillingSummary(campaigns: Campaign[]) {
  const activeCount = campaigns.filter((c) => c.isActive).length;
  const collectedRevenue = campaigns
    .filter((c) => c.billingType === 'paid' && c.paymentStatus === 'paid')
    .reduce((sum, c) => sum + c.amountCharged, 0);
  const pendingRevenue = campaigns
    .filter((c) => c.billingType === 'paid' && c.paymentStatus === 'pending')
    .reduce((sum, c) => sum + c.amountCharged, 0);
  const subscriptionCount = campaigns.filter((c) => c.billingType === 'subscription').length;

  return {
    activeCount,
    totalCount: campaigns.length,
    collectedRevenue,
    pendingRevenue,
    subscriptionCount,
  };
}
