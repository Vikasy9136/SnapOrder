/**
 * High-contrast inline SVG payment acceptance badges for Duklo QR standees.
 * 100% self-contained vector SVG — zero external image URLs, works offline,
 * and rasterizes cleanly at high DPI for A4 print-ready PDF exports.
 */

export const UPI_BADGE_BRANDS = ['GPay', 'PhonePe', 'Paytm', 'BHIM', 'UPI'] as const;
export type UpiBadgeBrand = (typeof UPI_BADGE_BRANDS)[number];

/**
 * Generates a single self-contained horizontal SVG for the "ACCEPTED HERE" strip
 * featuring GPay, PhonePe, Paytm, BHIM, and UPI vector marks.
 */
export function buildUpiAcceptanceStripSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 108" width="600" height="108" role="img" aria-label="Pay at checkout via: GPay, PhonePe, Paytm, BHIM, UPI">
  <rect x="1" y="1" width="598" height="106" rx="14" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2"/>
  <text x="300" y="26" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="800" letter-spacing="1.8" fill="#475569">PAY AT CHECKOUT VIA</text>
  <line x1="28" y1="36" x2="572" y2="36" stroke="#E2E8F0" stroke-width="1.2"/>

  <!-- 1. Google Pay (GPay) -->
  <g transform="translate(22, 46)">
    <rect x="0" y="0" width="104" height="48" rx="9" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    <g transform="translate(13, 12) scale(1.0)">
      <path fill="#4285F4" d="M23.04 12.26c0-.82-.07-1.6-.21-2.36H12v4.47h6.19a5.3 5.3 0 0 1-2.29 3.47v2.88h3.71c2.17-2 3.43-4.94 3.43-8.46z"/>
      <path fill="#34A853" d="M12 23.5c3.1 0 5.71-1.03 7.61-2.78l-3.71-2.88c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.02-6.45-4.74H1.72v2.97A11.49 11.49 0 0 0 12 23.5z"/>
      <path fill="#FBBC05" d="M5.55 14.2a6.9 6.9 0 0 1 0-4.4V6.83H1.72a11.5 11.5 0 0 0 0 10.34l3.83-2.97z"/>
      <path fill="#EA4335" d="M12 5.06c1.69 0 3.2.58 4.4 1.72l3.3-3.3C17.7 1.62 15.1.5 12 .5A11.49 11.49 0 0 0 1.72 6.83L5.55 9.8C6.46 7.08 9 5.06 12 5.06z"/>
    </g>
    <text x="44" y="31" font-family="Arial,Helvetica,sans-serif" font-size="20" font-weight="700" fill="#3C4043">Pay</text>
  </g>

  <!-- 2. PhonePe -->
  <g transform="translate(136, 46)">
    <rect x="0" y="0" width="110" height="48" rx="9" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    <circle cx="24" cy="24" r="14" fill="#5F259F"/>
    <text x="24" y="30" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="18" font-weight="800" fill="#FFFFFF">पे</text>
    <text x="44" y="30" font-family="Arial,Helvetica,sans-serif" font-size="15.5" font-weight="800" fill="#5F259F">PhonePe</text>
  </g>

  <!-- 3. Paytm -->
  <g transform="translate(256, 46)">
    <rect x="0" y="0" width="102" height="48" rx="9" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    <text x="51" y="31" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="21" font-weight="900" letter-spacing="-0.6">
      <tspan fill="#002970">Pay</tspan><tspan fill="#00BAF2">tm</tspan>
    </text>
  </g>

  <!-- 4. BHIM -->
  <g transform="translate(368, 46)">
    <rect x="0" y="0" width="102" height="48" rx="9" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    <text x="14" y="31" font-family="Arial,Helvetica,sans-serif" font-size="19" font-weight="900" font-style="italic" fill="#334155">BHIM</text>
    <polygon points="73,13 84,24 73,35 77,35 88,24 77,13" fill="#F47721"/>
    <polygon points="81,13 92,24 81,35 85,35 96,24 85,13" fill="#097939"/>
  </g>

  <!-- 5. UPI -->
  <g transform="translate(480, 46)">
    <rect x="0" y="0" width="98" height="48" rx="9" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    <text x="14" y="32" font-family="Arial,Helvetica,sans-serif" font-size="23" font-weight="900" font-style="italic" letter-spacing="0.4" fill="#334155">UPI</text>
    <polygon points="68,14 80,24 68,34 73,34 85,24 73,14" fill="#F47721"/>
    <polygon points="75,14 87,24 75,34 80,34 92,24 80,14" fill="#097939"/>
  </g>
</svg>`;
}

/**
 * Rasterizes the inline UPI acceptance SVG into a crisp high-DPI PNG dataURL
 * for embedding in A4 print-ready jsPDF documents (zero network calls, zero CORS issues).
 */
export async function rasterizeUpiStripToPngDataUrl(scale = 2): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const svgMarkup = buildUpiAcceptanceStripSvg();
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.round(600 * scale);
        const h = Math.round(108 * scale);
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
    img.src = encoded;
  });
}
