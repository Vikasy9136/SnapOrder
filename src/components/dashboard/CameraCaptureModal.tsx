import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  compressProductImage,
  formatBytesCompact,
  PRODUCT_IMAGE_JPEG_QUALITY,
  PRODUCT_IMAGE_MAX_DIMENSION,
  type CompressedProductImage,
} from '../../utils/productImageUpload';

interface CameraCaptureModalProps {
  open: boolean;
  productName: string;
  onClose: () => void;
  onCapture: (result: CompressedProductImage) => void;
  onFallbackFilePick?: () => void;
  title?: string;
  reviewTitle?: string;
  aspectClass?: string;
  cropGuideShape?: 'square' | 'wide';
  maxDimension?: number;
  quality?: number;
  filePrefix?: string;
  objectFitClass?: 'object-contain' | 'object-cover';
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  productName,
  onClose,
  onCapture,
  onFallbackFilePick,
  title = 'Click Product Photo',
  reviewTitle = 'Review Captured Photo',
  aspectClass = 'aspect-square',
  cropGuideShape = 'square',
  maxDimension = PRODUCT_IMAGE_MAX_DIMENSION,
  quality = PRODUCT_IMAGE_JPEG_QUALITY,
  filePrefix,
  objectFitClass = 'object-contain',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<{
    result: CompressedProductImage;
    previewUrl: string;
  } | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearPreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setError(
          'Live camera is not available in this browser. Use the phone camera or gallery picker instead.'
        );
        return;
      }

      setStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: cropGuideShape === 'wide' ? 720 : 1280 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay promise may reject on some browsers even when video displays
          });
        }
      } catch (err) {
        const domErr = err as { name?: string; message?: string };
        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          setError(
            'Camera permission was denied. Allow camera access in browser settings or use the file picker.'
          );
        } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
          setError('No camera was detected on this device. Please upload a photo from gallery.');
        } else {
          setError(
            domErr?.message ||
              'Could not start camera preview. Please try the phone camera or gallery picker.'
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream, cropGuideShape]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearPreviewUrl();
      setCaptured(null);
      setError(null);
      return;
    }

    if (!captured) {
      void startCamera(facingMode);
    }

    return () => {
      stopStream();
    };
  }, [open, facingMode, captured, startCamera, stopStream, clearPreviewUrl]);

  useEffect(() => {
    return () => {
      stopStream();
      clearPreviewUrl();
    };
  }, [stopStream, clearPreviewUrl]);

  if (!open) return null;

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setError('Camera is still warming up. Please wait a moment and try again.');
      return;
    }

    setCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not capture frame.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Capture failed.'))),
          'image/jpeg',
          0.95
        );
      });

      const compressed = await compressProductImage(rawBlob, {
        maxDimension,
        quality,
        productName: filePrefix || productName || 'photo',
      });

      stopStream();
      clearPreviewUrl();
      const previewUrl = URL.createObjectURL(compressed.file);
      previewUrlRef.current = previewUrl;
      setCaptured({ result: compressed, previewUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture photo.');
    } finally {
      setCapturing(false);
    }
  };

  const handleRetake = () => {
    clearPreviewUrl();
    setCaptured(null);
  };

  const handleUsePhoto = () => {
    if (!captured) return;
    const result = captured.result;
    stopStream();
    onCapture(result);
    onClose();
  };

  const handleClose = () => {
    stopStream();
    clearPreviewUrl();
    setCaptured(null);
    onClose();
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Camera Capture"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              {captured ? reviewTitle : title}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`relative bg-slate-950 ${aspectClass} w-full flex items-center justify-center overflow-hidden`}>
          {captured ? (
            <>
              <img
                src={captured.previewUrl}
                alt={productName || 'Captured photo preview'}
                className={`w-full h-full ${objectFitClass} bg-white`}
              />
              <span className="absolute bottom-3 left-3 rounded-md bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white">
                {captured.result.width}×{captured.result.height} ·{' '}
                {formatBytesCompact(captured.result.compressedSize)}
              </span>
            </>
          ) : error ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm font-medium text-white/90">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry Camera
                </button>
                {onFallbackFilePick && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onFallbackFilePick();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Choose Photo
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                  <span className="text-xs font-medium">Starting camera...</span>
                </div>
              )}
              {!starting && (
                <div
                  className={`pointer-events-none absolute rounded-2xl border-2 border-dashed border-white/60 ${
                    cropGuideShape === 'wide' ? 'inset-x-5 inset-y-6' : 'inset-8'
                  }`}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
                title="Switch front / rear camera"
                className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-black/55 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-black/75 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Flip
              </button>
            </>
          )}
        </div>

        <div className="px-4 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
          {captured ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer flex-1"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0C831F] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer flex-1"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Use This Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={starting || capturing || Boolean(error)}
                onClick={() => void handleCaptureFrame()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] px-5 py-2 text-xs font-bold text-white hover:bg-[#E65A00] disabled:opacity-50 cursor-pointer"
              >
                {capturing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Optimizing...
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    Capture Photo
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
