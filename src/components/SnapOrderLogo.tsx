import React, { useEffect, useState } from 'react';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import {
  DEFAULT_APP_LOGO_URL,
  DEFAULT_FULL_LOGO_URL,
  splitBrandWordmark,
} from '../utils/platformSettings';

interface SnapOrderLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showWordmark?: boolean;
  variant?: 'horizontal' | 'stacked' | 'full';
  className?: string;
}

export const SnapOrderLogo: React.FC<SnapOrderLogoProps> = ({
  size = 'md',
  inverted = false,
  showWordmark = true,
  variant = 'horizontal',
  className = '',
}) => {
  const { settings } = usePlatformSettings();
  const { isDark } = useAppPreferences();
  const isLightText = inverted || isDark;
  const [logoFailed, setLogoFailed] = useState(false);
  const [firstPart, secondPart] = splitBrandWordmark(settings.brandName);
  const isFullVariant = variant === 'full';
  const resolvedLogoUrl = settings.logoUrl || (isFullVariant ? DEFAULT_FULL_LOGO_URL : DEFAULT_APP_LOGO_URL);
  const customLogo = !logoFailed ? resolvedLogoUrl : '';
  const initial = (settings.brandName || 'D').trim().charAt(0).toUpperCase() || 'D';

  useEffect(() => {
    setLogoFailed(false);
  }, [resolvedLogoUrl]);

  const isDefaultFullLogo = isFullVariant && resolvedLogoUrl === DEFAULT_FULL_LOGO_URL;
  const isDefaultIconLogo = !isFullVariant && resolvedLogoUrl === DEFAULT_APP_LOGO_URL;

  if (isFullVariant && customLogo) {
    const fullSizeClass =
      size === 'sm'
        ? 'h-16 w-16 sm:h-20 sm:w-20'
        : size === 'lg'
          ? 'h-28 w-28 sm:h-32 sm:w-32'
          : 'h-24 w-24 sm:h-28 sm:w-28';
    const customHeightClass =
      size === 'sm' ? 'h-12 sm:h-14' : size === 'lg' ? 'h-20 sm:h-24' : 'h-16 sm:h-20';

    return (
      <span
        data-no-translate="true"
        translate="no"
        className={`inline-flex items-center justify-center shrink-0 select-none overflow-hidden ${
          isDefaultFullLogo ? fullSizeClass : customHeightClass
        } ${
          isLightText
            ? 'qr-preserve-light rounded-2xl bg-white'
            : ''
        } ${className}`}
      >
        <img
          src={customLogo}
          alt={`${settings.brandName} — Smart QR Ordering for Every Shop & Restaurant`}
          className={
            isDefaultFullLogo
              ? `w-full h-full object-contain ${
                  isLightText ? 'scale-[1.45]' : 'scale-[1.62] mix-blend-multiply'
                }`
              : `${customHeightClass} w-auto max-w-full object-contain ${
                  isLightText ? '' : 'mix-blend-multiply'
                }`
          }
          loading="eager"
          decoding="async"
          onError={() => setLogoFailed(true)}
        />
      </span>
    );
  }

  const iconSize =
    variant === 'stacked'
      ? size === 'sm'
        ? 'w-16 h-16'
        : size === 'lg'
          ? 'w-24 h-24'
          : 'w-20 h-20'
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
      } ${className}`}
    >
      {customLogo ? (
        <span
          className={`${iconSize} flex items-center justify-center shrink-0 overflow-hidden ${
            isLightText ? 'qr-preserve-light rounded-xl bg-white' : ''
          }`}
        >
          <img
            src={customLogo}
            alt={settings.brandName}
            className={`w-full h-full object-contain ${
              isDefaultIconLogo
                ? isLightText
                  ? 'scale-[1.68]'
                  : 'scale-[1.78] mix-blend-multiply'
                : isLightText
                  ? ''
                  : 'mix-blend-multiply'
            }`}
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
              ? { color: settings.primaryColor || '#0C831F' }
              : { backgroundColor: settings.primaryColor || '#0C831F' }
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
            <span style={{ color: settings.primaryColor || '#0C831F' }}>{secondPart}</span>
          )}
        </span>
      )}
    </span>
  );
};
