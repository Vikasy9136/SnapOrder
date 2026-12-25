import React from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { splitBrandWordmark } from '../utils/platformSettings';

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
  const [firstPart, secondPart] = splitBrandWordmark(settings.brandName);
  const customLogo = settings.logoUrl;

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
      className={`inline-flex shrink-0 select-none ${
        variant === 'stacked' ? 'flex-col items-center gap-1.5' : 'items-center gap-2'
      }`}
    >
      <span
        className={`${iconSize} flex items-center justify-center shrink-0 overflow-hidden ${
          inverted ? 'rounded-xl bg-white p-0.5 shadow-sm' : customLogo ? 'rounded-xl' : ''
        }`}
      >
        <img
          src={
            customLogo ||
            (inverted ? '/brand/snaporder-mark-white.png' : '/brand/snaporder-mark.png')
          }
          alt={settings.brandName}
          className="w-full h-full object-contain"
          loading="eager"
          decoding="async"
        />
      </span>
      {showWordmark && (
        <span
          className={`${textClass} font-bold tracking-tight font-display leading-none ${
            inverted ? 'text-white' : 'text-[#0B1220]'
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
