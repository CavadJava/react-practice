import { useState } from 'react';
import CarArt from './CarArt.jsx';

// Real photo when `src` is given; falls back to the SVG placeholder if missing or broken (same as muherrik.az).
export default function CarImage({ src, alt = '', color }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) return <img src={src} alt={alt} className="car-photo" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return <CarArt color={color} />;
}
