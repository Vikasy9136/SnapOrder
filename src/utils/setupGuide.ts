import { buildWaMeUrl } from './whatsapp';
import { getBaseUrl } from './url';

export type SetupGuideCategory = 'restaurant' | 'retail' | 'printer';

export interface GuideChecklistStep {
  id: string;
  title: string;
  detail: string;
  hint?: string;
  linkToPrinterTab?: boolean;
}

export interface PrinterSetupStep {
  step: number;
  title: string;
  detail: string;
  code?: string;
  exampleCode?: string;
}

export const CHROME_KIOSK_FLAG = '--kiosk-printing';
export const CHROME_TARGET_EXAMPLE =
  '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing';

export const RESTAURANT_CHECKLIST_STEPS: readonly GuideChecklistStep[] = [
  {
    id: 'rest-1',
    title: 'Add Store with mandatory contact & table ordering enabled',
    detail:
      'Enter Owner Email, 10-digit WhatsApp Mobile, full Shop Address, Business Type = Restaurant / Cafe, and enable_table_ordering = true.',
    hint: 'Reserved slugs are blocked automatically.',
  },
  {
    id: 'rest-2',
    title: 'Share Login URL (/:shopSlug/login) & Temp Password',
    detail:
      'Send credentials via the automatic Welcome Email or 1-tap WhatsApp / Copy Credentials kit right after creation.',
  },
  {
    id: 'rest-3',
    title: 'Owner logs in & sets a new password',
    detail:
      'The forced first-login password change gate ensures the owner replaces the temporary password before accessing orders.',
  },
  {
    id: 'rest-4',
    title: 'Configure GPS Location, Timings & Direct UPI ID',
    detail:
      'Inside Owner Dashboard → Settings, tap Use Current GPS Location, set Mon–Sun opening/closing hours, and verify their direct UPI ID.',
  },
  {
    id: 'rest-5',
    title: 'Add Menu items & create Chef / Waiter staff PINs',
    detail:
      'Add dishes in Catalog, then open Staff & Roles to create Chef & Waiter logins with 4-digit quick PINs (enforced by plan limit).',
  },
  {
    id: 'rest-6',
    title: 'Generate & print Table-wise QR Standees',
    detail:
      'Open QR Codes Studio, enter total tables (or custom labels like T1, AC-2, Roof-1), and print /:shopSlug?table=1..N standees.',
  },
  {
    id: 'rest-7',
    title: 'Set up Kitchen Thermal Printer (Auto-Print KOT)',
    detail:
      'Configure the 58mm/80mm USB or Bluetooth printer as default and add --kiosk-printing to Chrome for silent 1-click KOT printing.',
    linkToPrinterTab: true,
  },
  {
    id: 'rest-8',
    title: 'Run 1 test Dine-In order + 1 Call Waiter ping',
    detail:
      'Scan a table QR, place a test order, confirm it chimes in Chef KDS (/:shopSlug/chef), and tap Call Waiter to verify live FIFO sync on /:shopSlug/waiter.',
  },
];

export const RETAIL_CHECKLIST_STEPS: readonly GuideChecklistStep[] = [
  {
    id: 'ret-1',
    title: 'Add Store with mandatory details & table ordering OFF',
    detail:
      'Enter Owner Email, 10-digit WhatsApp Mobile, full Shop Address, Business Type = Retail / Kirana, and keep enable_table_ordering = false.',
  },
  {
    id: 'ret-2',
    title: 'Share Welcome Email / WhatsApp & reset password',
    detail:
      'Share /:shopSlug/login and temporary password; the owner sets a fresh password on first sign-in.',
  },
  {
    id: 'ret-3',
    title: 'Set GPS Location, Delivery Radius (km), Timings & UPI ID',
    detail:
      'Inside Settings, save exact GPS coordinates, delivery radius in km, weekly hours/holiday rules, and direct UPI ID.',
  },
  {
    id: 'ret-4',
    title: 'Add products, categories & upload Logo/Banner',
    detail:
      'Populate Catalog items with prices, stock toggles, and dietary/unit tags. Pick a clean Retail theme template.',
  },
  {
    id: 'ret-5',
    title: 'Download single Store Counter QR Standee',
    detail:
      'Open QR Codes Studio and download/print the clean counter QR pointing to /:shopSlug (no table numbers shown).',
  },
  {
    id: 'ret-6',
    title: 'Test 1 order + wa.me WhatsApp alert + UTR verification',
    detail:
      'Place a test order from /:shopSlug, test the 12-digit UPI UTR proof flow, verify payment on the Orders Board, and send a WhatsApp update.',
  },
];

export const THERMAL_PRINTER_STEPS: readonly PrinterSetupStep[] = [
  {
    step: 1,
    title: 'Connect printer & set as Default Printer',
    detail:
      'Connect your 58mm or 80mm thermal printer via USB or Bluetooth, install its driver if required, and set it as Default Printer in Windows Settings → Printers & Scanners.',
  },
  {
    step: 2,
    title: 'Open Google Chrome shortcut Properties',
    detail:
      'Right-click the Google Chrome icon on your Desktop (or Taskbar shortcut → right-click Google Chrome) and click Properties.',
  },
  {
    step: 3,
    title: 'Append 1 space + --kiosk-printing after the closing quote (")',
    detail:
      'Click at the very end of the Target box, type one single space, then paste the flag below right after the closing quotation mark:',
    code: CHROME_KIOSK_FLAG,
    exampleCode: CHROME_TARGET_EXAMPLE,
  },
  {
    step: 4,
    title: 'Click Apply → OK',
    detail:
      'Save the shortcut change. Close all open Chrome windows completely so the flag activates on the next launch.',
  },
  {
    step: 5,
    title: 'Launch Chrome & keep Chef KDS open',
    detail:
      'Open Chrome using that exact shortcut, open /:shopSlug/chef, tap KOT Print settings, select Thermal 58mm or 80mm, and toggle Auto-Print KOT on New Order ON.',
  },
];

export const CHECKLIST_STORAGE_KEY = 'duklo_admin_setup_checklist_v1';

export function loadChecklistState(storeKey = 'global'): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(`${CHECKLIST_STORAGE_KEY}:${storeKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveChecklistState(
  storeKey: string,
  state: Record<string, boolean>
): void {
  try {
    localStorage.setItem(`${CHECKLIST_STORAGE_KEY}:${storeKey}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function computeChecklistProgress(
  steps: readonly GuideChecklistStep[],
  checkedMap: Record<string, boolean>
): { completed: number; total: number; percent: number } {
  const total = steps.length;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const completed = steps.filter((s) => Boolean(checkedMap[s.id])).length;
  return { completed, total, percent: Math.round((completed / total) * 100) };
}

export function buildSetupGuideWhatsAppMessage(
  category: SetupGuideCategory,
  options?: { shopName?: string; shopSlug?: string; origin?: string }
): string {
  const baseOrigin = (options?.origin || getBaseUrl()).trim().replace(/\/+$/, '');
  const slug = options?.shopSlug ? options.shopSlug.replace(/^\/+/, '') : '<shop-slug>';
  const shopHeader = options?.shopName ? ` for *${options.shopName}*` : '';

  if (category === 'printer') {
    return [
      `🖨️ *Duklo Thermal Printer Silent Auto-Print Guide*${shopHeader}`,
      '',
      'Follow these 5 steps on your Windows PC:',
      '1. Connect your 58mm/80mm thermal printer (USB/Bluetooth) and set it as *Default Printer* in Windows Settings → Printers & Scanners.',
      '2. Right-click the *Google Chrome* desktop icon → *Properties*.',
      `3. In the *Target* box, add 1 space + \`${CHROME_KIOSK_FLAG}\` right after the closing quote ("):`,
      CHROME_TARGET_EXAMPLE,
      '4. Click *Apply → OK* and restart all Chrome windows.',
      `5. Open Chrome via that shortcut, go to ${baseOrigin}/${slug}/chef → KOT Print → turn ON *Auto-Print KOT on New Order*.`,
      '',
      'Note: Mobile/Tablet browsers do not support --kiosk-printing; tap Print on tablets or use a local thermal print bridge.',
    ].join('\n');
  }

  if (category === 'restaurant') {
    return [
      `🍽️ *Duklo Restaurant / Cafe Onboarding Checklist*${shopHeader}`,
      '',
      `1. Owner Login: ${baseOrigin}/${slug}/login (change temp password on 1st login)`,
      '2. Settings → Set GPS Location, Opening/Closing Timings & Direct UPI ID',
      '3. Catalog → Add Menu items & categories',
      `4. Staff & Roles → Add Chef & Waiter 4-digit PINs (Login: ${baseOrigin}/${slug}/staff)`,
      `5. QR Codes Studio → Generate & print Table-wise QR standees (${baseOrigin}/${slug}?table=1..N)`,
      `6. Printer Setup → Keep ${baseOrigin}/${slug}/chef open with Auto-Print KOT ON (Chrome flag: ${CHROME_KIOSK_FLAG})`,
      `7. Test 1 Dine-In order + 1 Call Waiter ping to confirm live sync on ${baseOrigin}/${slug}/waiter`,
    ].join('\n');
  }

  return [
    `🏪 *Duklo Retail Shop / Kirana Onboarding Checklist*${shopHeader}`,
    '',
    `1. Owner Login: ${baseOrigin}/${slug}/login (change temp password on 1st login)`,
    '2. Settings → Set GPS Location, Delivery Radius (km), Timings & Direct UPI ID',
    '3. Catalog → Add products, prices, stock toggles & upload Logo/Banner',
    `4. QR Codes Studio → Download & print Store Counter QR (${baseOrigin}/${slug})`,
    '5. Test 1 sample order, WhatsApp wa.me alert & 12-digit UPI UTR verification',
  ].join('\n');
}

export function buildSetupGuideWhatsAppUrl(
  phone: string,
  category: SetupGuideCategory,
  options?: { shopName?: string; shopSlug?: string; origin?: string }
): string {
  const message = buildSetupGuideWhatsAppMessage(category, options);
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return buildWaMeUrl(phone, message);
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
