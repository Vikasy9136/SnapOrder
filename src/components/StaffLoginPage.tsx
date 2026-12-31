import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bell, ChefHat, KeyRound, Loader2 } from 'lucide-react';
import { fetchStoreStaff } from '../services/staffService';
import type { PortalRoute, Shop, StoreStaff } from '../types';
import {
  getStaffLandingView,
  matchStaffCredentials,
  saveStaffSession,
  validateStaffPin,
} from '../utils/staffLogic';
import { SnapOrderLogo } from './SnapOrderLogo';
import { BrandFooterCredit } from './BrandFooterCredit';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../utils/platformSettings';

interface StaffLoginPageProps {
  shop: Shop;
  onStaffAuthenticated: (member: StoreStaff) => void;
  onNavigate: (route: PortalRoute) => void;
}

export const StaffLoginPage: React.FC<StaffLoginPageProps> = ({
  shop,
  onStaffAuthenticated,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [staffDirectory, setStaffDirectory] = useState<StoreStaff[]>([]);

  useEffect(() => {
    void fetchStoreStaff(shop.id)
      .then(setStaffDirectory)
      .catch(() => {});
  }, [shop.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!identifier.trim()) {
      setError('Enter your registered mobile number or email.');
      return;
    }
    const pinCheck = validateStaffPin(pin);
    if (!pinCheck.valid) {
      setError(pinCheck.error || 'Enter a valid 4–6 digit PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const fresh = await fetchStoreStaff(shop.id).catch(() => staffDirectory);
      setStaffDirectory(fresh);
      const matched = matchStaffCredentials(fresh, shop.id, identifier, pinCheck.normalized);
      if (!matched) {
        setError('Invalid staff phone/email or PIN. Contact the store owner if inactive.');
        return;
      }
      saveStaffSession(matched);
      onStaffAuthenticated(matched);
      const target = getStaffLandingView(matched.role);
      if (target === 'chef_kds') {
        onNavigate({ view: 'chef_kds', shopSlug: shop.slug });
      } else if (target === 'waiter_panel') {
        onNavigate({ view: 'waiter_panel', shopSlug: shop.slug });
      } else {
        onNavigate({ view: 'dashboard', shopSlug: shop.slug, tab: 'orders' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen auth-peach-glow flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#FED7AA] shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Storefront
          </button>
          <SnapOrderLogo size="sm" />
        </div>

        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FFF5EB] text-[#FF6B00] flex items-center justify-center">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#111827] font-display">
            Staff Quick Login
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            <span className="font-semibold text-[#111827]">{shop.name}</span> · Chef KDS &amp; Waiter Panel
          </p>
          <p className="text-[11px] font-medium text-slate-400">
            {brandSettings.brandName} — {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="staff-login-id" className="block text-xs font-bold text-slate-700 mb-1.5">
              Mobile Number or Email
            </label>
            <input
              id="staff-login-id"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="9876543210 or chef@store.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label htmlFor="staff-login-pin" className="block text-xs font-bold text-slate-700 mb-1.5">
              4–6 Digit PIN
            </label>
            <input
              id="staff-login-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              autoComplete="one-time-code"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-70 cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            Sign In to Role Dashboard
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-center gap-4 text-[11px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1">
            <ChefHat className="w-3.5 h-3.5 text-[#FF6B00]" /> Chef → KDS
          </span>
          <span className="inline-flex items-center gap-1">
            <Bell className="w-3.5 h-3.5 text-[#0C831F]" /> Waiter → Calls
          </span>
        </div>
        <BrandFooterCredit className="pt-2" />
      </div>
    </div>
  );
};
