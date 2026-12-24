import { uploadMediaFile } from '../lib/mediaUpload';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizeEdgeFunctionSlug } from '../utils/edgeFunction';
import { buildNormalizedProductKey } from '../utils/productImageMatcher';
import { buildStoreProductImagePath } from '../utils/productImageUpload';

export const PRODUCT_IMAGES_BUCKET = 'product-images';

export type ProductImageSource =
  | 'open_food_facts'
  | 'wikimedia'
  | 'manual_upload'
  | 'admin_verified';

export interface FindProductImageResult {
  found: boolean;
  cached: boolean;
  imageUrl: string | null;
  source?: ProductImageSource;
  isVerified?: boolean;
  normalizedKey: string;
  message?: string;
}

const FIND_PRODUCT_IMAGE_FN = normalizeEdgeFunctionSlug(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_FIND_PRODUCT_IMAGE_FN,
  'bright-worker'
);

const FALLBACK_MESSAGE = 'No exact free match found. Please upload a photo.';

async function extractEdgeMessage(error: unknown): Promise<string | undefined> {
  const errObj = error as {
    context?: Response | { json?: () => Promise<unknown> };
  };
  const ctx = errObj?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned =
        typeof (ctx as Response).clone === 'function' ? (ctx as Response).clone() : ctx;
      const jsonFn = (cloned as { json?: () => Promise<unknown> }).json;
      if (typeof jsonFn === 'function') {
        const body = (await jsonFn.call(cloned)) as { message?: string; error?: string };
        if (body?.message || body?.error) {
          return String(body.message || body.error);
        }
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return undefined;
}

/**
 * Lightweight cache-only lookup directly against `public.master_product_images`.
 * Used on input blur so existing shared images appear instantaneously with zero
 * external API requests or Edge Function cold starts.
 */
export async function lookupCachedMasterImage(params: {
  productName: string;
  brand?: string;
}): Promise<FindProductImageResult> {
  const normalizedKey = buildNormalizedProductKey(params.productName, params.brand);
  if (!normalizedKey || normalizedKey.length < 2 || !isSupabaseConfigured || !supabase) {
    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey,
    };
  }

  try {
    const { data, error } = await supabase
      .from('master_product_images')
      .select('image_url, source, is_verified')
      .eq('normalized_key', normalizedKey)
      .maybeSingle();

    if (error || !data?.image_url) {
      return {
        found: false,
        cached: false,
        imageUrl: null,
        normalizedKey,
      };
    }

    return {
      found: true,
      cached: true,
      imageUrl: String(data.image_url),
      source: (data.source as ProductImageSource) || 'open_food_facts',
      isVerified: Boolean(data.is_verified),
      normalizedKey,
    };
  } catch {
    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey,
    };
  }
}

/**
 * Calls the `find-product-image` Edge Function:
 * 1) Checks shared `master_product_images` cache first (increments usage_count on hit).
 * 2) On cache miss, searches Open Food Facts with strict brand matching, caches the image
 *    permanently in Supabase Storage (`product-images/master/...`), and saves the DB row.
 * 3) Falls back cleanly so owners can upload a photo manually.
 */
export async function findProductImage(params: {
  productName: string;
  brand?: string;
  storeId?: string;
}): Promise<FindProductImageResult> {
  const productName = params.productName.trim();
  const brand = params.brand?.trim() || undefined;
  const normalizedKey = buildNormalizedProductKey(productName, brand);

  if (!normalizedKey || normalizedKey.length < 2) {
    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey: '',
      message: 'Please enter a product name first.',
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey,
      message: 'Connect Supabase and deploy find-product-image to auto-search free product images.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke(FIND_PRODUCT_IMAGE_FN, {
      body: {
        productName,
        brand,
        storeId: params.storeId,
      },
    });

    if (error) {
      const serverMsg = await extractEdgeMessage(error);
      // Graceful fallback: try direct read of shared cache table in case Edge Function is not deployed yet
      const directCache = await lookupCachedMasterImage({ productName, brand });
      if (directCache.found) {
        return directCache;
      }
      return {
        found: false,
        cached: false,
        imageUrl: null,
        normalizedKey,
        message: serverMsg || FALLBACK_MESSAGE,
      };
    }

    const payload = (data || {}) as {
      found?: boolean;
      cached?: boolean;
      imageUrl?: string | null;
      source?: ProductImageSource;
      isVerified?: boolean;
      normalizedKey?: string;
      message?: string;
    };

    if (payload.found && payload.imageUrl) {
      return {
        found: true,
        cached: Boolean(payload.cached),
        imageUrl: String(payload.imageUrl),
        source: payload.source || 'open_food_facts',
        isVerified: Boolean(payload.isVerified),
        normalizedKey: payload.normalizedKey || normalizedKey,
      };
    }

    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey: payload.normalizedKey || normalizedKey,
      message: payload.message || FALLBACK_MESSAGE,
    };
  } catch {
    return {
      found: false,
      cached: false,
      imageUrl: null,
      normalizedKey,
      message: FALLBACK_MESSAGE,
    };
  }
}

/**
 * Optionally saves a store owner's manually uploaded product photo into the shared
 * `master_product_images` table if that `normalized_key` is not already present.
 * Non-blocking and silent on duplicate key or unmigrated DB.
 */
export async function contributeManualMasterImage(params: {
  productName: string;
  brand?: string;
  imageUrl: string;
}): Promise<boolean> {
  const imageUrl = params.imageUrl.trim();
  const productName = params.productName.trim();
  const brand = params.brand?.trim() || null;
  const normalizedKey = buildNormalizedProductKey(productName, brand);

  if (
    !isSupabaseConfigured ||
    !supabase ||
    !normalizedKey ||
    normalizedKey.length < 2 ||
    !/^https:\/\//i.test(imageUrl)
  ) {
    return false;
  }

  try {
    const { data: existing } = await supabase
      .from('master_product_images')
      .select('id')
      .eq('normalized_key', normalizedKey)
      .maybeSingle();

    if (existing?.id) return false;

    const { error } = await supabase.from('master_product_images').insert({
      normalized_key: normalizedKey,
      brand,
      product_name: productName,
      image_url: imageUrl,
      source: 'manual_upload',
      is_verified: false,
      usage_count: 1,
    });

    return !error;
  } catch {
    return false;
  }
}

export interface UploadStoreProductImageResult {
  url: string;
  path: string;
  bucket: string;
  fallbackUsed: boolean;
}

/**
 * Uploads an already-compressed product photo (JPEG <= 800px) directly to the
 * public Supabase Storage bucket:
 *   product-images/stores/{storeId}/{timestamp}-{slug}.jpg
 *
 * If the `product-images` bucket policy for `stores/*` hasn't been applied yet
 * in Supabase SQL Editor, falls back cleanly to `snaporder-media` so store owners
 * can keep adding products without interruption.
 */
export async function uploadStoreProductImage(params: {
  file: File;
  storeId: string;
  storeSlug?: string;
  productName: string;
}): Promise<UploadStoreProductImageResult> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase Storage is not configured yet. Please paste a direct image URL instead.'
    );
  }

  const path = buildStoreProductImagePath(params.storeId, params.productName, Date.now(), 'jpg');

  const { error: uploadError } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(path, params.file, {
      cacheControl: '31536000',
      contentType: params.file.type || 'image/jpeg',
      upsert: false,
    });

  if (!uploadError) {
    const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) {
      throw new Error('Image uploaded, but no public URL was returned by Supabase Storage.');
    }
    return {
      url: data.publicUrl,
      path,
      bucket: PRODUCT_IMAGES_BUCKET,
      fallbackUsed: false,
    };
  }

  // Detect RLS / policy / missing bucket errors and attempt graceful fallback to snaporder-media
  const msg = String(uploadError.message || '').toLowerCase();
  const isPolicyOrBucketIssue =
    msg.includes('row-level security') ||
    msg.includes('policy') ||
    msg.includes('permission') ||
    msg.includes('unauthorized') ||
    msg.includes('not found') ||
    msg.includes('bucket');

  if (isPolicyOrBucketIssue) {
    const fallback = await uploadMediaFile(
      params.file,
      'products',
      params.storeSlug || params.storeId,
      5 * 1024 * 1024
    );
    return {
      url: fallback.url,
      path: fallback.path || path,
      bucket: 'snaporder-media',
      fallbackUsed: true,
    };
  }

  throw new Error(
    uploadError.message || 'Could not upload photo to Supabase Storage. Please try again.'
  );
}
