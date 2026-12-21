import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Gift,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  CartItem,
  FulfillmentType,
  LoyaltyAccount,
  Order,
  PaymentMethod,
  PortalRoute,
  Product,
  Shop,
} from '../types';
import { getDefaultQRDesign } from '../utils/campaigns';
import {
  buildOrderMerchantWhatsAppMessage,
  buildWhatsAppLink,
  calculateDelivery,
  calculateLoyalty,
  formatINR,
  getStorefrontUrl,
  normalizePhone,
} from '../utils/commerce';
import { getLoyaltyAccount } from '../utils/storage';
import { DietaryMark, ProductImage } from './ProductImage';
import { PWAInstallButton } from './PWAControls';
import { QRCodeCard, QRCodeImage } from './QRCodeCanvas';

interface CustomerStorefrontProps {
  shop: Shop;
  products: Product[];
  loyaltyAccounts: LoyaltyAccount[];
  tableNumberFromUrl?: string;
  onPlaceOrder: (payload: {
    shopId: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    tableNumber?: string;
    fulfillmentType: FulfillmentType;
    paymentMethod: PaymentMethod;
    items: CartItem[];
    subtotal: number;
    deliveryFee: number;
    loyaltyPointsRedeemed: number;
    loyaltyDiscount: number;
    loyaltyPointsEarned: number;
    totalAmount: number;
    notes?: string;
  }) => Order | Promise<Order>;
  onNavigate: (route: PortalRoute) => void;
}

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  shop,
  products,
  loyaltyAccounts,
  tableNumberFromUrl,
  onPlaceOrder,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const defaultFulfillment: FulfillmentType =
    tableNumberFromUrl && shop.deliverySettings.dineInEnabled
      ? 'dine_in'
      : shop.deliverySettings.homeDeliveryEnabled
        ? 'home_delivery'
        : shop.deliverySettings.selfPickupEnabled
          ? 'self_pickup'
          : 'dine_in';

  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>(defaultFulfillment);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [tableNumber, setTableNumber] = useState(tableNumberFromUrl || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [redeemEnabled, setRedeemEnabled] = useState(false);
  const [requestedPoints, setRequestedPoints] = useState(0);
  const [checkoutError, setCheckoutError] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (vegOnly && p.dietary !== 'veg') return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, vegOnly, searchQuery]);

  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cart]
  );

  const deliveryCalc = useMemo(
    () => calculateDelivery(subtotal, shop.deliverySettings, fulfillmentType),
    [subtotal, shop.deliverySettings, fulfillmentType]
  );

  const loyaltyAccount = useMemo(
    () => getLoyaltyAccount(loyaltyAccounts, shop.id, customerPhone),
    [loyaltyAccounts, shop.id, customerPhone]
  );

  const availablePoints = loyaltyAccount?.pointsBalance || 0;
  const maxCheck = useMemo(
    () => calculateLoyalty(subtotal, deliveryCalc.deliveryFee, availablePoints, availablePoints, shop.loyaltySettings),
    [subtotal, deliveryCalc.deliveryFee, availablePoints, shop.loyaltySettings]
  );

  const effectiveRequestedPoints = redeemEnabled
    ? requestedPoints > 0
      ? requestedPoints
      : maxCheck.maxRedeemablePoints
    : 0;

  const loyaltyCalc = useMemo(
    () =>
      calculateLoyalty(
        subtotal,
        deliveryCalc.deliveryFee,
        availablePoints,
        effectiveRequestedPoints,
        shop.loyaltySettings
      ),
    [subtotal, deliveryCalc.deliveryFee, availablePoints, effectiveRequestedPoints, shop.loyaltySettings]
  );

  const getQty = (productId: string) =>
    cart.find((item) => item.product.id === productId)?.quantity || 0;

  const addToCart = (product: Product) => {
    if (!product.inStock || !shop.isOpen) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (placingOrder) return;
    setCheckoutError('');
    if (cart.length === 0) {
      setCheckoutError('Your cart is empty.');
      return;
    }
    if (!customerName.trim()) {
      setCheckoutError('Please enter your name.');
      return;
    }
    if (normalizePhone(customerPhone).length < 10) {
      setCheckoutError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (fulfillmentType === 'home_delivery' && !customerAddress.trim()) {
      setCheckoutError('Please enter your delivery address.');
      return;
    }
    if (fulfillmentType === 'dine_in' && !tableNumber.trim()) {
      setCheckoutError('Please enter your table number.');
      return;
    }
    if (!deliveryCalc.meetsMinOrder) {
      setCheckoutError(
        `Add ${formatINR(deliveryCalc.amountNeededForMinOrder)} more to meet the minimum order for Home Delivery.`
      );
      return;
    }

    setPlacingOrder(true);
    try {
      const order = await onPlaceOrder({
        shopId: shop.id,
        customerName: customerName.trim(),
        customerPhone: normalizePhone(customerPhone),
        customerAddress:
          fulfillmentType === 'home_delivery'
            ? customerAddress.trim()
            : fulfillmentType === 'dine_in'
              ? `Table ${tableNumber.trim()}`
              : 'Self-Pickup',
        tableNumber: fulfillmentType === 'dine_in' ? tableNumber.trim() : undefined,
        fulfillmentType,
        paymentMethod,
        items: cart,
        subtotal,
        deliveryFee: deliveryCalc.deliveryFee,
        loyaltyPointsRedeemed: loyaltyCalc.redeemedPoints,
        loyaltyDiscount: loyaltyCalc.discountInr,
        loyaltyPointsEarned: loyaltyCalc.pointsToEarn,
        totalAmount: loyaltyCalc.finalPayable,
      });

      setConfirmedOrder(order);
      setCart([]);
      setRedeemEnabled(false);
      setRequestedPoints(0);
      setStep('confirmed');
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Unable to place your order right now. Please try again.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const upiUri = `upi://pay?pa=${encodeURIComponent(shop.upiId)}&pn=${encodeURIComponent(
    shop.name
  )}&am=${loyaltyCalc.finalPayable}&cu=INR`;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] pb-24">
      {/* Compact Sticky Store Header (mobile friendly <= 60px) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              aria-label="Back to SnapOrder home"
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">{shop.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {shop.isOpen ? 'Open' : 'Closed'} · {shop.deliverySettings.estimatedTimeMinutes} min
                {tableNumberFromUrl ? ` · Table ${tableNumberFromUrl}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              aria-label={`Share ${shop.name} QR code`}
              title="Share Store QR"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Share QR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(confirmedOrder && cart.length === 0 ? 'confirmed' : 'cart');
                setDrawerOpen(true);
              }}
              aria-label={`Open cart with ${cartItemCount} items`}
              className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: shop.themeColor }}
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{cartItemCount}</span>
              {subtotal > 0 && (
                <span className="hidden sm:inline font-mono tabular-nums">
                  · {formatINR(subtotal)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-6">
        {/* Storefront Hero Banner */}
        <section className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[176px] sm:min-h-[210px] flex items-end">
          {shop.heroImageUrl && (
            <img
              src={shop.heroImageUrl}
              alt={shop.name}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/65 to-black/35" />
          <div className="relative p-5 sm:p-7 w-full flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-medium text-white/90">
                {shop.isOpen ? 'Accepting orders now' : 'Currently closed'}
                {tableNumberFromUrl ? ` · Dine-In Table ${tableNumberFromUrl}` : ''}
                {shop.deliverySettings.freeDeliveryAbove > 0
                  ? ` · Free delivery above ${formatINR(shop.deliverySettings.freeDeliveryAbove)}`
                  : ''}
              </div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-white tracking-tight drop-shadow-sm">
                {shop.name}
              </h1>
              <p className="mt-1 text-sm text-white/90">{shop.tagline}</p>
            </div>
            {shop.loyaltySettings.enabled && (
              <div className="bg-white/15 backdrop-blur-md border border-white/20 rounded-xl px-4 py-2.5 text-white shrink-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                  Earn {shop.loyaltySettings.pointsPer100} pts / ₹100
                </div>
                <div className="text-[11px] text-white/80 mt-0.5">
                  1 pt = {formatINR(shop.loyaltySettings.pointValueInr)} off at checkout
                </div>
              </div>
            )}
          </div>
        </section>

        {shop.status === 'paused' && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 font-medium">
            This store is currently paused by the platform administrator. You can browse items, and ordering will resume shortly.
          </div>
        )}

        {/* Search & Category Controls */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="store-search" className="sr-only">Search catalog</label>
              <input
                id="store-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${shop.businessType === 'restaurant' ? 'dishes, curries, breads...' : 'groceries, staples, milk...'}`}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            {shop.businessType === 'restaurant' && (
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  vegOnly
                    ? 'bg-[#0C831F]/10 border-[#0C831F] text-[#0C831F]'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <DietaryMark dietary="veg" />
                Veg Only
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Product categories">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                  style={active ? { backgroundColor: shop.themeColor } : undefined}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Grid */}
        <section>
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <p className="text-sm font-medium text-slate-600">
                No items match your search or filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setVegOnly(false);
                }}
                className="mt-3 text-xs font-semibold text-[#0B6E4F] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((product) => {
                const qty = getQty(product.id);
                const disabled = !product.inStock || !shop.isOpen || shop.status !== 'active';
                return (
                  <article
                    key={product.id}
                    className={`bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-150 ${
                      disabled ? 'opacity-70' : 'hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                      <ProductImage
                        src={product.imageUrl}
                        alt={product.name}
                        category={product.category}
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{product.category} · {product.unit}</span>
                        {shop.businessType === 'restaurant' && (
                          <DietaryMark dietary={product.dietary} />
                        )}
                      </div>
                      <h2 className="mt-1 text-base font-bold text-slate-900 leading-snug">
                        {product.name}
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2 flex-1">
                        {product.description}
                      </p>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                        <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                          {formatINR(product.price)}
                        </span>

                        {!product.inStock ? (
                          <span className="text-xs font-semibold text-slate-400">Out of stock</span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => addToCart(product)}
                            className="inline-flex items-center gap-1 rounded-lg px-4 py-2 text-xs font-bold text-white transition-colors disabled:bg-slate-300 cursor-pointer disabled:cursor-not-allowed min-h-[36px]"
                            style={!disabled ? { backgroundColor: shop.themeColor } : undefined}
                            aria-label={`Add ${product.name} to cart`}
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            Add
                          </button>
                        ) : (
                          <div
                            className="inline-flex items-center rounded-lg text-white overflow-hidden"
                            style={{ backgroundColor: shop.themeColor }}
                          >
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, -1)}
                              aria-label={`Remove one ${product.name}`}
                              className="px-2.5 py-2 hover:bg-black/15 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-bold font-mono tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, 1)}
                              aria-label={`Add one more ${product.name}`}
                              className="px-2.5 py-2 hover:bg-black/15 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Store Footer Info */}
        <footer className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{shop.address}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'owner_login', shopSlug: shop.slug })}
              className="text-slate-400 hover:text-slate-700 underline underline-offset-2 transition-colors cursor-pointer"
            >
              Store Owner Login
            </button>
            <span aria-hidden="true">·</span>
            <span>Powered by SnapOrder</span>
          </div>
        </footer>
      </main>

      {/* Mobile Floating Cart Bar (compact, under 15% viewport cap) */}
      {cartItemCount > 0 && !drawerOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              setDrawerOpen(true);
            }}
            className="w-full h-12 rounded-xl px-4 text-white shadow-lg flex items-center justify-between gap-3 font-semibold text-sm cursor-pointer"
            style={{ backgroundColor: shop.themeColor }}
          >
            <span className="tabular-nums">
              {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'} · {formatINR(subtotal)}
            </span>
            <span className="inline-flex items-center gap-1">
              View Cart
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping cart and checkout"
        >
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 h-14 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-slate-900">
                {step === 'cart'
                  ? 'Your Cart'
                  : step === 'checkout'
                    ? 'Checkout'
                    : 'Order Confirmed'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close cart drawer"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {step === 'cart' && (
                <>
                  {cart.length === 0 ? (
                    <div className="py-16 text-center text-sm text-slate-500">
                      Your cart is empty. Add items from the menu to place an order.
                    </div>
                  ) : (
                    <>
                      {/* Dynamic Free Delivery Banner */}
                      {fulfillmentType === 'home_delivery' &&
                        shop.deliverySettings.freeDeliveryAbove > 0 && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                              <Truck className="w-4 h-4 text-[#0B6E4F] shrink-0" aria-hidden="true" />
                              {deliveryCalc.isFreeDelivery ? (
                                <span className="text-[#0B6E4F]">
                                  Yay! You unlocked FREE Delivery!
                                </span>
                              ) : (
                                <span>
                                  Add{' '}
                                  <strong className="font-mono tabular-nums">
                                    {formatINR(deliveryCalc.amountNeededForFreeDelivery)}
                                  </strong>{' '}
                                  more for FREE Delivery!
                                </span>
                              )}
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${deliveryCalc.freeDeliveryProgress}%`,
                                  backgroundColor: deliveryCalc.isFreeDelivery
                                    ? '#0B6E4F'
                                    : shop.themeColor,
                                }}
                              />
                            </div>
                          </div>
                        )}

                      {/* Fulfillment Switcher */}
                      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                        {shop.deliverySettings.homeDeliveryEnabled && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('home_delivery')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'home_delivery'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Delivery
                          </button>
                        )}
                        {shop.deliverySettings.selfPickupEnabled && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('self_pickup')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'self_pickup'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Pickup
                          </button>
                        )}
                        {shop.deliverySettings.dineInEnabled && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('dine_in')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'dine_in'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Dine-In
                          </button>
                        )}
                      </div>

                      {/* Cart Items */}
                      <ul className="divide-y divide-slate-100">
                        {cart.map(({ product, quantity }) => (
                          <li key={product.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 truncate">
                                {product.name}
                              </div>
                              <div className="text-xs font-mono tabular-nums text-slate-500">
                                {formatINR(product.price)} × {quantity}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                                <button
                                  type="button"
                                  onClick={() => updateQty(product.id, -1)}
                                  aria-label={`Decrease quantity of ${product.name}`}
                                  className="px-2 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2 text-xs font-mono font-bold tabular-nums">
                                  {quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQty(product.id, 1)}
                                  aria-label={`Increase quantity of ${product.name}`}
                                  className="px-2 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => setCart((p) => p.filter((i) => i.product.id !== product.id))}
                                aria-label={`Remove ${product.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>

                      {/* Bill Summary */}
                      <dl className="pt-3 border-t border-slate-200 space-y-2 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Item subtotal</dt>
                          <dd className="font-mono tabular-nums text-slate-900">{formatINR(subtotal)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Delivery fee</dt>
                          <dd className={`font-mono tabular-nums ${deliveryCalc.deliveryFee === 0 ? 'text-[#0B6E4F] font-semibold' : 'text-slate-900'}`}>
                            {deliveryCalc.deliveryFee === 0 ? 'FREE' : formatINR(deliveryCalc.deliveryFee)}
                          </dd>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-slate-900 text-base">
                          <dt>To pay</dt>
                          <dd className="font-mono tabular-nums">
                            {formatINR(subtotal + deliveryCalc.deliveryFee)}
                          </dd>
                        </div>
                      </dl>

                      {!deliveryCalc.meetsMinOrder && (
                        <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Minimum order for Home Delivery is {formatINR(shop.deliverySettings.minOrderAmount)}. Add {formatINR(deliveryCalc.amountNeededForMinOrder)} more.
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

              {step === 'checkout' && (
                <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {checkoutError && (
                    <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">
                      {checkoutError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="chk-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      id="chk-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ananya Verma"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="chk-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number * (for updates &amp; loyalty points)
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="9876543210"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-slate-500"
                    />
                    {shop.loyaltySettings.enabled && normalizePhone(customerPhone).length === 0 && (
                      <p className="mt-1 text-[11px] text-slate-400">
                        Enter your 10-digit phone number to look up or earn loyalty points ({shop.loyaltySettings.pointsPer100} pts per ₹100).
                      </p>
                    )}
                  </div>

                  {fulfillmentType === 'home_delivery' && (
                    <div>
                      <label htmlFor="chk-addr" className="block text-xs font-semibold text-slate-700 mb-1">
                        Delivery Address *
                      </label>
                      <textarea
                        id="chk-addr"
                        rows={2}
                        required
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="Flat / House No., Street, Landmark"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
                      />
                    </div>
                  )}

                  {fulfillmentType === 'dine_in' && (
                    <div>
                      <label htmlFor="chk-table" className="block text-xs font-semibold text-slate-700 mb-1">
                        Table Number *
                      </label>
                      <input
                        id="chk-table"
                        type="text"
                        required
                        value={tableNumber}
                        onChange={(e) => setTableNumber(e.target.value)}
                        placeholder="e.g. 4"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-slate-500"
                      />
                    </div>
                  )}

                  {/* Loyalty Points Redemption Box */}
                  {shop.loyaltySettings.enabled && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <Gift className="w-4 h-4 text-[#0B6E4F]" aria-hidden="true" />
                          <span>Loyalty Rewards</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#0B6E4F] tabular-nums">
                          {availablePoints} pts available
                        </span>
                      </div>

                      {maxCheck.maxRedeemablePoints > 0 ? (
                        <>
                          <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <span>
                              Redeem up to {maxCheck.maxRedeemablePoints} pts (save{' '}
                              {formatINR(maxCheck.discountInr)})
                            </span>
                            <input
                              type="checkbox"
                              checked={redeemEnabled}
                              onChange={(e) => {
                                setRedeemEnabled(e.target.checked);
                                if (e.target.checked) setRequestedPoints(maxCheck.maxRedeemablePoints);
                              }}
                              className="w-4 h-4 accent-[#0B6E4F] cursor-pointer"
                            />
                          </label>
                          {redeemEnabled && (
                            <div className="flex items-center gap-3">
                              <input
                                type="range"
                                aria-label="Points to redeem"
                                min={shop.loyaltySettings.minPointsToRedeem}
                                max={maxCheck.maxRedeemablePoints}
                                value={effectiveRequestedPoints}
                                onChange={(e) => setRequestedPoints(Number(e.target.value))}
                                className="flex-1 accent-[#0B6E4F]"
                              />
                              <span className="font-mono text-xs font-bold text-slate-900 tabular-nums w-20 text-right">
                                -{formatINR(loyaltyCalc.discountInr)}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-[11px] text-emerald-800">
                          {availablePoints > 0
                            ? `Minimum ${shop.loyaltySettings.minPointsToRedeem} pts required to redeem.`
                            : `You will earn +${loyaltyCalc.pointsToEarn} pts on this order!`}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Payment Method */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800">Payment Method</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('upi')}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          paymentMethod === 'upi'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Pay via Shop UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cod')}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          paymentMethod === 'cod'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Cash on Delivery
                      </button>
                    </div>

                    {paymentMethod === 'upi' && (
                      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center gap-3">
                        <QRCodeImage value={upiUri} size={76} alt="UPI Payment QR" />
                        <div className="min-w-0 text-xs">
                          <div className="font-semibold text-slate-900">0% Commission Direct UPI</div>
                          <div className="font-mono text-slate-600 truncate mt-0.5">{shop.upiId}</div>
                          <div className="text-slate-500 mt-1">
                            Pay {formatINR(loyaltyCalc.finalPayable)} in any UPI app
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Final Payable Summary */}
                  <dl className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Subtotal</dt>
                      <dd className="font-mono tabular-nums">{formatINR(subtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Delivery</dt>
                      <dd className="font-mono tabular-nums">
                        {deliveryCalc.deliveryFee === 0 ? 'FREE' : formatINR(deliveryCalc.deliveryFee)}
                      </dd>
                    </div>
                    {loyaltyCalc.discountInr > 0 && (
                      <div className="flex justify-between text-[#0B6E4F] font-semibold">
                        <dt>Loyalty ({loyaltyCalc.redeemedPoints} pts)</dt>
                        <dd className="font-mono tabular-nums">-{formatINR(loyaltyCalc.discountInr)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-base text-slate-900">
                      <dt>Total Payable</dt>
                      <dd className="font-mono tabular-nums">{formatINR(loyaltyCalc.finalPayable)}</dd>
                    </div>
                    {loyaltyCalc.pointsToEarn > 0 && (
                      <div className="flex justify-between text-xs text-[#0B6E4F]">
                        <dt>Points you will earn</dt>
                        <dd className="font-mono tabular-nums font-semibold">+{loyaltyCalc.pointsToEarn} pts</dd>
                      </div>
                    )}
                  </dl>
                </form>
              )}

              {step === 'confirmed' && confirmedOrder && (
                <div className="py-6 text-center space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-[#0B6E4F] flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">Order Placed!</h3>
                    <p className="text-sm text-slate-500 mt-1">
                      Order ID:{' '}
                      <span className="font-mono font-bold text-slate-900">
                        {confirmedOrder.orderCode}
                      </span>
                    </p>
                  </div>

                  <div className="text-left rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer</span>
                      <span className="font-semibold text-slate-900">{confirmedOrder.customerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mode</span>
                      <span className="font-semibold text-slate-900 capitalize">
                        {confirmedOrder.fulfillmentType === 'dine_in'
                          ? `Dine-In (Table ${confirmedOrder.tableNumber})`
                          : confirmedOrder.fulfillmentType.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Amount</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatINR(confirmedOrder.totalAmount)}
                      </span>
                    </div>
                    {confirmedOrder.loyaltyPointsEarned > 0 && (
                      <div className="flex justify-between text-[#0B6E4F] font-semibold">
                        <span>Loyalty Points Earned</span>
                        <span className="font-mono tabular-nums">
                          +{confirmedOrder.loyaltyPointsEarned} pts
                        </span>
                      </div>
                    )}
                  </div>

                  <a
                    href={buildWhatsAppLink(
                      shop.phoneWhatsApp,
                      buildOrderMerchantWhatsAppMessage(confirmedOrder, shop)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-3 text-sm font-semibold text-white hover:bg-[#15803D]"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    Confirm on WhatsApp
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setStep('cart');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Continue Browsing
                  </button>
                </div>
              )}
            </div>

            {/* Sticky Drawer Footer */}
            {step === 'cart' && cart.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                <button
                  type="button"
                  disabled={!deliveryCalc.meetsMinOrder}
                  onClick={() => setStep('checkout')}
                  className="w-full h-12 rounded-xl text-sm font-bold text-white transition-colors disabled:bg-slate-300 cursor-pointer disabled:cursor-not-allowed"
                  style={deliveryCalc.meetsMinOrder ? { backgroundColor: shop.themeColor } : undefined}
                >
                  Proceed to Checkout · {formatINR(subtotal + deliveryCalc.deliveryFee)}
                </button>
              </div>
            )}

            {step === 'checkout' && (
              <div className="p-4 border-t border-slate-200 bg-white flex gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={() => setStep('cart')}
                  className="rounded-xl border border-slate-200 px-4 h-12 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={placingOrder}
                  className="flex-1 h-12 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-75 cursor-pointer"
                  style={{ backgroundColor: shop.themeColor }}
                >
                  {placingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Placing Order...
                    </>
                  ) : (
                    <>Place Order · {formatINR(loyaltyCalc.finalPayable)}</>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share Store Custom QR Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${shop.name} QR Code`}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 relative max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Share Store QR</h2>
                <p className="text-xs text-slate-500">
                  Scan or download to open {shop.name}
                  {tableNumberFromUrl ? ` (Table ${tableNumberFromUrl})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close QR modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <QRCodeCard
              value={getStorefrontUrl(shop.slug, tableNumberFromUrl)}
              label={tableNumberFromUrl ? `${shop.name} — Table ${tableNumberFromUrl}` : shop.name}
              sublabel={
                tableNumberFromUrl
                  ? 'Dine-In Menu · Auto-fills Table Number'
                  : shop.tagline
              }
              upiId={shop.upiId}
              design={
                shop.qrDesign
                  ? { ...getDefaultQRDesign(shop), ...shop.qrDesign }
                  : getDefaultQRDesign(shop)
              }
              size={180}
              downloadName={`${shop.slug}${tableNumberFromUrl ? `-table-${tableNumberFromUrl}` : ''}-qr.png`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
