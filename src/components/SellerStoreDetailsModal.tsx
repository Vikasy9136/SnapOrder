import React, { useEffect, useMemo, useState } from 'react';
import { buildDisplayStoreUrl } from '../utils/url';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  Lock,
  MapPin,
  Pencil,
  Phone,
  QrCode,
  Save,
  Store,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import type { QrCodeRecord, Shop, TableQrRecord } from '../types';
import { buildGoogleMapsUrl, hasValidCoords, isValidIndianPincode } from '../utils/geo';
import { isRestaurantShop } from '../utils/tableQr';
import { normalizeIndianMobile, normalizePincode } from '../utils/adminOnboarding';
import { normalizeSlug } from '../utils/commerce';
import { getShopInitials, type SlugAvailabilityStatus } from '../utils/slugCheck';
import { resolveStrictStoreMedia } from '../utils/storeMedia';
import { GpsLocationDetector } from './GpsLocationDetector';
import { ImageUploadCameraField } from './ImageUploadCameraField';
import { SlugAvailabilityInput } from './SlugAvailabilityInput';
import { TableQrManager } from './TableQrManager';

interface SellerStoreDetailsModalProps {
  shop: Shop | null;
  allShops?: Shop[];
  qrCodes: QrCodeRecord[];
  tableQrCodes: TableQrRecord[];
  tableQrMigrationMissing?: boolean;
  actorUserId?: string | null;
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  onClose: () => void;
  onOpenActivateQr: (shop: Shop) => void;
  onSaveStoreDetails?: (updated: Shop) => void;
  onViewLive: (shop: Shop) => void;
}

type ModalTab = 'details' | 'table_qrs' | 'edit';

export const SellerStoreDetailsModal: React.FC<SellerStoreDetailsModalProps> = ({
  shop,
  allShops = [],
  qrCodes,
  tableQrCodes,
  tableQrMigrationMissing = false,
  actorUserId,
  onTableQrCodesChange,
  onClose,
  onOpenActivateQr,
  onSaveStoreDetails,
  onViewLive,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('details');

  // Editable store location, slug, branding & basic details state
  const [editName, setEditName] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [editSlugStatus, setEditSlugStatus] = useState<SlugAvailabilityStatus>('available');
  const [editLogoUrl, setEditLogoUrl] = useState('');
  const [editBannerUrl, setEditBannerUrl] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPincode, setEditPincode] = useState('');
  const [editLat, setEditLat] = useState<number | undefined>(undefined);
  const [editLng, setEditLng] = useState<number | undefined>(undefined);
  const [editError, setEditError] = useState('');
  const [editSaved, setEditSaved] = useState('');

  useEffect(() => {
    if (!shop) return;
    setActiveTab('details');
    setEditName(shop.name || '');
    setEditSlug(shop.slug || '');
    setEditSlugStatus('available');
    const media = resolveStrictStoreMedia(shop);
    setEditLogoUrl(media.logoUrl);
    setEditBannerUrl(media.bannerUrl);
    setEditPhone(shop.phoneWhatsApp || shop.ownerPhone || '');
    setEditAddress(shop.address || '');
    setEditArea(shop.area || '');
    setEditCity(shop.city || '');
    setEditPincode(shop.pincode || '');
    setEditLat(shop.latitude);
    setEditLng(shop.longitude);
    setEditError('');
    setEditSaved('');
  }, [shop?.id]);

  const isRestaurant = isRestaurantShop(shop);

  const linkedQrs = useMemo(
    () => (shop ? qrCodes.filter((q) => q.storeId === shop.id && q.status === 'active') : []),
    [qrCodes, shop]
  );

  const storeTableQrCount = useMemo(
    () =>
      shop && isRestaurant
        ? tableQrCodes.filter((t) => t.storeId === shop.id && t.status === 'active').length
        : 0,
    [tableQrCodes, shop, isRestaurant]
  );

  if (!shop) return null;

  const status = shop.approvalStatus || 'approved';
  const mapUrl = buildGoogleMapsUrl(shop.latitude, shop.longitude, shop.address);
  const hasGps = hasValidCoords(shop.latitude, shop.longitude);
  const strictMedia = resolveStrictStoreMedia(shop);
  const safeLogoUrl = strictMedia.logoUrl;
  const safeBannerUrl = strictMedia.bannerUrl;
  const slugValidToSave = editSlugStatus === 'available';

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    setEditSaved('');
    const cleanName = editName.trim();
    if (!cleanName) {
      setEditError('Store name cannot be empty.');
      return;
    }
    const cleanSlug = normalizeSlug(editSlug);
    if (!cleanSlug || !slugValidToSave) {
      setEditError('Please choose a valid, available store URL slug before saving.');
      return;
    }
    const cleanPhone = normalizeIndianMobile(editPhone);
    if (editPhone.trim() && cleanPhone.length !== 10) {
      setEditError('Enter a valid 10-digit WhatsApp mobile number.');
      return;
    }
    const cleanPin = normalizePincode(editPincode);
    if (cleanPin && !isValidIndianPincode(cleanPin)) {
      setEditError('Enter a valid 6-digit Indian pincode (or leave blank).');
      return;
    }
    const cleanLogo = editLogoUrl.trim();
    const cleanBanner = editBannerUrl.trim();
    const updated: Shop = {
      ...shop,
      name: cleanName,
      slug: cleanSlug,
      phoneWhatsApp: cleanPhone || shop.phoneWhatsApp,
      ownerPhone: cleanPhone || shop.ownerPhone,
      address: editAddress.trim() || shop.address,
      area: editArea.trim(),
      city: editCity.trim(),
      pincode: cleanPin,
      latitude: editLat,
      longitude: editLng,
      logoUrl: cleanLogo || undefined,
      bannerUrl: cleanBanner || undefined,
      heroImageUrl: cleanBanner || undefined,
      themeConfig: {
        ...(shop.themeConfig || {}),
        logoUrl: cleanLogo || undefined,
        bannerUrl: cleanBanner || undefined,
      },
    };
    onSaveStoreDetails?.(updated);
    setEditSaved('Store details, logo, banner & slug saved in real time.');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seller-store-details-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-3xl max-h-[92vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Banner Cover Strip (strictly bannerUrl only) */}
        <div
          className={`relative z-0 w-full rounded-t-xl overflow-hidden shrink-0 ${
            safeBannerUrl
              ? 'h-28 sm:h-36 bg-slate-100'
              : 'h-14 bg-gradient-to-r from-slate-50 via-orange-50/50 to-slate-50 border-b border-slate-100'
          }`}
        >
          {safeBannerUrl && (
            <>
              <img
                src={safeBannerUrl}
                alt={`${shop.name} banner`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/20 to-transparent"
                aria-hidden="true"
              />
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close store details"
            className="absolute top-2.5 right-2.5 z-10 p-1.5 rounded-xl bg-white/95 hover:bg-white text-slate-700 hover:text-slate-900 shadow-xs cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        {/* Header with overlapping Logo Avatar (strictly logoUrl only) */}
        <div className="relative z-10 px-5 pb-4 border-b border-slate-100 bg-white shrink-0">
          <div className={`flex items-end gap-3.5 ${safeBannerUrl ? '-mt-7' : 'pt-3'}`}>
            <div
              className={`relative z-10 w-14 h-14 rounded-xl border-2 border-white ring-1 ring-slate-200/80 shadow-md overflow-hidden shrink-0 flex items-center justify-center ${
                safeLogoUrl ? 'bg-white' : 'bg-slate-900'
              }`}
            >
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt={`${shop.name} logo`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-1 bg-white"
                />
              ) : (
                <span className="text-sm font-extrabold text-white">
                  {getShopInitials(shop.name)}
                </span>
              )}
            </div>
            <div className={`min-w-0 flex-1 ${safeBannerUrl ? 'pt-8' : ''}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="seller-store-details-title"
                  className="text-base sm:text-lg font-extrabold text-[#111827] truncate"
                >
                  {shop.name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    isRestaurant
                    ? 'bg-[#FFF5EB] text-[#C2410C] border border-[#FED7AA]'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {isRestaurant ? (
                  <>
                    <UtensilsCrossed className="w-3 h-3" aria-hidden="true" />
                    Restaurant / Cafe
                  </>
                ) : (
                  <>
                    <Store className="w-3 h-3" aria-hidden="true" />
                    Retail / Kirana
                  </>
                )}
              </span>
              {status === 'approved' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] text-[#065F46] px-2.5 py-0.5 text-[10px] font-bold">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Approved &amp; Live
                </span>
              )}
              {status === 'pending_approval' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[10px] font-bold">
                  <Clock className="w-3 h-3" aria-hidden="true" /> Pending Approval
                </span>
              )}
              {status === 'rejected' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2.5 py-0.5 text-[10px] font-bold">
                  <XCircle className="w-3 h-3" aria-hidden="true" /> Action Needed
                </span>
              )}
            </div>
              <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                {buildDisplayStoreUrl(shop.slug)}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs inside Store Details */}
        <div className="flex gap-1.5 px-5 py-2.5 border-b border-slate-100 bg-white overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'details'
                ? 'bg-[#FF6B00] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Store className="w-3.5 h-3.5" aria-hidden="true" />
            Details &amp; Store QR
          </button>

          {/* Table QR Codes tab strictly ONLY for Restaurant / Cafe stores */}
          {isRestaurant && (
            <button
              type="button"
              onClick={() => setActiveTab('table_qrs')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'table_qrs'
                  ? 'bg-[#FF6B00] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              Table QR Codes ({storeTableQrCount})
            </button>
          )}

          {onSaveStoreDetails && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('edit');
                setEditError('');
                setEditSaved('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'edit'
                  ? 'bg-[#FF6B00] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              Edit Location &amp; Details
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'details' && (
            <>
              {/* Key Store Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Owner &amp; Contact
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {shop.ownerEmail || '—'}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-mono text-slate-600">
                    <Phone className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                    {shop.phoneWhatsApp || shop.ownerPhone || 'No phone recorded'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Subscription Status
                  </div>
                  <div className="text-sm font-bold text-slate-900 capitalize">
                    {shop.plan || 'Trial'} Plan
                  </div>
                  <div className="text-xs text-slate-600">
                    {shop.isBanned
                      ? 'Suspended / Banned'
                      : shop.planExpiresAt
                        ? `Valid till ${new Date(shop.planExpiresAt).toLocaleDateString('en-IN')}`
                        : 'Active billing'}
                  </div>
                </div>
              </div>

              {/* Address & GPS Coordinates */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <MapPin className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    Store Address &amp; Coordinates
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {hasGps && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                        <CheckCircle2 className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                        GPS Captured ✓
                      </span>
                    )}
                    {mapUrl && (
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-orange-50 hover:border-[#FED7AA] px-2.5 py-1 text-[11px] font-bold text-[#FF6B00]"
                      >
                        View on Map <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">
                  {shop.address || 'Address not recorded yet.'}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {shop.area && <span>Area: <strong className="text-slate-700">{shop.area}</strong></span>}
                  {shop.city && <span>City: <strong className="text-slate-700">{shop.city}</strong></span>}
                  {shop.pincode && (
                    <span>Pincode: <strong className="font-mono text-slate-700">{shop.pincode}</strong></span>
                  )}
                  {hasGps && (
                    <span className="font-mono text-slate-600">
                      {shop.latitude!.toFixed(6)}, {shop.longitude!.toFixed(6)}
                    </span>
                  )}
                </div>

                {onSaveStoreDetails && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('edit')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF6B00] hover:underline cursor-pointer pt-1"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit Store Location &amp; Basic Details
                  </button>
                )}
              </div>

              {/* Linked Store QR Code Section */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <QrCode className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    Linked Store QR Code
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenActivateQr(shop)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-[#FF6B00] text-white px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                    {linkedQrs.length > 0
                      ? 'Activate Another QR (Camera Scan)'
                      : 'Activate / Link QR (Camera Scan)'}
                  </button>
                </div>

                {linkedQrs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center space-y-1">
                    <div className="text-xs font-bold text-slate-700">No Store QR linked yet</div>
                    <p className="text-[11px] text-slate-500">
                      Tap <strong>Activate / Link QR (Camera Scan)</strong> to scan and lock an unassigned standee to this store.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {linkedQrs.map((qr) => (
                      <div
                        key={qr.id}
                        className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-extrabold text-[#065F46]">
                                {qr.code}
                              </span>
                              <span className="rounded bg-white/80 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-[#065F46]">
                                {String(qr.batchName || '').toLowerCase().includes('custom')
                                  ? 'Custom Branded'
                                  : 'Standard Pre-Printed'}
                              </span>
                              {qr.tableNumber && (
                                <span className="text-[11px] font-semibold text-emerald-800">
                                  · {qr.tableNumber}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-emerald-800/80">
                              Status: Active &amp; Locked
                            </div>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-500">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          Admin Only to Change
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {status === 'approved' ? (
                  <button
                    type="button"
                    onClick={() => onViewLive(shop)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    Open Live Storefront <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">
                    Live storefront opens once approved by Super Admin.
                  </span>
                )}
                {isRestaurant && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('table_qrs')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] hover:bg-orange-100 text-[#C2410C] px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    Manage Table QR Codes ({storeTableQrCount})
                  </button>
                )}
              </div>
            </>
          )}

          {/* Table QR Codes tab (strictly Restaurant / Cafe ONLY) */}
          {activeTab === 'table_qrs' && isRestaurant && (
            <TableQrManager
              role="sales_partner"
              shops={[shop]}
              lockedStore={shop}
              records={tableQrCodes}
              onRecordsChange={onTableQrCodesChange || (() => {})}
              actorUserId={actorUserId}
              migrationMissing={tableQrMigrationMissing}
            />
          )}

          {/* Edit Store Location & Basic Details */}
          {activeTab === 'edit' && onSaveStoreDetails && (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              {editError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                  {editError}
                </div>
              )}
              {editSaved && (
                <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-bold text-[#065F46]">
                  {editSaved}
                </div>
              )}

              <GpsLocationDetector
                latitude={editLat}
                longitude={editLng}
                onDetected={(res) => {
                  if (typeof res.latitude === 'number') setEditLat(res.latitude);
                  if (typeof res.longitude === 'number') setEditLng(res.longitude);
                  if (res.fullAddress) setEditAddress(res.fullAddress);
                  if (res.area) setEditArea(res.area);
                  if (res.city) setEditCity(res.city);
                  if (res.pincode) setEditPincode(res.pincode);
                  setEditSaved('');
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Store Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <SlugAvailabilityInput
                  id="seller-edit-slug"
                  value={editSlug}
                  onChange={setEditSlug}
                  storeName={editName}
                  city={editCity}
                  currentStoreId={shop.id}
                  localShops={allShops.length > 0 ? allShops : [shop]}
                  onStatusChange={setEditSlugStatus}
                />
                <div className="sm:col-span-2 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-xs font-bold text-slate-900">
                    Store Logo &amp; Banner
                  </div>
                  <ImageUploadCameraField
                    inputId="seller-edit-logo"
                    label="Store Logo"
                    value={editLogoUrl}
                    onChange={setEditLogoUrl}
                    folder="logos"
                    ownerSlug={shop.id}
                    shape="square"
                    maxBytes={2 * 1024 * 1024}
                    compact
                  />
                  <ImageUploadCameraField
                    inputId="seller-edit-banner"
                    label="Store Banner"
                    value={editBannerUrl}
                    onChange={setEditBannerUrl}
                    folder="banners"
                    ownerSlug={shop.id}
                    shape="banner"
                    maxBytes={5 * 1024 * 1024}
                    compact
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    WhatsApp Mobile (10 digits)
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Full Address / Street &amp; Landmark
                  </label>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Shop 12, Floor 1, Near Landmark..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Area / Locality
                  </label>
                  <input
                    type="text"
                    value={editArea}
                    onChange={(e) => setEditArea(e.target.value)}
                    placeholder="e.g. Indiranagar"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      placeholder="Bengaluru"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Pincode</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={editPincode}
                      onChange={(e) => setEditPincode(normalizePincode(e.target.value))}
                      placeholder="560038"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={!slugValidToSave}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  Save Store Location &amp; Details
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
