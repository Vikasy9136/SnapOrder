import type { KotPrintMode, KotSettings, Order, Shop } from '../types';
import { formatQueueCode } from './orderQueue';
import { formatTableBadgeLabel, isTableOrder } from './tableOrdering';

const KOT_SETTINGS_KEY = 'snaporder_kot_settings_v1';

export const DEFAULT_KOT_SETTINGS: KotSettings = {
  mode: 'thermal_80',
  autoPrintOnNewOrder: false,
};

export function loadKotSettings(shopId: string): KotSettings {
  try {
    const raw = localStorage.getItem(`${KOT_SETTINGS_KEY}:${shopId}`);
    if (!raw) return DEFAULT_KOT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<KotSettings>;
    const mode: KotPrintMode =
      parsed.mode === 'thermal_58' || parsed.mode === 'thermal_80' || parsed.mode === 'normal_a4'
        ? parsed.mode
        : 'thermal_80';
    return {
      mode,
      autoPrintOnNewOrder: Boolean(parsed.autoPrintOnNewOrder),
    };
  } catch {
    return DEFAULT_KOT_SETTINGS;
  }
}

export function saveKotSettings(shopId: string, settings: KotSettings): void {
  try {
    localStorage.setItem(`${KOT_SETTINGS_KEY}:${shopId}`, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function escapeKotHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getKotOrderTypeLabel(order: Order): string {
  if (isTableOrder(order)) {
    return formatTableBadgeLabel(order.tableNumber || '').toUpperCase();
  }
  if (order.fulfillmentType === 'self_pickup') return 'PICKUP';
  return 'DELIVERY';
}

/**
 * Generates a safe, HTML-escaped KOT receipt document supporting
 * Thermal 58mm, Thermal 80mm, and Normal A4/A5 printers.
 */
export function buildKotHtmlDocument(
  order: Order,
  shop: Pick<Shop, 'name' | 'slug' | 'phoneWhatsApp'>,
  mode: KotPrintMode = 'thermal_80'
): string {
  const isThermal = mode === 'thermal_58' || mode === 'thermal_80';
  const pageWidth = mode === 'thermal_58' ? '58mm' : mode === 'thermal_80' ? '80mm' : '148mm';
  const fontSize = mode === 'thermal_58' ? '11px' : mode === 'thermal_80' ? '12px' : '13px';
  const queueCode = formatQueueCode(order.queuePosition) || '#Q-01';
  const orderType = getKotOrderTypeLabel(order);
  const printedAt = new Date(order.createdAt).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const itemRows = order.items
    .map(
      (item) => `
      <tr>
        <td class="qty">${item.quantity}x</td>
        <td class="name">${escapeKotHtml(item.name)}${
          item.unit ? ` <span class="unit">(${escapeKotHtml(item.unit)})</span>` : ''
        }</td>
      </tr>`
    )
    .join('');

  const notesBlock = order.notes
    ? `<div class="divider"></div>
       <div class="notes-label">SPECIAL INSTRUCTIONS:</div>
       <div class="notes-text">${escapeKotHtml(order.notes)}</div>`
    : '';

  const customerLine =
    order.fulfillmentType !== 'dine_in' && order.customerName
      ? `<div class="meta-row"><span>Customer:</span><span>${escapeKotHtml(order.customerName)}</span></div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>KOT ${escapeKotHtml(order.orderCode)}</title>
  <style>
    @page {
      size: ${isThermal ? `${pageWidth} auto` : 'A5 portrait'};
      margin: ${isThermal ? '0' : '10mm'};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isThermal ? '6px 8px' : '16px'};
      width: ${isThermal ? pageWidth : '100%'};
      max-width: ${pageWidth};
      font-family: ${isThermal ? "'Courier New', Courier, monospace" : "system-ui, -apple-system, sans-serif"};
      font-size: ${fontSize};
      color: #000;
      background: #fff;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .shop { font-size: ${isThermal ? '14px' : '18px'}; font-weight: 800; letter-spacing: 0.4px; }
    .kot-tag { font-size: 11px; font-weight: 700; margin-top: 2px; }
    .hero-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin: 8px 0 4px;
      padding: 6px;
      border: 2px solid #000;
      font-weight: 900;
      font-size: ${isThermal ? '16px' : '20px'};
    }
    .divider { border-top: 1px dashed #000; margin: 7px 0; }
    .meta-row { display: flex; justify-content: space-between; font-size: ${isThermal ? '10px' : '12px'}; }
    table { width: 100%; border-collapse: collapse; margin: 4px 0; }
    td { padding: 4px 0; vertical-align: top; }
    .qty { width: 34px; font-weight: 900; font-size: ${isThermal ? '14px' : '16px'}; }
    .name { font-weight: 800; font-size: ${isThermal ? '13px' : '15px'}; }
    .unit { font-weight: 500; font-size: 10px; }
    .notes-label { font-weight: 800; font-size: 10px; }
    .notes-text { font-weight: 700; margin-top: 2px; }
    .footer { text-align: center; font-size: 10px; margin-top: 8px; }
    @media print {
      body { width: ${isThermal ? pageWidth : '100%'}; }
    }
  </style>
</head>
<body>
  <div class="center">
    <div class="shop">${escapeKotHtml(shop.name)}</div>
    <div class="kot-tag">KITCHEN ORDER TICKET (KOT)</div>
  </div>
  <div class="hero-row">
    <span>${escapeKotHtml(queueCode)}</span>
    <span>${escapeKotHtml(orderType)}</span>
  </div>
  <div class="meta-row">
    <span>Order: #${escapeKotHtml(order.orderCode)}</span>
    <span>${escapeKotHtml(printedAt)}</span>
  </div>
  ${customerLine}
  <div class="divider"></div>
  <table>${itemRows}</table>
  ${notesBlock}
  <div class="divider"></div>
  <div class="meta-row">
    <span>Prep Target:</span>
    <span>${order.prepTimeMins || 15} mins</span>
  </div>
  <div class="footer">--- Powered by SnapOrder KDS ---</div>
</body>
</html>`;
}

/**
 * Triggers a clean print dialog using an isolated hidden iframe so popup
 * blockers never interrupt Auto-Print KOT on incoming orders.
 */
export function printKotTicket(
  order: Order,
  shop: Pick<Shop, 'name' | 'slug' | 'phoneWhatsApp'>,
  mode: KotPrintMode = 'thermal_80'
): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const html = buildKotHtmlDocument(order, shop, mode);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.title = `Print KOT ${order.orderCode}`;
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc) {
      iframe.remove();
      return false;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    window.setTimeout(() => {
      const cleanup = () => {
        try {
          iframe.remove();
        } catch {
          // already removed
        }
      };
      const fallbackTimer = window.setTimeout(cleanup, 60000);
      try {
        iframe.contentWindow?.addEventListener(
          'afterprint',
          () => {
            window.clearTimeout(fallbackTimer);
            cleanup();
          },
          { once: true }
        );
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.clearTimeout(fallbackTimer);
        cleanup();
      }
    }, 150);

    return true;
  } catch {
    return false;
  }
}
