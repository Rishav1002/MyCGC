'use client';

import { useId } from 'react';

interface LogoProps {
  size?: number;
  withFrame?: boolean;
  className?: string;
}

export function MyCgcLogo({ size = 36, withFrame = true, className = '' }: LogoProps) {
  const uid = useId().replace(/:/g, '');
  const mark = (
    <svg
      width={withFrame ? Math.round(size * 0.68) : size}
      height={withFrame ? Math.round(size * 0.68) : size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-e`} x1="10" y1="10" x2="30" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFC78A" />
          <stop offset="100%" stopColor="#E57019" />
        </linearGradient>
        <linearGradient id={`${uid}-b`} x1="30" y1="28" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6F8BFF" />
          <stop offset="100%" stopColor="#2740B8" />
        </linearGradient>
      </defs>
      <rect x="10" y="10" width="21" height="44" rx="10" fill={`url(#${uid}-e)`} />
      <rect x="31" y="29" width="23" height="25" rx="9.5" fill={`url(#${uid}-b)`} />
      <rect
        x="23"
        y="10"
        width="31"
        height="25"
        rx="10"
        fill="rgba(255,255,255,0.28)"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.6"
      />
      <circle cx="44.5" cy="19.5" r="4.2" fill="#4ADE80" />
      <circle cx="44.5" cy="19.5" r="1.8" fill="#FFFFFF" fillOpacity="0.8" />
    </svg>
  );

  if (!withFrame) return mark;

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.24),
        background: 'linear-gradient(145deg, #171A24 0%, #0B0D14 100%)',
        boxShadow: '0 8px 20px -6px rgba(10, 14, 28, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
      }}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
    >
      {mark}
    </span>
  );
}

export { MyCgcLogo as CgcMateLogo };
