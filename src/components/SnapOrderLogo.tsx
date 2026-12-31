import React, { useEffect, useState } from 'react';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { DEFAULT_APP_LOGO_URL, splitBrandWordmark } from '../utils/platformSettings';

interface SnapOrderLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showWordmark?: boolean;
  variant?: 'horizontal' | 'stacked';
}

export const SnapOrderLogo: React.FC<SnapOrderLogoProps> = ({
  size = 'md',
  inverted = false,
  showWordmark = true,
  variant = 'horizontal',
}) => {
  const { settings } = usePlatformSettings();
  const { isDark } = useAppPreferences();
  const isLightText = inverted || isDark;
  const [logoFailed, setLogoFailed] = useState(false);
  const [firstPart, secondPart] = splitBrandWordmark(settings.brandName);
  const resolvedLogoUrl = settings.logoUrl || DEFAULT_APP_LOGO_URL;
  const customLogo = !logoFailed ? resolvedLogoUrl : '';
  const initial = (settings.brandName || 'D').trim().charAt(0).toUpperCase() || 'D';

  useEffect(() => {
    setLogoFailed(false);
  }, [resolvedLogoUrl]);

  const iconSize =
    variant === 'stacked'
      ? size === 'sm'
        ? 'w-14 h-14'
        : size === 'lg'
          ? 'w-24 h-24'
          : 'w-18 h-18'
      : size === 'sm'
        ? 'w-8 h-8'
        : size === 'lg'
          ? 'w-12 h-12'
          : 'w-10 h-10';

  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg sm:text-xl';

  return (
    <span
      data-no-translate="true"
      translate="no"
      className={`inline-flex shrink-0 select-none ${
        variant === 'stacked' ? 'flex-col items-center gap-1.5' : 'items-center gap-2'
      }`}
    >
      {customLogo ? (
        <span
          className={`${iconSize} flex items-center justify-center shrink-0 overflow-hidden rounded-xl ${
            inverted ? 'bg-white p-0.5 shadow-sm' : ''
          }`}
        >
          <img
            src={customLogo}
            alt={settings.brandName}
            className="w-full h-full object-contain"
            loading="eager"
            decoding="async"
            onError={() => setLogoFailed(true)}
          />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`${iconSize} flex items-center justify-center shrink-0 rounded-xl font-display font-extrabold shadow-xs ${
            size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base'
          } ${inverted ? 'bg-white' : 'text-white'}`}
          style={
            inverted
              ? { color: settings.primaryColor || '#FF6B00' }
              : { backgroundColor: settings.primaryColor || '#FF6B00' }
          }
        >
          {initial}
        </span>
      )}
      {showWordmark && (
        <span
          className={`${textClass} font-bold tracking-tight font-display leading-none ${
            isLightText ? 'text-white' : 'text-[#0B1220]'
          }`}
        >
          {firstPart}
          {secondPart && (
            <span style={{ color: settings.primaryColor || '#FF6B00' }}>{secondPart}</span>
          )}
        </span>
      )}
    </span>
  );
};
