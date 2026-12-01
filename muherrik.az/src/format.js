// Shared formatters (kept out of components to avoid circular imports, e.g. CarCard ↔ Compare)
export const fmtPrice = (l) => l.price.toLocaleString('az-AZ').replace(/,/g, ' ') + ({ USD: ' $', EUR: ' €' }[l.currency] || ' ₼');
export const fmtKm = (km) => km.toLocaleString('az-AZ').replace(/,/g, ' ') + ' km';

// 21000 → "21 000". Locale-independent on purpose: toLocaleString('az-AZ') groups with "." in some environments.
export const fmtNum = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// Dates in Azerbaijani, independent of the browser's locale data (some browsers render "2026 M11 29").
const AZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const AZ_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const pad = (n) => String(n).padStart(2, '0');
/** "29 noyabr 2026" (+ " · 14:05" with time) */
export const fmtDateAz = (d, { time = false } = {}) => {
  const t = new Date(d);
  return `${t.getDate()} ${AZ_MONTHS[t.getMonth()]} ${t.getFullYear()}` + (time ? ` · ${pad(t.getHours())}:${pad(t.getMinutes())}` : '');
};
/** "29 noy" — compact (chart axis) */
export const fmtDayShort = (d) => { const t = new Date(d); return `${t.getDate()} ${AZ_SHORT[t.getMonth()]}`; };
