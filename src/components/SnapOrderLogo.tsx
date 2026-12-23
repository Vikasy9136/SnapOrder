import React from 'react';

interface SnapOrderLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showWordmark?: boolean;
}

export const SnapOrderLogo: React.FC<SnapOrderLogoProps> = ({
  size = 'md',
  inverted = false,
  showWordmark = true,
}) => {
  const boxSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2 shrink-0 select-none">
      <span
        className={`${boxSize} rounded-xl flex items-center justify-center shadow-sm shrink-0`}
        style={{
          background: 'linear-gradient(135deg, #FF6B00 0%, #E65A00 100%)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 28 28" className="w-[72%] h-[72%]" fill="none">
          {/* Shopping cart handle & basket */}
          <path
            d="M3.5 5.5H6.8L9.1 17.5H20.8L23 9.5H10.5"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Embedded mini QR grid inside basket */}
          <rect x="11.2" y="11.2" width="3" height="3" rx="0.5" fill="#FFFFFF" />
          <rect x="15.8" y="11.2" width="3" height="3" rx="0.5" fill="#4ADE80" />
          <rect x="11.2" y="14.9" width="2.2" height="1.2" rx="0.3" fill="#4ADE80" />
          <rect x="14.6" y="14.9" width="3.8" height="1.2" rx="0.3" fill="#FFFFFF" />
          {/* Cart wheels */}
          <circle cx="10.8" cy="21.5" r="1.9" fill="#4ADE80" />
          <circle cx="19.5" cy="21.5" r="1.9" fill="#FFFFFF" />
        </svg>
      </span>
      {showWordmark && (
        <span
          className={`${textClass} font-bold tracking-tight font-display leading-none ${
            inverted ? 'text-white' : 'text-[#111827]'
          }`}
        >
          Snap<span className="text-[#FF6B00]">Order</span>
        </span>
      )}
    </span>
  );
};
