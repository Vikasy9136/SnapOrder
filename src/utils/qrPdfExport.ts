import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import type { QrCodeRecord } from '../types';
import { buildQrRedirectUrl } from './qrInventory';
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

export type QrSheetLayout = 'standee_9' | 'sticker_16';

/**
 * Exports a crisp, print-ready A4 PDF sheet styled in SnapOrder Orange (#FF6B00)
 * and Emerald Green (#0C831F), containing scannable unique QR codes and readable
 * short codes underneath for acrylic standee / sticker printing.
 */
export async function exportQrBatchPdf(params: {
  items: QrCodeRecord[];
  siteBaseUrl?: string;
  title?: string;
  layout?: QrSheetLayout;
}): Promise<void> {
  const brand = getPlatformSettingsSnapshot();
  const brandName = brand.brandName || 'SnapOrder';
  const [pr, pg, pb] = hexToRgb(brand.primaryColor, [255, 107, 0]);
  const [sr, sg, sb] = hexToRgb(brand.secondaryColor, [12, 131, 31]);
  const { items, siteBaseUrl, title = `${brandName} Pre-Printed QR Sheet`, layout = 'standee_9' } = params;
  if (items.length === 0) {
    throw new Error('No QR codes selected to export.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 18;
  const marginBottom = 12;
  const gap = 5;

  const cols = layout === 'sticker_16' ? 4 : 3;
  const rows = layout === 'sticker_16' ? 4 : 3;
  const perPage = cols * rows;

  const cardW = (pageW - marginX * 2 - gap * (cols - 1)) / cols;
  const cardH = (pageH - marginTop - marginBottom - gap * (rows - 1)) / rows;

  for (let i = 0; i < items.length; i += 1) {
    const pageIndex = Math.floor(i / perPage);
    const posInPage = i % perPage;

    if (posInPage === 0) {
      if (pageIndex > 0) doc.addPage();
      // Header bar
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(pr, pg, pb);
      doc.text(brandName.toUpperCase(), marginX, 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`${title}  ·  Page ${pageIndex + 1}`, marginX + Math.max(26, brandName.length * 2.5 + 8), 11);
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 14, pageW - marginX, 14);
    }

    const item = items[i];
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (cardW + gap);
    const y = marginTop + row * (cardH + gap);

    // Outer standee card border (dashed feel / clean print cut border)
    doc.setDrawColor(254, 215, 170);
    doc.setLineWidth(0.5);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 3.5, 3.5, 'FD');

    // Top Brand Strip
    doc.setFillColor(pr, pg, pb);
    doc.roundedRect(x, y, cardW, layout === 'sticker_16' ? 9 : 12, 3.5, 3.5, 'F');
    doc.rect(x, y + (layout === 'sticker_16' ? 5 : 8), cardW, 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(layout === 'sticker_16' ? 8.5 : 10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(brandName, x + cardW / 2, y + (layout === 'sticker_16' ? 6 : 8), {
      align: 'center',
    });

    // Secondary CTA line
    const ctaY = y + (layout === 'sticker_16' ? 14 : 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(layout === 'sticker_16' ? 6.5 : 8);
    doc.setTextColor(sr, sg, sb);
    doc.text('SCAN TO ORDER', x + cardW / 2, ctaY, { align: 'center' });

    // Generate high-contrast scannable QR image
    const qrUrl = buildQrRedirectUrl(item.code, siteBaseUrl);
    const qrDataUrl = await QRCode.toDataURL(qrUrl, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 420,
      color: {
        dark: '#111827',
        light: '#FFFFFF',
      },
    });

    const maxQrSize = Math.min(cardW - 10, cardH - (layout === 'sticker_16' ? 28 : 38));
    const qrX = x + (cardW - maxQrSize) / 2;
    const qrY = ctaY + 3;

    // Subtle emerald framing box around QR
    doc.setDrawColor(167, 243, 208);
    doc.setLineWidth(0.4);
    doc.roundedRect(qrX - 1.5, qrY - 1.5, maxQrSize + 3, maxQrSize + 3, 2, 2, 'S');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, maxQrSize, maxQrSize);

    // Readable short code badge underneath QR
    const badgeW = Math.min(cardW - 10, layout === 'sticker_16' ? 30 : 38);
    const badgeH = layout === 'sticker_16' ? 6.5 : 8;
    const badgeX = x + (cardW - badgeW) / 2;
    const badgeY = y + cardH - (layout === 'sticker_16' ? 11.5 : 15);

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(sr, sg, sb);
    doc.setLineWidth(0.35);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(layout === 'sticker_16' ? 8.5 : 10.5);
    doc.setTextColor(6, 95, 70);
    doc.text(item.code, x + cardW / 2, badgeY + badgeH - 2, { align: 'center' });

    // Subtle batch / footer caption
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    const defaultHost = brand.websiteUrl
      ? brand.websiteUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
      : brand.supportPhone || brand.supportEmail || 'snaporder.ai.studio';
    const footText = item.tableNumber
      ? `Table: ${item.tableNumber}`
      : item.batchName
      ? item.batchName
      : defaultHost;
    doc.text(footText, x + cardW / 2, y + cardH - 2.6, { align: 'center' });
  }

  const safeTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'snaporder-qr-sheet';
  doc.save(`${safeTitle}.pdf`);
}
