import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { parseQuery } from '../smartSearch.js';
import './smart.css';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import { api, useApi } from '../api.js';
import { groupBrands, POPULAR_KEY } from '../brandGroups.js';
import BrandLogo from './BrandLogo.jsx';
import AdBlock from './AdBlock.jsx';
import { useBlocks } from '../blocks.js';
import { fmtNum } from '../format.js';
import CarCard from './CarCard.jsx';
import TelegramButton from './TelegramButton.jsx';
import { ORIGINS } from '../data/ev.js';
import './filters.css';

const empty = { q: '', brand: '', model: '', city: '', body: '', fuel: '', gearbox: '', color: '', market: '', price_min: '', price_max: '', year_min: '', year_max: '', km_min: '', km_max: '', is_new: '', credit: false, barter: false, vin: '', posted: '',
  // ported from turbo.az/web filters
  drive: '', eng_min: '', eng_max: '', hp_min: '', hp_max: '', seller: '', no_damage: false, not_painted: false, features: '', vip: false, premium: false,
  currency: '', seats: '', availability: '', for_parts: false };
const DRIVES = [['front', 'Ön'], ['rear', 'Arxa'], ['awd', 'Tam (4x4)']];
const ENGINE_STEPS = ['1.0', '1.2', '1.4', '1.5', '1.6', '1.8', '2.0', '2.2', '2.5', '3.0', '3.5', '4.0', '5.0'];
const cm3 = (l) => Math.round(+l * 1000).toLocaleString('az-AZ').replace(/,/g, ' ');
const SEATS = [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8+']];
const HP_PRESETS = [['', '150', '≤ 150'], ['150', '250', '150–250'], ['250', '400', '250–400'], ['400', '', '400 +']];
const FEATURES_SHOWN = 8;
const LIMIT = 24;

const PRICE_PRESETS = [['', '20000', '≤ 20k'], ['20000', '40000', '20–40k'], ['40000', '70000', '40–70k'], ['70000', '', '70k +']];
// newest first: next model year … 1960
const YEARS = Array.from({ length: new Date().getFullYear() + 2 - 1960 }, (_, i) => new Date().getFullYear() + 1 - i);
const YEAR_PRESETS = [['2023', '2023+'], ['2020', '2020+'], ['2015', '2015+'], ['2010', '2010+']];
// [km_min, km_max, label]
const KM_PRESETS = [['', '1000', 'Yürüşsüz'], ['', '10000', '≤ 10k'], ['', '50000', '≤ 50k'], ['', '100000', '≤ 100k'],
  ['', '150000', '≤ 150k'], ['', '200000', '≤ 200k'], ['200000', '', '200k +']];
const POSTED = [['24', 'Son 24 saat'], ['72', 'Son 3 gün'], ['168', 'Son 7 gün']];
const KM_STEPS = [0, 1000, 10000, 30000, 50000, 75000, 100000, 150000, 200000, 300000];
const fmtK = (n) => (n >= 1000 ? Math.round(n / 1000) + 'k' : n);

// Filters <-> URL query (/?brand=Tesla&model=Cybertruck&body=pickup …) so links and back/forward work
const fromURL = (sp) => {
  const f = { ...empty };
  for (const k of Object.keys(empty)) {
    const v = sp.get(k);
    if (v != null) f[k] = typeof empty[k] === 'boolean' ? v === '1' : v;
  }
  return f;
};
const toQuery = (f, sort) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && v !== empty[k]) sp.set(k, v === true ? '1' : v);
  if (sort && sort !== 'date') sp.set('sort', sort);
  return sp.toString();
};

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

// Toggleable pill group: clicking the active pill clears it
function Pills({ value, options, onChange }) {
  return (
    <div className="pills">
      {options.map(([k, label]) => (
        <button type="button" key={k} className={'pill' + (value === k ? ' on' : '')} aria-pressed={value === k}
          onClick={() => onChange(value === k ? '' : k)}>{label}</button>
      ))}
    </div>
  );
}

// Horizontal "rail" of cards (smart picks) — scrolls inside itself
function Rail({ icon, title, sub, items, fav, action, compact }) {
  const ref = useRef(null);
  const by = (d) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={'rail' + (compact ? ' compact' : '')}>
      <div className="rail-head">
        <div><h3>{icon} {title}</h3>{sub && <p>{sub}</p>}</div>
        <div className="rail-ctrl">
          {action && <button type="button" className="link" onClick={action.on}>{action.label}</button>}
          <button type="button" onClick={() => by(-1)} aria-label="Geri">‹</button>
          <button type="button" onClick={() => by(1)} aria-label="İrəli">›</button>
        </div>
      </div>
      <div className="rail-track" ref={ref}>{items.map((l) => <div className="rail-item" key={l.id}><CarCard l={l} fav={fav} /></div>)}</div>
    </section>
  );
}

// Admin-curated rail (🎨 Dizayn → Bloklar → Kolleksiya): its own filters, independent of the visitor's filters.
function CollectionRail({ b, fav }) {
  const navigate = useNavigate();
  const fk = JSON.stringify([b.filter, b.sort, b.limit]);
  const q = useApi(() => api.listings({ ...b.filter, sort: b.sort || 'date', limit: b.limit || 12 }), [fk]);
  if (!q.data?.items?.length) return null;
  const qs = new URLSearchParams({ ...b.filter, ...(b.sort && b.sort !== 'date' ? { sort: b.sort } : {}) }).toString();
  return (
    <div className="rails">
      <Rail icon={b.icon || '🗂'} title={b.title} sub={b.subtitle || `${q.data.total} elan`} items={q.data.items} fav={fav} compact
        action={{ label: `Hamısı (${q.data.total}) →`, on: () => { navigate('/elanlar?' + qs); window.scrollTo({ top: 0, behavior: 'smooth' }); } }} />
    </div>
  );
}

function Group({ title, children, onClear, active }) {
  return (
    <div className="fgroup">
      <div className="fgroup-head"><span>{title}</span>{active && <button type="button" className="fclear" onClick={onClear}>Təmizlə</button>}</div>
      {children}
    </div>
  );
}

export default function Home({ fav }) {
  const [sp, setSp] = useSearchParams();
  const [f, setF] = useState(() => fromURL(sp));
  const [sort, setSort] = useState(() => sp.get('sort') || 'date');
  const written = useRef(sp.toString());
  // URL changed from outside (spec link, back/forward) -> load it into the filters
  useEffect(() => {
    const q = sp.toString();
    if (q !== written.current) { written.current = q; setF(fromURL(sp)); setSort(sp.get('sort') || 'date'); }
  }, [sp]);
  const [page, setPage] = useState(1);
  const [sheet, setSheet] = useState(false);
  const resultsRef = useRef(null);
  const df = useDebounced(f);
  // booleans go to the API as 1 / omitted
  const params = Object.fromEntries(Object.entries(df).map(([k, v]) => [k, v === true ? 1 : v === false ? '' : v]));
  const key = JSON.stringify(params);

  useEffect(() => setPage(1), [key, sort]);
  // filters changed here -> mirror into the URL (replace: no history entry per keystroke)
  useEffect(() => {
    const q = toQuery(df, sort);
    if (q !== written.current) { written.current = q; setSp(q, { replace: true }); }
  }, [key, sort]);
  useEffect(() => { document.body.style.overflow = sheet ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [sheet]);

  const brandsQ = useApi(api.brands, []);
  const citiesQ = useApi(api.cities, []);
  const colorsQ = useApi(api.colors, []);
  const featuresQ = useApi(api.features, []);
  const [allFeatures, setAllFeatures] = useState(false);
  const list = useApi(() => api.listings({ ...params, sort, page, limit: LIMIT }), [key, sort, page]);
  const { listings: blocks } = useBlocks(); // /elanlar containers from the design workflow
  const vipB = blocks.find((b) => b.type === 'vip' && b.enabled);
  const dealB = blocks.find((b) => b.type === 'deals' && b.enabled);
  const vip = useApi(() => (vipB ? api.listings({ ...params, vip: 1, limit: vipB.limit || 12 }) : Promise.resolve(null)), [key, vipB?.limit, !!vipB]);
  const deals = useApi(() => api.listings({ ...params, deal: 1, sort: 'deal', limit: dealB?.limit || 12 }), [key, dealB?.limit]); // also feeds the “N sərfəli təklif” hint
  // "Daha çox göstər": accumulate pages instead of numbered pagination
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!list.data) return;
    setItems((prev) => (page === 1 ? list.data.items : [...prev, ...list.data.items.filter((x) => !prev.some((y) => y.id === x.id))]));
  }, [list.data]);

  const kmBase = { ...params, km_min: '', km_max: '' };
  const kmKey = JSON.stringify(kmBase);
  const kmCounts = useApi(() => Promise.all(KM_PRESETS.map(([a, b]) =>
    api.listings({ ...kmBase, km_min: a, km_max: b, limit: 1 }).then((r) => r.total).catch(() => null))), [kmKey]);

  const brands = brandsQ.data || [];
  const brandGroups = useMemo(() => groupBrands(brands), [brands]);
  const topBrands = brands.filter((b) => b.count > 0).slice(0, 10);
  const models = brands.find((b) => b.name === f.brand)?.models || [];
  const put = (patch) => setF((p) => ({ ...p, ...patch }));
  const set = (k) => (e) => put({ [k]: e.target.value, ...(k === 'brand' ? { model: '' } : {}) });
  const total = list.data?.total ?? 0;
  const pages = Math.ceil(total / LIMIT);

  // Human-readable active filters (for the chip row and the count badge)
  const chips = [];
  if (f.q) chips.push(['q', `“${f.q}”`, { q: '' }]);
  if (f.brand) chips.push(['brand', f.brand + (f.model ? ' ' + f.model : ''), { brand: '', model: '' }]);
  if (f.is_new) chips.push(['is_new', f.is_new === '1' ? 'Yeni' : 'Sürülmüş', { is_new: '' }]);
  if (f.price_min || f.price_max) chips.push(['price', `${f.price_min ? fmtK(+f.price_min) : '0'} – ${f.price_max ? fmtK(+f.price_max) : '∞'} ₼`, { price_min: '', price_max: '' }]);
  if (f.year_min || f.year_max) chips.push(['year', `${f.year_min || '…'} – ${f.year_max || '…'} il`, { year_min: '', year_max: '' }]);
  if (f.km_min || f.km_max) chips.push(['km', f.km_min && f.km_max ? `${fmtK(+f.km_min)}–${fmtK(+f.km_max)} km` : f.km_max ? `≤ ${fmtK(+f.km_max)} km` : `≥ ${fmtK(+f.km_min)} km`, { km_min: '', km_max: '' }]);
  if (f.body) chips.push(['body', bodies[f.body], { body: '' }]);
  if (f.color) chips.push(['color', 'Rəng: ' + f.color.split(',').join(', '), { color: '' }]);
  if (f.fuel) chips.push(['fuel', fuels[f.fuel], { fuel: '' }]);
  if (f.gearbox) chips.push(['gearbox', gearboxes[f.gearbox], { gearbox: '' }]);
  if (f.market) chips.push(['market', f.market, { market: '' }]);
  if (f.city) chips.push(['city', f.city, { city: '' }]);
  if (f.posted) chips.push(['posted', '🆕 ' + POSTED.find(([k]) => k === f.posted)?.[1], { posted: '' }]);
  if (f.vin) chips.push(['vin', f.vin === '1' ? 'VIN var' : `VIN: …${f.vin}`, { vin: '' }]);
  if (f.credit) chips.push(['credit', 'Kredit', { credit: false }]);
  if (f.barter) chips.push(['barter', 'Barter', { barter: false }]);
  if (f.drive) chips.push(['drive', 'Ötürücü: ' + DRIVES.find(([k]) => k === f.drive)?.[1], { drive: '' }]);
  if (f.eng_min || f.eng_max) chips.push(['eng', `${f.eng_min || '…'} – ${f.eng_max || '…'} L`, { eng_min: '', eng_max: '' }]);
  if (f.hp_min || f.hp_max) chips.push(['hp', `${f.hp_min || '0'} – ${f.hp_max || '∞'} a.g.`, { hp_min: '', hp_max: '' }]);
  if (f.seller) chips.push(['seller', f.seller === 'dealer' ? 'Salonlar' : 'Şəxsi satıcı', { seller: '' }]);
  if (f.no_damage) chips.push(['no_damage', 'Vuruğu yoxdur', { no_damage: false }]);
  if (f.not_painted) chips.push(['not_painted', 'Rənglənməyib', { not_painted: false }]);
  if (f.vip) chips.push(['vip', '⭐ VIP', { vip: false }]);
  if (f.premium) chips.push(['premium', '💎 Premium', { premium: false }]);
  if (f.seats) chips.push(['seats', 'Yer: ' + f.seats.split(',').map((x) => (x === '8' ? '8+' : x)).join(', '), { seats: '' }]);
  if (f.availability) chips.push(['availability', f.availability === 'order' ? 'Sifarişlə' : 'Satışdadır', { availability: '' }]);
  if (f.for_parts) chips.push(['for_parts', 'Qəzalı', { for_parts: false }]);
  if (f.currency) chips.push(['currency', 'Qiymət: ' + f.currency, { currency: '' }]);
  if (f.features) f.features.split(',').forEach((x) => chips.push(['feat:' + x, '✓ ' + x, { features: f.features.split(',').filter((y) => y !== x).join(',') }]));
  const panelCount = chips.filter(([k]) => k !== 'q' && k !== 'brand').length;

  // Smart search: "Model Y 2020 Bakı 40 minə qədər avtomat" → filters (applied on Enter)
  const smart = f.q.trim().length > 2 ? parseQuery(f.q, { brands, cities: citiesQ.data, colors: colorsQ.data }) : null;
  const smartOn = smart && smart.used.length > 0;
  const applySmart = () => { if (smartOn) put({ ...empty, ...smart.patch, q: smart.rest }); };

  // filters inside "Ətraflı filtrlər" — the section opens by itself when one of them is in use
  const advActive = [f.vip || f.premium, f.posted, f.color, f.drive, f.eng_min || f.eng_max, f.hp_min || f.hp_max, f.seller, f.seats,
    f.no_damage || f.not_painted || f.for_parts, f.availability, f.market, f.vin, f.features].filter(Boolean).length;
  const [more, setMore] = useState(() => advActive > 0);
  const autoOpened = useRef(advActive > 0);
  useEffect(() => { if (advActive > 0 && !autoOpened.current) { autoOpened.current = true; setMore(true); } }, [advActive]);
  // Each filter group is defined ONCE and rendered both in the top bar (popover) and in the "Bütün filtrlər" drawer.
  const FG = {
    seg: (
      <div className="seg">
        {[['', 'Hamısı'], ['1', 'Yeni'], ['0', 'Sürülmüş']].map(([v, t]) => (
          <button type="button" key={v} className={f.is_new === v ? 'active' : ''} onClick={() => put({ is_new: v })}>{t}</button>
        ))}
      </div>
    ),
    price: (
      <Group title="Qiymət" active={!!(f.price_min || f.price_max || f.credit || f.barter)} onClear={() => put({ price_min: '', price_max: '', currency: '', credit: false, barter: false })}>
        <div className="range3">
          <input type="number" inputMode="numeric" placeholder="min." value={f.price_min} onChange={set('price_min')} aria-label="Minimum qiymət" />
          <span>–</span>
          <input type="number" inputMode="numeric" placeholder="maks." value={f.price_max} onChange={set('price_max')} aria-label="Maksimum qiymət" />
          <select value={f.currency || 'AZN'} onChange={(e) => put({ currency: e.target.value === 'AZN' ? '' : e.target.value })} aria-label="Valyuta">
            <option>AZN</option><option>USD</option><option>EUR</option>
          </select>
        </div>
        <div className="pills">
          {PRICE_PRESETS.map(([a, b, t]) => {
            const on = f.price_min === a && f.price_max === b;
            return <button type="button" key={t} className={'pill' + (on ? ' on' : '')} onClick={() => put(on ? { price_min: '', price_max: '' } : { price_min: a, price_max: b })}>{t}</button>;
          })}
        </div>
        <div className="pills" style={{ marginTop: 8 }}>
          <button type="button" className={'pill' + (f.credit ? ' on' : '')} aria-pressed={f.credit} onClick={() => put({ credit: !f.credit })}>Kredit</button>
          <button type="button" className={'pill' + (f.barter ? ' on' : '')} aria-pressed={f.barter} onClick={() => put({ barter: !f.barter })}>Barter</button>
        </div>
      </Group>
    ),
    year: (
      <Group title="Buraxılış ili" active={!!(f.year_min || f.year_max)} onClear={() => put({ year_min: '', year_max: '' })}>
        <div className="range2">
          <select value={f.year_min} onChange={set('year_min')} aria-label="İldən">
            <option value="">ildən</option>
            {YEARS.filter((y) => !f.year_max || y <= +f.year_max).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <span>–</span>
          <select value={f.year_max} onChange={set('year_max')} aria-label="İlədək">
            <option value="">ilədək</option>
            {YEARS.filter((y) => !f.year_min || y >= +f.year_min).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <Pills value={f.year_max ? '' : f.year_min} options={YEAR_PRESETS} onChange={(v) => put({ year_min: v, year_max: '' })} />
      </Group>
    ),
    km: (
      <Group title="Yürüş, km" active={!!(f.km_min || f.km_max)} onClear={() => put({ km_min: '', km_max: '' })}>
        <div className="range2">
          <input type="number" inputMode="numeric" placeholder="min." value={f.km_min} onChange={set('km_min')} aria-label="Minimum yürüş" />
          <span>–</span>
          <input type="number" inputMode="numeric" placeholder="maks." value={f.km_max} onChange={set('km_max')} aria-label="Maksimum yürüş" />
        </div>
        <div className="pills">
          {KM_PRESETS.map(([a, b, t], i) => {
            const on = f.km_min === a && f.km_max === b;
            const n = kmCounts.data?.[i];
            return (
              <button type="button" key={t} className={'pill' + (on ? ' on' : '')} aria-pressed={on} disabled={n === 0 && !on}
                onClick={() => put(on ? { km_min: '', km_max: '' } : { km_min: a, km_max: b })}>
                {t}{n != null && <span className="pill-n">{n}</span>}
              </button>
            );
          })}
        </div>
      </Group>
    ),
    body: (
      <Group title="Ban növü" active={!!f.body} onClear={() => put({ body: '' })}>
        <Pills value={f.body} options={Object.entries(bodies)} onChange={(v) => put({ body: v })} />
      </Group>
    ),
    fuel: (
      <Group title="Yanacaq" active={!!f.fuel} onClear={() => put({ fuel: '' })}>
        <Pills value={f.fuel} options={Object.entries(fuels)} onChange={(v) => put({ fuel: v })} />
      </Group>
    ),
    gearbox: (
      <Group title="Sürətlər qutusu" active={!!f.gearbox} onClear={() => put({ gearbox: '' })}>
        <Pills value={f.gearbox} options={Object.entries(gearboxes)} onChange={(v) => put({ gearbox: v })} />
      </Group>
    ),
    city: (
      <Group title="Şəhər" active={!!f.city} onClear={() => put({ city: '' })}>
        <select value={f.city} onChange={set('city')} aria-label="Şəhər">
          <option value="">Bütün şəhərlər</option>
          {(citiesQ.data || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
      </Group>
    ),
    kind: (
      <Group title="Elan növü" active={f.vip || f.premium} onClear={() => put({ vip: false, premium: false })}>
        <div className="pills">
          <button type="button" className={'pill' + (f.vip ? ' on' : '')} aria-pressed={f.vip} onClick={() => put({ vip: !f.vip })}>⭐ VIP</button>
          <button type="button" className={'pill' + (f.premium ? ' on' : '')} aria-pressed={f.premium} onClick={() => put({ premium: !f.premium })}>💎 Premium</button>
        </div>
      </Group>
    ),
    posted: (
      <Group title="🆕 Yeni əlavə olunan" active={!!f.posted} onClear={() => put({ posted: '' })}>
        <Pills value={f.posted} options={POSTED} onChange={(v) => put({ posted: v })} />
      </Group>
    ),
    color: (
      <Group title="Rəng" active={!!f.color} onClear={() => put({ color: '' })}>
        <div className="swatches">
          {(colorsQ.data || []).map((c) => {
            const sel = f.color ? f.color.split(',') : [];
            const on = sel.includes(c.name);
            const next = on ? sel.filter((n) => n !== c.name) : [...sel, c.name];
            return (
              <button key={c.id} type="button" className={'swatch-btn' + (on ? ' on' : '') + (!c.count && !on ? ' zero' : '')} aria-pressed={on}
                title={`${c.name} (${c.count})`} aria-label={`${c.name}, ${c.count} elan`} onClick={() => put({ color: next.join(',') })}>
                <span className={'swatch-dot' + (c.hex ? '' : ' nohex')} style={c.hex ? { background: c.hex } : undefined}>{on && '✓'}</span>
                <span className="swatch-n">{c.count}</span>
              </button>
            );
          })}
        </div>
      </Group>
    ),
    drive: (
      <Group title="Ötürücü" active={!!f.drive} onClear={() => put({ drive: '' })}>
        <Pills value={f.drive} options={DRIVES} onChange={(v) => put({ drive: v })} />
      </Group>
    ),
    engine: (
      <Group title="Mühərrikin həcmi, sm³" active={!!(f.eng_min || f.eng_max)} onClear={() => put({ eng_min: '', eng_max: '' })}>
        <div className="range2">
          <select value={f.eng_min} onChange={set('eng_min')} aria-label="Minimum həcm">
            <option value="">min.</option>{ENGINE_STEPS.map((v) => <option key={v} value={v}>{cm3(v)}</option>)}
          </select>
          <span>–</span>
          <select value={f.eng_max} onChange={set('eng_max')} aria-label="Maksimum həcm">
            <option value="">maks.</option>{ENGINE_STEPS.filter((v) => !f.eng_min || +v >= +f.eng_min).map((v) => <option key={v} value={v}>{cm3(v)}</option>)}
          </select>
        </div>
      </Group>
    ),
    power: (
      <Group title="Güc, a.g." active={!!(f.hp_min || f.hp_max)} onClear={() => put({ hp_min: '', hp_max: '' })}>
        <div className="range2">
          <input type="number" inputMode="numeric" placeholder="min." value={f.hp_min} onChange={set('hp_min')} aria-label="Minimum güc" />
          <span>–</span>
          <input type="number" inputMode="numeric" placeholder="maks." value={f.hp_max} onChange={set('hp_max')} aria-label="Maksimum güc" />
        </div>
        <div className="pills">
          {HP_PRESETS.map(([a, b, label]) => {
            const on = f.hp_min === a && f.hp_max === b;
            return <button type="button" key={label} className={'pill' + (on ? ' on' : '')} aria-pressed={on}
              onClick={() => put(on ? { hp_min: '', hp_max: '' } : { hp_min: a, hp_max: b })}>{label}</button>;
          })}
        </div>
      </Group>
    ),
    seller: (
      <Group title="Satıcı" active={!!f.seller} onClear={() => put({ seller: '' })}>
        <div className="seg">
          {[['', 'Hamısı'], ['dealer', 'Dilerlər'], ['private', 'Şəxsi']].map(([k, t]) => (
            <button type="button" key={k} className={f.seller === k ? 'active' : ''} onClick={() => put({ seller: k })}>{t}</button>
          ))}
        </div>
      </Group>
    ),
    seats: (
      <Group title="Yerlərin sayı" active={!!f.seats} onClear={() => put({ seats: '' })}>
        <div className="pills">
          {SEATS.map(([k, t]) => {
            const sel = f.seats ? f.seats.split(',') : [];
            const on = sel.includes(k);
            return <button type="button" key={k} className={'pill pill-sq' + (on ? ' on' : '')} aria-pressed={on}
              onClick={() => put({ seats: (on ? sel.filter((x) => x !== k) : [...sel, k]).join(',') })}>{t}</button>;
          })}
        </div>
      </Group>
    ),
    condition: (
      <Group title="Vəziyyəti" active={f.no_damage || f.not_painted || f.for_parts} onClear={() => put({ no_damage: false, not_painted: false, for_parts: false })}>
        <div className="pills">
          <button type="button" className={'pill' + (f.no_damage ? ' on' : '')} aria-pressed={f.no_damage} onClick={() => put({ no_damage: !f.no_damage, for_parts: false })}>Vuruğu yoxdur</button>
          <button type="button" className={'pill' + (f.not_painted ? ' on' : '')} aria-pressed={f.not_painted} onClick={() => put({ not_painted: !f.not_painted })}>Rənglənməyib</button>
          <button type="button" className={'pill' + (f.for_parts ? ' on' : '')} aria-pressed={f.for_parts} onClick={() => put({ for_parts: !f.for_parts, no_damage: false })}>Yalnız qəzalı avtomobillər</button>
        </div>
      </Group>
    ),
    availability: (
      <Group title="Mövcudluq" active={!!f.availability} onClear={() => put({ availability: '' })}>
        <div className="seg">
          {[['', 'Hamısı'], ['available', 'Satışdadır'], ['order', 'Sifarişlə']].map(([k, t]) => (
            <button type="button" key={k} className={f.availability === k ? 'active' : ''} onClick={() => put({ availability: k })}>{t}</button>
          ))}
        </div>
      </Group>
    ),
    market: (
      <Group title="Hansı bazar üçün yığılıb" active={!!f.market} onClear={() => put({ market: '' })}>
        <Pills value={f.market} options={ORIGINS.map((o) => [o, o])} onChange={(v) => put({ market: v })} />
      </Group>
    ),
    vin: (
      <Group title="VIN-kod" active={!!f.vin} onClear={() => put({ vin: '' })}>
        <div className="pills" style={{ marginBottom: 8 }}>
          <button type="button" className={'pill' + (f.vin === '1' ? ' on' : '')} aria-pressed={f.vin === '1'}
            onClick={() => put({ vin: f.vin === '1' ? '' : '1' })}>✓ Yalnız VIN-i olanlar</button>
        </div>
        <input className="vin-input" placeholder="VIN və ya son 6 simvol" maxLength={17} autoCapitalize="characters" spellCheck={false}
          value={f.vin === '1' ? '' : f.vin}
          onChange={(e) => put({ vin: e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '') })} aria-label="VIN ilə axtar" />
        {f.vin && f.vin !== '1' && f.vin.length < 4 && <div className="muted small" style={{ marginTop: 6 }}>Ən azı 4 simvol yazın</div>}
      </Group>
    ),
    features: (
      (featuresQ.data || []).length > 0 && (() => {
        const sel = f.features ? f.features.split(',') : [];
        const all = featuresQ.data;
        const shown = allFeatures ? all : [...all.filter((x) => sel.includes(x.name)), ...all.filter((x) => !sel.includes(x.name))].slice(0, Math.max(FEATURES_SHOWN, sel.length));
        const toggle = (n) => put({ features: (sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n]).join(',') });
        return (
          <Group title={sel.length ? `Avtomobilin təchizatı (${sel.length})` : 'Avtomobilin təchizatı'} active={sel.length > 0} onClear={() => put({ features: '' })}>
            <div className="pills">
              {shown.map((x) => {
                const on = sel.includes(x.name);
                return <button type="button" key={x.id} className={'pill' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(x.name)}>{x.name}</button>;
              })}
            </div>
            {all.length > FEATURES_SHOWN && (
              <button type="button" className="more-link" onClick={() => setAllFeatures(!allFeatures)}>
                {allFeatures ? 'Daha az ↑' : `Hamısı (${all.length}) ↓`}
              </button>
            )}
          </Group>
        );
      })()
    ),
  };
  // top-bar quick filters: one popover at a time
  const [pop, setPop] = useState(null);
  const barRef = useRef(null);
  useEffect(() => {
    if (!pop) return undefined;
    const out = (e) => { if (barRef.current && !barRef.current.contains(e.target)) setPop(null); };
    const esc = (e) => e.key === 'Escape' && setPop(null);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [pop]);
  const rng = (a, b, unit = '') => (a && b ? `${fmtNum(a)}–${fmtNum(b)}${unit}` : a ? `${fmtNum(a)}${unit}-dən` : b ? `${fmtNum(b)}${unit}-dək` : '');
  const yr = (a, b) => (a && b ? (a === b ? a : `${a}–${b}`) : a ? `${a}+` : b ? `≤${b}` : '');
  const BAR = [
    ['price', 'Qiymət', rng(f.price_min, f.price_max) + (f.credit ? (f.price_min || f.price_max ? ', ' : '') + 'kredit' : '') + (f.barter ? (f.price_min || f.price_max || f.credit ? ', ' : '') + 'barter' : '')],
    ['year', 'İl', yr(f.year_min, f.year_max)],
    ['km', 'Yürüş', rng(f.km_min, f.km_max, ' km')],
    ['body', 'Ban növü', f.body && (bodies[f.body] || f.body)],
    ['fuel', 'Yanacaq', f.fuel && (fuels[f.fuel] || f.fuel)],
    ['gearbox', 'Qutu', f.gearbox && (gearboxes[f.gearbox] || f.gearbox)],
    ['city', 'Şəhər', f.city],
  ];
  const goResults = () => { setSheet(false); resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const resultsEl = (
    <>
    <div className="rhead">
      <div className="rhead-top">
        <div>
          <h2 className="rhead-title">{total.toLocaleString('az-AZ')} <span>elan</span></h2>
          <div className="rhead-sub">
            {deals.data?.total > 0 && <button type="button" className="insight" onClick={() => setSort('deal')}>🔥 {deals.data.total} sərfəli təklif</button>}
            {chips.length > 0 && <span className="muted">{chips.length} filtr aktivdir</span>}
          </div>
        </div>
      </div>
      <div className="sortbar" role="tablist" aria-label="Sıralama">
        {[['date', 'Ən yeni'], ['deal', '🔥 Ən sərfəli'], ['priceAsc', 'Ucuzdan'], ['priceDesc', 'Bahadan'], ['km', 'Az yürüş'], ['year', 'Yeni il']].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={sort === k} className={'sort-tab' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{t}</button>
        ))}
      </div>
    </div>
    {chips.length > 0 && (
      <div className="active-chips">
        {chips.map(([k, label, clear]) => (
          <button key={k} className="achip" onClick={() => put(clear)} aria-label={`${label} filtrini sil`}>{label} <span>×</span></button>
        ))}
        <button className="link small" onClick={() => setF(empty)}>Hamısını sıfırla</button>
      </div>
    )}
    {list.error ? (
      <div className="empty">Server ilə əlaqə alınmadı: {list.error.message}</div>
    ) : list.loading && !items.length ? (
      <div className="grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="card skeleton" />)}</div>
    ) : items.length ? (
      <div className={'grid' + (list.loading && page === 1 ? ' dim' : '')}>{items.map((l) => <CarCard key={l.id} l={l} fav={fav} />)}</div>
    ) : (
      <div className="empty">
        Bu filtrlərə uyğun elan tapılmadı 🚗💨
        {chips.length > 0 && <div><button className="btn btn-ghost" style={{ marginTop: 12 }} onClick={() => setF(empty)}>Filtrləri sıfırla</button></div>}
      </div>
    )}
    {items.length > 0 && (
      <div className="more">
        <div className="more-bar"><i style={{ width: `${Math.min(100, (items.length / Math.max(total, 1)) * 100)}%` }} /></div>
        <div className="more-text">{items.length.toLocaleString('az-AZ')} / {total.toLocaleString('az-AZ')} elan göstərilir</div>
        {page < pages && (
          <button className="btn btn-primary more-btn" disabled={list.loading} onClick={() => setPage(page + 1)}>
            {list.loading ? 'Yüklənir…' : `Daha ${Math.min(LIMIT, total - items.length)} elan göstər`}
          </button>
        )}
      </div>
    )}
    </>
  );

  return (
    <>
      <section className="hero hero-slim">
        <div className="hero-slim-head">
          <h1>Elanlar</h1>
          <span>{list.data ? <><b>{total.toLocaleString('az-AZ')}</b> uyğun elan</> : 'Yüklənir…'}</span>
        </div>
        <form className="hsearch" onSubmit={(e) => { e.preventDefault(); applySmart(); goResults(); }}>
          <label className="hsearch-q">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input placeholder="Məs.: Camry 2018 Bakı 30 minə qədər avtomat" value={f.q} onChange={set('q')} aria-label="Axtarış" />
            {f.q && <button type="button" className="x" onClick={() => put({ q: '' })} aria-label="Təmizlə">×</button>}
            {smartOn && (
              <button type="button" className="smart-preview" onMouseDown={(e) => { e.preventDefault(); applySmart(); goResults(); }}>
                <span className="smart-ic">✨</span>
                <span className="smart-chips">{smart.used.map((u) => <i key={u}>{u}</i>)}{smart.rest && <i className="rest">“{smart.rest}”</i>}</span>
                <kbd>Enter</kbd>
              </button>
            )}
          </label>
          <select value={f.brand} onChange={set('brand')} aria-label="Marka">
            <option value="">Bütün markalar</option>
            {/* ⭐ popular first, then the whole catalogue grouped by letter; counts = active listings */}
            {brandGroups.map((g) => (
              <optgroup key={g.key} label={g.key === POPULAR_KEY ? g.label : `— ${g.label} —`}>
                {g.items.map((b) => <option key={g.key + b.id} value={b.name}>{b.name}{b.count > 0 ? ` (${b.count})` : ''}</option>)}
              </optgroup>
            ))}
          </select>
          <select value={f.model} onChange={set('model')} disabled={!f.brand} aria-label="Model">
            <option value="">{f.brand ? 'Bütün modellər' : 'Əvvəl marka seçin'}</option>
            {models.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
          <button type="submit" className="btn btn-primary hsearch-go">
            {list.data ? `${total.toLocaleString('az-AZ')} elanı göstər` : 'Axtar'}
          </button>
          <button type="button" className="btn hsearch-filters" onClick={() => setSheet(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Filtrlər{panelCount > 0 && <span className="badge">{panelCount}</span>}
          </button>
        </form>
        <div className="fbar-wrap" ref={barRef}>
          <div className="fbar" role="toolbar" aria-label="Filtrlər">
            {FG.seg}
            {BAR.map(([k, label, val]) => (
              <button type="button" key={k} className={'fbar-btn' + (val ? ' on' : '') + (pop === k ? ' open' : '')} aria-expanded={pop === k} aria-haspopup="dialog"
                onClick={() => setPop(pop === k ? null : k)}>
                {label}{val && <b>{val}</b>}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            ))}
            <button type="button" className="fbar-btn fbar-all" onClick={() => { setPop(null); setSheet(true); }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
              Bütün filtrlər{panelCount > 0 && <span className="badge">{panelCount}</span>}
            </button>
            {chips.length > 0 && <button type="button" className="fbar-reset" onClick={() => { setPop(null); setF(empty); }}>Sıfırla</button>}
          </div>
          {pop && (
            <div className="fpop" role="dialog" aria-label={BAR.find(([k]) => k === pop)?.[1]}>
              {FG[pop]}
              <div className="fpop-foot">
                <button type="button" className="btn btn-primary" onClick={() => { setPop(null); goResults(); }}>
                  {list.loading ? 'Yüklənir…' : `${total.toLocaleString('az-AZ')} elanı göstər`}
                </button>
              </div>
            </div>
          )}
        </div>
        {topBrands.length > 0 && (
          <div className="brand-chips">
            {topBrands.map((b) => (
              <button key={b.id} className={'chip' + (f.brand === b.name ? ' active' : '')}
                onClick={() => put({ brand: f.brand === b.name ? '' : b.name, model: '' })}>
                <BrandLogo brand={b} size={16} className="chip-logo" />{b.name} <span className="chip-n">{b.count}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="layout layout-wide">
        {sheet && <div className="sheet-backdrop" onClick={() => setSheet(false)} />}
        <aside className={'filters' + (sheet ? ' sheet-open' : '')} aria-label="Filtrlər">
          <div className="filters-head">
            <b>Filtrlər {panelCount > 0 && <span className="badge">{panelCount}</span>}</b>
            <span>
              {chips.length > 0 && <button type="button" className="link" onClick={() => setF(empty)}>Hamısını sıfırla</button>}
              <button type="button" className="sheet-close" onClick={() => setSheet(false)} aria-label="Bağla">×</button>
            </span>
          </div>

          <div className="filters-body">
            {FG.seg}{FG.price}{FG.year}{FG.km}{FG.body}{FG.fuel}{FG.gearbox}{FG.city}
            <button type="button" className={'fmore' + (more ? ' open' : '')} aria-expanded={more} aria-controls="filters-adv" onClick={() => setMore(!more)}>
              <span>Ətraflı filtrlər {advActive > 0 && <span className="badge">{advActive}</span>}</span>
              <small>{more ? 'Gizlət' : 'rəng, güc, mühərrik, oturacaq, vəziyyət, təchizat…'}</small>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {more && (
              <div className="fadv" id="filters-adv">
                {FG.kind}{FG.posted}{FG.color}{FG.drive}{FG.engine}{FG.power}{FG.seller}{FG.seats}{FG.condition}{FG.availability}{FG.market}{FG.vin}{FG.features}

              </div>
            )}

            <TelegramButton label="🔔 Bu axtarışı Telegram-da izlə" body={{ kind: 'search', filters: params }} />
          </div>

          <div className="sheet-foot">
            <button type="button" className="btn btn-primary block" onClick={goResults}>
              {list.loading ? 'Yüklənir…' : `${total.toLocaleString('az-AZ')} elanı göstər`}
            </button>
          </div>
        </aside>

        <section className="results" ref={resultsRef}>
          {/* containers in the order set in 🎨 Dizayn → Bloklar (rails and ads only on the first page) */}
          {blocks.filter((b) => b.enabled).map((b, i) => {
            if (b.type === 'results') return <Fragment key={b.id}>{resultsEl}</Fragment>;
            if (page !== 1) return null;
            if (b.type === 'ad') return <AdBlock key={b.id} height={b.height} index={i} />;
            if (b.type === 'deals' && deals.data?.items.length > 0) {
              return (
                <div className="rails" key={b.id}>
                  <Rail icon="🔥" title={b.title} sub={b.subtitle || `${deals.data.total} elan bazar medianından ≥7% ucuzdur`}
                    action={sort !== 'deal' ? { label: 'Hamısı →', on: () => { setSort('deal'); resultsRef.current?.querySelector('.rhead')?.scrollIntoView({ behavior: 'smooth' }); } } : null}
                    items={deals.data.items.slice(0, b.limit || 12)} fav={fav} />
                </div>
              );
            }
            if (b.type === 'collection') return <CollectionRail key={b.id} b={b} fav={fav} />;
            if (b.type === 'vip' && vip.data?.items.length > 0) {
              return <div className="rails" key={b.id}><Rail icon="⭐" title={b.title} sub={b.subtitle} items={vip.data.items.slice(0, b.limit || 12)} fav={fav} compact /></div>;
            }
            return null;
          })}
        </section>
      </div>
    </>
  );
}
