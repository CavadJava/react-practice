// Free-text search → Home filters. "Model Y 2020 Bakı 40 minə qədər avtomat" becomes
// { brand: 'Tesla', model: 'Model Y', year_min: 2020, year_max: 2020, city: 'Bakı', price_max: 40000, gearbox: 'automatic' }.
// Ported from turbo.az/web/src/smartSearch.js, adapted to muherrik's own filter keys and catalog.
import { bodies, fuels, gearboxes } from './data/mock.js';

export const fold = (s) => s.toLowerCase()
  .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
  .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/i̇/g, 'i')
  .replace(/(?<!\d)-|-(?!\d)/g, ' ').replace(/[_,()]|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (hay, needle) => needle && new RegExp(`(^| )${esc(needle)}( |$)`).test(hay);

const BRAND_ALIASES = { merc: 'mercedes benz', mercedes: 'mercedes benz', benz: 'mercedes benz', vaz: 'lada vaz', lada: 'lada vaz', jiguli: 'lada vaz', bmw: 'bmw' };
// extra spellings for fixed dictionaries (folded)
const FUEL_WORDS = { petrol: ['benzin'], diesel: ['dizel', 'disel'], hybrid: ['hibrid', 'hybrid'], plugin_hybrid: ['plug in', 'plugin', 'phev'], electric: ['elektro', 'elektrik', 'elektrikli', 'ev'], gas: ['qaz', 'propan', 'metan'] };
const GEAR_WORDS = { automatic: ['avtomat', 'automat', 'akpp', 'avtomatik'], manual: ['mexanik', 'mexaniki', 'mekanik'], robot: ['robot'], variator: ['variator', 'cvt'] };
const BODY_WORDS = { suv: ['suv', 'offroader', 'cip', 'dzhip', 'jeep'], crossover: ['krossover', 'crossover'], hatchback: ['hetcbek', 'hatchback', 'hecbek'], universal: ['universal'], minivan: ['miniven', 'minivan'], pickup: ['pikap', 'pickup'], coupe: ['kupe', 'coupe'], sedan: ['sedan'] };

/**
 * @param text   user input
 * @param catalog { brands: [{name, models:[{name}]}], cities: [{name}], colors: [{name}] }
 * @returns { patch, used: [label…], rest: string } — patch is a partial Home filter object
 */
export function parseQuery(text, catalog) {
  let s = ` ${fold(text)} `;
  const patch = {};
  const used = [];
  const take = (needle) => { s = s.replace(new RegExp(` ${esc(needle)} `), ' '); };
  if (!catalog?.brands?.length) return { patch, used, rest: text.trim() };

  // brand: longest name first ("Land Rover" before "Rover"), then aliases
  const brands = [...catalog.brands].sort((a, b) => b.name.length - a.name.length);
  let brand = brands.find((b) => hasWord(s.trim(), fold(b.name)));
  if (brand) take(fold(brand.name));
  else {
    const alias = Object.keys(BRAND_ALIASES).find((a) => hasWord(s.trim(), a));
    if (alias) { brand = catalog.brands.find((b) => fold(b.name) === BRAND_ALIASES[alias]); if (brand) take(alias); }
  }

  // model: inside the brand, or globally when unambiguous ("Model Y" → Tesla)
  const pool = brand ? brand.models.map((m) => [brand, m]) : catalog.brands.flatMap((b) => (b.models || []).map((m) => [b, m]));
  const hits = pool.filter(([, m]) => fold(m.name).length > 1 && hasWord(s.trim(), fold(m.name)))
    .sort((a, b) => fold(b[1].name).length - fold(a[1].name).length);
  let best = hits.filter(([, m]) => fold(m.name) === fold(hits[0]?.[1].name ?? ''));
  let partialWord = null;
  if (!best.length) {
    const part = pool.filter(([, m]) => fold(m.name).split(' ').some((w) => w.length >= 4 && hasWord(s.trim(), w)));
    if (part.length === 1) { best = part; partialWord = fold(part[0][1].name).split(' ').find((w) => w.length >= 4 && hasWord(s.trim(), w)); }
  }
  if (best.length && (brand || new Set(best.map(([b]) => b.name)).size === 1)) {
    const [b, m] = best[0];
    brand ??= b;
    patch.model = m.name;
    take(partialWord || fold(m.name));
  }
  if (brand) for (const [a, target] of Object.entries(BRAND_ALIASES)) if (target === fold(brand.name)) take(a);
  if (brand) { patch.brand = brand.name; used.push(brand.name + (patch.model ? ' ' + patch.model : '')); }

  const money = (n, k) => Math.round(parseFloat(n.replace(',', '.')) * (k ? 1000 : 1));
  let m;
  // mileage first, so "100 min km-ə qədər" isn't read as a price
  if ((m = /(\d+[.,]?\d*)\s*(k|min[e]?)?\s*km(?:\s*(?:a|e|ya|ye))?(?:\s*(?:qeder|kimi|dek))?/.exec(s))) {
    patch.km_max = String(money(m[1], !!m[2])); used.push(`≤ ${m[1]}${m[2] ? 'k' : ''} km`); s = s.replace(m[0], ' ');
  }

  // price: "40 min", "40000 azn", "40k-a qədər", "20-40 min"
  m = /(\d+[.,]?\d*)\s*(k|min)?\s*(?:-|–)\s*(\d+[.,]?\d*)\s*(k|min|azn|manat)/.exec(s);
  if (m) {
    const k = m[4] === 'k' || m[4] === 'min';
    patch.price_min = String(money(m[1], k || m[2])); patch.price_max = String(money(m[3], k));
    used.push(`${m[1]}–${m[3]}${k ? 'k' : ''} ₼`); s = s.replace(m[0], ' ');
  } else if ((m = /(\d+[.,]?\d*)\s*(k|min[e]?|azn|manat)?\s*(?:a|e|ya|ye)?\s*(qeder|kimi|dek|max)/.exec(s))) {
    const k = !!(m[2] && /^(k|min)/.test(m[2]));
    patch.price_max = String(money(m[1], k)); used.push(`≤ ${m[1]}${k ? 'k' : ''} ₼`); s = s.replace(m[0], ' ');
  } else if ((m = /(\d+[.,]?\d*)\s*(k|min)( |$)/.exec(s))) {
    patch.price_max = String(money(m[1], true)); used.push(`≤ ${m[1]}k ₼`); s = s.replace(m[0], ' ');
  }


  // year: "2020", "2018-2021", "2019+", "2019-dan sonra"
  if ((m = /(?:^| )(19[5-9]\d|20[0-4]\d)\s*(?:-|–)\s*(19[5-9]\d|20[0-4]\d)(?= |$)/.exec(s))) {
    patch.year_min = m[1]; patch.year_max = m[2]; used.push(`${m[1]}–${m[2]}`); s = s.replace(m[0], ' ');
  } else if ((m = /(?:^| )(19[5-9]\d|20[0-4]\d)(\s*\+|\s*(?:den|dan|-den|-dan)? sonra)?(?= |$)/.exec(s))) {
    patch.year_min = m[1];
    if (!m[2]) patch.year_max = m[1];
    used.push(m[2] ? `${m[1]}+` : m[1]); s = s.replace(m[0], ' ');
  }

  // city / colour by name prefix ("bakida" → Bakı, "qara" → Qara)
  for (const [key, opts, label] of [['city', catalog.cities, (o) => o.name], ['color', catalog.colors, (o) => o.name]]) {
    for (const o of opts ?? []) {
      const n = fold(o.name).split(' ')[0];
      const re = new RegExp(`(^| )${esc(n)}[a-z]{0,3}(?= |$)`);
      if (n.length >= 3 && re.test(s)) { patch[key] = o.name; used.push(label(o)); s = s.replace(re, ' '); break; }
    }
  }

  // fixed dictionaries: fuel, gearbox, body
  for (const [key, words, labels] of [['fuel', FUEL_WORDS, fuels], ['gearbox', GEAR_WORDS, gearboxes], ['body', BODY_WORDS, bodies]]) {
    const hit = Object.entries(words).find(([, ws]) => ws.some((w) => hasWord(s.trim(), w)));
    if (hit) {
      patch[key] = hit[0]; used.push(labels[hit[0]] || hit[0]);
      hit[1].forEach((w) => take(w));
    }
  }

  if (hasWord(s.trim(), 'yeni')) { patch.is_new = '1'; used.push('Yeni'); take('yeni'); }
  if (/ (surulmus|islenmis|ikinci el) /.test(s)) { patch.is_new = '0'; used.push('Sürülmüş'); }
  if (/ kredit/.test(s)) { patch.credit = true; used.push('Kredit'); }
  if (/ barter/.test(s)) { patch.barter = true; used.push('Barter'); }

  // leftover words become the plain text query
  const rest = s.replace(/ (kredit\w*|barter\w*|qeder|kimi|dek|max|azn|manat|ve|ile|ucun|olan|satilir|satiram|tecili|surulmus|islenmis|ikinci|el) /g, ' ')
    .split(' ').filter((w) => w.length > 1 && !/^\d+$/.test(w)).join(' ');
  return { patch, used, rest };
}
