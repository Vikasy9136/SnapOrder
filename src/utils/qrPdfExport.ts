import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import type { QrCodeRecord, TableQrRecord } from '../types';
import { buildQrRedirectUrl } from './qrInventory';
import { buildTableQrFilename, buildTableQrRedirectUrl } from './tableQr';
import { getPlatformSettingsSnapshot } from '../contexts/PlatformSettingsContext';
import {
  DEFAULT_APP_LOGO_URL,
  DEFAULT_FULL_LOGO_URL,
  OFFICIAL_BRAND_TAGLINE,
} from './platformSettings';
import {
  buildSimpleQrFilename,
  buildStandeeFooterLines,
  buildStandeePdfFilename,
  getStandeeGridConfig,
  isSafeStandeeLogoUrl,
  STANDEE_ACCEPTED_PAYMENTS,
  STANDEE_ACTION_BADGE,
  STANDEE_ACTION_TITLE,
  STANDEE_SCAN_HINT,
  STANDEE_TAGLINE_COMPACT,
  type QrSheetLayout,
  type QrStandeeMode,
  type QrStandeeTheme,
} from './qrStandee';
import { rasterizeUpiStripToPngDataUrl } from './upiBadgeSvg';

export type { QrSheetLayout, QrStandeeMode, QrStandeeTheme };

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
 * Loads an image URL (remote URL, relative path, or dataURL) and normalizes it into
 * a crisp high-resolution PNG dataURL via canvas so jsPDF renders it with zero CORS errors
 * and full support for SVG / WebP / JPEG / PNG logos.
 */
async function loadImageAsPngDataUrl(rawUrl?: string | null): Promise<string | null> {
  if (!isSafeStandeeLogoUrl(rawUrl)) return null;
  const url = String(rawUrl).trim();
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const rasterizeToPng = (src: string, useCrossOrigin: boolean): Promise<string | null> =>
    new Promise((resolve) => {
      const img = new Image();
      if (useCrossOrigin && !src.startsWith('data:') && !src.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      const timer = window.setTimeout(() => resolve(null), 5000);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const naturalW = img.naturalWidth || 256;
          const naturalH = img.naturalHeight || 256;
          const targetMax = 384;
          const scale = Math.min(1, targetMax / Math.max(naturalW, naturalH));
          const w = Math.max(1, Math.round(naturalW * scale));
          const h = Math.max(1, Math.round(naturalH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });

  // Fast path for already-inlined data URLs
  if (url.startsWith('data:')) {
    return rasterizeToPng(url, false);
  }

  // First try fetch -> Blob -> ObjectURL (avoids tainted canvas when CORS headers are present)
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.type.startsWith('image/')) {
        const objectUrl = URL.createObjectURL(blob);
        try {
          const png = await rasterizeToPng(objectUrl, false);
          if (png) return png;
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    }
  } catch {
    // Fallback to direct Image element with anonymous crossOrigin
  }

  return rasterizeToPng(url, true);
}

function drawCornerBrackets(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  rgb: [number, number, number],
  lineWidth: number
): void {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  doc.setLineWidth(lineWidth);
  doc.setLineDashPattern([], 0);

  // Top-left
  doc.line(x, y + len, x, y);
  doc.line(x, y, x + len, y);
  // Top-right
  doc.line(x + w - len, y, x + w, y);
  doc.line(x + w, y, x + w, y + len);
  // Bottom-left
  doc.line(x, y + h - len, x, y + h);
  doc.line(x, y + h, x + len, y + h);
  // Bottom-right
  doc.line(x + w - len, y + h, x + w, y + h);
  doc.line(x + w, y + h, x + w, y + h - len);
}

function truncateToFit(doc: jsPDF, text: string, maxWidthMm: number): string {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (doc.getTextWidth(clean) <= maxWidthMm) return clean;
  let out = clean;
  while (out.length > 2 && doc.getTextWidth(`${out}…`) > maxWidthMm) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export interface ExportQrBatchPdfParams {
  items: QrCodeRecord[];
  siteBaseUrl?: string;
  layout?: QrSheetLayout;
  mode?: QrStandeeMode;
  theme?: QrStandeeTheme;
  customStoreName?: string;
  customStoreLogoUrl?: string | null;
  /** Optional direct URL override (e.g. storefront link for custom single standees with no bulk QR record). */
  qrUrlOverride?: string;
  /** Optional clean badge text below the QR instead of an 8-char inventory code. */
  badgeTextOverride?: string;
}

/**
 * Exports a crisp, 300-DPI-equivalent print-ready A4 PDF sheet of QR Standees.
 *
 * Strictly enforces:
 * - Dynamic branding from `platform_settings` (app_name, logo_url, primary_color, secondary_color, support_phone, tagline).
 * - ZERO developer credit ("Developed by Vikas Yadav") anywhere on printed cards.
 * - ZERO internal batch name/number anywhere on printed cards.
 * - Two modes: `standard` (blank Store Name write-in box) and `custom` (bold branded Store Name + optional logo).
 * - Clean dashed cut-marks on 3×3 (9/page), 2×2 (4/page), or 4×4 (16/page) A4 grids.
 */
export async function exportQrBatchPdf(params: ExportQrBatchPdfParams): Promise<string> {
  const brand = getPlatformSettingsSnapshot();
  const appName = (brand.brandName || 'Duklo').trim();
  const tagline = (brand.brandTagline || OFFICIAL_BRAND_TAGLINE).trim();
  const [pr, pg, pb] = hexToRgb(brand.primaryColor, [12, 131, 31]);
  const [sr, sg, sb] = hexToRgb(brand.secondaryColor, [255, 107, 0]);

  const {
    items,
    siteBaseUrl,
    layout = 'standee_9',
    mode = 'standard',
    theme = 'brand',
    customStoreName = '',
    customStoreLogoUrl = null,
    qrUrlOverride,
    badgeTextOverride,
  } = params;

  if (items.length === 0) {
    throw new Error('No QR codes selected to export.');
  }

  const isDarkMatte = theme === 'dark_matte';
  const headerRgb: [number, number, number] = isDarkMatte ? [15, 23, 42] : [pr, pg, pb];
  const headerAccentRgb: [number, number, number] = isDarkMatte ? [pr, pg, pb] : [sr, sg, sb];

  // Pre-load brand logo (always falling back to the existing built-in app logo asset)
  // & optional custom store logo once as base64 PNG dataURLs (zero CORS issues)
  const [primaryLogoPng, fallbackFullLogoPng, customStoreLogoPng, upiStripPng] = await Promise.all([
    brand.logoUrl ? loadImageAsPngDataUrl(brand.logoUrl) : Promise.resolve(null),
    loadImageAsPngDataUrl(DEFAULT_FULL_LOGO_URL),
    mode === 'custom' ? loadImageAsPngDataUrl(customStoreLogoUrl) : Promise.resolve(null),
    rasterizeUpiStripToPngDataUrl(2),
  ]);
  const fallbackIconPng = !primaryLogoPng && !fallbackFullLogoPng
    ? await loadImageAsPngDataUrl(DEFAULT_APP_LOGO_URL)
    : null;
  const usingFullLogo = !primaryLogoPng && Boolean(fallbackFullLogoPng);
  const brandLogoPng = primaryLogoPng || fallbackFullLogoPng || fallbackIconPng;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const grid = getStandeeGridConfig(layout);
  const footerLines = buildStandeeFooterLines({
    appName,
    supportPhone: brand.supportPhone,
  });

  // Scale factor relative to 3x3 base card (gives proportional luxury typography across 2x2 / 3x3 / 4x4)
  const s = layout === 'standee_4' ? 1.42 : layout === 'sticker_16' ? 0.74 : 1.0;

  for (let i = 0; i < items.length; i += 1) {
    const pageIndex = Math.floor(i / grid.perPage);
    const posInPage = i % grid.perPage;

    if (posInPage === 0 && pageIndex > 0) {
      doc.addPage();
    }

    const item = items[i];
    const col = posInPage % grid.cols;
    const row = Math.floor(posInPage / grid.cols);
    const x = grid.marginX + col * (grid.cardW + grid.gap);
    const y = grid.marginY + row * (grid.cardH + grid.gap);
    const cx = x + grid.cardW / 2;

    // 1) Outer dashed cut-mark guide around each card cell
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1.6, 1.4], 0);
    doc.rect(x - 1.0, y - 1.0, grid.cardW + 2.0, grid.cardH + 2.0, 'S');
    doc.setLineDashPattern([], 0);

    // Subtle crisp outer corner crop ticks
    drawCornerBrackets(doc, x - 1.0, y - 1.0, grid.cardW + 2.0, grid.cardH + 2.0, 2.5 * s, [100, 116, 139], 0.35);

    // 2) Card background shell
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, grid.cardW, grid.cardH, 3.2 * s, 3.2 * s, 'FD');

    // 3) Top Header Band (Primary Brand Color OR Dark Tech Matte Black)
    const headerH = 15.5 * s;
    doc.setFillColor(headerRgb[0], headerRgb[1], headerRgb[2]);
    doc.roundedRect(x, y, grid.cardW, headerH, 3.2 * s, 3.2 * s, 'F');
    doc.rect(x, y + headerH - 4 * s, grid.cardW, 4 * s, 'F');

    // Thin accent stripe along bottom edge of dark matte header
    if (isDarkMatte) {
      doc.setFillColor(pr, pg, pb);
      doc.rect(x, y + headerH - 0.9 * s, grid.cardW, 0.9 * s, 'F');
    }

    // Dynamic brand logo (prominent rounded white plate) inside header
    if (brandLogoPng && usingFullLogo) {
      const logoSize = 12.6 * s;
      const plateW = logoSize + 4.4 * s;
      const plateH = logoSize + 0.8 * s;
      const plateX = cx - plateW / 2;
      const plateY = y + (headerH - plateH) / 2 - 0.25 * s;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(plateX, plateY, plateW, plateH, 2.2 * s, 2.2 * s, 'F');
      doc.addImage(brandLogoPng, 'PNG', cx - logoSize / 2, plateY + 0.4 * s, logoSize, logoSize, undefined, 'FAST');
    } else if (brandLogoPng) {
      const logoSize = 9.8 * s;
      const logoBoxX = x + 3.8 * s;
      const logoBoxY = y + (headerH - logoSize) / 2 - 0.35 * s;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(
        logoBoxX - 0.7 * s,
        logoBoxY - 0.7 * s,
        logoSize + 1.4 * s,
        logoSize + 1.4 * s,
        2.0 * s,
        2.0 * s,
        'F'
      );
      doc.addImage(brandLogoPng, 'PNG', logoBoxX, logoBoxY, logoSize, logoSize, undefined, 'FAST');

      const textLeftX = logoBoxX + logoSize + 2.8 * s;
      const maxTextW = grid.cardW - (textLeftX - x) - 3.2 * s;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.8 * s);
      doc.setTextColor(255, 255, 255);
      doc.text(truncateToFit(doc, appName, maxTextW), textLeftX, y + 7.2 * s);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.7 * s);
      doc.setTextColor(241, 245, 249);
      doc.text(truncateToFit(doc, tagline, maxTextW), textLeftX, y + 11.4 * s);
    } else {
      const maxTextW = grid.cardW - 8 * s;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.0 * s);
      doc.setTextColor(255, 255, 255);
      doc.text(truncateToFit(doc, appName, maxTextW), cx, y + 7.4 * s, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.8 * s);
      doc.setTextColor(241, 245, 249);
      doc.text(truncateToFit(doc, tagline, maxTextW), cx, y + 11.5 * s, { align: 'center' });
    }

    // 4) White Rounded Store Name Strip directly below header
    const storeBoxX = x + 3.5 * s;
    const storeBoxW = grid.cardW - 7 * s;
    const storeBoxY = y + headerH + 2.4 * s;
    const storeBoxH = 10.5 * s;

    const resolvedCustomName = customStoreName.trim() || item.storeName?.trim() || '';
    if (mode === 'custom' && resolvedCustomName) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(storeBoxX, storeBoxY, storeBoxW, storeBoxH, 2.0 * s, 2.0 * s, 'FD');

      if (customStoreLogoPng) {
        const sLogoSize = 6.8 * s;
        const sLogoX = storeBoxX + 2.0 * s;
        const sLogoY = storeBoxY + (storeBoxH - sLogoSize) / 2;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(sLogoX - 0.3 * s, sLogoY - 0.3 * s, sLogoSize + 0.6 * s, sLogoSize + 0.6 * s, 1.0 * s, 1.0 * s, 'F');
        doc.addImage(customStoreLogoPng, 'PNG', sLogoX, sLogoY, sLogoSize, sLogoSize, undefined, 'FAST');

        const nameX = sLogoX + sLogoSize + 2.2 * s;
        const maxNameW = storeBoxW - (nameX - storeBoxX) - 2.2 * s;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8 * s);
        doc.setTextColor(15, 23, 42);
        doc.text(truncateToFit(doc, resolvedCustomName, maxNameW), nameX, storeBoxY + storeBoxH / 2 + 1.0 * s);
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2 * s);
        doc.setTextColor(15, 23, 42);
        doc.text(
          truncateToFit(doc, resolvedCustomName, storeBoxW - 4 * s),
          cx,
          storeBoxY + storeBoxH / 2 + 1.0 * s,
          { align: 'center' }
        );
      }
    } else {
      // Standard Kit: clean blank write-in box for permanent marker (like Paytm/PhonePe kits)
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([1.2, 0.9], 0);
      doc.roundedRect(storeBoxX, storeBoxY, storeBoxW, storeBoxH, 2.0 * s, 2.0 * s, 'FD');
      doc.setLineDashPattern([], 0);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(3.8 * s);
      doc.setTextColor(100, 116, 139);
      doc.text('STORE NAME', storeBoxX + 2.2 * s, storeBoxY + 3.0 * s);
    }

    // 5) Action Banner: Bold "SCAN TO ORDER" + crisp secondary_color pill badge
    const actionY = storeBoxY + storeBoxH + 4.8 * s;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8 * s);
    doc.setTextColor(15, 23, 42);
    doc.text(STANDEE_ACTION_TITLE, cx, actionY, { align: 'center' });

    const subBadgeW = Math.min(grid.cardW - 8 * s, 44 * s);
    const subBadgeH = 4.4 * s;
    const subBadgeX = cx - subBadgeW / 2;
    const subBadgeY = actionY + 1.3 * s;

    doc.setFillColor(sr, sg, sb);
    doc.roundedRect(subBadgeX, subBadgeY, subBadgeW, subBadgeH, subBadgeH / 2, subBadgeH / 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.6 * s);
    doc.setTextColor(255, 255, 255);
    doc.text(STANDEE_ACTION_BADGE, cx, subBadgeY + subBadgeH / 2 + 0.6 * s, { align: 'center' });

    // 6) Centered High-Contrast QR Code (900×900 PNG = 300+ DPI equivalent) + sleek corner brackets
    const qrUrl = qrUrlOverride?.trim() || buildQrRedirectUrl(item.code, siteBaseUrl);
    const qrDataUrl = await QRCode.toDataURL(qrUrl, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 900,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });

    const footerBlockH = (footerLines.phoneLine ? 9.8 : 7.6) * s;
    const stripW = grid.cardW - 6.0 * s;
    const stripH = stripW * (108 / 600);
    const stripY = y + grid.cardH - footerBlockH - stripH - 1.3 * s;
    const pillH = 5.6 * s;
    const pillY = stripY - pillH - 2.0 * s;
    const scanHintY = pillY - 1.7 * s;
    const qrTopSpace = subBadgeY + subBadgeH + 2.0 * s;
    const availQrH = Math.max(14, scanHintY - qrTopSpace - 3.0 * s);
    const maxQrSize = Math.min(grid.cardW - 15 * s, availQrH);

    const qrX = cx - maxQrSize / 2;
    const qrY = qrTopSpace + (availQrH - maxQrSize) / 2;
    const framePad = 1.4 * s;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.25);
    doc.roundedRect(
      qrX - framePad,
      qrY - framePad,
      maxQrSize + framePad * 2,
      maxQrSize + framePad * 2,
      2.2 * s,
      2.2 * s,
      'FD'
    );
    drawCornerBrackets(
      doc,
      qrX - framePad,
      qrY - framePad,
      maxQrSize + framePad * 2,
      maxQrSize + framePad * 2,
      4.0 * s,
      headerAccentRgb,
      0.55 * Math.min(1.25, s)
    );
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, maxQrSize, maxQrSize, undefined, 'FAST');

    // Camera / Google Lens helper hint directly below QR code (above 8-char ID badge)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.55 * s);
    doc.setTextColor(71, 85, 105);
    doc.text(truncateToFit(doc, STANDEE_SCAN_HINT, grid.cardW - 6 * s), cx, scanHintY, { align: 'center' });

    // 7) Prominent pill badge below QR showing ONLY the clean 8-char alphanumeric ID (no prefix, no batch)
    const pillLabel = (badgeTextOverride?.trim() || item.code).slice(0, 18);
    const pillW = Math.min(grid.cardW - 10 * s, Math.max(30 * s, (pillLabel.length * 2.4 + 7) * s));
    const pillX = cx - pillW / 2;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
    doc.setLineWidth(0.4);
    doc.roundedRect(pillX, pillY, pillW, pillH, pillH / 2, pillH / 2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize((badgeTextOverride ? 6.2 : 8.2) * s);
    doc.setTextColor(15, 23, 42);
    doc.text(pillLabel, cx, pillY + pillH / 2 + 1.05 * s, { align: 'center' });

    // 8) Accepted Here UPI App Strip (inline-SVG rasterized crisp vector badges: GPay, PhonePe, Paytm, BHIM, UPI)
    if (upiStripPng) {
      doc.addImage(upiStripPng, 'PNG', cx - stripW / 2, stripY, stripW, stripH, undefined, 'FAST');
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.0 * s);
      doc.setTextColor(71, 85, 105);
      doc.text(STANDEE_ACCEPTED_PAYMENTS, cx, stripY + stripH / 2 + 1.0 * s, { align: 'center' });
    }

    // 9) Clean Mini-Footer Divider + strictly support_phone (optional) & "Powered by " + app_name
    const footDividerY = y + grid.cardH - footerBlockH + 0.6 * s;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.22);
    doc.line(x + 4 * s, footDividerY, x + grid.cardW - 4 * s, footDividerY);

    if (footerLines.phoneLine) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.2 * s);
      doc.setTextColor(51, 65, 85);
      doc.text(footerLines.phoneLine, cx, footDividerY + 2.7 * s, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.0 * s);
      doc.setTextColor(71, 85, 105);
      doc.text(footerLines.poweredByLine, cx, footDividerY + 5.4 * s, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(3.4 * s);
      doc.setTextColor(100, 116, 139);
      doc.text(truncateToFit(doc, STANDEE_TAGLINE_COMPACT, grid.cardW - 6 * s), cx, footDividerY + 8.0 * s, { align: 'center' });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.2 * s);
      doc.setTextColor(71, 85, 105);
      doc.text(footerLines.poweredByLine, cx, footDividerY + 3.1 * s, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(3.4 * s);
      doc.setTextColor(100, 116, 139);
      doc.text(truncateToFit(doc, STANDEE_TAGLINE_COMPACT, grid.cardW - 6 * s), cx, footDividerY + 5.9 * s, { align: 'center' });
    }
  }

  const filename = buildStandeePdfFilename({
    appName,
    mode,
    customStoreName: mode === 'custom' ? customStoreName : null,
    layout,
  });
  doc.save(filename);
  return filename;
}

export interface ExportSimpleStoreQrParams {
  storeName: string;
  storeSlug: string;
  url: string;
}

/**
 * Downloads a crisp high-resolution square PNG of a simple store QR code (Section A).
 */
export async function exportSimpleStoreQrPng(params: ExportSimpleStoreQrParams): Promise<string> {
  const brand = getPlatformSettingsSnapshot();
  const appName = (brand.brandName || 'Duklo').trim();
  const qrDataUrl = await QRCode.toDataURL(params.url, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 1024,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle outer frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

  // Store name
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const cleanName = params.storeName.trim().slice(0, 36) || 'Store QR Code';
  ctx.fillText(cleanName, canvas.width / 2, 72);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 24px ui-monospace, monospace';
  ctx.fillText(`/${params.storeSlug}`, canvas.width / 2, 132);

  // Crisp square QR image
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to render QR PNG.'));
    img.src = qrDataUrl;
  });
  const qrDraw = 860;
  ctx.drawImage(qrImg, (canvas.width - qrDraw) / 2, 200, qrDraw, qrDraw);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('SCAN TO ORDER', canvas.width / 2, 1094);

  ctx.fillStyle = '#475569';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Powered by ${appName}`, canvas.width / 2, 1152);
  ctx.fillStyle = '#64748B';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(STANDEE_TAGLINE_COMPACT, canvas.width / 2, 1184);

  const filename = buildSimpleQrFilename({
    appName,
    storeSlug: params.storeSlug,
    storeName: params.storeName,
    ext: 'png',
  });
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = filename;
  a.click();
  return filename;
}

/**
 * Downloads a lightweight single-page printable PDF for a simple store QR code (Section A).
 */
export async function exportSimpleStoreQrPdf(params: ExportSimpleStoreQrParams): Promise<string> {
  const brand = getPlatformSettingsSnapshot();
  const appName = (brand.brandName || 'Duklo').trim();
  const qrDataUrl = await QRCode.toDataURL(params.url, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 1024,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const cx = 105;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.roundedRect(25, 30, 160, 215, 6, 6, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(15, 23, 42);
  doc.text(truncateToFit(doc, params.storeName.trim() || 'Store QR Code', 140), cx, 55, { align: 'center' });

  doc.setFont('courier', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text(truncateToFit(doc, params.url, 140), cx, 65, { align: 'center' });

  const qrSize = 128;
  doc.addImage(qrDataUrl, 'PNG', cx - qrSize / 2, 78, qrSize, qrSize, undefined, 'FAST');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('SCAN TO ORDER', cx, 220, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Powered by ${appName}`, cx, 230, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(STANDEE_TAGLINE_COMPACT, cx, 236, { align: 'center' });

  const filename = buildSimpleQrFilename({
    appName,
    storeSlug: params.storeSlug,
    storeName: params.storeName,
    ext: 'pdf',
  });
  doc.save(filename);
  return filename;
}

export interface ExportTableQrBatchPdfParams {
  items: TableQrRecord[];
  mode: 'pre_printed' | 'custom';
  layout?: QrSheetLayout;
  theme?: QrStandeeTheme;
  siteBaseUrl?: string;
  restaurantNameOverride?: string;
}

/**
 * Generates an A4 print-ready PDF for Restaurant Table QR Codes:
 * - `pre_printed`: blank "TABLE NO." dashed write-in box + restaurant branding space + cut-marks
 * - `custom`: pre-printed Restaurant Name + prominent Table Number badge
 */
export async function exportTableQrBatchPdf(
  params: ExportTableQrBatchPdfParams
): Promise<string> {
  const { items, mode, layout = 'standee_9', theme = 'brand', siteBaseUrl } = params;
  if (items.length === 0) {
    throw new Error('No table QR codes selected to export.');
  }

  const brand = getPlatformSettingsSnapshot();
  const appName = (brand.brandName || 'Duklo').trim();
  const tagline = 'Dine-In Table QR Ordering';
  const primaryHex = brand.primaryColor || '#0C831F';
  const secondaryHex = brand.secondaryColor || '#FF6B00';
  const isDarkMatte = mode === 'custom' && theme === 'dark_matte';
  const [pr, pg, pb] = hexToRgb(primaryHex, [12, 131, 31]);
  const [sr, sg, sb] = hexToRgb(secondaryHex, [255, 107, 0]);
  const headerRgb: [number, number, number] = isDarkMatte ? [15, 23, 42] : [pr, pg, pb];
  const bracketRgb: [number, number, number] = isDarkMatte ? [pr, pg, pb] : [sr, sg, sb];
  const footerLines = buildStandeeFooterLines({
    supportPhone: brand.supportPhone,
    appName,
  });

  const [appLogoPng, tableUpiStripPng] = await Promise.all([
    loadImageAsPngDataUrl(brand.logoUrl || DEFAULT_FULL_LOGO_URL).then(
      (img) => img || loadImageAsPngDataUrl(DEFAULT_APP_LOGO_URL)
    ),
    rasterizeUpiStripToPngDataUrl(2),
  ]);
  const grid = getStandeeGridConfig(layout);
  const s = layout === 'standee_4' ? 1.42 : layout === 'sticker_16' ? 0.74 : 1.0;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

  for (let i = 0; i < items.length; i += 1) {
    if (i > 0 && i % grid.perPage === 0) doc.addPage();
    const pos = i % grid.perPage;
    const col = pos % grid.cols;
    const row = Math.floor(pos / grid.cols);
    const x = grid.marginX + col * (grid.cardW + grid.gap);
    const y = grid.marginY + row * (grid.cardH + grid.gap);
    const cx = x + grid.cardW / 2;
    const item = items[i];

    // Cut guide dashed border
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.2);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(x - 1.2, y - 1.2, grid.cardW + 2.4, grid.cardH + 2.4, 'S');
    doc.setLineDashPattern([], 0);

    // Card background
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, grid.cardW, grid.cardH, 3.0 * s, 3.0 * s, 'FD');

    // Header band with Duklo logo
    const headerH = 14.5 * s;
    doc.setFillColor(headerRgb[0], headerRgb[1], headerRgb[2]);
    doc.roundedRect(x, y, grid.cardW, headerH, 3.0 * s, 3.0 * s, 'F');
    doc.rect(x, y + headerH - 3.0 * s, grid.cardW, 3.0 * s, 'F');

    if (isDarkMatte) {
      doc.setFillColor(pr, pg, pb);
      doc.rect(x, y + headerH - 0.9 * s, grid.cardW, 0.9 * s, 'F');
    }

    const usingFullTableLogo = !brand.logoUrl && Boolean(appLogoPng);
    if (appLogoPng && usingFullTableLogo) {
      const logoSize = 11.6 * s;
      const plateW = logoSize + 4.0 * s;
      const plateH = logoSize + 0.8 * s;
      const plateX = cx - plateW / 2;
      const plateY = y + (headerH - plateH) / 2 - 0.2 * s;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(plateX, plateY, plateW, plateH, 2.0 * s, 2.0 * s, 'F');
      doc.addImage(appLogoPng, 'PNG', cx - logoSize / 2, plateY + 0.4 * s, logoSize, logoSize, undefined, 'FAST');
    } else if (appLogoPng) {
      const logoSize = 8.4 * s;
      const logoX = x + 3.8 * s;
      const logoY = y + (headerH - logoSize) / 2;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(logoX - 0.6 * s, logoY - 0.6 * s, logoSize + 1.2 * s, logoSize + 1.2 * s, 1.5 * s, 1.5 * s, 'F');
      doc.addImage(appLogoPng, 'PNG', logoX, logoY, logoSize, logoSize, undefined, 'FAST');

      const textX = logoX + logoSize + 2.4 * s;
      const maxW = grid.cardW - (textX - x) - 3.0 * s;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5 * s);
      doc.setTextColor(255, 255, 255);
      doc.text(truncateToFit(doc, appName, maxW), textX, y + 6.9 * s);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.4 * s);
      doc.setTextColor(241, 245, 249);
      doc.text(truncateToFit(doc, tagline, maxW), textX, y + 10.9 * s);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5 * s);
      doc.setTextColor(255, 255, 255);
      doc.text(truncateToFit(doc, appName, grid.cardW - 8 * s), cx, y + 7.2 * s, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5 * s);
      doc.setTextColor(241, 245, 249);
      doc.text(tagline, cx, y + 11.2 * s, { align: 'center' });
    }

    // Restaurant name / Table No. box
    const boxX = x + 3.5 * s;
    const boxW = grid.cardW - 7 * s;
    const boxY = y + headerH + 2.4 * s;
    const boxH = 12.2 * s;
    const restaurantTitle = (params.restaurantNameOverride || item.storeName || '').trim();

    if (mode === 'custom' && restaurantTitle) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2.0 * s, 2.0 * s, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8 * s);
      doc.setTextColor(15, 23, 42);
      doc.text(truncateToFit(doc, restaurantTitle, boxW - 4 * s), cx, boxY + 4.8 * s, {
        align: 'center',
      });

      const pillLabel = (item.tableNumber || 'TABLE').toUpperCase();
      doc.setFillColor(pr, pg, pb);
      const tPillW = Math.min(boxW - 6 * s, 28 * s);
      const tPillH = 4.9 * s;
      doc.roundedRect(cx - tPillW / 2, boxY + 6.1 * s, tPillW, tPillH, 2.4 * s, 2.4 * s, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.0 * s);
      doc.setTextColor(255, 255, 255);
      doc.text(truncateToFit(doc, pillLabel, tPillW - 3 * s), cx, boxY + 6.1 * s + 3.3 * s, {
        align: 'center',
      });
    } else {
      // Pre-printed blank write-in box for Restaurant Name + TABLE NO.
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([1.1, 0.9], 0);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2.0 * s, 2.0 * s, 'FD');
      doc.setLineDashPattern([], 0);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(3.6 * s);
      doc.setTextColor(100, 116, 139);
      doc.text('RESTAURANT NAME', boxX + 2.2 * s, boxY + 3.0 * s);

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(boxX + 2.0 * s, boxY + 6.8 * s, boxX + boxW - 2.0 * s, boxY + 6.8 * s);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.1 * s);
      doc.setTextColor(pr, pg, pb);
      doc.text('TABLE NO.:', boxX + 2.2 * s, boxY + 10.2 * s);
    }

    // Call-to-action header: SCAN TO ORDER + subtitle
    const actionY = boxY + boxH + 4.1 * s;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2 * s);
    doc.setTextColor(15, 23, 42);
    doc.text(STANDEE_ACTION_TITLE, cx, actionY, { align: 'center' });

    const subBadgeW = Math.min(grid.cardW - 8 * s, 44 * s);
    const subBadgeH = 4.0 * s;
    const subBadgeX = cx - subBadgeW / 2;
    const subBadgeY = actionY + 1.1 * s;
    doc.setFillColor(sr, sg, sb);
    doc.roundedRect(subBadgeX, subBadgeY, subBadgeW, subBadgeH, subBadgeH / 2, subBadgeH / 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.45 * s);
    doc.setTextColor(255, 255, 255);
    doc.text(STANDEE_ACTION_BADGE, cx, subBadgeY + subBadgeH / 2 + 0.55 * s, { align: 'center' });

    // QR Code
    const qrUrl = buildTableQrRedirectUrl(item.qrCode, siteBaseUrl);
    const qrDataUrl = await QRCode.toDataURL(qrUrl, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 900,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });

    const footerBlockH = (footerLines.phoneLine ? 9.6 : 7.4) * s;
    const footerBottomY = y + grid.cardH - 1.6 * s;
    const stripW = grid.cardW - 6.0 * s;
    const stripH = stripW * (108 / 600);
    const stripY = footerBottomY - footerBlockH - stripH - 0.9 * s;
    const codePillH = 4.8 * s;
    const codePillY = stripY - codePillH - 1.7 * s;
    const scanHintY = codePillY - 1.6 * s;
    const qrTop = subBadgeY + subBadgeH + 1.8 * s;
    const availQrH = Math.max(13, scanHintY - qrTop - 2.6 * s);
    const maxQrSize = Math.min(grid.cardW - 15 * s, availQrH);
    const qrX = cx - maxQrSize / 2;
    const qrY = qrTop + (availQrH - maxQrSize) / 2;
    const pad = 1.2 * s;

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(qrX - pad, qrY - pad, maxQrSize + pad * 2, maxQrSize + pad * 2, 2.0 * s, 2.0 * s, 'F');
    drawCornerBrackets(doc, qrX - pad, qrY - pad, maxQrSize + pad * 2, maxQrSize + pad * 2, 3.6 * s, bracketRgb, 0.55 * Math.min(1.25, s));
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, maxQrSize, maxQrSize, undefined, 'FAST');

    // Camera / Google Lens helper hint directly below QR code (above 8-char ID badge)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.4 * s);
    doc.setTextColor(71, 85, 105);
    doc.text(truncateToFit(doc, STANDEE_SCAN_HINT, grid.cardW - 6 * s), cx, scanHintY, { align: 'center' });

    // Case-sensitive 8-char ID badge
    const badgeW = Math.min(grid.cardW - 12 * s, 29 * s);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx - badgeW / 2, codePillY, badgeW, codePillH, codePillH / 2, codePillH / 2, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.2 * s);
    doc.setTextColor(15, 23, 42);
    doc.text(item.qrCode, cx, codePillY + codePillH / 2 + 1.0 * s, { align: 'center' });

    // Accepted Here UPI App Strip (inline-SVG rasterized vector icons)
    if (tableUpiStripPng) {
      doc.addImage(tableUpiStripPng, 'PNG', cx - stripW / 2, stripY, stripW, stripH, undefined, 'FAST');
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(3.9 * s);
      doc.setTextColor(71, 85, 105);
      doc.text(STANDEE_ACCEPTED_PAYMENTS, cx, stripY + stripH / 2 + 0.8 * s, { align: 'center' });
    }

    // Clean Footer (no dev credit)
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(x + 4 * s, footerBottomY - footerBlockH + 0.4 * s, x + grid.cardW - 4 * s, footerBottomY - footerBlockH + 0.4 * s);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(3.8 * s);
    doc.setTextColor(100, 116, 139);
    if (footerLines.phoneLine) {
      doc.text(truncateToFit(doc, footerLines.phoneLine, grid.cardW - 6 * s), cx, footerBottomY - 6.1 * s, { align: 'center' });
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.0 * s);
    doc.setTextColor(71, 85, 105);
    doc.text(truncateToFit(doc, footerLines.poweredByLine, grid.cardW - 6 * s), cx, footerBottomY - 3.6 * s, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(3.3 * s);
    doc.setTextColor(100, 116, 139);
    doc.text(truncateToFit(doc, STANDEE_TAGLINE_COMPACT, grid.cardW - 6 * s), cx, footerBottomY - 1.1 * s, { align: 'center' });
  }

  const filename = buildTableQrFilename([
    mode === 'pre_printed' ? 'preprinted-kit' : params.restaurantNameOverride || items[0]?.storeName || 'custom',
    `${items.length}`,
  ]);
  doc.save(filename);
  return filename;
}

