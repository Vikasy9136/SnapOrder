import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Flame,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Play,
  ShieldCheck,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { sendOrderReceiptPdfEmail } from '../../services/receiptEmailService';
import { downloadOrderReceiptPdf } from '../../utils/receiptPdf';
import { SOUNDBOX_LANGUAGES, type SoundboxLanguage } from '../../utils/soundbox';
import type { Order, OrderStatus, Shop } from '../../types';
import {
  formatINR,
  getNextOrderStatus,
  getOrderStatusLabel,
  getStorefrontUrl,
} from '../../utils/commerce';
import { formatQueueCode, sortOrdersByQueueAndTime } from '../../utils/orderQueue';
import { buildGoogleMapsNavigationUrl, hasValidCoords } from '../../utils/geo';
import { getPaymentStatusMeta, isOrderPaymentPaid } from '../../utils/subscriptions';
import {
  formatTableBadgeLabel,
  isTableOrder,
  resolveEnableTableOrdering,
} from '../../utils/tableOrdering';
import {
  buildOrderStatusWhatsAppMessage,
  buildWaMeUrl,
  mapOrderStatusToWhatsAppUpdate,
} from '../../utils/whatsapp';

interface OrdersBoardTabProps {
  shop: Shop;
  orders: Order[];
  realtimeActive?: boolean;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onVerifyOrderPayment?: (orderId: string) => void;
  onRejectOrderPayment?: (orderId: string, note?: string) => void;
  onUpdateShop?: (shop: Shop) => void;
  soundboxEnabled?: boolean;
  soundboxLanguage?: SoundboxLanguage;
  soundboxUnlocked?: boolean;
  onToggleSoundbox?: (enabled: boolean) => void;
  onChangeSoundboxLanguage?: (lang: SoundboxLanguage) => void;
  onTestSoundbox?: () => void;
}

const BOARD_COLUMNS: OrderStatus[] = ['new', 'preparing', 'out_for_delivery', 'delivered'];

const COLUMN_DOT_CLASS: Record<OrderStatus, string> = {
  new: 'bg-[#FF6B00]',
  preparing: 'bg-amber-500',
  out_for_delivery: 'bg-blue-500',
  delivered: 'bg-[#0C831F]',
  cancelled: 'bg-slate-400',
};

export const OrdersBoardTab: React.FC<OrdersBoardTabProps> = ({
  shop,
  orders,
  realtimeActive = false,
  onUpdateOrderStatus,
  onVerifyOrderPayment,
  onRejectOrderPayment,
  onUpdateShop,
  soundboxEnabled = true,
  soundboxLanguage = 'hi-IN',
  soundboxUnlocked = true,
  onToggleSoundbox,
  onChangeSoundboxLanguage,
  onTestSoundbox,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [receiptEmailOpenId, setReceiptEmailOpenId] = useState<string | null>(null);
  const [receiptEmailDrafts, setReceiptEmailDrafts] = useState<Record<string, string>>({});
  const [receiptEmailSending, setReceiptEmailSending] = useState<Record<string, boolean>>({});
  const [receiptEmailFeedback, setReceiptEmailFeedback] = useState<
    Record<string, { sent: boolean; message: string }>
  >({});
  const [copiedUtrId, setCopiedUtrId] = useState<string | null>(null);
  const [rejectOpenId, setRejectOpenId] = useState<string | null>(null);
  const [rejectNoteDrafts, setRejectNoteDrafts] = useState<Record<string, string>>({});
  const busyModeOn = (shop.busyModeExtraMins || 0) > 0;

  const handleCopyUtr = async (orderId: string, utr: string) => {
    try {
      await navigator.clipboard.writeText(utr);
      setCopiedUtrId(orderId);
      window.setTimeout(() => setCopiedUtrId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSendReceiptPdf = async (order: Order, targetEmail?: string) => {
    const cleanEmail = (targetEmail || order.customerEmail || '').trim().toLowerCase();
    setReceiptEmailSending((p) => ({ ...p, [order.id]: true }));
    setReceiptEmailFeedback((p) => {
      const next = { ...p };
      delete next[order.id];
      return next;
    });
    try {
      const res = await sendOrderReceiptPdfEmail({
        order,
        shop,
        customerEmail: cleanEmail || undefined,
        sendToOwner: true,
      });
      setReceiptEmailFeedback((p) => ({
        ...p,
        [order.id]: res.sent
          ? {
              sent: true,
              message: `✅ Receipt PDF sent${cleanEmail ? ` to ${cleanEmail}` : shop.ownerEmail ? ` to ${shop.ownerEmail}` : ''}`,
            }
          : {
              sent: false,
              message: res.error || 'Could not send Receipt PDF email.',
            },
      }));
    } finally {
      setReceiptEmailSending((p) => ({ ...p, [order.id]: false }));
    }
  };

  const sortedOrders = useMemo(() => sortOrdersByQueueAndTime(orders), [orders]);

  const visibleOrders = useMemo(
    () =>
      statusFilter === 'all'
        ? sortedOrders
        : sortedOrders.filter((o) => o.status === statusFilter),
    [sortedOrders, statusFilter]
  );

  const renderOrderCard = (order: Order) => {
    const nextStatus = getNextOrderStatus(order.status);
    const hasTable = isTableOrder(order);
    const isDineIn = hasTable;
    const isDeliveryOrder = order.fulfillmentType === 'home_delivery' && !hasTable;
    const hasDeliveryGps = hasValidCoords(order.deliveryLat, order.deliveryLng);
    const googleMapsUrl = isDeliveryOrder
      ? buildGoogleMapsNavigationUrl({
          address: order.customerAddress,
          lat: order.deliveryLat,
          lng: order.deliveryLng,
        })
      : null;
    const paymentMeta = getPaymentStatusMeta(
      order.paymentStatus || (order.paymentMethod === 'upi' ? 'pending_verification' : 'cod_pending')
    );
    const isUpiPendingVerification =
      order.paymentMethod === 'upi' &&
      (order.paymentStatus === 'pending_verification' || !order.paymentStatus);
    const isUpiPaid =
      order.paymentMethod === 'upi' && isOrderPaymentPaid(order.paymentStatus);
    const canVerifyUtr = isUpiPendingVerification && Boolean(onVerifyOrderPayment);
    const storeUrl = getStorefrontUrl(shop.slug);
    const activeWaType = mapOrderStatusToWhatsAppUpdate(order);
    const waUrl = buildWaMeUrl(
      order.customerPhone,
      buildOrderStatusWhatsAppMessage(order, shop, activeWaType, storeUrl)
    );
    const waPaymentVerifiedUrl = isUpiPaid
      ? buildWaMeUrl(
          order.customerPhone,
          buildOrderStatusWhatsAppMessage(order, shop, 'payment_verified', storeUrl)
        )
      : null;
    const waPreparingUrl = buildWaMeUrl(
      order.customerPhone,
      buildOrderStatusWhatsAppMessage(order, shop, 'preparing', storeUrl)
    );
    const waDispatchUrl = buildWaMeUrl(
      order.customerPhone,
      buildOrderStatusWhatsAppMessage(order, shop, 'out_for_delivery', storeUrl)
    );
    const waDeliveredUrl = buildWaMeUrl(
      order.customerPhone,
      buildOrderStatusWhatsAppMessage(order, shop, 'delivered', storeUrl)
    );
    const timeLabel = new Date(order.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    return (
      <article
        key={order.id}
        className={`saas-card p-4 space-y-3 transition-colors ${
          isUpiPendingVerification
            ? 'border-amber-300 ring-1 ring-amber-200 bg-amber-50/20'
            : 'hover:border-[#FED7AA]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-1.5">
              {order.queuePosition && (
                <span className="inline-flex items-center rounded-md bg-[#111827] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                  {formatQueueCode(order.queuePosition)}
                </span>
              )}
              <span className="font-mono text-xs font-bold text-[#111827] tracking-tight">
                {order.orderCode}
              </span>
              {order.estimatedWaitMins && (
                <span className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                  <Clock className="w-2.5 h-2.5" aria-hidden="true" />~{order.estimatedWaitMins}m
                </span>
              )}
              {order.groupOrderId && (
                <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                  Split · #{order.groupOrderId}
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-[#111827] mt-0.5">{order.customerName}</div>
            <div className="mt-1 flex items-center flex-wrap gap-1.5 text-xs text-[#6B7280]">
              {hasTable ? (
                <span className="inline-flex items-center rounded-md border border-[#FED7AA] bg-[#FFF5EB] px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                  🍽️ {formatTableBadgeLabel(order.tableNumber || '')}
                </span>
              ) : order.fulfillmentType === 'self_pickup' ? (
                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  🏪 Pickup
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md border border-emerald-200 bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#065F46]">
                  🛵 Delivery
                </span>
              )}
              <span>· {timeLabel}</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono text-sm font-extrabold text-[#111827] tabular-nums">
              {formatINR(order.totalAmount)}
            </div>
            <div className="text-[11px] font-semibold text-[#6B7280]">
              {order.paymentMethod === 'upi' ? 'Dynamic UPI' : 'COD'}
            </div>
          </div>
        </div>

        {isDeliveryOrder && (order.customerAddress?.trim() || googleMapsUrl) && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-2">
            <div className="flex items-start gap-2 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#065F46]">
                    Delivery Address
                  </span>
                  {hasDeliveryGps && (
                    <span className="inline-flex items-center rounded-full bg-white border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-[#0C831F]">
                      GPS Pinned
                    </span>
                  )}
                </div>
                {order.customerAddress?.trim() && (
                  <p className="text-xs text-[#111827] leading-snug break-words mt-0.5">
                    {order.customerAddress}
                  </p>
                )}
              </div>
            </div>
            {googleMapsUrl && (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-[#0a6b19] px-3 py-2 text-xs font-bold text-white transition-colors"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Navigate in Google Maps
              </a>
            )}
          </div>
        )}

        {isUpiPendingVerification ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 text-white px-2.5 py-0.5 text-[10px] font-bold animate-pulse">
                ⏳ Verify UTR
              </span>
              <span className="font-mono text-xs font-extrabold text-amber-950 tabular-nums">
                {formatINR(order.totalAmount)}
              </span>
            </div>

            {order.utrNumber ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    12-Digit UTR
                  </div>
                  <div className="font-mono text-xs font-extrabold text-[#111827] tracking-wider tabular-nums">
                    {order.utrNumber}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyUtr(order.id, order.utrNumber!)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 shrink-0 cursor-pointer"
                >
                  {copiedUtrId === order.id ? (
                    <>
                      <Check className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      Copy UTR
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-[11px] font-medium text-amber-900">
                No UTR attached yet. Confirm in your UPI app before accepting.
              </p>
            )}

            {canVerifyUtr && (
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRejectOpenId(null);
                    onVerifyOrderPayment?.(order.id);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-[#0a6b19] px-3 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ✅ Verify &amp; Confirm Paid
                </button>
                {onRejectOrderPayment && (
                  <button
                    type="button"
                    onClick={() =>
                      setRejectOpenId((prev) => (prev === order.id ? null : order.id))
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-700 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ❌ Reject / Wrong UTR
                  </button>
                )}
              </div>
            )}

            {rejectOpenId === order.id && onRejectOrderPayment && (
              <div className="rounded-lg border border-red-200 bg-white p-2.5 space-y-2">
                <label
                  htmlFor={`reject-note-${order.id}`}
                  className="block text-[10px] font-bold text-red-700"
                >
                  Optional rejection note for customer follow-up
                </label>
                <input
                  id={`reject-note-${order.id}`}
                  type="text"
                  value={rejectNoteDrafts[order.id] ?? ''}
                  onChange={(e) =>
                    setRejectNoteDrafts((p) => ({ ...p, [order.id]: e.target.value }))
                  }
                  placeholder="e.g. Payment not received for this UTR"
                  className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-red-400"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onRejectOrderPayment(order.id, rejectNoteDrafts[order.id]);
                      setRejectOpenId(null);
                    }}
                    className="flex-1 rounded-md bg-red-600 hover:bg-red-700 text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                  >
                    Confirm Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectOpenId(null)}
                    className="rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${paymentMeta.className}`}
            >
              {paymentMeta.label}
            </span>
            {order.utrNumber && (
              <span className="font-mono text-[11px] text-[#4B5563] tabular-nums">
                UTR: {order.utrNumber}
              </span>
            )}
          </div>
        )}

        {order.paymentStatus === 'rejected' && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 space-y-2">
            <div className="text-[11px] font-semibold text-red-700">
              {order.paymentRejectionNote || 'UTR rejected — please contact customer to confirm payment.'}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`tel:${order.customerPhone}`}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[10px] font-bold text-red-700 hover:bg-red-100"
              >
                <Phone className="w-3 h-3" aria-hidden="true" />
                Call Customer
              </a>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-[#0C831F] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#0a6b19]"
              >
                <MessageCircle className="w-3 h-3" aria-hidden="true" />
                WhatsApp
              </a>
            </div>
          </div>
        )}

        <ul className="border-t border-slate-100 pt-2.5 space-y-1 text-xs text-[#4B5563]">
          {order.items.map((item, idx) => (
            <li key={`${order.id}-${item.productId}-${idx}`} className="flex justify-between gap-2">
              <span className="truncate">
                {item.quantity}x {item.name}
                {item.variantLabel && !item.name.toLowerCase().includes(item.variantLabel.toLowerCase())
                  ? ` (${item.variantLabel})`
                  : ''}
              </span>
              <span className="font-mono tabular-nums text-[#6B7280] shrink-0">
                {formatINR(item.price * item.quantity)}
              </span>
            </li>
          ))}
        </ul>

        {(order.loyaltyPointsRedeemed > 0 || order.loyaltyPointsEarned > 0) && (
          <div className="text-[11px] text-[#0C831F] font-semibold">
            {order.loyaltyPointsRedeemed > 0 && `Redeemed ${order.loyaltyPointsRedeemed} pts (-${formatINR(order.loyaltyDiscount)}) · `}
            Earned +{order.loyaltyPointsEarned} pts
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
          {nextStatus ? (
            <button
              type="button"
              onClick={() => onUpdateOrderStatus(order.id, nextStatus)}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#111827] px-3 py-2 text-xs font-semibold text-white hover:bg-[#FF6B00] transition-colors cursor-pointer"
            >
              {getOrderStatusLabel(nextStatus, isDineIn)}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0C831F] py-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Completed
              {order.stockDeducted && !order.stockRestored && (
                <span className="text-[10px] font-medium text-slate-500">· Stock Deducted</span>
              )}
            </span>
          )}
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#0C831F] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#0a6b19] transition-colors whitespace-nowrap"
            aria-label={`Send WhatsApp update to ${order.customerName}`}
            title="Send 1-Tap WhatsApp Status Update"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">WhatsApp</span>
          </a>
        </div>

        {/* 1-Tap Quick WhatsApp Status Shortcuts */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <a
            href={waPreparingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-[#065F46]"
          >
            👨‍🍳 Preparing
          </a>
          <a
            href={waDispatchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-[#065F46]"
          >
            {isDineIn ? '🍽️ Ready' : order.fulfillmentType === 'self_pickup' ? '🛍️ Pickup' : '🛵 On Way'}
          </a>
          <a
            href={waDeliveredUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-[#065F46]"
          >
            🎉 Delivered
          </a>
          {waPaymentVerifiedUrl && (
            <a
              href={waPaymentVerifiedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#0C831F] hover:bg-emerald-100"
            >
              ✅ Paid
            </a>
          )}
          <button
            type="button"
            onClick={() => downloadOrderReceiptPdf(order, shop)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#FED7AA] hover:text-[#FF6B00] cursor-pointer"
            title="Download Receipt PDF"
          >
            <Download className="w-2.5 h-2.5" aria-hidden="true" />
            PDF
          </button>
          <button
            type="button"
            onClick={() =>
              setReceiptEmailOpenId((prev) => (prev === order.id ? null : order.id))
            }
            className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-[#FFF5EB] px-2 py-0.5 text-[10px] font-bold text-[#C2410C] hover:bg-orange-100 cursor-pointer"
            title="Email Receipt PDF attachment"
          >
            <Mail className="w-2.5 h-2.5" aria-hidden="true" />
            Email PDF
          </button>
        </div>

        {receiptEmailOpenId === order.id && (
          <div className="rounded-xl border border-orange-200 bg-[#FFFBF7] p-2.5 space-y-2">
            <label
              htmlFor={`receipt-email-${order.id}`}
              className="block text-[10px] font-bold text-slate-700"
            >
              Send Receipt PDF to Customer (also copies store owner)
            </label>
            <div className="flex gap-1.5">
              <input
                id={`receipt-email-${order.id}`}
                type="email"
                value={receiptEmailDrafts[order.id] ?? order.customerEmail ?? ''}
                onChange={(e) =>
                  setReceiptEmailDrafts((p) => ({ ...p, [order.id]: e.target.value }))
                }
                placeholder="customer@example.com (optional)"
                className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-[#FF6B00]"
              />
              <button
                type="button"
                disabled={receiptEmailSending[order.id]}
                onClick={() =>
                  void handleSendReceiptPdf(
                    order,
                    receiptEmailDrafts[order.id] ?? order.customerEmail
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-2.5 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {receiptEmailSending[order.id] ? (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="w-3 h-3" aria-hidden="true" />
                )}
                Send
              </button>
            </div>
          </div>
        )}

        {receiptEmailFeedback[order.id] && (
          <p
            className={`text-[11px] rounded-lg px-2.5 py-1.5 border break-words ${
              receiptEmailFeedback[order.id].sent
                ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46] font-semibold'
                : 'bg-red-50 border-red-200 text-red-700 font-mono'
            }`}
          >
            {receiptEmailFeedback[order.id].message}
          </p>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-bold text-[#111827] font-display">Live Orders Board</h2>
            {realtimeActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                <span className="w-2 h-2 rounded-full bg-[#0C831F] animate-pulse" aria-hidden="true" />
                Live Sync
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Track incoming storefront orders and send 1-tap WhatsApp updates to customers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUpdateShop && (
            <button
              type="button"
              onClick={() =>
                onUpdateShop({
                  ...shop,
                  busyModeExtraMins: busyModeOn ? 0 : 15,
                })
              }
              aria-pressed={busyModeOn}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                busyModeOn
                  ? 'bg-[#FF6B00] border-[#FF6B00] text-white hover:bg-[#E65A00]'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-[#FED7AA] hover:text-[#FF6B00]'
              }`}
              title="Add 15 minutes to new customer wait-time estimates during peak rush"
            >
              <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {busyModeOn ? 'Busy Mode ON (+15m)' : 'Busy Mode (+15 min)'}
            </button>
          )}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {/* Multilingual UPI Soundbox / Voice Alert Bar */}
      {onToggleSoundbox && onChangeSoundboxLanguage && onTestSoundbox && (
        <div className="space-y-2">
          <div className="saas-card px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onToggleSoundbox(!soundboxEnabled)}
                aria-pressed={soundboxEnabled}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  soundboxEnabled
                    ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46] hover:bg-emerald-100'
                    : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {soundboxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                {soundboxEnabled ? '🔊 Soundbox Alert: ON' : 'Soundbox Alert: OFF'}
              </button>
              <span className="text-xs text-slate-500 hidden sm:inline">
                Speaks incoming UPI payments aloud just like a Soundbox.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="board-soundbox-lang" className="sr-only">
                Soundbox Language
              </label>
              <select
                id="board-soundbox-lang"
                value={soundboxLanguage}
                onChange={(e) => onChangeSoundboxLanguage(e.target.value as SoundboxLanguage)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#FF6B00] cursor-pointer"
              >
                {SOUNDBOX_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onTestSoundbox()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] hover:bg-[#FF6B00] text-white px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                Test Soundbox
              </button>
            </div>
          </div>

          {soundboxEnabled && !soundboxUnlocked && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] px-3.5 py-2 text-xs text-[#9A3412]">
              <span className="font-medium">
                Tap anywhere or click Enable Soundbox to hear live payment alerts.
              </span>
              <button
                type="button"
                onClick={() => onTestSoundbox()}
                className="rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-3 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                Enable Soundbox
              </button>
            </div>
          )}
        </div>
      )}

      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {BOARD_COLUMNS.map((colStatus) => {
            const colOrders = sortedOrders.filter((o) => o.status === colStatus);
            const colTitle =
              colStatus === 'out_for_delivery' && resolveEnableTableOrdering(shop)
                ? 'Out / Ready'
                : getOrderStatusLabel(colStatus, false);
            return (
              <section key={colStatus} className="space-y-3">
                <div className="flex items-center justify-between px-1 pb-2.5 border-b border-slate-200">
                  <h3 className="inline-flex items-center gap-2 text-xs font-bold text-[#111827]">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${COLUMN_DOT_CLASS[colStatus]}`}
                      aria-hidden="true"
                    />
                    {colTitle}
                  </h3>
                  <span className="font-mono text-[11px] font-semibold text-[#4B5563] bg-white border border-slate-200 rounded-full px-2 py-0.5 tabular-nums">
                    {colOrders.length}
                  </span>
                </div>
                {colOrders.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 p-6 text-center text-xs text-slate-400">
                    No orders
                  </div>
                ) : (
                  <div className="space-y-3">{colOrders.map(renderOrderCard)}</div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['all', ...BOARD_COLUMNS] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'all' ? `All (${sortedOrders.length})` : getOrderStatusLabel(st)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleOrders.map(renderOrderCard)}
          </div>
        </div>
      )}
    </div>
  );
};
