export type BusinessType = 'retail' | 'restaurant';
export type SubscriptionPlan = 'trial' | 'monthly' | 'yearly';
export type ShopStatus = 'active' | 'paused';
export type DietaryType = 'veg' | 'non_veg' | 'na';
export type FulfillmentType = 'home_delivery' | 'self_pickup' | 'dine_in';
export type PaymentMethod = 'cod' | 'upi';
export type OrderPaymentStatus = 'pending_verification' | 'verified' | 'cod_pending' | 'rejected';
export type BillingCycle = 'trial' | 'monthly' | 'yearly';
export type OrderStatus = 'new' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type OfferTemplateType = 'festival' | 'weekend_combo' | 'free_delivery' | 'new_stock';

export interface ShopThemeConfig {
  primaryColor?: string;
  accentColor?: string;
  bannerUrl?: string;
  bannerHeadline?: string;
  cardStyle?: 'grid' | 'list';
}

export interface SubscriptionPlanRecord {
  id: string;
  name: string;
  description: string;
  priceInr: number;
  billingCycle: BillingCycle;
  durationDays: number;
  maxProducts: number;
  customThemesAllowed: boolean;
  features: string[];
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export type SubscriptionPaymentStatus = 'paid' | 'pending' | 'failed' | 'simulated';

export interface SubscriptionPayment {
  id: string;
  shopId: string;
  shopName: string;
  planId: string;
  planName: string;
  amountInr: number;
  status: SubscriptionPaymentStatus;
  provider: 'razorpay' | 'razorpay_sandbox' | 'manual';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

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
  themeId?: string;
  themeConfig?: ShopThemeConfig;
  heroImageUrl?: string;
  ownerEmail?: string;
  ownerPhone?: string;
  phoneWhatsApp: string;
  upiId: string;
  address: string;
  area?: string;
  city?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  deliveryRadiusKm?: number;
  mustChangePassword?: boolean;
  isOpen: boolean;
  operatingHours?: OperatingHours;
  isTemporarilyClosed?: boolean;
  closureStartDate?: string;
  closureEndDate?: string;
  closureReason?: string;
  reopenTimeNote?: string;
  busyModeExtraMins?: number;
  status: ShopStatus;
  plan: SubscriptionPlan;
  planId?: string;
  billingCycle?: 'monthly' | 'yearly';
  planExpiresAt?: string;
  enableTableOrdering?: boolean;
  tableCount: number;
  tableLabels?: string[];
  deliverySettings: DeliverySettings;
  loyaltySettings: LoyaltySettings;
  qrDesign?: QRDesignConfig;
  createdAt: string;
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface OperatingShift {
  open: string;
  close: string;
}

export interface DayOperatingHours {
  open: string;
  close: string;
  isClosed: boolean;
  shifts?: OperatingShift[];
}

export type OperatingHours = Record<DayKey, DayOperatingHours>;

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
  storeId?: string;
  storeName?: string;
  storeSlug?: string;
  storeUpiId?: string;
  storeWhatsapp?: string;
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
  groupOrderId?: string;
  shopId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  tableNumber?: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus?: OrderPaymentStatus;
  utrNumber?: string;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  loyaltyPointsRedeemed: number;
  loyaltyDiscount: number;
  loyaltyPointsEarned: number;
  totalAmount: number;
  notes?: string;
  idempotencyKey?: string;
  queuePosition?: number;
  estimatedWaitMins?: number;
  queueDate?: string;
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
  mustChangePassword?: boolean;
  createdAt: string;
  lastSignInAt?: string;
  authSource?: 'supabase' | 'local';
}

export interface SiteContactSettings {
  supportEmail: string;
  billingEmail: string;
  privacyEmail: string;
  legalEmail: string;
  whatsappNumber: string;
  businessHours: string;
  businessHoursNote: string;
  officeAddress: string;
  officeRegionNote: string;
  grievanceOfficerName: string;
  grievanceSla: string;
  supportHeadline: string;
  supportDescription: string;
}

export interface DemoVideoSettings {
  url: string;
  title: string;
  description: string;
  sourceType: 'upload' | 'url' | '';
  updatedAt?: string;
}

export interface SiteSettings {
  contact: SiteContactSettings;
  demoVideo: DemoVideoSettings;
  updatedAt?: string;
}

export interface SnapOrderDatabase {
  shops: Shop[];
  products: Product[];
  orders: Order[];
  offers: OfferTemplate[];
  loyaltyAccounts: LoyaltyAccount[];
  campaigns: Campaign[];
  subscriptionPlans: SubscriptionPlanRecord[];
  subscriptionPayments: SubscriptionPayment[];
  siteSettings?: SiteSettings;
}

export interface EmailPreference {
  email: string;
  marketingOptOut: boolean;
  updatesOptOut: boolean;
  allOptOut: boolean;
  unsubscribeToken?: string;
  updatedAt: string;
}

export type DeletionAccountType = 'customer' | 'shop_owner';
export type DeletionRequestStatus = 'pending' | 'processing' | 'completed';

export interface DataDeletionRequest {
  id: string;
  requestCode: string;
  fullName: string;
  contactIdentifier: string;
  accountType: DeletionAccountType;
  reason?: string;
  confirmed: boolean;
  status: DeletionRequestStatus;
  adminNotes?: string;
  requestedAt: string;
  completedAt?: string;
}

export type PortalRoute =
  | { view: 'landing' }
  | { view: 'get_started'; planId?: string; billing?: 'monthly' | 'yearly'; themeId?: string }
  | { view: 'auth'; mode?: AuthMode; redirectTo?: 'admin' | 'dashboard' }
  | { view: 'admin'; tab?: AdminTab }
  | { view: 'owner_login'; shopSlug: string; upgradePlanId?: string; billing?: 'monthly' | 'yearly' }
  | { view: 'dashboard'; shopSlug?: string; tab?: DashboardTab; upgradePlanId?: string; billing?: 'monthly' | 'yearly' }
  | { view: 'storefront'; shopSlug: string; tableNumber?: string }
  | { view: 'customer_orders'; shopSlug?: string; groupOrderId?: string; phone?: string }
  | { view: 'developer' }
  | { view: 'privacy' }
  | { view: 'terms' }
  | { view: 'refund-policy' }
  | { view: 'contact' }
  | { view: 'unsubscribe' }
  | { view: 'delete-data' }
  | { view: 'not_found'; path?: string };

export type SupportTicketType =
  | 'Email Change Request'
  | 'Technical Issue / Bug'
  | 'Payment / UPI Issue'
  | 'Feature Suggestion'
  | 'General Feedback'
  | 'Other';

export type SupportTicketPriority = 'Low' | 'Normal' | 'Urgent';
export type SupportTicketStatus = 'Open' | 'In Progress' | 'Resolved';

export interface SupportTicket {
  id: string;
  ticketCode: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  ownerEmail: string;
  ownerPhone: string;
  type: SupportTicketType;
  priority: SupportTicketPriority;
  subject: string;
  message: string;
  requestedNewEmail?: string;
  attachmentUrl?: string;
  status: SupportTicketStatus;
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreEmailAuditLog {
  id: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  oldEmail: string;
  newEmail: string;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

export type AdminTab =
  | 'overview'
  | 'stores'
  | 'themes'
  | 'billing'
  | 'campaigns'
  | 'support'
  | 'accounts'
  | 'settings';

export type DashboardTab =
  | 'orders'
  | 'analytics'
  | 'products'
  | 'delivery'
  | 'loyalty'
  | 'qr'
  | 'offers'
  | 'subscription'
  | 'support'
  | 'settings';
