import { isSupabaseConfigured, SUPABASE_MEDIA_BUCKET, supabase } from './supabase';

export type MediaFolder = 'products' | 'logos' | 'banners' | 'campaigns' | 'heroes' | 'demo-videos' | 'support';

export interface MediaUploadResult {
  url: string;
  mode: 'supabase' | 'local';
  path?: string;
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
]);

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

function getFileExtension(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && fromName.length <= 5) return fromName;
  const subtype = file.type.split('/')[1]?.split('+')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '');
  return subtype || 'png';
}

function sanitizeSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'asset'
  );
}

export function validateImageFile(
  file: File,
  maxBytes: number = DEFAULT_MAX_BYTES
): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type) && !file.type.startsWith('image/')) {
    return 'Please select a valid image file (PNG, JPG, WebP, GIF, or SVG).';
  }
  if (file.size > maxBytes) {
    const sizeKb = Math.round(file.size / 1024);
    const limitLabel =
      maxBytes >= 1024 * 1024
        ? `${(maxBytes / (1024 * 1024)).toFixed(maxBytes % (1024 * 1024) === 0 ? 0 : 1)}MB`
        : `${Math.round(maxBytes / 1024)}KB`;
    return `Image is too large (${sizeKb}KB). Maximum allowed size is ${limitLabel}.`;
  }
  return null;
}

/**
 * Uploads an image file to the public `snaporder-media` Supabase Storage bucket
 * and returns its public URL. Throws a user-friendly Error when Supabase Storage
 * is not configured or rejects the upload so callers can fall back cleanly.
 */
export async function uploadMediaFile(
  file: File,
  folder: MediaFolder,
  ownerSlug: string = 'shared',
  maxBytes: number = DEFAULT_MAX_BYTES
): Promise<MediaUploadResult> {
  const validationError = validateImageFile(file, maxBytes);
  if (validationError) {
    throw new Error(validationError);
  }

  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase Storage is not configured yet. Please paste a direct image URL instead.'
    );
  }

  const ext = getFileExtension(file);
  const safeOwner = sanitizeSegment(ownerSlug);
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${folder}/${safeOwner}/${uniqueId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message ||
        `Upload to "${SUPABASE_MEDIA_BUCKET}" failed. Verify the bucket exists and allows uploads.`
    );
  }

  const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error('Image uploaded, but no public URL was returned by Supabase Storage.');
  }

  return {
    url: data.publicUrl,
    mode: 'supabase',
    path,
  };
}

export const PLATFORM_ASSETS_BUCKET = 'platform-assets';

const ALLOWED_LOGO_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export function validatePlatformLogoFile(
  file: File,
  maxBytes: number = 5 * 1024 * 1024
): string | null {
  const lower = (file.name || '').toLowerCase();
  const extOk =
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.svg');
  if (!ALLOWED_LOGO_TYPES.has(file.type) && !extOk) {
    return 'Logo must be PNG, JPG, WebP, or SVG.';
  }
  if (file.size > maxBytes) {
    return `Logo is too large (${Math.round(file.size / 1024)}KB). Max allowed size is 5MB.`;
  }
  return null;
}

export function extractPlatformAssetPath(publicUrl: string): string | null {
  if (!publicUrl) return null;
  try {
    const parsed = new URL(publicUrl);
    const marker = `/storage/v1/object/public/${PLATFORM_ASSETS_BUCKET}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx < 0) return null;
    const raw = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    if (!raw || raw.includes('..')) return null;
    return raw;
  } catch {
    return null;
  }
}

export async function uploadPlatformAssetFile(file: File): Promise<MediaUploadResult> {
  const validationError = validatePlatformLogoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase Storage is not configured yet. Please paste a direct image URL.');
  }

  const ext = getFileExtension(file);
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `logos/brand-${uniqueId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(PLATFORM_ASSETS_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    const msg = (uploadError.message || '').toLowerCase();
    // If platform-assets bucket has not been created yet via SQL migration, fall back cleanly
    if (msg.includes('bucket not found') || msg.includes('not found')) {
      return uploadMediaFile(file, 'logos', 'platform', 5 * 1024 * 1024);
    }
    throw new Error(uploadError.message || 'Logo upload to platform-assets failed.');
  }

  const { data } = supabase.storage.from(PLATFORM_ASSETS_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error('Logo uploaded, but no public URL was returned by Supabase Storage.');
  }
  return { url: data.publicUrl, mode: 'supabase', path };
}

export async function deletePlatformAssetFile(publicUrl: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const path = extractPlatformAssetPath(publicUrl);
  if (!path) return;
  try {
    await supabase.storage.from(PLATFORM_ASSETS_BUCKET).remove([path]);
  } catch {
    // Best-effort cleanup; ignore missing file or permission errors
  }
}

export function validateVideoFile(
  file: File,
  maxBytes: number = DEFAULT_MAX_VIDEO_BYTES
): string | null {
  const lowerName = file.name.toLowerCase();
  const hasVideoExt =
    lowerName.endsWith('.mp4') ||
    lowerName.endsWith('.webm') ||
    lowerName.endsWith('.mov') ||
    lowerName.endsWith('.ogg');

  if (!ALLOWED_VIDEO_TYPES.has(file.type) && !hasVideoExt) {
    return 'Please select a valid video file (MP4, WebM, MOV, or OGG).';
  }
  if (file.size > maxBytes) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return `Video is too large (${sizeMb}MB). Maximum allowed size is ${limitMb}MB. You can also paste a YouTube or Vimeo link.`;
  }
  return null;
}

/**
 * Uploads a demo video file to the public `snaporder-media` Supabase Storage bucket
 * and returns its public URL.
 */
export async function uploadVideoFile(
  file: File,
  folder: MediaFolder = 'demo-videos',
  ownerSlug: string = 'platform',
  maxBytes: number = DEFAULT_MAX_VIDEO_BYTES
): Promise<MediaUploadResult> {
  const validationError = validateVideoFile(file, maxBytes);
  if (validationError) {
    throw new Error(validationError);
  }

  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase Storage is not configured yet. Please paste a direct MP4, YouTube, or Vimeo URL instead.'
    );
  }

  const ext = getFileExtension(file);
  const safeOwner = sanitizeSegment(ownerSlug);
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${folder}/${safeOwner}/${uniqueId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type || 'video/mp4',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message ||
        `Video upload to "${SUPABASE_MEDIA_BUCKET}" failed. Verify the bucket size limit or paste a YouTube/Vimeo link.`
    );
  }

  const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error('Video uploaded, but no public URL was returned by Supabase Storage.');
  }

  return {
    url: data.publicUrl,
    mode: 'supabase',
    path,
  };
}
