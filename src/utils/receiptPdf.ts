import { jsPDF } from 'jspdf';
import type { Order, Shop } from '../types';
import { formatQueueCode } from './orderQueue';
import { getPaymentStatusMeta } from './subscriptions';
import { formatTableBadgeLabel, isTableOrder } from './tableOrdering';
import { getPlatformSettingsSnapshot } from '../contexts/PlatformSettingsContext';

function hexToRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Formats INR using "Rs." prefix for built-in PDF Helvetica font compatibility
 * (the ₹ glyph renders as a blank box in standard PDF Type1 fonts).
 */
export function formatInrPdf(amount: number): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  return `Rs. ${safe.toLocaleString('en-IN')}`;
}

export function buildReceiptFilename(orderCode: string): string {
  const brand = getPlatformSettingsSnapshot()
    .brandName.replace(/[^a-zA-Z0-9]+/g, '')
    .slice(0, 24) || 'SnapOrder';
  const safe = String(orderCode || 'ORDER')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'ORDER';
  return `${brand}-Receipt-${safe}.pdf`;
}

export function getReceiptOrderDateLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso || '-';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function getFulfillmentSummary(order: Order): string {
  if (isTableOrder(order)) {
    return `Dine-In (${formatTableBadgeLabel(order.tableNumber || '')})`;
  }
  if (order.fulfillmentType === 'self_pickup') return 'Self-Pickup';
  return 'Home Delivery';
}

function wrapText(doc: jsPDF, text: string, maxWidth: number): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  return doc.splitTextToSize(clean, maxWidth) as string[];
}

export function buildOrderReceiptPdf(
  order: Order,
  shop: Pick<
    Shop,
    'name' | 'slug' | 'address' | 'area' | 'city' | 'pincode' | 'phoneWhatsApp' | 'ownerPhone' | 'upiId'
  > & { gstNumber?: string }
): jsPDF {
  // Compact mobile-friendly invoice width (148mm = A5 width) with dynamic height
  // so multi-item orders never clip or split awkwardly on 375px phones.
  const pageWidth = 148;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const estimatedHeight = Math.max(
    185,
    132 + order.items.length * 10 + (order.customerAddress ? 14 : 0) + (order.notes ? 14 : 0)
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageWidth, estimatedHeight],
    compress: true,
  });

  // Global Brand Settings Header Band
  const brand = getPlatformSettingsSnapshot();
  const [pr, pg, pb] = hexToRgb(brand.primaryColor, [255, 107, 0]);
  doc.setFillColor(pr, pg, pb);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(brand.brandName || 'SnapOrder', marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('CUSTOMER TAX INVOICE / ORDER RECEIPT', marginX, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`#${order.orderCode}`, pageWidth - marginX, 12, { align: 'right' });

  const queueCode = formatQueueCode(order.queuePosition);
  if (queueCode) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Queue ${queueCode}`, pageWidth - marginX, 18, { align: 'right' });
  }

  let y = 34;

  // Store Details Block
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(shop.name || 'SnapOrder Store', marginX, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 99);

  const addressParts = [shop.address, shop.area, shop.city, shop.pincode]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  if (addressParts.length > 0) {
    const addrLines = wrapText(doc, addressParts.join(', '), contentWidth);
    doc.text(addrLines, marginX, y);
    y += addrLines.length * 4;
  }

  const storePhone = (shop.phoneWhatsApp || shop.ownerPhone || '').trim();
  const metaLineParts: string[] = [];
  if (storePhone) metaLineParts.push(`Phone: ${storePhone}`);
  if (shop.upiId) metaLineParts.push(`UPI: ${shop.upiId}`);
  if (metaLineParts.length > 0) {
    doc.text(metaLineParts.join('  |  '), marginX, y);
    y += 4.2;
  }
  if (shop.gstNumber && shop.gstNumber.trim()) {
    doc.text(`GSTIN: ${shop.gstNumber.trim().toUpperCase()}`, marginX, y);
    y += 4.2;
  }

  y += 2;
  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Order Meta Card
  doc.setFillColor(249, 250, 251);
  doc.roundedRect(marginX, y - 3, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setDrawColor(229, 231, 235);
  doc.roundedRect(marginX, y - 3, contentWidth, 24, 2.5, 2.5, 'S');

  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.text('DATE & TIME (IST)', marginX + 4, y + 2);
  doc.text('ORDER MODE', marginX + contentWidth / 2, y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text(getReceiptOrderDateLabel(order.createdAt), marginX + 4, y + 6.8);
  doc.text(getFulfillmentSummary(order), marginX + contentWidth / 2, y + 6.8);

  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.text('CUSTOMER', marginX + 4, y + 12.6);
  doc.text('PAYMENT STATUS', marginX + contentWidth / 2, y + 12.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  const custSummary = `${order.customerName || 'Customer'}${
    order.customerPhone ? ` (${order.customerPhone})` : ''
  }`;
  doc.text(wrapText(doc, custSummary, contentWidth / 2 - 6).slice(0, 1), marginX + 4, y + 17.4);

  const paymentMeta = getPaymentStatusMeta(
    order.paymentStatus || (order.paymentMethod === 'upi' ? 'pending_verification' : 'cod_pending')
  );
  doc.setTextColor(12, 131, 31);
  doc.setFont('helvetica', 'bold');
  doc.text(paymentMeta.label, marginX + contentWidth / 2, y + 17.4);

  y += 27;

  // Delivery address / Table info / Special notes
  if (order.fulfillmentType === 'home_delivery' && order.customerAddress) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text('DELIVERY ADDRESS', marginX, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(31, 41, 55);
    const lines = wrapText(doc, order.customerAddress, contentWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 4 + 2;
  }

  // Payment method & UTR line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 65, 81);
  const paymentMethodLine =
    order.paymentMethod === 'upi'
      ? `Payment Mode: Direct UPI${order.utrNumber ? `  |  UTR: ${order.utrNumber}` : ' (UTR Pending)'}`
      : 'Payment Mode: Cash on Delivery (COD)';
  doc.text(paymentMethodLine, marginX, y);
  y += 6;

  // Items Table Header
  doc.setFillColor(17, 24, 39);
  doc.rect(marginX, y - 4, contentWidth, 7.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('ITEM', marginX + 2.5, y + 1);
  doc.text('QTY', pageWidth - marginX - 38, y + 1, { align: 'right' });
  doc.text('RATE', pageWidth - marginX - 20, y + 1, { align: 'right' });
  doc.text('AMOUNT', pageWidth - marginX - 2.5, y + 1, { align: 'right' });
  y += 7.5;

  // Item Rows
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  order.items.forEach((item, idx) => {
    const lineName = item.unit ? `${item.name} (${item.unit})` : item.name;
    const nameLines = wrapText(doc, lineName, contentWidth - 46);
    const rowHeight = Math.max(6.5, nameLines.length * 4.2 + 2);

    if (idx % 2 === 1) {
      doc.setFillColor(249, 250, 251);
      doc.rect(marginX, y - 3.6, contentWidth, rowHeight, 'F');
    }

    doc.setTextColor(17, 24, 39);
    doc.text(nameLines, marginX + 2.5, y + 0.3);
    doc.text(String(item.quantity), pageWidth - marginX - 38, y + 0.3, { align: 'right' });
    doc.text(formatInrPdf(item.price), pageWidth - marginX - 20, y + 0.3, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatInrPdf(item.price * item.quantity), pageWidth - marginX - 2.5, y + 0.3, {
      align: 'right',
    });
    doc.setFont('helvetica', 'normal');
    y += rowHeight;
  });

  // Totals Divider
  doc.setDrawColor(209, 213, 219);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5.5;

  const drawTotalRow = (label: string, value: string, opts?: { bold?: boolean; green?: boolean }) => {
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.bold ? 10.5 : 8.8);
    if (opts?.green) {
      doc.setTextColor(12, 131, 31);
    } else if (opts?.bold) {
      doc.setTextColor(17, 24, 39);
    } else {
      doc.setTextColor(75, 85, 99);
    }
    doc.text(label, pageWidth - marginX - 42, y, { align: 'right' });
    doc.text(value, pageWidth - marginX - 2.5, y, { align: 'right' });
    y += opts?.bold ? 6.5 : 5;
  };

  drawTotalRow('Subtotal', formatInrPdf(order.subtotal));
  if (order.deliveryFee > 0) {
    drawTotalRow('Delivery Fee', formatInrPdf(order.deliveryFee));
  }
  if (order.loyaltyDiscount > 0) {
    drawTotalRow(
      `Loyalty Discount (${order.loyaltyPointsRedeemed} pts)`,
      `-${formatInrPdf(order.loyaltyDiscount)}`,
      { green: true }
    );
  }

  doc.setDrawColor(255, 107, 0);
  doc.setLineWidth(0.5);
  doc.line(pageWidth - marginX - 66, y - 2, pageWidth - marginX, y - 2);
  y += 3;

  drawTotalRow('GRAND TOTAL', formatInrPdf(order.totalAmount), { bold: true });

  if (order.loyaltyPointsEarned > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(12, 131, 31);
    doc.text(
      `Loyalty points earned on this order: +${order.loyaltyPointsEarned} pts`,
      marginX,
      y + 1
    );
    y += 6;
  }

  if (order.notes && order.notes.trim()) {
    y += 2;
    doc.setFillColor(255, 245, 235);
    doc.setDrawColor(254, 215, 170);
    const noteLines = wrapText(doc, `Order Note: ${order.notes.trim()}`, contentWidth - 8);
    const boxH = Math.max(9, noteLines.length * 4 + 4);
    doc.roundedRect(marginX, y - 3, contentWidth, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(154, 52, 18);
    doc.text(noteLines, marginX + 4, y + 1.5);
    y += boxH + 3;
  }

  // Footer
  const footerY = Math.max(y + 6, estimatedHeight - 13);
  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.3);
  doc.line(marginX, footerY - 5, pageWidth - marginX, footerY - 5);

  const [sr, sg, sb] = hexToRgb(brand.secondaryColor, [12, 131, 31]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(sr, sg, sb);
  doc.text(
    `Thank you for ordering directly — 0% Commission via ${brand.brandName || 'SnapOrder'}!`,
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(107, 114, 128);
  const supportLineParts = [
    brand.supportEmail ? `Support: ${brand.supportEmail}` : '',
    brand.supportPhone ? brand.supportPhone : '',
    brand.developerCreditText || '',
  ].filter(Boolean);
  doc.text(
    supportLineParts.length > 0
      ? supportLineParts.join('  |  ')
      : 'This is a computer-generated order receipt. No signature required.',
    pageWidth / 2,
    footerY + 4.2,
    { align: 'center' }
  );

  return doc;
}

export function generateOrderReceiptPdfBase64(
  order: Order,
  shop: Pick<
    Shop,
    'name' | 'slug' | 'address' | 'area' | 'city' | 'pincode' | 'phoneWhatsApp' | 'ownerPhone' | 'upiId'
  > & { gstNumber?: string }
): { base64: string; filename: string; dataUri: string } {
  const doc = buildOrderReceiptPdf(order, shop);
  const filename = buildReceiptFilename(order.orderCode);
  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : '';
  return { base64, filename, dataUri };
}

export function downloadOrderReceiptPdf(
  order: Order,
  shop: Pick<
    Shop,
    'name' | 'slug' | 'address' | 'area' | 'city' | 'pincode' | 'phoneWhatsApp' | 'ownerPhone' | 'upiId'
  > & { gstNumber?: string }
): { filename: string } {
  const doc = buildOrderReceiptPdf(order, shop);
  const filename = buildReceiptFilename(order.orderCode);
  doc.save(filename);
  return { filename };
}

export function buildReceiptShareMessage(
  order: Order,
  shop: Pick<Shop, 'name' | 'slug'>,
  storeUrl: string
): string {
  const paymentText =
    order.paymentMethod === 'upi'
      ? `UPI${order.utrNumber ? ` (UTR: ${order.utrNumber})` : ''}`
      : 'Cash on Delivery';
  const lines = [
    `Receipt for Order *#${order.orderCode}* — *${shop.name}*`,
    `Total: *Rs. ${Math.round(order.totalAmount).toLocaleString('en-IN')}* (${paymentText})`,
    `Items: ${order.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
    `Track / Reorder: ${storeUrl}`,
  ];
  return lines.join('\n');
}

export const RECEIPT_RETENTION_DAYS = 30;
const RECEIPT_RETENTION_MS = RECEIPT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/**
 * Returns true when an order's stored PDF receipt has been cleared by the
 * 30-day cleanup job OR when the order is older than 30 days with no active
 * stored `receiptUrl`.
 */
export function isOrderReceiptExpired(
  order: Pick<Order, 'createdAt' | 'receiptUrl' | 'receiptExpired'>,
  nowMs: number = Date.now()
): boolean {
  if (order.receiptExpired === true) return true;
  const createdMs = Date.parse(order.createdAt);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs > RECEIPT_RETENTION_MS && !order.receiptUrl;
}

