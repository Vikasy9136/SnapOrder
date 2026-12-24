import type { BusinessType } from '../types';

export const PRODUCT_IMAGE_MAX_DIMENSION = 800;
export const PRODUCT_IMAGE_JPEG_QUALITY = 0.82;
export const PRODUCT_IMAGE_MAX_RAW_BYTES = 25 * 1024 * 1024; // 25 MB raw camera input limit

const NON_PACKAGED_CATEGORY_KEYWORDS = [
  'starter',
  'main course',
  'bread',
  'roti',
  'naan',
  'biryani',
  'rice & biryani',
  'curry',
  'chinese',
  'south indian',
  'tandoor',
  'dessert',
  'sweet',
  'chaat',
  'street food',
  'combo',
  'thali',
  'pizza',
  'burger',
  'pasta',
  'sandwich',
  'wrap',
  'roll',
  'soup',
  'salad',
  'breakfast',
  'fresh',
  'vegetable',
  'fruit',
  'dish',
  'cooked',
];

const PACKAGED_CATEGORY_KEYWORDS = [
  'dairy',
  'milk',
  'staple',
  'grain',
  'snack',
  'biscuit',
  'beverage',
  'drink',
  'personal care',
  'household',
  'oil',
  'ghee',
  'spice',
  'masala',
  'noodle',
  'grocery',
  'packaged',
  'medicine',
  'pharmacy',
  'baby',
  'cleaning',
  'bakery',
];

/**
 * Produces a safe lowercase hyphenated filename slug for Storage paths.
 */
export function slugifyProductImageName(input: string, fallback = 'product'): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return cleaned || fallback;
}

/**
 * Builds the canonical Supabase Storage object path inside `product-images`:
 *   stores/{storeId}/{timestamp}-{slug}.jpg
 */
export function buildStoreProductImagePath(
  storeId: string,
  productName: string,
  timestamp: number = Date.now(),
  ext: 'jpg' | 'webp' = 'jpg'
): string {
  const safeStoreId =
    storeId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '')
      .slice(0, 64) || 'shared';
  const safeSlug = slugifyProductImageName(productName, 'product');
  const safeTs = Number.isFinite(timestamp) && timestamp > 0 ? Math.floor(timestamp) : Date.now();
  return `stores/${safeStoreId}/${safeTs}-${safeSlug}.${ext}`;
}

/**
 * Scales dimensions proportionally so neither width nor height exceeds `maxDimension`.
 * Never upscales images that are already smaller than `maxDimension`.
 */
export function computeCompressedDimensions(
  width: number,
  height: number,
  maxDimension: number = PRODUCT_IMAGE_MAX_DIMENSION
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(Number(width) || 1));
  const safeH = Math.max(1, Math.round(Number(height) || 1));
  const safeMax = Math.max(1, Math.round(Number(maxDimension) || PRODUCT_IMAGE_MAX_DIMENSION));

  if (safeW <= safeMax && safeH <= safeMax) {
    return { width: safeW, height: safeH };
  }

  const ratio = Math.min(safeMax / safeW, safeMax / safeH);
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

/**
 * Validates raw camera/gallery image files before client-side compression.
 * Allows large phone-camera files (up to 25 MB) because they are shrunk to ~800px JPEG.
 */
export function validateRawProductImageFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
  maxBytes: number = PRODUCT_IMAGE_MAX_RAW_BYTES
): string | null {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const hasImageExt = /\.(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i.test(name);
  if (!mime.startsWith('image/') && !hasImageExt) {
    return 'Please select or capture a valid image photo (JPG, PNG, WebP, or HEIC).';
  }
  if (file.size <= 0) {
    return 'The selected image file is empty. Please try capturing again.';
  }
  if (file.size > maxBytes) {
    return `Photo is too large (${formatBytesCompact(file.size)}). Maximum allowed size is ${formatBytesCompact(maxBytes)}.`;
  }
  return null;
}

/**
 * Determines whether "Share this photo to SnapOrder Master Library" should default
 * to checked (packaged retail goods) or unchecked (custom restaurant dishes / fresh items).
 */
export function shouldDefaultShareToMaster(
  businessType: BusinessType | undefined,
  category?: string
): boolean {
  const catLower = (category || '').toLowerCase().trim();

  if (businessType === 'restaurant') {
    if (catLower && PACKAGED_CATEGORY_KEYWORDS.some((kw) => catLower.includes(kw))) {
      // Packaged beverages / bottled drinks inside a restaurant can still default true
      if (catLower.includes('beverage') || catLower.includes('drink')) {
        return true;
      }
    }
    return false;
  }

  if (catLower && NON_PACKAGED_CATEGORY_KEYWORDS.some((kw) => catLower.includes(kw))) {
    return false;
  }

  if (catLower && PACKAGED_CATEGORY_KEYWORDS.some((kw) => catLower.includes(kw))) {
    return true;
  }

  // Retail / kirana stores default to packaged items
  return businessType === 'retail' || !businessType;
}

/**
 * Human-readable compact byte formatter for compression feedback.
 */
export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Detects touch-first mobile devices where `<input capture="environment" />`
 * directly launches the native rear camera app.
 */
export function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) {
    return true;
  }
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return Boolean(hasCoarsePointer && (navigator.maxTouchPoints || 0) > 1);
}

export interface CompressedProductImage {
  file: File;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

async function decodeImageSource(
  blob: Blob
): Promise<{
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this photo. Try JPG, PNG, or WebP.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to compress image on device.'));
        }
      },
      mimeType,
      quality
    );
  });
}

/**
 * Resizes and compresses a camera or gallery photo client-side using HTML5 `<canvas>`:
 * - Max width/height: 800px (preserves aspect ratio, never upscales)
 * - Output format: JPEG (`image/jpeg`), quality `0.82`
 * - Fills white background so transparent PNGs compress cleanly without black edges
 */
export async function compressProductImage(
  input: File | Blob,
  options?: {
    maxDimension?: number;
    quality?: number;
    productName?: string;
  }
): Promise<CompressedProductImage> {
  if (typeof document === 'undefined') {
    throw new Error('Image compression requires a browser environment.');
  }

  const maxDimension = options?.maxDimension ?? PRODUCT_IMAGE_MAX_DIMENSION;
  const quality = options?.quality ?? PRODUCT_IMAGE_JPEG_QUALITY;
  const originalSize = input.size;

  const decoded = await decodeImageSource(input);
  try {
    const target = computeCompressedDimensions(decoded.width, decoded.height, maxDimension);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize image compressor.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.draw(ctx, target.width, target.height);

    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    const slug = slugifyProductImageName(options?.productName || 'product');
    const file = new File([blob], `${slug}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      file,
      width: target.width,
      height: target.height,
      originalSize,
      compressedSize: file.size,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Converts a File/Blob to a Data URL for local preview fallback when Supabase is not configured.
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image preview.'));
    };
    reader.onerror = () => reject(new Error('Could not read image preview.'));
    reader.readAsDataURL(blob);
  });
}
