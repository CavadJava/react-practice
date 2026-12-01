// Placeholder car illustration tinted by lot colour.
export default function CarArt({ color = '#9ca3af' }) {
  return (
    <svg className="car-svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--img-top)" /><stop offset="1" stopColor="var(--img-bot)" /></linearGradient></defs>
      <rect width="320" height="200" fill="url(#g)" />
      <path d="M40 130 L60 100 Q80 78 120 74 L200 74 Q230 76 250 100 L280 110 Q292 114 292 128 L292 140 L40 140 Z" fill={color} stroke="#0003" />
      <path d="M95 100 L120 82 L160 82 L160 100 Z M168 100 L168 82 L200 82 Q220 84 235 100 Z" fill="#0f172a99" />
      <circle cx="95" cy="142" r="20" fill="#111827" /><circle cx="95" cy="142" r="8" fill="#9ca3af" />
      <circle cx="240" cy="142" r="20" fill="#111827" /><circle cx="240" cy="142" r="8" fill="#9ca3af" />
    </svg>
  );
}
