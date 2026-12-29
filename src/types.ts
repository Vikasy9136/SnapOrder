export type BusinessType = 'retail' | 'restaurant';
export type SubscriptionPlan = 'trial' | 'monthly' | 'yearly';
export type ShopStatus = 'active' | 'paused';
export type DietaryType = 'veg' | 'non_veg' | 'egg' | 'na';
export type FoodType = 'veg' | 'non_veg' | 'egg' | 'none';
export type ProductUnitType =
  | 'kg'
  | 'g'
  | 'litre'
  | 'ml'
  | 'pack'
  | 'piece'
  | 'dozen'
  | 'plate'
  | 'box';
export type FulfillmentType = 'home_delivery' | 'self_pickup' | 'dine_in';
export type PaymentMethod = 'cod' | 'upi';
export type OrderPaymentStatus =
  | 'pending_verification'
  | 'paid'
  | 'verified'
  | 'cod_pending'
  | 'rejected';
export type BillingCycle = 'trial' | 'monthly' | 'yearly';
export type OrderStatus = 'new' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type OfferTemplateType = 'festival' | 'weekend_combo' | 'free_delivery' | 'new_stock';

export type BannerStyle = 'classic' | 'gradient' | 'bold' | 'minimal';
export type BannerPlacement = 'top' | 'middle';

export interface StoreBanner {
  id: string;
  storeId: string;
  headline: string;
  subtext: string;
  imageUrl?: string;
  ctaText?: string;
  ctaLink?: string;
  placement: BannerPlacement;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt?: string;
}

export type PromotionScope = 'platform' | 'store';
export type PromotionType = 'banner' | 'offer' | 'ad' | 'promo_code';
export type PromotionTargetType =
  | 'store'
  | 'category'
  | 'product'
  | 'referral'
  | 'custom_url'
  | 'none';
export type PromotionDiscountType = 'flat' | 'percent';

export interface Promotion {
  id: string;
  scope: PromotionScope;
  storeId?: string | null;
  type: PromotionType;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  badgeText?: string;
  targetType: PromotionTargetType;
  targetId?: string;
  ctaText: string;
  ctaLink: string;
  promoCode?: string;
  discountType?: PromotionDiscountType;
  discountValue?: number;
  minOrderAmount: number;
  isActive: boolean;
  sortOrder: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  /** Optional transient source marker for legacy fallback merging */
  source?: 'promotions' | 'legacy_banner' | 'legacy_offer' | 'legacy_campaign';
}

export interface ShopThemeConfig {
  primaryColor?: string;
  accentColor?: string;
  bannerUrl?: string;
  bannerHeadline?: string;
  bannerStyle?: BannerStyle;
  logoUrl?: string;
  cardStyle?: 'grid' | 'list';
  promoBanners?: StoreBanner[];
}

export interface SubscriptionPlanRecord {
  id: string;
  name: string;
  description: string;
  priceInr: number;
  billingCycle: BillingCycle;
  durationDays: number;
  maxProducts: number;
  maxStaff?: number;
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

export interface DeliveryDistanceSlab {
  id: string;
  minKm: number;
  maxKm: number;
  fee: number;
  freeAboveOrder?: number;
}

export type DeliveryPricingMode = 'flat' | 'slabs' | 'per_km';

export interface DeliverySettings {
  minOrderAmount: number;
  freeDeliveryAbove: number;
  deliveryFeeBelowThreshold: number;
  homeDeliveryEnabled: boolean;
  selfPickupEnabled: boolean;
  dineInEnabled: boolean;
  estimatedTimeMinutes: number;
  pricingMode?: DeliveryPricingMode;
  deliverySlabs?: DeliveryDistanceSlab[];
  baseDeliveryFee?: number;
  perKmCharge?: number;
  baseIncludedKm?: number;
  maxDeliveryKm?: number;
}

export interface LoyaltySettings {
  enabled: boolean;
  pointsPer100: number;
  pointValueInr: number;
  minPointsToRedeem: number;
  maxRedeemPercent: number;
  /** Minimum order subtotal (₹) required to earn loyalty points (0 = all orders) */
  minOrderToEarn?: number;
  /** Minimum order subtotal (₹) required to redeem loyalty points (0 = all orders) */
  minOrderToRedeem?: number;
  /** Optional flat cap (₹) on loyalty discount per order (0 = no flat cap; combined with maxRedeemPercent) */
  maxRedeemInrPerOrder?: number;
  /** Optional max points a customer can earn on a single order (0 = unlimited) */
  maxPointsPerOrder?: number;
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
  logoUrl?: string;
  bannerUrl?: string;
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
  soundboxEnabled?: boolean;
  soundboxLanguage?: string;
  qrDesign?: QRDesignConfig;
  approvalStatus?: StoreApprovalStatus;
  onboardedByAgentId?: string;
  isBanned?: boolean;
  banReason?: string;
  rejectionReason?: string;
  approvedAt?: string;
  avgRating?: number;
  reviewCount?: number;
  referralCode?: string;
  referredByStoreId?: string;
  createdAt: string;
}

export type StoreApprovalStatus = 'pending_approval' | 'approved' | 'rejected';

export interface SalesAgent {
  id: string;
  authUserId?: string;
  name: string;
  email: string;
  phone: string;
  referralCode: string;
  passwordHash: string;
  isActive: boolean;
  isBanned: boolean;
  banReason: string;
  totalLeads: number;
  totalApproved: number;
  createdAt: string;
}

export interface StoreReview {
  id: string;
  storeId: string;
  orderId: string;
  customerName: string;
  customerPhone: string;
  rating: number;
  comment: string;
  tags: string[];
  createdAt: string;
}

export type NoticePriority = 'info' | 'warning' | 'critical';
export type NoticeStatus = 'open' | 'acknowledged' | 'resolved';

export interface StoreImprovementNotice {
  id: string;
  storeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  status: NoticeStatus;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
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

export interface ProductVariant {
  id: string;
  label: string;
  price: number;
  mrp?: number;
  stockQty?: number;
  inStock: boolean;
  isDefault?: boolean;
}

export interface Product {
  id: string;
  shopId: string;
  category: string;
  name: string;
  brand?: string;
  description: string;
  price: number;
  unit: string;
  imageUrl?: string;
  dietary: DietaryType;
  foodType?: FoodType;
  inStock: boolean;
  isInStock?: boolean;
  isAvailable?: boolean;
  trackStock?: boolean;
  unitType?: ProductUnitType;
  unitValue?: number;
  stockQty?: number;
  stockQuantity?: number;
  lowStockThreshold?: number;
  isBestseller?: boolean;
  searchTags?: string[];
  localNames?: string[];
  variants?: ProductVariant[];
}

export type StockLogReason =
  | 'online_order'
  | 'online_order_delivered'
  | 'order_cancelled_restore'
  | 'order_returned_restore'
  | 'offline_sale'
  | 'restock'
  | 'manual_adjustment';

export interface StockLog {
  id: string;
  storeId: string;
  productId: string;
  productName?: string;
  changeQty: number;
  reason: StockLogReason;
  note?: string;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
  unitPrice?: number;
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
  variantId?: string;
  variantLabel?: string;
}

export interface Order {
  id: string;
  orderCode: string;
  groupOrderId?: string;
  shopId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
  tableNumber?: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus?: OrderPaymentStatus;
  paymentRejectionNote?: string;
  utrNumber?: string;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  loyaltyPointsRedeemed: number;
  loyaltyDiscount: number;
  loyaltyPointsEarned: number;
  promoCode?: string;
  discountAmount?: number;
  totalAmount: number;
  notes?: string;
  idempotencyKey?: string;
  queuePosition?: number;
  estimatedWaitMins?: number;
  queueDate?: string;
  prepTimeMins?: number;
  kotPrinted?: boolean;
  stockDeducted?: boolean;
  stockRestored?: boolean;
  receiptUrl?: string | null;
  receiptExpired?: boolean;
  createdAt: string;
}

export interface OfferTemplate {
  id: string;
  shopId: string;
  templateType: OfferTemplateType;
  title: string;
  discountPercent: number;
  discountType?: 'percent' | 'flat';
  discountValue?: number;
  minOrderAmount?: number;
  expiresAt?: string;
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

export type UserRole = 'admin' | 'owner' | 'reseller';
export type AuthMode = 'login' | 'forgot' | 'reset';

export type StaffRole = 'chef' | 'waiter' | 'captain' | 'cashier' | 'manager';

export interface StoreStaff {
  id: string;
  storeId: string;
  authUserId?: string | null;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  pinCode: string;
  isOnDuty?: boolean;
  isActive: boolean;
  lastAssignedAt?: string | null;
  createdAt: string;
}

export type WaiterRequestStatus = 'pending' | 'accepted' | 'completed' | 'cancelled';

export interface WaiterRequest {
  id: string;
  storeId: string;
  tableNumber: string;
  requestItems: string[];
  customNote: string;
  status: WaiterRequestStatus;
  queuePosition: number;
  assignedStaffId?: string;
  assignedStaffName?: string;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
}

export type KotPrintMode = 'thermal_58' | 'thermal_80' | 'normal_a4';

export interface KotSettings {
  mode: KotPrintMode;
  autoPrintOnNewOrder: boolean;
}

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
  | { view: 'get_started'; planId?: string; billing?: 'monthly' | 'yearly'; themeId?: string; referralCode?: string }
  | { view: 'auth'; mode?: AuthMode; redirectTo?: 'admin' | 'dashboard' }
  | { view: 'admin'; tab?: AdminTab }
  | { view: 'sales_portal' }
  | { view: 'owner_login'; shopSlug: string; upgradePlanId?: string; billing?: 'monthly' | 'yearly' }
  | { view: 'dashboard'; shopSlug?: string; tab?: DashboardTab; upgradePlanId?: string; billing?: 'monthly' | 'yearly' }
  | { view: 'staff_login'; shopSlug: string }
  | { view: 'chef_kds'; shopSlug: string }
  | { view: 'waiter_panel'; shopSlug: string }
  | {
      view: 'storefront';
      shopSlug: string;
      tableNumber?: string;
      productId?: string;
      category?: string;
      promoCode?: string;
    }
  | { view: 'customer_orders'; shopSlug?: string; groupOrderId?: string; phone?: string; tableNumber?: string }
  | { view: 'developer' }
  | { view: 'privacy' }
  | { view: 'terms' }
  | { view: 'refund-policy' }
  | { view: 'contact' }
  | { view: 'unsubscribe' }
  | { view: 'delete-data' }
  | { view: 'qr_redirect'; code: string }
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
  | 'approvals'
  | 'stores'
  | 'sales_agents'
  | 'qr_inventory'
  | 'referrals'
  | 'quality'
  | 'themes'
  | 'billing'
  | 'campaigns'
  | 'support'
  | 'setup_guide'
  | 'accounts'
  | 'brand_settings'
  | 'settings';

export type QrCodeStatus = 'unassigned' | 'active' | 'blocked';

export interface QrCodeRecord {
  id: string;
  code: string;
  storeId?: string | null;
  storeSlug?: string;
  storeName?: string;
  tableNumber?: string | null;
  batchName?: string | null;
  status: QrCodeStatus;
  assignedBy?: string | null;
  assignedRole?: 'admin' | 'reseller' | null;
  assignedByAgentId?: string | null;
  assignedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export type TableQrType = 'pre_printed' | 'custom';
export type TableQrStatus = 'unassigned' | 'active';
export type TableQrAssignedRole = 'admin' | 'sales_partner' | 'owner';

export type TableSessionStatus = 'vacant' | 'occupied';

export interface TableQrRecord {
  id: string;
  qrCode: string;
  storeId?: string | null;
  storeSlug?: string;
  storeName?: string;
  tableNumber?: string | null;
  qrType: TableQrType;
  status: TableQrStatus;
  assignedBy?: string | null;
  assignedByRole?: TableQrAssignedRole | null;
  activatedAt?: string | null;
  currentStatus?: TableSessionStatus;
  occupiedSince?: string | null;
  assignedWaiterId?: string | null;
  activeOrderId?: string | null;
  createdAt: string;
}

export type DashboardTab =
  | 'orders'
  | 'live_tables'
  | 'analytics'
  | 'products'
  | 'stock'
  | 'staff'
  | 'reviews'
  | 'delivery'
  | 'loyalty'
  | 'qr'
  | 'offers'
  | 'referrals'
  | 'subscription'
  | 'support'
  | 'settings';

export type ReferralMode = 'discount' | 'cashback' | 'both';
export type ReferralRewardType = 'discount' | 'cashback';
export type ReferralRewardUnit = 'flat' | 'percent';
export type ReferralTrigger = 'signup' | 'first_paid_subscription';
export type ReferralStatus = 'pending' | 'eligible' | 'paid' | 'applied_discount' | 'rejected';

export interface ReferralSettings {
  id: number;
  isEnabled: boolean;
  rewardType: ReferralMode;
  referrerRewardAmount: number;
  refereeRewardAmount: number;
  rewardUnit: ReferralRewardUnit;
  minTrigger: ReferralTrigger;
  updatedAt?: string;
}

export interface ReferralRecord {
  id: string;
  referrerStoreId: string;
  refereeStoreId: string;
  referralCodeUsed: string;
  rewardType: ReferralRewardType;
  referrerRewardAmount: number;
  refereeRewardAmount: number;
  status: ReferralStatus;
  adminNote?: string;
  paidAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

