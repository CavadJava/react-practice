// Free-text search → turbo.az filter. "Model Y 2020 Bakı 40 minə qədər avtomat"
// is matched against the live catalog (makes, models, cities, fuel, gearbox…).

export const fold = (s) => s.toLowerCase()
  .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
  .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/i̇/g, 'i')
  .replace(/(?<!\d)-|-(?!\d)/g, ' ').replace(/[_,]|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

// whole-word match of `needle` inside `hay` (both folded)
const hasWord = (hay, needle) => needle && new RegExp(`(^| )${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(hay);

const ALIASES = { mercedes: 'mercedes', merc: 'mercedes', benz: 'mercedes', vaz: 'lada (vaz)', lada: 'lada (vaz)', jiguli: 'lada (vaz)' };

/** Returns { params: [[key, value]...], used: [labels] } */
export function parseQuery(text, catalog) {
  let s = ` ${fold(text)} `;
  const params = [];
  const used = [];
  const take = (needle) => { s = s.replace(` ${needle} `, ' '); };
  if (!catalog) return { params, used, rest: [] };

  // make (longest name first, so "Land Rover" beats "Rover"), with aliases
  const makes = [...catalog.makes].sort((a, b) => b.name.length - a.name.length);
  let make = makes.find((m) => hasWord(s.trim(), fold(m.name)));
  if (!make) {
    const alias = Object.keys(ALIASES).find((a) => hasWord(s.trim(), a));
    if (alias) { make = catalog.makes.find((m) => fold(m.name) === ALIASES[alias]); if (make) take(alias); }
  } else take(fold(make.name));

  // model: within the make, or globally if it's unambiguous ("Model Y" → Tesla)
  const pool = make ? make.models.map((m) => [make, m]) : catalog.makes.flatMap((mk) => mk.models.map((m) => [mk, m]));
  const hits = pool.filter(([, m]) => fold(m.name).length > 1 && hasWord(s.trim(), fold(m.name)))
    .sort((a, b) => fold(b[1].name).length - fold(a[1].name).length);
  const best = hits.filter(([, m]) => fold(m.name) === fold(hits[0]?.[1].name ?? ''));
  // Mercedes-style "E 220" / "c200" → the "E-Class" group of that make
  if (!best.length && make) {
    const cls = / ([a-z]{1,3}) ?\d{2,3}[a-z]?( |$)/.exec(s);
    const g = cls && make.models.find((m) => fold(m.name) === `${cls[1]} class`);
    if (g) { best.push([make, g]); s = s.replace(cls[0], ' '); }
  }
  if (best.length && (make || new Set(best.map(([mk]) => mk.id)).size === 1)) {
    const [mk, m] = best.sort((a, b) => (b[1].count ?? 0) - (a[1].count ?? 0))[0];
    make ??= mk;
    params.push(['q[model][]', m.id]);
    used.push(m.name);
    take(fold(m.name));
  }
  if (make) { params.unshift(['q[make][]', String(make.id)]); used.unshift(make.name); }

  // price: "40 min", "40000 azn", "40k-a qeder", "20-40 min"
  const money = (n, k) => Math.round(parseFloat(n.replace(',', '.')) * (k ? 1000 : 1));
  let m = /(\d+[.,]?\d*)\s*(k|min)?\s*(?:-|–)\s*(\d+[.,]?\d*)\s*(k|min|azn|manat|\$|usd)/.exec(s);
  if (m) {
    const k = !!(m[4] === 'k' || m[4] === 'min');
    params.push(['q[price_from]', String(money(m[1], k || m[2]))], ['q[price_to]', String(money(m[3], k))]);
    used.push(`${m[1]}–${m[3]}${k ? 'k' : ''}`); s = s.replace(m[0], ' ');
  } else if ((m = /(\d+[.,]?\d*)\s*(k|min[eə]?|azn|manat|\$|usd)?\s*(?:a|e|ya|ye|ə|yə)?\s*(qeder|kimi|dek|max)/.exec(s))) {
    params.push(['q[price_to]', String(money(m[1], m[2] && /^(k|min)/.test(m[2])))]);
    used.push(`≤ ${m[1]}${m[2] && /^(k|min)/.test(m[2]) ? 'k' : ''}`); s = s.replace(m[0], ' ');
  } else if ((m = /(\d+[.,]?\d*)\s*(k|min)\b/.exec(s))) {
    params.push(['q[price_to]', String(money(m[1], true))]);
    used.push(`≤ ${m[1]}k`); s = s.replace(m[0], ' ');
  }
  if (/\$|usd|dollar/.test(s)) params.push(['q[currency]', 'usd']);

  // year: "2020", "2018-2021", "2019+"
  if ((m = /\b(19[5-9]\d|20[0-4]\d)\s*(?:-|–)\s*(19[5-9]\d|20[0-4]\d)\b/.exec(s))) {
    params.push(['q[year_from]', m[1]], ['q[year_to]', m[2]]); used.push(`${m[1]}–${m[2]}`); s = s.replace(m[0], ' ');
  } else if ((m = /\b(19[5-9]\d|20[0-4]\d)\b(\s*\+|\s*(?:den|dan|-den|-dan) sonra)?/.exec(s))) {
    params.push(['q[year_from]', m[1]]);
    if (!m[2]) params.push(['q[year_to]', m[1]]);
    used.push(m[2] ? `${m[1]}+` : m[1]); s = s.replace(m[0], ' ');
  }

  // dictionaries: city, fuel, gearbox, body, colour (match by name prefix, e.g. "bakida" → Bakı)
  const dict = [['region', catalog.regions], ['fuel_type', catalog.fuel_type], ['category', catalog.categories], ['color', catalog.colors]];
  for (const [k, opts] of dict) {
    for (const o of opts ?? []) {
      const n = fold(o.name);
      const re = new RegExp(`(^| )${n.split(' ')[0]}[a-z]{0,3}(?= |$)`);
      if (n.split(' ')[0].length >= 4 && re.test(s)) {
        params.push([`q[${k}][]`, String(o.id)]); used.push(o.name);
        s = s.replace(re, ' '); // consumed: not part of the leftover text
        break;
      }
    }
  }
  // equipment ("dəri salon", "lyuk", "kamera", "park radarı" …) → q[extras][]
  const EXTRA_ALIASES = { panorama: 'lyuk', kamera: 'arxa goruntu kamerasi', radar: 'park radari', ksenon: 'ksenon lampalar', kondisioner: 'kondisioner' };
  for (const [alias, target] of Object.entries(EXTRA_ALIASES)) {
    if (hasWord(s.trim(), alias)) s = s.replace(new RegExp(`(^| )${alias}( |$)`), ` ${target} `);
  }
  for (const o of [...(catalog.extras ?? [])].sort((a, b) => b.name.length - a.name.length)) {
    const n = fold(o.name);
    if (n.length >= 3 && hasWord(s.trim(), n)) {
      params.push(['q[extras][]', String(o.id)]); used.push(o.name);
      s = s.replace(` ${n} `, ' ');
    }
  }

  if (/\b(avtomat|automat|akpp)\b/.test(s)) {
    (catalog.transmission ?? []).filter((t) => fold(t.name).startsWith('avtomat')).forEach((t) => params.push(['q[transmission][]', String(t.id)]));
    used.push('Avtomat');
  } else if (/\b(mexanik|mexaniki|mekanik)\b/.test(s)) {
    const t = (catalog.transmission ?? []).find((x) => fold(x.name).startsWith('mexanik'));
    if (t) { params.push(['q[transmission][]', String(t.id)]); used.push('Mexaniki'); }
  }
  if (/\b(yeni)\b/.test(s)) { params.push(['q[used]', '0']); used.push('Yeni'); }
  if (/\b(kredit)/.test(s)) { params.push(['q[loan]', '1']); used.push('Kredit'); }
  if (/\b(barter)/.test(s)) { params.push(['q[barter]', '1']); used.push('Barter'); }

  // words nothing above recognised (e.g. "panorama", "dəri salon") — the page
  // uses them as a plain text filter over the listed cards
  const rest = s.replace(/\b(avtomat|automat|akpp|mexanik|mexaniki|mekanik|yeni|kredit|barter|qeder|kimi|dek|max|azn|manat|usd|dollar|ve|ile|ucun|olan|satilir|satiram|tecili)\b/g, ' ')
    .replace(/\$/g, ' ').split(' ').filter((w) => w.length > 1 && !/^\d+$/.test(w));
  return { params, used, rest };
}
