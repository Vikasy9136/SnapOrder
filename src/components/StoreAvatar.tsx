import React, { useEffect, useState } from 'react';
import type { Shop } from '../types';
import { isSafeHttpOrRelativeUrl } from '../utils/theme';

interface StoreAvatarProps {
  shop?: Pick<Shop, 'name' | 'themeColor' | 'themeConfig'> | null;
  fallbackName?: string;
  overrideLogoUrl?: string;
  sizeClass?: string;
  roundedClass?: string;
  textClass?: string;
  className?: string;
}

export const StoreAvatar: React.FC<StoreAvatarProps> = ({
  shop,
  fallbackName = 'S',
  overrideLogoUrl,
  sizeClass = 'w-8 h-8',
  roundedClass = 'rounded-lg',
  textClass = 'text-xs',
  className = '',
}) => {
  const rawLogo = overrideLogoUrl !== undefined ? overrideLogoUrl : shop?.themeConfig?.logoUrl;
  const safeLogo = rawLogo && isSafeHttpOrRelativeUrl(rawLogo) ? rawLogo.trim() : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeLogo]);

  const displayName = (shop?.name || fallbackName || 'S').trim();
  const initial = displayName.slice(0, 1).toUpperCase() || 'S';
  const bgColor = shop?.themeColor || '#FF6B00';

  if (safeLogo && !imgFailed) {
    return (
      <img
        src={safeLogo}
        alt={`${displayName} logo`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} ${roundedClass} object-cover bg-white border border-slate-200 shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} ${roundedClass} flex items-center justify-center text-white ${textClass} font-bold shrink-0 ${className}`}
      style={{ backgroundColor: bgColor }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
};
