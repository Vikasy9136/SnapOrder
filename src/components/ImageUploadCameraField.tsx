import React, { useRef, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { uploadMediaFile, type MediaFolder } from '../lib/mediaUpload';
import {
  blobToDataUrl,
  compressProductImage,
  formatBytesCompact,
  validateRawProductImageFile,
  type CompressedProductImage,
} from '../utils/productImageUpload';
import { isSafeHttpOrRelativeUrl } from '../utils/theme';
import { CameraCaptureModal } from './dashboard/CameraCaptureModal';

export interface ImageUploadCameraFieldProps {
  label: string;
  helperText?: string;
  value: string;
  onChange: (nextUrl: string) => void;
  folder: Extract<MediaFolder, 'logos' | 'banners' | 'heroes' | 'campaigns'>;
  ownerSlug?: string;
  shape?: 'square' | 'banner';
  maxDimension?: number;
  quality?: number;
  placeholder?: string;
  showUrlInput?: boolean;
  compact?: boolean;
  inputId?: string;
  cameraTitle?: string;
  disabled?: boolean;
  maxBytes?: number;
  onUploadSuccess?: (info: { url: string; mode: 'supabase' | 'local'; sizeLabel?: string }) => void;
}

const DEFAULT_LOGO_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_BANNER_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_STORE_ASSET_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export const ImageUploadCameraField: React.FC<ImageUploadCameraFieldProps> = ({
  label,
  helperText,
  value,
  onChange,
  folder,
  ownerSlug = 'store',
  shape = 'square',
  maxDimension,
  quality = 0.84,
  placeholder,
  showUrlInput = true,
  compact = false,
  inputId,
  cameraTitle,
  disabled = false,
  maxBytes,
  onUploadSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [urlOpen, setUrlOpen] = useState(false);

  const isBanner = shape === 'banner';
  const effectiveMaxBytes = maxBytes ?? (isBanner ? DEFAULT_BANNER_MAX_BYTES : DEFAULT_LOGO_MAX_BYTES);
  const resolvedMaxDim = maxDimension ?? (isBanner ? 1200 : 400);
  const defaultHelperText = isBanner
    ? 'PNG, JPG, or WebP · max 5 MB · recommended 1200×400 px'
    : 'PNG, JPG, or WebP · max 2 MB · recommended 400×400 px';
  const resolvedCameraTitle =
    cameraTitle || (isBanner ? 'Click Store Banner Photo' : 'Click Store Logo Photo');
  const resolvedPlaceholder =
    placeholder || (isBanner ? 'https://... or /images/banner.jpg' : 'https://... or /images/logo.png');

  const safePreviewSrc = value && isSafeHttpOrRelativeUrl(value) ? value : '';

  const uploadCompressed = async (compressed: CompressedProductImage) => {
    setUploading(true);
    setError(null);
    setStatusNote(null);
    const sizeLabel = formatBytesCompact(compressed.compressedSize);
    try {
      const uploaded = await uploadMediaFile(
        compressed.file,
        folder,
        ownerSlug || 'store',
        effectiveMaxBytes
      );
      onChange(uploaded.url);
      setStatusNote(`Uploaded (${sizeLabel})`);
      onUploadSuccess?.({ url: uploaded.url, mode: 'supabase', sizeLabel });
    } catch {
      try {
        // Compress slightly harder if falling back to an inline data URL for reliable persistence
        const compactForInline =
          compressed.compressedSize > 260 * 1024
            ? await compressProductImage(compressed.file, {
                maxDimension: isBanner ? 960 : 400,
                quality: 0.76,
                productName: `${folder}-${ownerSlug || 'store'}`,
              })
            : compressed;
        const dataUrl = await blobToDataUrl(compactForInline.file);
        onChange(dataUrl);
        const finalSize = formatBytesCompact(compactForInline.compressedSize);
        setStatusNote(`Ready (${finalSize})`);
        onUploadSuccess?.({ url: dataUrl, mode: 'local', sizeLabel: finalSize });
      } catch (fallbackErr) {
        setError(
          fallbackErr instanceof Error
            ? fallbackErr.message
            : 'Could not process this image. Please try another photo.'
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_STORE_ASSET_TYPES.has(file.type)) {
      const lower = (file.name || '').toLowerCase();
      if (!lower.endsWith('.png') && !lower.endsWith('.jpg') && !lower.endsWith('.jpeg') && !lower.endsWith('.webp')) {
        setError('Please select a PNG, JPG, or WebP image.');
        return;
      }
    }
    if (file.size > effectiveMaxBytes) {
      const limitMb = Math.round(effectiveMaxBytes / (1024 * 1024));
      setError(`Image is too large. Maximum allowed size is ${limitMb} MB.`);
      return;
    }

    const validationErr = validateRawProductImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setUploading(true);
    setError(null);
    setStatusNote(null);
    try {
      const compressed = await compressProductImage(file, {
        maxDimension: resolvedMaxDim,
        quality,
        productName: `${folder}-${ownerSlug || 'store'}`,
      });
      await uploadCompressed(compressed);
    } catch (err) {
      setUploading(false);
      setError(
        err instanceof Error ? err.message : 'Could not read or compress this image file.'
      );
    }
  };

  const handleCameraCapture = (result: CompressedProductImage) => {
    void uploadCompressed(result);
  };

  const handleRemove = () => {
    onChange('');
    setError(null);
    setStatusNote(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-[11px] font-semibold text-slate-700"
        >
          {label}
        </label>
        {showUrlInput && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setUrlOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-[#FF6B00] cursor-pointer disabled:opacity-50"
          >
            <Link2 className="w-3 h-3" aria-hidden="true" />
            {urlOpen ? 'Hide URL' : 'Paste URL'}
          </button>
        )}
      </div>

      <div
        className={`rounded-xl border border-slate-200 bg-slate-50/70 ${
          compact ? 'p-2.5' : 'p-3'
        } flex ${isBanner ? 'flex-col sm:flex-row sm:items-center' : 'items-center'} gap-3`}
      >
        {/* Preview */}
        <div
          className={`relative shrink-0 overflow-hidden border border-slate-200 bg-white flex items-center justify-center ${
            isBanner
              ? compact
                ? 'w-full sm:w-32 h-16 rounded-lg'
                : 'w-full sm:w-40 h-20 rounded-xl'
              : compact
                ? 'w-14 h-14 rounded-lg'
                : 'w-16 h-16 rounded-xl'
          }`}
        >
          {safePreviewSrc ? (
            <img
              src={safePreviewSrc}
              alt={`${label} preview`}
              referrerPolicy="no-referrer"
              className={`w-full h-full ${isBanner ? 'object-cover' : 'object-contain p-0.5'}`}
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-400 gap-0.5">
              <ImageIcon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[9px] font-semibold uppercase tracking-wider">
                {isBanner ? 'Banner' : 'Logo'}
              </span>
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-white/85 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#FF6B00]" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 hover:border-slate-300 disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {value ? 'Change' : 'Upload Photo'}
            </button>
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => setCameraOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#111827] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#FF6B00] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Live Camera
            </button>
            {value && (
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={handleRemove}
                aria-label={`Remove ${label}`}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
            {statusNote && (
              <span className="font-semibold text-[#0C831F]">{statusNote}</span>
            )}
            <span className="text-slate-500">{helperText || defaultHelperText}</span>
          </div>
        </div>
      </div>

      {showUrlInput && urlOpen && (
        <input
          id={inputId}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setError(null);
            setStatusNote(null);
          }}
          placeholder={resolvedPlaceholder}
          disabled={disabled}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
        />
      )}

      {error && (
        <p role="alert" className="text-[11px] font-medium text-red-600">
          {error}
        </p>
      )}

      <CameraCaptureModal
        open={cameraOpen}
        productName={label}
        filePrefix={`${folder}-${ownerSlug || 'store'}`}
        title={resolvedCameraTitle}
        reviewTitle={isBanner ? 'Review Banner Photo' : 'Review Logo Photo'}
        aspectClass={isBanner ? 'aspect-video' : 'aspect-square'}
        cropGuideShape={isBanner ? 'wide' : 'square'}
        maxDimension={resolvedMaxDim}
        quality={quality}
        objectFitClass={isBanner ? 'object-cover' : 'object-contain'}
        onClose={() => setCameraOpen(false)}
        onCapture={handleCameraCapture}
        onFallbackFilePick={() => fileInputRef.current?.click()}
      />
    </div>
  );
};
