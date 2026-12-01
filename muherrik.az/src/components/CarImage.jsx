import { useState } from 'react';

// turbo.azstatic.com "full" photos have a smaller card-sized variant
export const thumbUrl = (u) => u.replace('/uploads/full/', '/uploads/f460x343/');

// Real photo when `src` is given; falls back to the SVG placeholder if missing or broken
export default function CarImage({ src, alt = '', ...rest }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return <img src={src} alt={alt} className="car-photo" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  }
  return <CarSvg {...rest} />;
}

function CarSvg({ color = '#9ca3af', body = 'sedan' }) {
  const tall = ['suv', 'crossover', 'pickup', 'minivan'].includes(body);
  const roof = tall ? 'M70 92 L95 52 L215 52 L245 92 Z' : 'M80 92 L110 60 L200 60 L235 92 Z';
  return (
    <svg viewBox="0 0 320 180" className="car-svg" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--img-top)" />
          <stop offset="1" stopColor="var(--img-bot)" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill="url(#bg)" />
      <ellipse cx="160" cy="138" rx="130" ry="10" fill="#000" opacity=".15" />
      <path d={roof} fill={color} stroke="#0003" />
      <path d={tall ? 'M85 90 L102 60 L150 60 L150 90 Z' : 'M95 90 L115 66 L152 66 L152 90 Z'} fill="#bfdbfe" opacity=".75" />
      <path d={tall ? 'M158 90 L158 60 L210 60 L232 90 Z' : 'M160 90 L160 66 L198 66 L222 90 Z'} fill="#bfdbfe" opacity=".75" />
      <rect x="35" y="88" width="250" height="38" rx="14" fill={color} stroke="#0003" />
      <rect x="268" y="98" width="14" height="8" rx="3" fill="#fde68a" />
      <rect x="38" y="98" width="10" height="8" rx="3" fill="#ef4444" />
      {[90, 230].map((x) => (
        <g key={x}><circle cx={x} cy="128" r="20" fill="#1f2937" /><circle cx={x} cy="128" r="9" fill="#d1d5db" /></g>
      ))}
    </svg>
  );
}
