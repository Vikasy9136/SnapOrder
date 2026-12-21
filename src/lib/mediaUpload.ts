import { isSupabaseConfigured, SUPABASE_MEDIA_BUCKET, supabase } from './supabase';

export type MediaFolder = 'products' | 'logos' | 'campaigns' | 'heroes';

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

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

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
