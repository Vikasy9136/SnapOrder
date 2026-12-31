export type QrSheetLayout = 'standee_9' | 'standee_4' | 'sticker_16';
export type QrStandeeMode = 'standard' | 'custom';
export type QrStandeeTheme = 'brand' | 'dark_matte';

export interface QrStandeeGridConfig {
  cols: number;
  rows: number;
  perPage: number;
  marginX: number;
  marginY: number;
  gap: number;
  cardW: number;
  cardH: number;
}

export const STANDEE_ACCEPTED_PAYMENTS = 'GPay • PhonePe • Paytm • BHIM • UPI';
export const STANDEE_ACTION_TITLE = 'SCAN TO ORDER';
export const STANDEE_ACTION_BADGE = 'Menu • Online Order • Zero Waiting';
export const STANDEE_SCAN_HINT = 'Scan with Phone Camera or Google Lens';
export const STANDEE_PAYMENT_STRIP_LABEL = 'PAY AT CHECKOUT VIA';
export const STANDEE_TAGLINE_COMPACT = 'Smart QR Ordering • 0% Commission';

/**
 * Computes A4 (210 × 297 mm) print grid geometry with balanced cut-mark margins.
 */
export function getStandeeGridConfig(layout: QrSheetLayout): QrStandeeGridConfig {
  const pageW = 210;
  const pageH = 297;

  if (layout === 'standee_4') {
    const cols = 2;
    const rows = 2;
    const marginX = 12;
    const marginY = 12;
    const gap = 8;
    return {
      cols,
      rows,
      perPage: cols * rows,
      marginX,
      marginY,
      gap,
      cardW: (pageW - marginX * 2 - gap * (cols - 1)) / cols,
      cardH: (pageH - marginY * 2 - gap * (rows - 1)) / rows,
    };
  }

  if (layout === 'sticker_16') {
    const cols = 4;
    const rows = 4;
    const marginX = 8;
    const marginY = 10;
    const gap = 4;
    return {
      cols,
      rows,
      perPage: cols * rows,
      marginX,
      marginY,
      gap,
      cardW: (pageW - marginX * 2 - gap * (cols - 1)) / cols,
      cardH: (pageH - marginY * 2 - gap * (rows - 1)) / rows,
    };
  }

  // Default: 3x3 A4 standee sheet (9 per page)
  const cols = 3;
  const rows = 3;
  const marginX = 9;
  const marginY = 10;
  const gap = 5;
  return {
    cols,
    rows,
    perPage: cols * rows,
    marginX,
    marginY,
    gap,
    cardW: (pageW - marginX * 2 - gap * (cols - 1)) / cols,
    cardH: (pageH - marginY * 2 - gap * (rows - 1)) / rows,
  };
}

/**
 * Builds the strictly clean mini-footer lines for printed standees.
 * NEVER includes developer credit or batch name/number.
 */
export function buildStandeeFooterLines(params: {
  appName: string;
  supportPhone?: string | null;
}): { phoneLine: string | null; poweredByLine: string } {
  const cleanAppName = String(params.appName || 'Duklo').trim() || 'Duklo';
  const cleanPhone = String(params.supportPhone || '').trim();
  return {
    phoneLine: cleanPhone ? cleanPhone : null,
    poweredByLine: `Powered by ${cleanAppName}`,
  };
}

/**
 * Single-line compact version of the clean mini-footer for small stickers or UI previews.
 */
export function formatStandeeMiniFooter(params: {
  appName: string;
  supportPhone?: string | null;
}): string {
  const { phoneLine, poweredByLine } = buildStandeeFooterLines(params);
  return phoneLine ? `${phoneLine}  •  ${poweredByLine}` : poweredByLine;
}

/**
 * Builds a clean PDF export filename WITHOUT exposing internal batch metadata if desired.
 */
export function buildStandeePdfFilename(params: {
  appName: string;
  mode: QrStandeeMode;
  customStoreName?: string | null;
  layout: QrSheetLayout;
}): string {
  const slug = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);

  const brand = slug(params.appName || 'duklo') || 'duklo';
  const suffix =
    params.mode === 'custom' && params.customStoreName?.trim()
      ? `standee-${slug(params.customStoreName)}`
      : `qr-kit-${params.layout.replace('_', '-')}`;
  return `${brand}-${suffix}.pdf`;
}

/**
 * Builds a clean filename for Section A (Normal / Common basic store QR code).
 */
export function buildSimpleQrFilename(params: {
  appName?: string;
  storeSlug?: string | null;
  storeName?: string | null;
  ext: 'png' | 'pdf';
}): string {
  const slug = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
  const brand = slug(params.appName || 'duklo') || 'duklo';
  const target = slug(params.storeSlug || params.storeName || 'store') || 'store';
  return `${brand}-${target}-qr.${params.ext}`;
}

/**
 * Validates that a logo source is a safe http(s) URL, relative asset path, or raster/svg image data URL.
 */
export function isSafeStandeeLogoUrl(raw?: string | null): boolean {
  const url = String(raw || '').trim();
  if (!url) return false;
  if (/^data:image\/(png|jpe?g|webp|svg\+xml);base64,/i.test(url)) return true;
  if (/^\/(?!\/)/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
