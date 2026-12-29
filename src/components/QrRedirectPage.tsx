import React, { useEffect, useState } from 'react';
import { AlertTriangle, Briefcase, Home, Loader2, QrCode } from 'lucide-react';
import type { PortalRoute, Shop } from '../types';
import { resolveQrCode, type ResolveQrResult } from '../services/qrCodeService';
import { resolveTableQrCode } from '../services/tableQrService';
import { SnapOrderLogo } from './SnapOrderLogo';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';

interface QrRedirectPageProps {
  code: string;
  shops: Shop[];
  onNavigate: (route: PortalRoute) => void;
}

export const QrRedirectPage: React.FC<QrRedirectPageProps> = ({ code, shops, onNavigate }) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [state, setState] = useState<'loading' | 'resolved'>('loading');
  const [result, setResult] = useState<ResolveQrResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    void (async () => {
      const storeRes = await resolveQrCode(code, shops);
      if (cancelled) return;
      if (storeRes.found) {
        setResult(storeRes);
        setState('resolved');
        if (storeRes.status === 'active' && storeRes.storeSlug) {
          onNavigate({
            view: 'storefront',
            shopSlug: storeRes.storeSlug,
            tableNumber: storeRes.tableNumber || undefined,
          });
        }
        return;
      }

      // Check Restaurant-specific Table QR codes
      const tableRes = await resolveTableQrCode(code, shops);
      if (cancelled) return;
      if (tableRes.status === 'active' && tableRes.storeSlug) {
        setResult({
          found: true,
          code: tableRes.qrCode,
          status: 'active',
          storeSlug: tableRes.storeSlug,
          storeName: tableRes.storeName,
          tableNumber: tableRes.tableNumber,
        });
        setState('resolved');
        onNavigate({
          view: 'storefront',
          shopSlug: tableRes.storeSlug,
          tableNumber: tableRes.tableNumber || undefined,
        });
        return;
      }
      if (tableRes.status === 'unassigned') {
        setResult({
          found: true,
          code: tableRes.qrCode,
          status: 'unassigned',
        });
        setState('resolved');
        return;
      }

      setResult(storeRes);
      setState('resolved');
    })();
    return () => {
      cancelled = true;
    };
  }, [code, shops, onNavigate]);

  if (state === 'loading' || result?.status === 'active') {
    return (
      <div className="min-h-screen bg-[#FFF5EB] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <SnapOrderLogo size="md" />
        <Loader2 className="w-8 h-8 text-[#FF6B00] animate-spin" aria-hidden="true" />
        <p className="text-sm font-bold text-slate-800">
          {result?.storeName ? `Opening ${result.storeName}...` : 'Checking QR Standee...'}
        </p>
        <span className="font-mono text-xs text-slate-500">{code}</span>
      </div>
    );
  }

  if (result?.status === 'unassigned') {
    return (
      <div className="min-h-screen bg-[#FFF5EB] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#FED7AA] shadow-lg p-7 text-center space-y-5">
          <div className="flex justify-center">
            <SnapOrderLogo size="md" />
          </div>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#ECFDF5] border border-emerald-200 flex items-center justify-center text-[#0C831F]">
            <QrCode className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <span className="inline-block rounded-md border border-[#0C831F] bg-[#ECFDF5] px-3 py-1 font-mono text-sm font-extrabold text-[#065F46]">
              {result.code}
            </span>
            <h1 className="text-lg font-extrabold text-[#111827] pt-1">
              This QR Standee ({result.code}) is Ready to Activate
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Please login as Reseller or Admin to link it to a store.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'sales_portal' })}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white py-2.5 px-4 text-xs font-bold cursor-pointer"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              Reseller Login
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'admin', tab: 'qr_inventory' })}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-emerald-800 text-white py-2.5 px-4 text-xs font-bold cursor-pointer"
            >
              Admin Login
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            Go to {brandSettings.brandName} Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-lg p-7 text-center space-y-5">
        <div className="flex justify-center">
          <SnapOrderLogo size="md" />
        </div>
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <AlertTriangle className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-lg font-extrabold text-[#111827]">
            This QR code is deactivated or invalid.
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Code <span className="font-mono font-bold">{result?.code || code}</span> could not be opened. Ask the store owner or {brandSettings.brandName} support for an active QR standee.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'landing' })}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 px-5 text-xs font-bold cursor-pointer"
        >
          <Home className="w-4 h-4" aria-hidden="true" />
          Back to {brandSettings.brandName} Home
        </button>
      </div>
    </div>
  );
};
