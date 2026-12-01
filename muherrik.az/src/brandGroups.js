// Brand catalogue grouping, shared by the home filter (<select>) and the new-listing combobox.
//   ⭐ Populyar markalar  — brands flagged is_popular (most listings first)
//   A, B, C …            — every brand under its first letter (popular ones appear here too, so a user
//                          scanning the alphabet always finds them where they expect)

export const POPULAR_KEY = '★';

const base = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
export const brandLetter = (name) => {
  const c = base(name.trim()).charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export function groupBrands(brands) {
  const popular = brands.filter((b) => b.is_popular).sort((a, b) => (b.count || 0) - (a.count || 0) || byName(a, b));
  const letters = new Map();
  [...brands].sort(byName).forEach((b) => {
    const k = brandLetter(b.name);
    if (!letters.has(k)) letters.set(k, []);
    letters.get(k).push(b);
  });
  const groups = [];
  if (popular.length) groups.push({ key: POPULAR_KEY, label: '⭐ Populyar markalar', items: popular });
  [...letters.keys()].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b)).forEach((k) => {
    groups.push({ key: k, label: k, items: letters.get(k) });
  });
  return groups;
}

// Search results are ONE ranked list (no headings): names starting with the query first, then names that
// merely contain it; popular and busier brands first inside each tier.
export function searchBrands(brands, q) {
  const t = base(q.trim().toLowerCase());
  if (!t) return [];
  const rank = (b) => {
    const n = base(b.name.toLowerCase());
    if (n.startsWith(t)) return 0;
    if (n.split(/[\s\-()]+/).some((w) => w.startsWith(t))) return 1; // "Rover" in "Land Rover"
    return n.includes(t) ? 2 : 3;
  };
  return brands.map((b) => [b, rank(b)]).filter(([, r]) => r < 3)
    .sort(([a, ra], [b, rb]) => ra - rb || (b.is_popular - a.is_popular) || (b.count || 0) - (a.count || 0) || byName(a, b))
    .map(([b]) => b);
}
