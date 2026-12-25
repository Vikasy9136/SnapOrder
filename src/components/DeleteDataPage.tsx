import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldAlert, Trash2 } from 'lucide-react';
import { submitDataDeletionRequest } from '../services/complianceService';
import type { DataDeletionRequest, DeletionAccountType, PortalRoute } from '../types';
import { SnapOrderLogo } from './SnapOrderLogo';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';

interface DeleteDataPageProps {
  onNavigate: (route: PortalRoute) => void;
}

const DELETION_REASONS = [
  'I no longer use SnapOrder',
  'Privacy or data minimization concern',
  'Duplicate or test account',
  'Closed my shop or business',
  'Other reason',
];

export const DeleteDataPage: React.FC<DeleteDataPageProps> = ({ onNavigate }) => {
  const { settings: brandSettings } = usePlatformSettings();
  const [fullName, setFullName] = useState('');
  const [contactIdentifier, setContactIdentifier] = useState('');
  const [accountType, setAccountType] = useState<DeletionAccountType>('customer');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<DataDeletionRequest | null>(null);
  const [syncedToSupabase, setSyncedToSupabase] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await submitDataDeletionRequest({
      fullName,
      contactIdentifier,
      accountType,
      reason: reason || undefined,
      confirmed,
    });
    setSubmitting(false);
    if (res.error || !res.request) {
      setError(res.error || 'Could not submit your data deletion request.');
      return;
    }
    setSyncedToSupabase(res.syncedToSupabase);
    setSubmitted(res.request);
  };

  return (
    <div className="min-h-screen auth-peach-glow text-[#111827] flex flex-col">
      <header className="bg-white/90 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <SnapOrderLogo size="sm" />
          </button>
          <div className="flex items-center gap-3 text-xs font-semibold text-[#4B5563]">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="hover:text-[#FF6B00] cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'contact' })}
              className="hover:text-[#FF6B00] cursor-pointer"
            >
              Contact
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-xl saas-card p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-3 py-1 text-xs font-bold text-[#C2410C]">
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              DPDP Act Data Erasure
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
              Request personal data deletion
            </h1>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Submit a verified request to permanently erase your personal details from {brandSettings.brandName}.
              Our Grievance &amp; Compliance team processes requests within 15 business days.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {submitted ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
                  <CheckCircle2 className="w-5 h-5 text-[#0C831F]" aria-hidden="true" />
                  Deletion request received
                </div>
                <div className="rounded-lg bg-white border border-[#A7F3D0] px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#4B5563]">Reference Request ID</span>
                  <span className="font-mono text-sm font-bold text-[#111827]">
                    #{submitted.requestCode}
                  </span>
                </div>
                <p className="text-xs text-[#065F46] leading-relaxed">
                  We have logged the erasure request for{' '}
                  <strong>{submitted.fullName}</strong> ({submitted.contactIdentifier}) as a{' '}
                  <strong>{submitted.accountType === 'shop_owner' ? 'Shop Owner' : 'Customer'}</strong>.
                  Keep your Request ID for follow-up.
                </p>
                {!syncedToSupabase && (
                  <p className="text-[11px] text-[#065F46]/80">
                    Stored locally for review. Apply the latest section 13 SQL in Supabase so requests sync directly to the Admin console across devices.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'landing' })}
                  className="rounded-full btn-brand-orange px-5 py-2.5 text-xs font-bold cursor-pointer"
                >
                  Return to Home
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'contact' })}
                  className="rounded-full border border-[#E5E7EB] px-4 py-2.5 text-xs font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Contact Support
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="del-name" className="block text-xs font-semibold text-[#111827] mb-1">
                  Full Name *
                </label>
                <input
                  id="del-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                />
              </div>

              <div>
                <label htmlFor="del-contact" className="block text-xs font-semibold text-[#111827] mb-1">
                  Registered Email or Phone Number *
                </label>
                <input
                  id="del-contact"
                  type="text"
                  required
                  value={contactIdentifier}
                  onChange={(e) => setContactIdentifier(e.target.value)}
                  placeholder="name@example.com or 9876543210"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="del-type" className="block text-xs font-semibold text-[#111827] mb-1">
                    Account Type *
                  </label>
                  <select
                    id="del-type"
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as DeletionAccountType)}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="customer">Customer</option>
                    <option value="shop_owner">Shop Owner</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="del-reason" className="block text-xs font-semibold text-[#111827] mb-1">
                    Reason (Optional)
                  </label>
                  <select
                    id="del-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="">Select a reason</option>
                    {DELETION_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                />
                <span className="text-xs text-[#4B5563] leading-relaxed">
                  I understand that deleting my personal data is permanent and cannot be undone,
                  except records required to be retained by law for accounting/tax compliance.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !confirmed}
                className="w-full rounded-full btn-brand-orange py-2.5 text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Submitting Request...' : 'Submit Data Deletion Request'}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#6B7280] text-center">
                <ShieldAlert className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
                Only need to stop emails?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'unsubscribe' })}
                  className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                >
                  Unsubscribe instead
                </button>
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
