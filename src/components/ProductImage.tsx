import React, { useEffect, useState } from 'react';
import {
  Coffee,
  Droplets,
  Package,
  ShoppingBasket,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react';
import type { DietaryType } from '../types';

interface ProductImageProps {
  src?: string;
  alt: string;
  category: string;
  className?: string;
  accentColor?: string;
}

function getCategoryVisual(category: string) {
  const lower = category.toLowerCase();
  if (lower.includes('rice') || lower.includes('staple') || lower.includes('grain')) {
    return { Icon: Wheat, bg: 'from-amber-50 to-orange-50', iconColor: 'text-amber-700' };
  }
  if (lower.includes('oil') || lower.includes('dairy') || lower.includes('milk')) {
    return { Icon: Droplets, bg: 'from-sky-50 to-indigo-50', iconColor: 'text-sky-700' };
  }
  if (lower.includes('tea') || lower.includes('chai') || lower.includes('drink') || lower.includes('beverage') || lower.includes('dessert')) {
    return { Icon: Coffee, bg: 'from-orange-50 to-amber-50', iconColor: 'text-orange-700' };
  }
  if (lower.includes('curry') || lower.includes('tandoor') || lower.includes('biryani') || lower.includes('bread') || lower.includes('snack')) {
    return { Icon: UtensilsCrossed, bg: 'from-rose-50 to-orange-50', iconColor: 'text-rose-700' };
  }
  if (lower.includes('produce') || lower.includes('fresh')) {
    return { Icon: ShoppingBasket, bg: 'from-emerald-50 to-teal-50', iconColor: 'text-emerald-700' };
  }
  return { Icon: Package, bg: 'from-slate-100 to-slate-50', iconColor: 'text-slate-600' };
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  category,
  className = 'w-full h-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  const { Icon, bg, iconColor } = getCategoryVisual(category);
  return (
    <div
      className={`w-full h-full bg-gradient-to-br ${bg} flex flex-col items-center justify-center p-5 text-center relative overflow-hidden`}
      aria-label={alt}
    >
      <div className="w-14 h-14 rounded-2xl bg-white/85 border border-black/5 shadow-sm flex items-center justify-center mb-2.5">
        <Icon className={`w-7 h-7 ${iconColor}`} strokeWidth={1.6} aria-hidden="true" />
      </div>
      <span className="text-xs font-semibold text-slate-700 line-clamp-1 max-w-[85%]">{alt}</span>
      <span className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{category}</span>
    </div>
  );
};

export const DietaryMark: React.FC<{
  dietary: DietaryType | 'none';
  size?: 'sm' | 'md';
}> = ({ dietary, size = 'sm' }) => {
  if (dietary === 'na' || dietary === 'none') return null;
  const boxClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const dotClass = size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5';

  if (dietary === 'egg') {
    return (
      <span
        className={`inline-flex items-center justify-center ${boxClass} rounded-[3px] border-[1.5px] border-[#B45309] bg-white shrink-0`}
        title="Contains Egg"
        aria-label="Contains Egg"
      >
        <span className={`${dotClass} rounded-full bg-[#B45309]`} />
      </span>
    );
  }

  if (dietary === 'non_veg') {
    return (
      <span
        className={`inline-flex items-center justify-center ${boxClass} rounded-[3px] border-[1.5px] border-[#B91C1C] bg-white shrink-0`}
        title="Non-Vegetarian"
        aria-label="Non-Vegetarian"
      >
        <svg
          viewBox="0 0 10 10"
          className={size === 'md' ? 'w-2.5 h-2.5 text-[#B91C1C]' : 'w-2 h-2 text-[#B91C1C]'}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M5 1.2L9 8.6H1L5 1.2Z" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center ${boxClass} rounded-[3px] border-[1.5px] border-[#0C831F] bg-white shrink-0`}
      title="Vegetarian"
      aria-label="Vegetarian"
    >
      <span className={`${dotClass} rounded-full bg-[#0C831F]`} />
    </span>
  );
};
