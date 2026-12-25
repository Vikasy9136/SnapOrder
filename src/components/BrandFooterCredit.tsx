import React from 'react';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { sanitizeExternalUrl } from '../utils/platformSettings';

interface BrandFooterCreditProps {
  className?: string;
}

export const BrandFooterCredit: React.FC<BrandFooterCreditProps> = ({ className = '' }) => {
  const { settings } = usePlatformSettings();
  const credit = settings.developerCreditText || 'Developed by Vikas Yadav';
  const creditUrl = sanitizeExternalUrl(settings.developerCreditUrl);

  return (
    <div className={`text-center text-[11px] text-slate-500 ${className}`}>
      Powered by <strong className="font-semibold text-slate-700">{settings.brandName}</strong>
      {' • '}
      {creditUrl ? (
        <a
          href={creditUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold hover:underline"
          style={{ color: settings.primaryColor || '#FF6B00' }}
        >
          {credit}
        </a>
      ) : (
        <span className="font-medium text-slate-600">{credit}</span>
      )}
    </div>
  );
};
