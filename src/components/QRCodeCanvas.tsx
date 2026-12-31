import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  Check,
  Coffee,
  Copy,
  Download,
  Flame,
  Heart,
  ShoppingBag,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import type { QRDesignConfig, QRIconName, QRLogoStyle, QRPatternStyle } from '../types';

export interface QRStylePreset {
  id: string;
  name: string;
  fgColor: string;
  bgColor: string;
  frameColor: string;
  accentColor: string;
  patternStyle: QRPatternStyle;
}

export const QR_STYLE_PRESETS: QRStylePreset[] = [
  {
    id: 'emerald-bazaar',
    name: 'Emerald Bazaar',
    fgColor: '#0C831F',
    bgColor: '#FFFFFF',
    frameColor: '#084C37',
    accentColor: '#D97706',
    patternStyle: 'rounded',
  },
  {
    id: 'terracotta-spice',
    name: 'Terracotta Spice',
    fgColor: '#B83227',
    bgColor: '#FFFBF5',
    frameColor: '#8C231A',
    accentColor: '#EAB308',
    patternStyle: 'diamond',
  },
  {
    id: 'royal-gold',
    name: 'Royal Gold',
    fgColor: '#F5C451',
    bgColor: '#0F172A',
    frameColor: '#1E293B',
    accentColor: '#F5C451',
    patternStyle: 'rounded',
  },
  {
    id: 'indigo-luxe',
    name: 'Indigo Luxe',
    fgColor: '#1E3A8A',
    bgColor: '#F8FAFF',
    frameColor: '#172554',
    accentColor: '#0284C7',
    patternStyle: 'dots',
  },
  {
    id: 'rose-chai',
    name: 'Rose Chai',
    fgColor: '#832B45',
    bgColor: '#FFF8F6',
    frameColor: '#5B1B2E',
    accentColor: '#C27849',
    patternStyle: 'diamond',
  },
  {
    id: 'classic',
    name: 'Minimal Ink',
    fgColor: '#111827',
    bgColor: '#FFFFFF',
    frameColor: '#111827',
    accentColor: '#64748B',
    patternStyle: 'square',
  },
];

export const QR_ICON_OPTIONS: Array<{ id: QRIconName; label: string }> = [
  { id: 'store', label: 'Shop' },
  { id: 'bag', label: 'Grocery' },
  { id: 'utensils', label: 'Kitchen' },
  { id: 'coffee', label: 'Cafe' },
  { id: 'sparkles', label: 'Special' },
  { id: 'flame', label: 'Tandoor' },
  { id: 'award', label: 'Trusted' },
  { id: 'heart', label: 'Favorite' },
];

export const QRIconGlyph: React.FC<{ name: QRIconName; className?: string }> = ({
  name,
  className = 'w-5 h-5',
}) => {
  switch (name) {
    case 'bag':
      return <ShoppingBag className={className} aria-hidden="true" />;
    case 'utensils':
      return <UtensilsCrossed className={className} aria-hidden="true" />;
    case 'coffee':
      return <Coffee className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'award':
      return <Award className={className} aria-hidden="true" />;
    case 'heart':
      return <Heart className={className} aria-hidden="true" />;
    default:
      return <Store className={className} aria-hidden="true" />;
  }
};

function getCanvasIconSymbol(name: QRIconName): string {
  switch (name) {
    case 'bag':
      return '🛍';
    case 'utensils':
      return '✦';
    case 'coffee':
      return '☕';
    case 'sparkles':
      return '✧';
    case 'flame':
      return '◈';
    case 'award':
      return '★';
    case 'heart':
      return '♥';
    default:
      return '❖';
  }
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 110;
}

function isInFinderPattern(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getMonogram(text: string): string {
  const clean = text.replace(/—.*$/, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) {
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }
  const imgRatio = iw / ih;
  const boxRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > boxRatio) {
    sw = ih * boxRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / boxRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawDecorativeCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  arm = 24,
  thickness = 5
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = 10;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + arm);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + arm, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + size - arm, y);
  ctx.lineTo(x + size - r, y);
  ctx.arcTo(x + size, y, x + size, y + r, r);
  ctx.lineTo(x + size, y + arm);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + size - arm);
  ctx.lineTo(x, y + size - r);
  ctx.arcTo(x, y + size, x + r, y + size, r);
  ctx.lineTo(x + arm, y + size);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + size - arm, y + size);
  ctx.lineTo(x + size - r, y + size);
  ctx.arcTo(x + size, y + size, x + size, y + size - r, r);
  ctx.lineTo(x + size, y + size - arm);
  ctx.stroke();
}

function renderStyledQRToContext(
  ctx: CanvasRenderingContext2D,
  value: string,
  originX: number,
  originY: number,
  qrDrawSize: number,
  options: {
    fgColor: string;
    bgColor: string;
    accentColor: string;
    patternStyle: QRPatternStyle;
    showCenterLogo: boolean;
    logoStyle: QRLogoStyle;
    iconName: QRIconName;
    monogramText: string;
    logoImg?: HTMLImageElement | null;
  }
) {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const moduleCount = qr.modules.size;
  const quietModules = 2;
  const totalModules = moduleCount + quietModules * 2;
  const cellSize = qrDrawSize / totalModules;
  const offsetX = originX + quietModules * cellSize;
  const offsetY = originY + quietModules * cellSize;

  ctx.fillStyle = options.bgColor;
  drawRoundedRect(ctx, originX, originY, qrDrawSize, qrDrawSize, cellSize * 1.6);
  ctx.fill();

  const isDark = (r: number, c: number) => Boolean(qr.modules.data[r * moduleCount + c]);

  const centerStart = Math.floor(moduleCount * 0.41);
  const centerEnd = Math.ceil(moduleCount * 0.59);
  const hasLogoZone = (r: number, c: number) =>
    options.showCenterLogo && r >= centerStart && r < centerEnd && c >= centerStart && c < centerEnd;

  ctx.fillStyle = options.fgColor;
  for (let r = 0; r < moduleCount; r++) {
    for (let c = 0; c < moduleCount; c++) {
      if (!isDark(r, c)) continue;
      if (isInFinderPattern(r, c, moduleCount)) continue;
      if (hasLogoZone(r, c)) continue;

      const x = offsetX + c * cellSize;
      const y = offsetY + r * cellSize;

      if (options.patternStyle === 'dots') {
        ctx.beginPath();
        ctx.arc(x + cellSize / 2, y + cellSize / 2, cellSize * 0.43, 0, Math.PI * 2);
        ctx.fill();
      } else if (options.patternStyle === 'diamond') {
        const cx = x + cellSize / 2;
        const cy = y + cellSize / 2;
        const d = cellSize * 0.49;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.fill();
      } else if (options.patternStyle === 'rounded') {
        drawRoundedRect(
          ctx,
          x + cellSize * 0.06,
          y + cellSize * 0.06,
          cellSize * 0.88,
          cellSize * 0.88,
          cellSize * 0.3
        );
        ctx.fill();
      } else {
        ctx.fillRect(x, y, Math.ceil(cellSize * 100) / 100 + 0.35, Math.ceil(cellSize * 100) / 100 + 0.35);
      }
    }
  }

  // Three stylized finder patterns with accent core
  const finderCoords: Array<[number, number]> = [
    [0, 0],
    [0, moduleCount - 7],
    [moduleCount - 7, 0],
  ];
  for (const [fr, fc] of finderCoords) {
    const fx = offsetX + fc * cellSize;
    const fy = offsetY + fr * cellSize;
    const outerRadius = options.patternStyle === 'square' ? 0 : cellSize * 1.5;
    const innerRadius = options.patternStyle === 'square' ? 0 : cellSize * 0.95;
    const coreRadius =
      options.patternStyle === 'dots' || options.patternStyle === 'diamond'
        ? cellSize * 1.5
        : options.patternStyle === 'rounded'
          ? cellSize * 0.7
          : 0;

    ctx.fillStyle = options.fgColor;
    drawRoundedRect(ctx, fx, fy, 7 * cellSize, 7 * cellSize, outerRadius);
    ctx.fill();

    ctx.fillStyle = options.bgColor;
    drawRoundedRect(ctx, fx + cellSize, fy + cellSize, 5 * cellSize, 5 * cellSize, innerRadius);
    ctx.fill();

    ctx.fillStyle = options.fgColor;
    drawRoundedRect(ctx, fx + 2 * cellSize, fy + 2 * cellSize, 3 * cellSize, 3 * cellSize, coreRadius);
    ctx.fill();
  }

  // Center badge (image logo, decorative emblem, or monogram)
  if (options.showCenterLogo) {
    const boxModules = centerEnd - centerStart;
    const badgeSize = boxModules * cellSize * 1.02;
    const badgeX = originX + qrDrawSize / 2 - badgeSize / 2;
    const badgeY = originY + qrDrawSize / 2 - badgeSize / 2;

    // Outer white/bg cushion
    ctx.fillStyle = options.bgColor;
    drawRoundedRect(
      ctx,
      badgeX - cellSize * 0.4,
      badgeY - cellSize * 0.4,
      badgeSize + cellSize * 0.8,
      badgeSize + cellSize * 0.8,
      badgeSize * 0.34
    );
    ctx.fill();

    // Accent ring border
    ctx.strokeStyle = options.accentColor;
    ctx.lineWidth = Math.max(1.5, cellSize * 0.25);
    drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeSize * 0.28);
    ctx.stroke();

    if (options.logoStyle === 'image' && options.logoImg) {
      ctx.save();
      drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeSize * 0.28);
      ctx.clip();
      ctx.fillStyle = options.bgColor;
      ctx.fillRect(badgeX, badgeY, badgeSize, badgeSize);
      drawImageCover(ctx, options.logoImg, badgeX, badgeY, badgeSize, badgeSize);
      ctx.restore();
    } else {
      ctx.fillStyle = options.fgColor;
      drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeSize * 0.28);
      ctx.fill();

      ctx.fillStyle = isDarkHex(options.fgColor) ? '#FFFFFF' : '#111827';
      ctx.font =
        options.logoStyle === 'icon'
          ? `700 ${Math.round(badgeSize * 0.48)}px system-ui, sans-serif`
          : `700 ${Math.round(badgeSize * 0.42)}px "Bricolage Grotesque", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const symbol =
        options.logoStyle === 'icon'
          ? getCanvasIconSymbol(options.iconName)
          : getMonogram(options.monogramText);
      ctx.fillText(symbol, originX + qrDrawSize / 2, originY + qrDrawSize / 2 + badgeSize * 0.03);
    }
  }
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function exportStyledPosterPng(params: {
  value: string;
  label: string;
  sublabel?: string;
  upiNote?: string;
  design: QRDesignConfig;
  filename: string;
}) {
  const { value, label, sublabel, upiNote, design, filename } = params;
  const width = 960;
  const height = 1320;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDarkBg = isDarkHex(design.bgColor);
  const accent = design.accentColor || design.fgColor;
  const showDecor = design.showDecorations !== false;
  const logoImg =
    design.logoStyle === 'image' && design.logoImageUrl
      ? await loadImage(design.logoImageUrl)
      : null;

  // Outer frame surface
  ctx.fillStyle = design.frameStyle === 'standee' ? design.frameColor : design.bgColor;
  ctx.fillRect(0, 0, width, height);

  // Inner card panel
  const pad = 42;
  ctx.fillStyle = design.bgColor;
  drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 42);
  ctx.fill();

  if (design.frameStyle === 'poster' || design.frameStyle === 'badge') {
    ctx.strokeStyle = design.frameColor;
    ctx.lineWidth = design.frameStyle === 'badge' ? 14 : 6;
    drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 42);
    ctx.stroke();
  }

  // Delicate inner ornamental border
  if (showDecor) {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = isDarkBg ? 0.35 : 0.28;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, pad + 22, pad + 22, width - (pad + 22) * 2, height - (pad + 22) * 2, 28);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Top decorative character / welcome line
  let cursorY = pad + 56;
  if (design.welcomeLine) {
    ctx.fillStyle = accent;
    ctx.font = '700 22px "Manrope", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(design.welcomeLine.toUpperCase().slice(0, 42), width / 2, cursorY);
    cursorY += 44;
  }

  // Shop Logo / Emblem Medallion ABOVE the QR Code
  const emblemSize = 112;
  const emblemX = (width - emblemSize) / 2;
  ctx.fillStyle = isDarkBg ? '#1E293B' : '#FFFFFF';
  ctx.beginPath();
  ctx.arc(width / 2, cursorY + emblemSize / 2, emblemSize / 2 + 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.stroke();

  if (design.logoStyle === 'image' && logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(width / 2, cursorY + emblemSize / 2, emblemSize / 2, 0, Math.PI * 2);
    ctx.clip();
    drawImageCover(ctx, logoImg, emblemX, cursorY, emblemSize, emblemSize);
    ctx.restore();
  } else {
    ctx.fillStyle = isDarkBg ? design.fgColor : design.frameColor;
    ctx.beginPath();
    ctx.arc(width / 2, cursorY + emblemSize / 2, emblemSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDarkBg ? '#111827' : '#FFFFFF';
    ctx.font =
      design.logoStyle === 'icon'
        ? '700 48px system-ui, sans-serif'
        : '700 44px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const emblemText =
      design.logoStyle === 'icon'
        ? getCanvasIconSymbol(design.iconName || 'store')
        : getMonogram(label);
    ctx.fillText(emblemText, width / 2, cursorY + emblemSize / 2 + 3);
  }
  cursorY += emblemSize + 28;

  // Shop Name ABOVE QR Code
  if (design.showStoreName) {
    ctx.fillStyle = isDarkBg ? '#FFFFFF' : '#111827';
    ctx.font = '700 46px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const nameLines = wrapLines(ctx, label, width - 170, 2);
    for (const line of nameLines) {
      ctx.fillText(line, width / 2, cursorY);
      cursorY += 54;
    }
  }

  // Ornamental flourish divider
  if (showDecor) {
    const divY = cursorY + 10;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 160, divY);
    ctx.lineTo(width / 2 - 22, divY);
    ctx.moveTo(width / 2 + 22, divY);
    ctx.lineTo(width / 2 + 160, divY);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('◆', width / 2, divY);
    cursorY += 32;
  }

  if (sublabel) {
    ctx.fillStyle = isDarkBg ? '#CBD5E1' : '#475569';
    ctx.font = '500 23px "Manrope", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(sublabel.slice(0, 50), width / 2, cursorY);
    cursorY += 42;
  }

  // Ribbon Banner above QR matrix
  const ribbonW = width - 220;
  const ribbonH = 62;
  const ribbonX = (width - ribbonW) / 2;
  ctx.fillStyle = isDarkBg ? design.fgColor : design.frameColor;
  drawRoundedRect(ctx, ribbonX, cursorY + 6, ribbonW, ribbonH, 31);
  ctx.fill();
  ctx.fillStyle = isDarkBg ? '#111827' : '#FFFFFF';
  ctx.font = '700 26px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((design.headerText || 'SCAN TO ORDER').toUpperCase().slice(0, 32), width / 2, cursorY + 6 + ribbonH / 2);
  cursorY += ribbonH + 34;

  // Decorative QR frame with corner brackets
  const qrSize = 480;
  const qrX = (width - qrSize) / 2;
  const qrY = cursorY;

  if (showDecor) {
    drawDecorativeCornerBrackets(ctx, qrX - 18, qrY - 18, qrSize + 36, accent, 42, 6);
  }

  renderStyledQRToContext(ctx, value, qrX, qrY, qrSize, {
    fgColor: design.fgColor,
    bgColor: design.bgColor,
    accentColor: accent,
    patternStyle: design.patternStyle,
    showCenterLogo: design.showCenterLogo,
    logoStyle: design.logoStyle || 'icon',
    iconName: design.iconName || 'store',
    monogramText: label,
    logoImg,
  });

  // Footer CTA & UPI
  let footerY = qrY + qrSize + 44;
  if (design.ctaText) {
    ctx.fillStyle = isDarkBg ? design.fgColor : design.frameColor;
    ctx.font = '700 26px "Manrope", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(design.ctaText.slice(0, 44), width / 2, footerY);
    footerY += 42;
  }

  if (design.showUpiNote && upiNote) {
    ctx.fillStyle = isDarkBg ? '#CBD5E1' : '#475569';
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`UPI: ${upiNote}`, width / 2, footerY);
  }

  ctx.fillStyle = isDarkBg ? '#94A3B8' : '#64748B';
  ctx.font = '600 18px "Manrope", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Powered by Duklo', width / 2, height - pad - 38);
  ctx.fillStyle = isDarkBg ? '#64748B' : '#94A3B8';
  ctx.font = '500 15px "Manrope", system-ui, sans-serif';
  ctx.fillText('Smart QR Ordering • 0% Commission', width / 2, height - pad - 16);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}

export const QRCodeImage: React.FC<{
  value: string;
  size?: number;
  color?: string;
  bgColor?: string;
  accentColor?: string;
  patternStyle?: QRPatternStyle;
  showCenterLogo?: boolean;
  logoStyle?: QRLogoStyle;
  iconName?: QRIconName;
  logoImageUrl?: string;
  monogramText?: string;
  alt: string;
}> = ({
  value,
  size = 220,
  color = '#111827',
  bgColor = '#FFFFFF',
  accentColor,
  patternStyle = 'square',
  showCenterLogo = false,
  logoStyle = 'monogram',
  iconName = 'store',
  logoImageUrl,
  monogramText = 'SO',
  alt,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const draw = (logoImg: HTMLImageElement | null) => {
      if (!active) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = typeof window !== 'undefined' ? Math.max(2, window.devicePixelRatio || 2) : 2;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      try {
        renderStyledQRToContext(ctx, value, 0, 0, size, {
          fgColor: color,
          bgColor,
          accentColor: accentColor || color,
          patternStyle,
          showCenterLogo,
          logoStyle,
          iconName,
          monogramText,
          logoImg,
        });
      } catch {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(0, 0, size, size);
      }
    };

    if (showCenterLogo && logoStyle === 'image' && logoImageUrl) {
      loadImage(logoImageUrl).then(draw);
    } else {
      draw(null);
    }

    return () => {
      active = false;
    };
  }, [value, size, color, bgColor, accentColor, patternStyle, showCenterLogo, logoStyle, iconName, logoImageUrl, monogramText]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      role="img"
      aria-label={alt}
      style={{ width: size, height: size }}
      className="rounded-lg block max-w-full"
    />
  );
};

interface QRCodeCardProps {
  value: string;
  label: string;
  sublabel?: string;
  upiId?: string;
  design?: QRDesignConfig;
  accentColor?: string;
  size?: number;
  downloadName?: string;
  showDownload?: boolean;
  showCopy?: boolean;
}

export const QRCodeCard: React.FC<QRCodeCardProps> = ({
  value,
  label,
  sublabel,
  upiId,
  design,
  accentColor = '#0C831F',
  size = 176,
  downloadName = 'snaporder-code.png',
  showDownload = true,
  showCopy = true,
}) => {
  const [copied, setCopied] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const resolved: QRDesignConfig = design || {
    presetId: 'default',
    fgColor: accentColor,
    bgColor: '#FFFFFF',
    frameColor: accentColor,
    accentColor: '#D97706',
    patternStyle: 'rounded',
    frameStyle: 'poster',
    welcomeLine: '✦ WELCOME TO OUR STORE ✦',
    headerText: 'SCAN TO ORDER',
    ctaText: 'Instant Menu · Zero App Fees',
    logoStyle: 'icon',
    iconName: 'store',
    showCenterLogo: true,
    showStoreName: true,
    showUpiNote: Boolean(upiId),
    showDecorations: true,
  };

  const isDarkSurface = isDarkHex(resolved.bgColor);
  const ornamentColor = resolved.accentColor || resolved.fgColor;
  const showDecor = resolved.showDecorations !== false;
  const logoStyle: QRLogoStyle = resolved.logoStyle || 'icon';
  const iconName: QRIconName = resolved.iconName || 'store';

  const handleDownload = async () => {
    await exportStyledPosterPng({
      value,
      label,
      sublabel,
      upiNote: upiId,
      design: resolved,
      filename: downloadName,
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const frameWrapperStyle: React.CSSProperties =
    resolved.frameStyle === 'standee'
      ? { backgroundColor: resolved.frameColor, padding: '12px' }
      : resolved.frameStyle === 'badge'
        ? { borderColor: resolved.frameColor, borderWidth: '3px', backgroundColor: resolved.bgColor }
        : resolved.frameStyle === 'poster'
          ? { borderColor: resolved.frameColor, borderWidth: '2px', backgroundColor: resolved.bgColor }
          : { borderColor: '#e2e8f0', borderWidth: '1px', backgroundColor: resolved.bgColor };

  return (
    <div
      className="print-poster rounded-[22px] overflow-hidden flex flex-col items-center text-center shadow-sm transition-shadow hover:shadow-md"
      style={frameWrapperStyle}
    >
      <div
        className="relative w-full rounded-[16px] p-4 sm:p-5 flex flex-col items-center text-center"
        style={{ backgroundColor: resolved.bgColor }}
      >
        {/* Inner Ornamental Hairline Border */}
        {showDecor && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 rounded-[12px] border"
            style={{ borderColor: ornamentColor, opacity: isDarkSurface ? 0.32 : 0.24 }}
          />
        )}

        {/* Decorative Top Characters / Welcome Line */}
        {resolved.welcomeLine && (
          <div
            className="relative z-10 text-[10px] font-bold tracking-[0.14em] uppercase mb-2.5 px-2"
            style={{ color: ornamentColor }}
          >
            {resolved.welcomeLine}
          </div>
        )}

        {/* Decorative Shop Logo / Emblem Medallion ABOVE QR Code */}
        <div
          className="relative z-10 w-13 h-13 rounded-full flex items-center justify-center p-0.5 mb-2.5 shadow-sm"
          style={{
            border: `2px solid ${ornamentColor}`,
            backgroundColor: isDarkSurface ? '#1E293B' : '#FFFFFF',
          }}
        >
          {logoStyle === 'image' && resolved.logoImageUrl && failedLogoUrl !== resolved.logoImageUrl ? (
            <img
              src={resolved.logoImageUrl}
              alt={`${label} logo`}
              onError={() => setFailedLogoUrl(resolved.logoImageUrl || null)}
              className="w-full h-full rounded-full object-cover"
            />
          ) : (
            <div
              className="w-full h-full rounded-full flex items-center justify-center font-bold text-sm"
              style={{
                backgroundColor: isDarkSurface ? resolved.fgColor : resolved.frameColor,
                color: isDarkSurface ? '#111827' : '#FFFFFF',
              }}
            >
              {logoStyle === 'icon' ? (
                <QRIconGlyph name={iconName} className="w-5 h-5" />
              ) : (
                getMonogram(label)
              )}
            </div>
          )}
        </div>

        {/* Shop Name Prominently ABOVE QR Code */}
        {resolved.showStoreName && (
          <h4
            className={`relative z-10 text-base font-bold leading-snug tracking-tight px-2 ${
              isDarkSurface ? 'text-white' : 'text-slate-900'
            }`}
          >
            {label}
          </h4>
        )}

        {/* Ornamental Diamond Divider */}
        {showDecor && (
          <div className="relative z-10 my-2 flex items-center justify-center gap-2 w-36" aria-hidden="true">
            <span className="flex-1 h-px" style={{ backgroundColor: ornamentColor, opacity: 0.5 }} />
            <span className="text-[10px] leading-none" style={{ color: ornamentColor }}>
              ◆
            </span>
            <span className="flex-1 h-px" style={{ backgroundColor: ornamentColor, opacity: 0.5 }} />
          </div>
        )}

        {sublabel && (
          <p className={`relative z-10 text-[11px] mb-3 px-2 ${isDarkSurface ? 'text-slate-300' : 'text-slate-600'}`}>
            {sublabel}
          </p>
        )}

        {/* Ribbon Banner directly above QR */}
        <div
          className="relative z-10 w-full max-w-[232px] rounded-full px-3.5 py-1.5 text-[10px] font-bold tracking-[0.12em] uppercase mb-3 shadow-sm"
          style={{
            backgroundColor: isDarkSurface ? resolved.fgColor : resolved.frameColor,
            color: isDarkSurface ? '#111827' : '#FFFFFF',
          }}
        >
          {resolved.headerText || 'SCAN TO ORDER'}
        </div>

        {/* QR Code with Decorative Corner Viewfinder Brackets */}
        <div className="relative z-10 p-2.5">
          {showDecor && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 w-4 h-4 border-t-[3px] border-l-[3px] rounded-tl-md"
                style={{ borderColor: ornamentColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-[3px] border-r-[3px] rounded-tr-md"
                style={{ borderColor: ornamentColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-[3px] border-l-[3px] rounded-bl-md"
                style={{ borderColor: ornamentColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b-[3px] border-r-[3px] rounded-br-md"
                style={{ borderColor: ornamentColor }}
              />
            </>
          )}

          <QRCodeImage
            value={value}
            size={size}
            color={resolved.fgColor}
            bgColor={resolved.bgColor}
            accentColor={ornamentColor}
            patternStyle={resolved.patternStyle}
            showCenterLogo={resolved.showCenterLogo}
            logoStyle={logoStyle}
            iconName={iconName}
            logoImageUrl={resolved.logoImageUrl}
            monogramText={label}
            alt={`Decorative QR code for ${label}`}
          />
        </div>

        {resolved.ctaText && (
          <p
            className="relative z-10 mt-2.5 text-xs font-bold px-2"
            style={{ color: isDarkSurface ? resolved.fgColor : resolved.frameColor }}
          >
            {resolved.ctaText}
          </p>
        )}

        {resolved.showUpiNote && upiId && (
          <p
            className={`relative z-10 mt-1 text-[10px] font-mono ${
              isDarkSurface ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            UPI: {upiId}
          </p>
        )}

        {(showDownload || showCopy) && (
          <div className="no-print relative z-10 mt-3.5 flex items-center justify-center gap-2 flex-nowrap">
            {showDownload && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  borderColor: isDarkSurface ? '#475569' : '#cbd5e1',
                  color: isDarkSurface ? '#F8FAFC' : '#1E293B',
                  backgroundColor: isDarkSurface ? '#1E293B' : '#FFFFFF',
                }}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download PNG
              </button>
            )}
            {showCopy && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  borderColor: isDarkSurface ? '#475569' : '#cbd5e1',
                  color: isDarkSurface ? '#F8FAFC' : '#334155',
                  backgroundColor: isDarkSurface ? '#0F172A' : '#F8FAFC',
                }}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
