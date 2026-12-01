import { logoUrl } from '../brandLogos.js';

// Monochrome brand logo drawn with a CSS mask, so it takes the surrounding text colour (works in light and
// dark themes and on hover). Brands without a logo file get their first letter instead.
export default function BrandLogo({ brand, size = 28, className = '' }) {
  const url = logoUrl(brand?.slug);
  if (!url) return <span className={'bl bl-letter ' + className} style={{ fontSize: size * 0.8 }} aria-hidden="true">{brand?.name?.[0] || '?'}</span>;
  return <span className={'bl ' + className} style={{ width: size, height: size, '--logo': `url("${url}")` }} aria-hidden="true" />;
}
