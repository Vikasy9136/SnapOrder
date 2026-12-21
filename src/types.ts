export type BusinessType = 'retail' | 'restaurant';
export type SubscriptionPlan = 'trial' | 'monthly' | 'yearly';
export type ShopStatus = 'active' | 'paused';
export type DietaryType = 'veg' | 'non_veg' | 'na';
export type FulfillmentType = 'home_delivery' | 'self_pickup' | 'dine_in';
export type PaymentMethod = 'cod' | 'upi';
export type OrderStatus = 'new' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type OfferTemplateType = 'festival' | 'weekend_combo' | 'free_delivery' | 'new_stock';

export interface DeliverySettings {
  minOrderAmount: number;
  freeDeliveryAbove: number;
  deliveryFeeBelowThreshold: number;
  homeDeliveryEnabled: boolean;
  selfPickupEnabled: boolean;
  dineInEnabled: boolean;
  estimatedTimeMinutes: number;
}

export interface LoyaltySettings {
  enabled: boolean;
  pointsPer100: number;
  pointValueInr: number;
  minPointsToRedeem: number;
  maxRedeemPercent: number;
}

export type QRPatternStyle = 'square' | 'rounded' | 'dots' | 'diamond';
export type QRFrameStyle = 'clean' | 'poster' | 'badge' | 'standee';
export type QRLogoStyle = 'monogram' | 'icon' | 'image';
export type QRIconName =
  | 'store'
  | 'bag'
  | 'utensils'
  | 'coffee'
  | 'sparkles'
  | 'flame'
  | 'award'
  | 'heart';

export interface QRDesignConfig {
  presetId: string;
  fgColor: string;
  bgColor: string;
  frameColor: string;
  accentColor?: string;
  patternStyle: QRPatternStyle;
  frameStyle: QRFrameStyle;
  headerText: string;
  welcomeLine?: string;
  ctaText: string;
  logoStyle?: QRLogoStyle;
  iconName?: QRIconName;
  logoImageUrl?: string;
  showCenterLogo: boolean;
  showStoreName: boolean;
  showUpiNote: boolean;
  showDecorations?: boolean;
}

export type CampaignBillingType = 'paid' | 'subscription';
export type CampaignPaymentStatus = 'paid' | 'pending' | 'included';

export interface Campaign {
  id: string;
  shopId: string;
  shopSlug: string;
  shopName: string;
  title: string;
  subtitle: string;
  label: string;
  ctaText: string;
  accentColor: string;
  imageUrl?: string;
  billingType: CampaignBillingType;
  amountCharged: number;
  paymentStatus: CampaignPaymentStatus;
  durationDays: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Shop {
  id: string;
  ownerId?: string;
  slug: string;
  name: string;
  tagline: string;
  businessType: BusinessType;
  themeColor: string;
  heroImageUrl?: string;
  phoneWhatsApp: string;
  upiId: string;
  address: string;
  isOpen: boolean;
  status: ShopStatus;
  plan: SubscriptionPlan;
  tableCount: number;
  deliverySettings: DeliverySettings;
  loyaltySettings: LoyaltySettings;
  qrDesign?: QRDesignConfig;
  createdAt: string;
}

export interface Product {
  id: string;
  shopId: string;
  category: string;
  name: string;
  description: string;
  price: number;
  unit: string;
  imageUrl?: string;
  dietary: DietaryType;
  inStock: boolean;
  isBestseller?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface OrderItemSnapshot {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  unit: string;
  dietary: DietaryType;
}

export interface Order {
  id: string;
  orderCode: string;
  shopId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  tableNumber?: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  loyaltyPointsRedeemed: number;
  loyaltyDiscount: number;
  loyaltyPointsEarned: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
}

export interface OfferTemplate {
  id: string;
  shopId: string;
  templateType: OfferTemplateType;
  title: string;
  discountPercent: number;
  promoCode: string;
  messageBody: string;
  isActive: boolean;
}

export interface LoyaltyTransaction {
  id: string;
  orderCode?: string;
  pointsDelta: number;
  reason: string;
  createdAt: string;
}

export interface LoyaltyAccount {
  shopId: string;
  customerPhone: string;
  customerName: string;
  pointsBalance: number;
  lifetimeEarned: number;
  lifetimeRedeemed: number;
  transactions: LoyaltyTransaction[];
  updatedAt: string;
}

export type UserRole = 'admin' | 'owner';
export type AuthMode = 'login' | 'forgot' | 'reset';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  shopId?: string;
  shopSlug?: string;
  passwordHash: string;
  createdAt: string;
  lastSignInAt?: string;
  authSource?: 'supabase' | 'local';
}

export interface SnapOrderDatabase {
  shops: Shop[];
  products: Product[];
  orders: Order[];
  offers: OfferTemplate[];
  loyaltyAccounts: LoyaltyAccount[];
  campaigns: Campaign[];
}

export type PortalRoute =
  | { view: 'landing' }
  | { view: 'auth'; mode?: AuthMode; redirectTo?: 'admin' | 'dashboard' }
  | { view: 'admin'; tab?: AdminTab }
  | { view: 'owner_login'; shopSlug: string }
  | { view: 'dashboard'; shopSlug?: string; tab?: DashboardTab }
  | { view: 'storefront'; shopSlug: string; tableNumber?: string }
  | { view: 'developer' }
  | { view: 'privacy' }
  | { view: 'terms' };

export type AdminTab =
  | 'overview'
  | 'stores'
  | 'campaigns'
  | 'orders'
  | 'accounts';

export type DashboardTab =
  | 'orders'
  | 'analytics'
  | 'products'
  | 'delivery'
  | 'loyalty'
  | 'qr'
  | 'offers'
  | 'settings';
