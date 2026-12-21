import type { Campaign, QRDesignConfig, Shop } from '../types';

export function getDefaultQRDesign(shop: Pick<Shop, 'name' | 'themeColor' | 'businessType'>): QRDesignConfig {
  const isRestaurant = shop.businessType === 'restaurant';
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
    logoStyle: 'icon',
    iconName: isRestaurant ? 'utensils' : 'store',
    showCenterLogo: true,
    showStoreName: true,
    showUpiNote: true,
    showDecorations: true,
  };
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
