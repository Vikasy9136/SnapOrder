import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  buildGoogleMapsUrl,
  detectAndReverseGeocodeLocation,
  hasValidCoords,
  type DetectLocationResult,
} from '../utils/geo';

interface GpsLocationDetectorProps {
  latitude?: number;
  longitude?: number;
  onDetected: (result: DetectLocationResult) => void;
  title?: string;
  description?: string;
  compact?: boolean;
}

export const GpsLocationDetector: React.FC<GpsLocationDetectorProps> = ({
  latitude,
  longitude,
  onDetected,
  title = 'GPS Location Auto-Fill',
  description = 'Capture exact coordinates and auto-fill address, area, city & pincode (you can edit any field afterwards).',
  compact = false,
}) => {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const hasGps = hasValidCoords(latitude, longitude);
  const mapUrl = hasGps ? buildGoogleMapsUrl(latitude, longitude) : null;

  const handleDetect = async () => {
    setStatus('loading');
    setMessage('Detecting accurate GPS location & fetching readable address...');
    try {
      const res = await detectAndReverseGeocodeLocation();
      if (!res.ok) {
        setStatus('error');
        setMessage(res.error || 'Could not detect location. Please enter address manually.');
        return;
      }
      onDetected(res);
      setStatus('ok');
      if (res.geocodeFailed) {
        setMessage(
          `GPS captured (${res.latitude}, ${res.longitude}), but street address lookup was unavailable. Please fill the address fields manually below.`
        );
      } else {
        setMessage(
          'Location detected & address auto-filled! You can freely edit shop number, floor, or landmark without losing your GPS coordinates.'
        );
      }
    } catch {
      setStatus('error');
      setMessage('Could not detect location. Please try again or enter the address manually.');
    }
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-slate-50/80 ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#111827]">{title}</span>
              {hasGps && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                  <CheckCircle2 className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                  GPS Captured ✓
                </span>
              )}
            </div>
            {description && (
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{description}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={status === 'loading'}
          onClick={() => void handleDetect()}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shrink-0 cursor-pointer transition-colors disabled:opacity-60 ${
            hasGps
              ? 'border border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
              : 'bg-[#111827] hover:bg-[#FF6B00] text-white'
          }`}
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Detecting...
            </>
          ) : hasGps ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              Re-detect Location
            </>
          ) : (
            <>
              <LocateFixed className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              Detect Current Location
            </>
          )}
        </button>
      </div>

      {hasGps && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-3 py-1.5 text-[11px]">
          <span className="font-mono text-slate-700">
            Lat: <strong>{latitude!.toFixed(6)}</strong> · Lng: <strong>{longitude!.toFixed(6)}</strong>
          </span>
          {mapUrl && (
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-[#FF6B00] hover:underline"
            >
              View on Map <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {message && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-[11px] font-medium leading-snug ${
            status === 'ok'
              ? 'border-emerald-200 bg-[#ECFDF5] text-[#065F46]'
              : status === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          {message}
        </div>
      )}
    </div>
  );
};
