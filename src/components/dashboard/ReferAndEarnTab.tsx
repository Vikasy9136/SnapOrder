import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Gift,
  MessageCircle,
  Sparkles,
  Store,
  TrendingUp,
} from 'lucide-react';
import type { ReferralRecord, ReferralSettings, Shop } from '../../types';
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext';
import { formatINR } from '../../utils/commerce';
import {
  buildReferralSignupUrl,
  buildReferralWhatsAppShareUrl,
  computeReferralStats,
  describeReferralOffer,
  formatReferralRewardValue,
  getReferralStatusMeta,
} from '../../utils/referrals';

interface ReferAndEarnTabProps {
  shop: Shop;
  shops: Shop[];
  settings: ReferralSettings;
  referrals: ReferralRecord[];
}

export const ReferAndEarnTab: React.FC<ReferAndEarnTabProps> = ({
  shop,
  shops,
  settings,
  referrals,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const referralCode = shop.referralCode || `DK${shop.slug.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 4)}`;
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://duklo.in';
  const signupUrl = buildReferralSignupUrl(origin, referralCode);
  const whatsappUrl = buildReferralWhatsAppShareUrl({
    origin,
    referralCode,
    storeName: shop.name,
    settings,
    brandName: brandSettings.brandName || 'Duklo',
  });
  const offer = describeReferralOffer(settings);

  const stats = useMemo(
    () => computeReferralStats(shop.id, referrals),
    [referrals, shop.id]
  );

  const myReferrals = useMemo(
    () => referrals.filter((r) => r.referrerStoreId === shop.id),
    [referrals, shop.id]
  );

  const shopById = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of shops) map.set(s.id, s);
    return map;
  }, [shops]);

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#111827] flex items-center gap-2">
            <Gift className="w-6 h-6 text-[#FF6B00]" aria-hidden="true" />
            Refer &amp; Earn
          </h2>
          <p className="text-sm text-[#4B5563] mt-0.5">
            Invite nearby shops &amp; restaurants to {brandSettings.brandName || 'Duklo'} and unlock rewards.
          </p>
        </div>
      </div>

      {/* Dynamic Reward Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-[#FF6B00] to-[#C2410C] text-white p-5 sm:p-7 shadow-lg shadow-orange-500/15 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              {settings.isEnabled ? 'Partner Referral Program Active' : 'Program Paused'}
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              {offer.headline}
            </h3>
            <p className="text-sm text-white/90">{offer.subline}</p>
          </div>

          <div className="rounded-2xl bg-white text-[#111827] p-4 sm:p-5 w-full lg:w-auto lg:min-w-[300px] space-y-3 shadow-md">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Your Unique Referral Code
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FFF5EB] border-2 border-dashed border-[#FF6B00] px-4 py-3">
              <span className="font-mono text-2xl font-black tracking-widest text-[#111827]">
                {referralCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(referralCode, 'code')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-3 py-2 text-xs font-bold cursor-pointer shrink-0"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-3.5 py-2.5 text-xs font-bold transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Share on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => void handleCopy(signupUrl, 'link')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 px-3.5 py-2.5 text-xs font-bold cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#0C831F]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Link Copied!' : 'Copy Invite Link'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Referred</span>
            <Store className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#111827] tabular-nums">
            {stats.totalReferred}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Pending</span>
            <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-700 tabular-nums">
            {stats.pendingCount + stats.eligibleCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Rewarded / Paid</span>
            <Check className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#0C831F] tabular-nums">
            {stats.rewardedCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Earned</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#111827] tabular-nums">
            {formatINR(stats.totalEarned)}
          </div>
        </div>
      </div>

      {/* Referral History */}
      <section className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">Referred Stores</h3>
            <p className="text-xs text-slate-500">
              Track every shop or restaurant that joined using your code.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {myReferrals.length} record{myReferrals.length === 1 ? '' : 's'}
          </span>
        </div>

        {myReferrals.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Gift className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
            <div className="text-sm font-bold text-slate-800">No referrals yet</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Share your code <span className="font-mono font-bold text-slate-700">{referralCode}</span> on WhatsApp with nearby shopkeepers to start earning rewards.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {myReferrals.map((row) => {
                const referee = shopById.get(row.refereeStoreId);
                const badge = getReferralStatusMeta(row.status);
                return (
                  <div key={`m-${row.id}`} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111827] truncate">
                          {referee?.name || 'New Store'}
                        </div>
                        {referee?.slug && (
                          <div className="text-[11px] font-mono text-slate-500 truncate">/{referee.slug}</div>
                        )}
                      </div>
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span className="font-mono font-bold text-[#111827]">
                        {formatReferralRewardValue(row.referrerRewardAmount, settings.rewardUnit)}{' '}
                        <span className="font-sans font-normal text-slate-500">
                          · {row.rewardType === 'cashback' ? 'Cashback' : 'Sub. Discount'}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {new Date(row.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-5 py-3 font-bold">Store Joined</th>
                    <th className="px-4 py-3 font-bold">Reward</th>
                    <th className="px-4 py-3 font-bold">Type</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-5 py-3 font-bold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myReferrals.map((row) => {
                    const referee = shopById.get(row.refereeStoreId);
                    const badge = getReferralStatusMeta(row.status);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5">
                          <div className="font-bold text-[#111827]">
                            {referee?.name || 'New Store'}
                          </div>
                          {referee?.slug && (
                            <div className="text-[11px] font-mono text-slate-500">
                              /{referee.slug}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#111827]">
                          {formatReferralRewardValue(row.referrerRewardAmount, settings.rewardUnit)}
                        </td>
                        <td className="px-4 py-3.5 capitalize text-slate-600">
                          {row.rewardType === 'cashback' ? 'Cashback' : 'Sub. Discount'}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right text-slate-500 tabular-nums">
                          {new Date(row.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
