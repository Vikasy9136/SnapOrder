import React from 'react';
import { getRealtimeBadgeMeta, type RealtimeStatus } from '../utils/realtime';

interface RealtimeLiveBadgeProps {
  status: RealtimeStatus;
  variant?: 'light' | 'dark';
  className?: string;
}

export const RealtimeLiveBadge: React.FC<RealtimeLiveBadgeProps> = ({
  status,
  variant = 'light',
  className = '',
}) => {
  const meta = getRealtimeBadgeMeta(status);
  const pillClass = variant === 'dark' ? meta.pillDarkClass : meta.pillLightClass;

  return (
    <span
      role="status"
      aria-live="polite"
      title={`Realtime sync: ${meta.label}`}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${pillClass} ${className}`}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {meta.pulse && (
          <span
            className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${meta.dotClass}`}
          />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${meta.dotClass}`} />
      </span>
      <span>{meta.label}</span>
    </span>
  );
};
