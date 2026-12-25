import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { extractQrCodeFromScan } from '../utils/qrInventory';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
};

export const QrScannerModal: React.FC<QrScannerModalProps> = ({ open, onClose, onDetected }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopAll = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedRaw = useCallback(
    (raw: string) => {
      if (detectedRef.current) return;
      const code = extractQrCodeFromScan(raw);
      if (code) {
        detectedRef.current = true;
        stopAll();
        onDetected(code);
        onClose();
      }
    },
    [onClose, onDetected, stopAll]
  );

  const startScanner = useCallback(
    async (mode: 'environment' | 'user') => {
      stopAll();
      setError(null);
      detectedRef.current = false;

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setError('Live camera scanning is unavailable here. You can upload a photo of the QR instead.');
        return;
      }

      setStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        // Prefer native BarcodeDetector when available, with jsQR canvas fallback for iOS Safari/Firefox
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        const detector = DetectorCtor ? new DetectorCtor({ formats: ['qr_code'] }) : null;

        let lastScanTime = 0;
        const tick = (ts: number) => {
          if (detectedRef.current) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= 2 && video.videoWidth > 0 && ts - lastScanTime > 160) {
            lastScanTime = ts;
            if (detector) {
              void detector
                .detect(video)
                .then((codes) => {
                  const first = codes[0]?.rawValue;
                  if (first) handleDecodedRaw(first);
                })
                .catch(() => undefined);
            } else {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const result = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (result?.data) {
                  handleDecodedRaw(result.data);
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      } catch (err) {
        const domErr = err as { name?: string; message?: string };
        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          setError('Camera permission denied. Allow camera access or upload a photo of the QR standee.');
        } else if (domErr?.name === 'NotFoundError') {
          setError('No camera detected. Type the short code or upload a QR photo.');
        } else {
          setError(domErr?.message || 'Could not start camera scanner.');
        }
      } finally {
        setStarting(false);
      }
    },
    [handleDecodedRaw, stopAll]
  );

  useEffect(() => {
    if (!open) {
      stopAll();
      setError(null);
      return;
    }
    void startScanner(facingMode);
    return () => stopAll();
  }, [open, facingMode, startScanner, stopAll]);

  const handlePhotoScan = async (file: File) => {
    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not load image.'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Could not read QR photo.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (decoded?.data) {
        handleDecodedRaw(decoded.data);
      } else {
        setError('No readable SnapOrder QR found in that photo. Try moving closer or typing the code.');
      }
    } catch {
      setError('Could not scan that image. Please try typing the short code.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan Pre-Printed QR Standee"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Scan Standee QR</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopAll();
              onClose();
            }}
            aria-label="Close scanner"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative bg-slate-950 aspect-square w-full flex items-center justify-center overflow-hidden">
          <canvas ref={canvasRef} className="hidden" />
          {error ? (
            <div className="p-5 text-center space-y-3">
              <p className="text-xs font-medium text-white/90">{error}</p>
              <button
                type="button"
                onClick={() => void startScanner(facingMode)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry Scanner
              </button>
            </div>
          ) : (
            <>
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              {starting && (
                <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                  <span className="text-xs font-medium">Starting camera...</span>
                </div>
              )}
              {!starting && (
                <div
                  className="pointer-events-none absolute inset-12 rounded-2xl border-2 border-[#FF6B00] shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() => setFacingMode((p) => (p === 'environment' ? 'user' : 'environment'))}
                className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black/80 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Flip
              </button>
            </>
          )}
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
            Scan Photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handlePhotoScan(file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              stopAll();
              onClose();
            }}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
