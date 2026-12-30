import React from 'react';

export interface UpiPaymentStripProps {
  compact?: boolean;
  className?: string;
}

/**
 * Authentic Indian counter-standee "ACCEPTED HERE" strip rendered with 100% inline SVGs
 * for GPay, PhonePe, Paytm, BHIM, and UPI — zero external image URLs, works offline,
 * and stays razor-sharp on retina screens and print previews.
 */
export const UpiPaymentStrip: React.FC<UpiPaymentStripProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <div
      className={`w-full rounded-lg border border-slate-200 bg-slate-50/90 ${
        compact ? 'px-1.5 py-1.5' : 'px-2.5 py-2'
      } ${className}`}
      aria-label="Pay at checkout via: GPay, PhonePe, Paytm, BHIM, UPI"
    >
      <div
        className={`text-center font-extrabold tracking-[0.12em] text-slate-600 uppercase ${
          compact ? 'text-[6.5px] pb-1 mb-1 border-b border-slate-200/80' : 'text-[8px] pb-1.5 mb-1.5 border-b border-slate-200'
        }`}
      >
        Pay at Checkout via
      </div>
      <div className={`flex items-center justify-center flex-wrap ${compact ? 'gap-1' : 'gap-1.5'}`}>
        {/* Google Pay */}
        <span
          className={`inline-flex items-center rounded bg-white border border-slate-200/90 ${
            compact ? 'gap-0.5 px-1 py-0.5 h-[18px]' : 'gap-1 px-1.5 py-0.5 h-[22px]'
          }`}
          title="Google Pay"
        >
          <svg
            viewBox="0 0 24 24"
            className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'}
            aria-hidden="true"
          >
            <path fill="#4285F4" d="M23.04 12.26c0-.82-.07-1.6-.21-2.36H12v4.47h6.19a5.3 5.3 0 0 1-2.29 3.47v2.88h3.71c2.17-2 3.43-4.94 3.43-8.46z" />
            <path fill="#34A853" d="M12 23.5c3.1 0 5.71-1.03 7.61-2.78l-3.71-2.88c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.02-6.45-4.74H1.72v2.97A11.49 11.49 0 0 0 12 23.5z" />
            <path fill="#FBBC05" d="M5.55 14.2a6.9 6.9 0 0 1 0-4.4V6.83H1.72a11.5 11.5 0 0 0 0 10.34l3.83-2.97z" />
            <path fill="#EA4335" d="M12 5.06c1.69 0 3.2.58 4.4 1.72l3.3-3.3C17.7 1.62 15.1.5 12 .5A11.49 11.49 0 0 0 1.72 6.83L5.55 9.8C6.46 7.08 9 5.06 12 5.06z" />
          </svg>
          <span
            className={`font-bold text-[#3C4043] leading-none ${
              compact ? 'text-[7px]' : 'text-[8.5px]'
            }`}
          >
            Pay
          </span>
        </span>

        {/* PhonePe */}
        <span
          className={`inline-flex items-center rounded bg-white border border-slate-200/90 ${
            compact ? 'gap-0.5 px-1 py-0.5 h-[18px]' : 'gap-1 px-1.5 py-0.5 h-[22px]'
          }`}
          title="PhonePe"
        >
          <span
            className={`inline-flex items-center justify-center rounded-full bg-[#5F259F] text-white font-extrabold leading-none shrink-0 ${
              compact ? 'w-2.5 h-2.5 text-[6px]' : 'w-3 h-3 text-[7px]'
            }`}
            aria-hidden="true"
          >
            पे
          </span>
          <span
            className={`font-extrabold text-[#5F259F] leading-none ${
              compact ? 'text-[6.5px]' : 'text-[8px]'
            }`}
          >
            PhonePe
          </span>
        </span>

        {/* Paytm */}
        <span
          className={`inline-flex items-center rounded bg-white border border-slate-200/90 ${
            compact ? 'px-1 py-0.5 h-[18px]' : 'px-1.5 py-0.5 h-[22px]'
          }`}
          title="Paytm"
        >
          <span
            className={`font-black tracking-tight leading-none ${
              compact ? 'text-[7px]' : 'text-[8.5px]'
            }`}
          >
            <span className="text-[#002970]">Pay</span>
            <span className="text-[#00BAF2]">tm</span>
          </span>
        </span>

        {/* BHIM */}
        <span
          className={`inline-flex items-center rounded bg-white border border-slate-200/90 ${
            compact ? 'gap-0.5 px-1 py-0.5 h-[18px]' : 'gap-0.5 px-1.5 py-0.5 h-[22px]'
          }`}
          title="BHIM"
        >
          <span
            className={`font-black italic text-slate-700 leading-none ${
              compact ? 'text-[6.5px]' : 'text-[8px]'
            }`}
          >
            BHIM
          </span>
          <svg
            viewBox="0 0 18 14"
            className={compact ? 'w-2 h-2 shrink-0' : 'w-2.5 h-2.5 shrink-0'}
            aria-hidden="true"
          >
            <polygon points="1,1 7,7 1,13 4,13 10,7 4,1" fill="#F47721" />
            <polygon points="7,1 13,7 7,13 10,13 16,7 10,1" fill="#097939" />
          </svg>
        </span>

        {/* UPI */}
        <span
          className={`inline-flex items-center rounded bg-white border border-slate-200/90 ${
            compact ? 'gap-0.5 px-1 py-0.5 h-[18px]' : 'gap-0.5 px-1.5 py-0.5 h-[22px]'
          }`}
          title="UPI"
        >
          <span
            className={`font-black italic text-slate-700 leading-none ${
              compact ? 'text-[7px]' : 'text-[8.5px]'
            }`}
          >
            UPI
          </span>
          <svg
            viewBox="0 0 18 14"
            className={compact ? 'w-2 h-2 shrink-0' : 'w-2.5 h-2.5 shrink-0'}
            aria-hidden="true"
          >
            <polygon points="1,1 7,7 1,13 4,13 10,7 4,1" fill="#F47721" />
            <polygon points="7,1 13,7 7,13 10,13 16,7 10,1" fill="#097939" />
          </svg>
        </span>
      </div>
    </div>
  );
};
