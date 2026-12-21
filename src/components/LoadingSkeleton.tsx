import React from 'react';
import { Loader2 } from 'lucide-react';

export const StorefrontSkeleton: React.FC = () => (
  <div className="min-h-screen bg-[#F7F8FA]" aria-busy="true" aria-label="Loading storefront">
    <div className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between max-w-6xl mx-auto">
      <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />
      <div className="h-8 w-20 rounded-lg bg-slate-200 animate-pulse" />
    </div>
    <main className="max-w-6xl mx-auto px-4 pt-5 space-y-6">
      <div className="h-48 rounded-2xl bg-slate-200 animate-pulse" />
      <div className="flex gap-2">
        <div className="h-10 flex-1 rounded-xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-10 w-24 rounded-xl bg-slate-200 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="aspect-[4/3] bg-slate-200 animate-pulse" />
            <div className="p-4 space-y-2.5">
              <div className="h-3 w-24 rounded bg-slate-200 animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-slate-200 animate-pulse" />
              <div className="h-3 w-full rounded bg-slate-100 animate-pulse" />
              <div className="pt-2 flex items-center justify-between">
                <div className="h-5 w-16 rounded bg-slate-200 animate-pulse" />
                <div className="h-8 w-16 rounded-lg bg-slate-200 animate-pulse" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </main>
  </div>
);

export const DashboardSkeleton: React.FC<{ label?: string }> = ({
  label = 'Loading live data...',
}) => (
  <div
    className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center p-6 gap-4"
    aria-busy="true"
  >
    <Loader2 className="w-7 h-7 text-[#0B6E4F] animate-spin" aria-hidden="true" />
    <p className="text-sm font-medium text-slate-600">{label}</p>
    <div className="w-full max-w-xl grid grid-cols-3 gap-3 pt-2">
      <div className="h-20 rounded-xl bg-white border border-slate-200 animate-pulse" />
      <div className="h-20 rounded-xl bg-white border border-slate-200 animate-pulse" />
      <div className="h-20 rounded-xl bg-white border border-slate-200 animate-pulse" />
    </div>
  </div>
);
