import React from 'react';
import { Loader2 } from 'lucide-react';
import { SnapOrderLogo } from './SnapOrderLogo';

interface DukloStartupSplashProps {
  label?: string;
}

/**
 * Minimal Duklo startup splash shown while restoring a persistent Supabase session
 * on app load or PWA launch so the public landing page never flashes before redirecting.
 */
export const DukloStartupSplash: React.FC<DukloStartupSplashProps> = ({
  label = 'Restoring your session...',
}) => {
  return (
    <div
      className="min-h-screen w-full bg-[#F0FDF4] dark:bg-[#0B1120] flex flex-col items-center justify-center p-6 text-center select-none"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-5">
        <SnapOrderLogo size="lg" variant="stacked" />
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 text-[#0C831F] animate-spin" aria-hidden="true" />
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
};
