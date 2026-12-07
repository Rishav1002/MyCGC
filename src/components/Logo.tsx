'use client';

import { useId } from 'react';

interface LogoProps {
  size?: number;
  className?: string;
}

export function MyCgcLogo({ size = 40, className = '' }: LogoProps) {
  const id = useId().replace(/:/g, '');

  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-[22.5%] overflow-hidden ring-1 ring-black/10 dark:ring-white/12 ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}-bgL`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E6EEF9" />
          </linearGradient>
          <radialGradient id={`${id}-bgD`} cx="35%" cy="20%" r="88%">
            <stop offset="0%" stopColor="#1E263B" />
            <stop offset="100%" stopColor="#090C14" />
          </radialGradient>
          <linearGradient id={`${id}-ember`} x1="10%" y1="5%" x2="90%" y2="95%">
            <stop offset="0%" stopColor="#FFC57A" />
            <stop offset="48%" stopColor="#F08A38" />
            <stop offset="100%" stopColor="#D45B0E" />
          </linearGradient>
          <linearGradient id={`${id}-emberSoft`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFD9A3" />
            <stop offset="100%" stopColor="#F08A38" />
          </linearGradient>
          <linearGradient id={`${id}-cobalt`} x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#84A6FF" />
            <stop offset="52%" stopColor="#4163F0" />
            <stop offset="100%" stopColor="#1F32A6" />
          </linearGradient>
          <radialGradient id={`${id}-green`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#A7F3D0" />
            <stop offset="55%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#15803D" />
          </radialGradient>
          <filter id={`${id}-sh`} x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="16" stdDeviation="16" floodColor="#04060C" floodOpacity="0.35" />
          </filter>
          <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="0" stdDeviation="16" floodColor="#34D399" floodOpacity="0.78" />
          </filter>
        </defs>
        <rect className="dark:hidden" width="512" height="512" rx="115" fill={`url(#${id}-bgL)`} />
        <rect className="hidden dark:block" width="512" height="512" rx="115" fill={`url(#${id}-bgD)`} />
        <path
          d="M 152 288 C 152 276 165 269 175 275 L 256 320 L 337 275 C 347 269 360 276 360 288 V 326 C 360 348 345 368 322 378 L 268 400 C 260 403 252 403 244 400 L 190 378 C 167 368 152 348 152 326 Z"
          fill={`url(#${id}-cobalt)`}
          filter={`url(#${id}-sh)`}
        />
        <path
          d="M 242 120 Q 256 112 270 120 L 402 190 Q 416 198 402 206 L 270 276 Q 256 284 242 276 L 110 206 Q 96 198 110 190 Z"
          fill={`url(#${id}-ember)`}
          filter={`url(#${id}-sh)`}
        />
        <rect
          x="380"
          y="210"
          width="12"
          height="44"
          rx="6"
          fill={`url(#${id}-emberSoft)`}
          opacity="0.92"
        />
        <circle cx="386" cy="264" r="20" fill={`url(#${id}-green)`} filter={`url(#${id}-glow)`} />
        <circle cx="380" cy="258" r="5.5" fill="#FFFFFF" opacity="0.88" />
      </svg>
    </span>
  );
}

export { MyCgcLogo as CgcMateLogo };
