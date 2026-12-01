import { useAuth } from '../auth.jsx';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import { ORIGINS } from '../data/ev.js';
import { api, useApi } from '../api.js';
import { groupBrands, POPULAR_KEY, searchBrands } from '../brandGroups.js';
import { fmtPrice, fmtKm } from '../format.js';
import './newlisting.css';

const STEPS = ['VIN', 'Avtomobil', 'Texniki', 'Vəziyyət və təchizat', 'Şəkillər', 'Qiymət və əlaqə', 'Yoxla'];
// step ids: 0 VIN → 1 car (pre-filled from VIN) → 2 tech → 3 condition → 4 photos → 5 price/contact → 6 review
const S_VIN = 0, S_PHOTOS = 4, S_PRICE = 5;
const REVIEW = STEPS.length - 1;
const drives = { front: 'Ön', rear: 'Arxa', awd: 'Tam (4x4)' };
const MIN_PHOTOS = 3, MAX_PHOTOS = 20, MAX_DESC = 3000;
const DRAFT_KEY = 'muherrik:new-listing-draft-v2'; // v2: VIN-first step order
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 1 - 1960 + 1 }, (_, i) => THIS_YEAR + 1 - i);
const EV_FUELS = ['electric', 'plugin_hybrid'];
const VIN_RE = /^[A-HJ-NPR-Z0-9]{11,17}$/;

const EMPTY = {
  vin: '', no_vin: false, brand: '', model: '', year: '', body: '', city: '', color: '', origin: '',
  fuel: '', gearbox: '', drive: '', engine_l: '', power_hp: '', battery_kwh: '',
  is_new: null, mileage_km: '', has_damage: false, is_painted: false, owners_count: '', features: [],
  price: '', currency: 'AZN', credit: false, barter: false, description: '', name: '', phone: '',
};

// Which step owns which field — used to route server-side 422 errors back to the right screen.
const FIELD_STEP = {
  image_urls: S_PHOTOS, vin: S_VIN, brand_id: 1, model_id: 1, year: 1, body: 1, city_id: 1, color_id: 1, market_origin: 1,
  fuel: 2, gearbox: 2, drive: 2, engine_l: 2, power_hp: 2, battery_kwh: 2,
  mileage_km: 3, owners_count: 3, price: S_PRICE, currency: S_PRICE, seller_name: S_PRICE, seller_phone: S_PRICE,
};
const SERVER_TO_LOCAL = { brand_id: 'brand', model_id: 'model', city_id: 'city', color_id: 'color', market_origin: 'origin', image_urls: 'photos', seller_name: 'name', seller_phone: 'phone' };

const digits = (s) => String(s).replace(/\D/g, '');
const group = (s) => (s ? Number(s).toLocaleString('az-AZ').replace(/[, .]/g, ' ') : '');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const fmtPhone = (n) => {
  const p = [n.slice(0, 2), n.slice(2, 5), n.slice(5, 7), n.slice(7, 9)].filter(Boolean);
  return '+994 ' + p.join(' ');
};
const fmtAZN = (n) => Math.round(n).toLocaleString('az-AZ').replace(/[, .]/g, ' ') + ' ₼';
const TO_AZN = { AZN: 1, USD: 1.7, EUR: 1.85 };

function loadDraft() {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; }
}
function saveDraft(v) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(v)); } catch { /* private mode / quota */ }
}
function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

// ---------- photos: resize + upload ----------
async function resizeToJpeg(file, max = 1920) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.86));
  } catch { return file; } finally { URL.revokeObjectURL(url); }
}

// Photos go straight to S3 via a presigned POST (backend only signs the policy).
// If S3 isn't configured on the server (404), fall back to the local-disk /api/uploads.
async function uploadFile(blob, onProgress) {
  const type = blob.type || 'image/jpeg';
  const res = await fetch('/api/uploads/presign', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content_type: type }),
  });
  // 404/405: presign route not mounted (S3 off) — GET /api/uploads/{name} answers 405 for this path
  if (res.status === 404 || res.status === 405) return uploadLocal(blob, onProgress);
  const p = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(p.fields?.file || p.error || 'Yükləmə alınmadı');
  if (blob.size > p.max_size) throw new Error('Şəkil 8 MB-dan böyük olmamalıdır');

  // Network error = bucket CORS not set up → upload through our API instead (server writes to S3)
  return directToS3(p, blob, onProgress).catch((e) => (e.cors ? uploadLocal(blob, onProgress) : Promise.reject(e)));
}

function directToS3(p, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const fd = new FormData();
    Object.entries(p.fields).forEach(([k, v]) => fd.append(k, v)); // policy fields must precede the file
    fd.append('file', blob, 'photo');
    x.open('POST', p.url);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve(p.public_url)
      : reject(new Error(/EntityTooLarge/.test(x.responseText) ? 'Şəkil 8 MB-dan böyük olmamalıdır' : `S3 yükləmə xətası (${x.status})`)));
    x.onerror = () => reject(Object.assign(new Error('Şəbəkə xətası'), { cors: true }));
    x.send(fd);
  });
}

function uploadLocal(blob, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const fd = new FormData();
    fd.append('file', blob, 'photo.jpg');
    x.open('POST', '/api/uploads');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let data = {};
      try { data = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300 && data.url) resolve(data.url);
      else reject(new Error(data.fields?.file || data.error || 'Yükləmə alınmadı'));
    };
    x.onerror = () => reject(new Error('Şəbəkə xətası'));
    x.send(fd);
  });
}

// ---------- VIN decode (NHTSA vPIC) ----------
const COLOR_EN = { white: 'Ağ', black: 'Qara', silver: 'Gümüşü', gray: 'Boz', grey: 'Boz', red: 'Qırmızı', blue: 'Göy', green: 'Yaşıl', brown: 'Qəhvəyi', beige: 'Bej', yellow: 'Sarı', orange: 'Narıncı', gold: 'Qızılı', purple: 'Bənövşəyi' };
const VIN_BODY = [[/crossover/i, 'crossover'], [/sport utility|suv|multi-purpose/i, 'suv'], [/minivan/i, 'minivan'], [/pickup/i, 'pickup'],
  [/hatchback/i, 'hatchback'], [/wagon/i, 'universal'], [/coupe/i, 'coupe'], [/sedan|saloon/i, 'sedan']];

// ---------- small UI pieces ----------
function Pills({ label, options, value, onChange, error, id, optional }) {
  return (
    <fieldset className="nl-field" aria-invalid={!!error} aria-describedby={error ? id + '-err' : undefined}>
      <legend>{label}{!optional && <span className="nl-req"> *</span>}</legend>
      <div className="nl-pills" role="radiogroup" aria-label={label}>
        {options.map(([k, v]) => (
          <button type="button" key={k} role="radio" aria-checked={value === k} className={'nl-pill' + (value === k ? ' on' : '')}
            onClick={() => onChange(value === k && optional ? '' : k)}>{v}</button>
        ))}
      </div>
      {error && <div className="nl-err" id={id + '-err'}>{error}</div>}
    </fieldset>
  );
}

function Toggle({ label, checked, onChange, hint }) {
  return (
    <label className="nl-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="nl-switch" aria-hidden="true" />
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    </label>
  );
}

function BrandCombo({ brands, value, onChange, error }) {
  const current = brands.find((b) => String(b.id) === value);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listRef = useRef(null);
  // no query → ⭐ Populyar + A–Z groups; with a query → one ranked result list
  const groups = useMemo(() => groupBrands(brands), [brands]);
  const found = useMemo(() => (q.trim() ? searchBrands(brands, q) : null), [brands, q]);
  const sections = found ? [{ key: 'res', label: '', items: found }] : groups;
  // flat option order (what the arrow keys walk through) + each option's index
  const flat = sections.flatMap((g) => g.items.map((b) => ({ b, gk: g.key })));
  const pick = (b) => { onChange(String(b.id)); setQ(''); setOpen(false); };
  useEffect(() => { if (open) document.getElementById('nl-brand-opt-' + hi)?.scrollIntoView({ block: 'nearest' }); }, [hi, open]);
  const jump = (key) => {
    const el = document.getElementById('nl-brand-grp-' + key); const box = listRef.current;
    if (el && box) box.scrollTop = el.offsetTop - box.querySelector('.nl-combo-az').offsetHeight - 4;
  };
  let idx = -1;
  return (
    <div className="nl-field nl-combo">
      <label htmlFor="nl-brand">Marka<span className="nl-req"> *</span></label>
      <input id="nl-brand" role="combobox" aria-expanded={open} aria-controls="nl-brand-list" aria-autocomplete="list" autoComplete="off"
        aria-activedescendant={open && flat[hi] ? 'nl-brand-opt-' + hi : undefined}
        aria-invalid={!!error} placeholder={current ? current.name : 'Axtar: Toyota, BMW…'} value={open ? q : current?.name || ''}
        onFocus={() => { setOpen(true); setHi(0); }} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, flat.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter' && open && flat[hi]) { e.preventDefault(); pick(flat[hi].b); }
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && (
        <ul className="nl-combo-list" id="nl-brand-list" role="listbox" ref={listRef}>
          {!found && (
            <li className="nl-combo-az" role="presentation" aria-hidden="true">
              {groups.map((g) => (
                <button type="button" key={g.key} tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); jump(g.key); }}>{g.key}</button>
              ))}
            </li>
          )}
          {flat.length === 0 && <li className="nl-combo-empty">Tapılmadı</li>}
          {sections.map((g) => (
            <Fragment key={g.key}>
              {g.label && <li className="nl-combo-group" role="presentation" id={'nl-brand-grp-' + g.key}>{g.label}<small>{g.items.length}</small></li>}
              {g.items.map((b) => {
                idx += 1;
                const i = idx;
                return (
                  <li key={g.key + b.id} id={'nl-brand-opt-' + i} role="option" aria-selected={i === hi} className={i === hi ? 'hi' : ''}
                    onMouseDown={(e) => { e.preventDefault(); pick(b); }} onMouseEnter={() => setHi(i)}>
                    <span>{b.is_popular && g.key !== POPULAR_KEY && <i className="nl-star" title="Populyar">★</i>}{b.name}</span>
                    {b.count > 0 && <small>{b.count}</small>}
                  </li>
                );
              })}
            </Fragment>
          ))}
        </ul>
      )}
      {error && <div className="nl-err">{error}</div>}
    </div>
  );
}

function Photos({ photos, setPhotos, error }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const dragFrom = useRef(null);

  function addFiles(fileList) {
    const files = [...fileList].filter((f) => /^image\//.test(f.type)).slice(0, MAX_PHOTOS - photos.length);
    files.forEach((file) => {
      const id = Math.random().toString(36).slice(2);
      const preview = URL.createObjectURL(file);
      const patch = (p) => setPhotos((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));
      setPhotos((all) => [...all, { id, preview, blob: null, progress: 0, url: null, error: null }]);
      // Only resized in the browser here. Upload to storage happens on "Elanı yerləşdir" (see submit),
      // so photos of a listing the user never submits are never stored.
      resizeToJpeg(file)
        .then((blob) => (blob.size > 8 * 1024 * 1024 ? patch({ error: 'Şəkil 8 MB-dan böyükdür' }) : patch({ blob })))
        .catch(() => patch({ error: 'Şəkil oxunmadı' }));
    });
  }
  const move = (i, j) => setPhotos((all) => {
    if (j < 0 || j >= all.length) return all;
    const a = [...all]; const [x] = a.splice(i, 1); a.splice(j, 0, x); return a;
  });
  const remove = (id) => setPhotos((all) => all.filter((x) => x.id !== id));
  const ready = photos.filter((p) => p.url || p.blob).length;

  return (
    <div>
      <div className={'nl-drop' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!dragFrom.current) addFiles(e.dataTransfer.files); }}>
        <div className="nl-drop-icon" aria-hidden="true">📷</div>
        <b>Şəkilləri bura sürükləyin</b>
        <span>və ya</span>
        <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={photos.length >= MAX_PHOTOS}>Şəkil seç</button>
        <small>Ən az {MIN_PHOTOS}, ən çox {MAX_PHOTOS} şəkil · JPEG, PNG, WebP · şəkillər avtomatik kiçildilir</small>
        <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="nl-photo-count" aria-live="polite">{ready} / {MAX_PHOTOS} şəkil seçildi{photos.length > ready && ` · ${photos.length - ready} hazırlanır`} · elanı göndərəndə yüklənəcək</div>
      {error && <div className="nl-err">{error}</div>}
      {photos.length > 0 && (
        <ol className="nl-photos">
          {photos.map((p, i) => (
            <li key={p.id} draggable className={p.error ? 'failed' : ''}
              onDragStart={() => { dragFrom.current = i; }} onDragEnd={() => { dragFrom.current = null; }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragFrom.current != null) move(dragFrom.current, i); dragFrom.current = null; }}>
              <img src={p.preview || p.url} alt={`Şəkil ${i + 1}`} />
              {i === 0 && <span className="nl-main-badge">Əsas şəkil</span>}
              {!p.url && !p.error && p.progress > 0 && <div className="nl-progress" role="progressbar" aria-valuenow={p.progress} aria-valuemin="0" aria-valuemax="100"><i style={{ width: p.progress + '%' }} /></div>}
              {p.error && <div className="nl-photo-err">{p.error}</div>}
              <button type="button" className="nl-x" aria-label={`Şəkil ${i + 1}-i sil`} onClick={() => remove(p.id)}>×</button>
              <div className="nl-move">
                <button type="button" aria-label="Sola köçür" disabled={i === 0} onClick={() => move(i, i - 1)}>←</button>
                <button type="button" aria-label="Sağa köçür" disabled={i === photos.length - 1} onClick={() => move(i, i + 1)}>→</button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function MarketHint({ d, brandName, modelName }) {
  const [m, setM] = useState(null);
  useEffect(() => {
    setM(null);
    if (!brandName || !modelName || !d.year) return;
    let alive = true;
    const t = setTimeout(() => {
      api.listings({ brand: brandName, model: modelName, year_min: +d.year - 1, year_max: +d.year + 1, limit: 100 })
        .then((r) => {
          if (!alive) return;
          const prices = (r.items || []).map((x) => x.price_azn).filter(Boolean).sort((a, b) => a - b);
          if (prices.length >= 3) {
            const mid = prices.length >> 1;
            const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
            setM({ median, n: r.total || prices.length });
          } else if (r.items?.[0]?.market) setM({ median: r.items[0].market.median_azn, n: r.items[0].market.n });
          else setM({ median: null, n: r.total || 0 });
        })
        .catch(() => alive && setM(null));
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [brandName, modelName, d.year]);

  if (!m) return null;
  if (!m.median) return <div className="nl-hint">Bu model üçün hələ kifayət qədər oxşar elan yoxdur — qiyməti özünüz müəyyən edin.</div>;
  const azn = d.price ? +d.price * TO_AZN[d.currency] : null;
  const diff = azn ? (azn / m.median - 1) * 100 : null;
  const verdict = diff == null ? null : diff <= -7 ? ['good', 'Ucuz — alıcılar tez yazacaq'] : diff >= 10 ? ['high', 'Baha — bazardan yuxarıdır'] : ['ok', 'Bazar qiymətində'];
  return (
    <div className="nl-hint nl-market">
      <div>Oxşar elanların median qiyməti ≈ <b>{fmtAZN(m.median)}</b> ({m.n} elan, {+d.year - 1}–{+d.year + 1})</div>
      {verdict && <div className={'nl-verdict ' + verdict[0]}>{verdict[1]} · {diff > 0 ? '+' : ''}{diff.toFixed(1)}%</div>}
    </div>
  );
}

// ---------- main ----------
// server form-input (ids) → local form state
function fromServer(x) {
  const str = (v) => (v == null ? '' : String(v));
  return {
    ...EMPTY,
    vin: x.vin || '', brand: str(x.brand_id), model: str(x.model_id), year: str(x.year), body: x.body || '', city: str(x.city_id),
    color: str(x.color_id), origin: x.market_origin || '', fuel: x.fuel || '', gearbox: x.gearbox || '', drive: x.drive || '',
    engine_l: str(x.engine_l), power_hp: str(x.power_hp), battery_kwh: str(x.battery_kwh), is_new: !!x.is_new,
    mileage_km: str(x.mileage_km), has_damage: !!x.has_damage, is_painted: !!x.is_painted, owners_count: str(x.owners_count),
    features: (x.feature_ids || []).map(Number), price: str(x.price), currency: x.currency || 'AZN', credit: !!x.credit, barter: !!x.barter,
    description: x.description || '', name: x.seller_name || '', phone: digits(x.seller_phone || '').replace(/^994/, ''),
  };
}

// Same rules as the backend (limits.CheckCreate); the server still enforces them.
async function limitBlock() {
  try {
    const r = await fetch('/api/me/limits', { credentials: 'include' });
    if (!r.ok) return '';
    const { limits: l, usage: u } = await r.json();
    const perDay = u.fresh ? l['listing.per_day_new'] : l['listing.per_day'];
    if (u.created_24h >= perDay) return `24 saatda ən çox ${perDay} elan yerləşdirmək olar. Sabah yenidən cəhd edin.`;
    if (u.pending >= l['listing.max_pending']) return `Yoxlamada ${u.pending} elanınız var. Onlar təsdiqlənəndən sonra yenisini əlavə edin.`;
    if (u.open >= l['listing.max_open']) return `Eyni anda ən çox ${l['listing.max_open']} aktiv elanınız ola bilər. Satılanları “Ləğv et” edin.`;
  } catch { /* the server check still applies */ }
  return '';
}

function NewListingForm({ editId, initial }) {
  const editing = !!editId;
  const draft = useMemo(() => (editing ? null : loadDraft()), [editing]);
  const [d, setD] = useState(() => (editing ? fromServer(initial.listing) : { ...EMPTY, ...(draft?.d || {}) }));
  const [photos, setPhotos] = useState(() => ((editing ? initial.listing.image_urls : draft?.photos) || []).map((url) => ({ id: url, url, preview: null, progress: 100, error: null })));
  const [step, setStep] = useState(() => draft?.step || 0);
  const [reached, setReached] = useState(() => (editing ? REVIEW : draft?.reached || 0));
  const [restored, setRestored] = useState(() => !editing && !!draft && (draft.photos?.length > 0 || JSON.stringify({ ...EMPTY, ...draft.d }) !== JSON.stringify(EMPTY)));
  const [showErr, setShowErr] = useState(false);
  const [serverErr, setServerErr] = useState({});
  const [sending, setSending] = useState(false);
  const [uploadMsg, setUploadMsg] = useState('');
  const [done, setDone] = useState(null);
  const [vinMsg, setVinMsg] = useState(null);
  const [vinBusy, setVinBusy] = useState(false);
  const [decodedVin, setDecodedVin] = useState(null);
  const [featQ, setFeatQ] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const topRef = useRef(null);

  const brands = useApi(api.brands, []).data || [];
  const cities = useApi(api.cities, []).data || [];
  const colors = useApi(api.colors, []).data || [];
  const featureList = useApi(api.features, []).data || [];

  const set = (k, v) => { setD((p) => ({ ...p, [k]: v })); setServerErr((e) => ({ ...e, [k]: undefined })); };
  const brand = brands.find((b) => String(b.id) === d.brand);
  const models = brand?.models || [];
  const model = models.find((m) => String(m.id) === d.model);
  const city = cities.find((c) => String(c.id) === d.city);
  const color = colors.find((c) => String(c.id) === d.color);
  const isEV = EV_FUELS.includes(d.fuel);

  // autosave (photos only once uploaded — local, not-yet-uploaded photos don't survive a reload)
  useEffect(() => {
    if (done || editing) return;
    const t = setTimeout(() => saveDraft({ d, photos: photos.filter((p) => p.url).map((p) => p.url), step, reached }), 400);
    return () => clearTimeout(t);
  }, [d, photos, step, reached, done, editing]);

  // ---- validation ----
  const errorsFor = (s) => {
    const e = {};
    if (s === S_VIN) {
      if (d.vin && !VIN_RE.test(d.vin)) e.vin = 'VIN 11–17 simvol olmalıdır (I, O, Q hərfləri olmur)';
      else if (!d.vin && !d.no_vin) e.vin = 'VIN-kodu daxil edin və ya “VIN-im yoxdur” seçin';
    }
    if (s === S_PHOTOS) {
      const ready = photos.filter((p) => p.url || p.blob).length;
      if (photos.some((p) => !p.url && !p.blob && !p.error)) e.photos = 'Şəkillər hazırlanır…';
      else if (ready < MIN_PHOTOS) e.photos = `Ən az ${MIN_PHOTOS} şəkil əlavə edin (indi ${ready})`;
    }
    if (s === 1) {
      if (!d.brand) e.brand = 'Marka seçin';
      if (!d.model) e.model = 'Model seçin';
      if (!d.year) e.year = 'Buraxılış ilini seçin';
      if (!d.body) e.body = 'Ban növünü seçin';
      if (!d.city) e.city = 'Şəhəri seçin';
    }
    if (s === 2) {
      if (!d.fuel) e.fuel = 'Yanacaq növünü seçin';
      if (!d.gearbox) e.gearbox = 'Sürətlər qutusunu seçin';
      if (d.engine_l && (+d.engine_l < 0.6 || +d.engine_l > 9.9)) e.engine_l = '0.6–9.9 L arası';
      if (isEV && d.battery_kwh && (+d.battery_kwh <= 0 || +d.battery_kwh > 300)) e.battery_kwh = '1–300 kVt·s arası';
    }
    if (s === 3) {
      if (d.is_new == null) e.is_new = 'Yeni və ya sürülmüş olduğunu seçin';
      if (d.is_new === false && !d.mileage_km) e.mileage_km = 'Yürüşü daxil edin';
    }
    if (s === S_PRICE) {
      if (!+d.price) e.price = 'Qiyməti daxil edin';
      if (!d.name.trim()) e.name = 'Adınızı yazın';
      if (digits(d.phone).length !== 9) e.phone = 'Telefon: +994 XX XXX XX XX';
    }
    return e;
  };
  const stepErr = { ...errorsFor(step), ...Object.fromEntries(Object.entries(serverErr).filter(([, v]) => v)) };
  const err = (k) => (showErr || serverErr[k] ? stepErr[k] : undefined);
  const stepValid = (s) => Object.keys(errorsFor(s)).length === 0;

  const go = (s) => { setStep(s); setShowErr(false); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const next = async () => {
    if (Object.keys(errorsFor(step)).length) { setShowErr(true); return; }
    if (step === S_VIN && d.vin && decodedVin !== d.vin) await decodeVin();
    const n = step + 1; setReached((r) => Math.max(r, n)); go(n);
  };

  // ---- VIN ----
  async function decodeVin() {
    if (!VIN_RE.test(d.vin)) { setShowErr(true); return; }
    setVinBusy(true); setVinMsg(null); setDecodedVin(d.vin);
    try {
      const res = await fetch(`/api/vin/${d.vin}`);
      if (!res.ok) throw new Error('vin');
      const r = await res.json();
      const found = {};
      // make may be "Haval / Great Wall" or "Volkswagen (FAW-VW)" — try each candidate name
      const makes = String(r.make || '').split(/\s*\/\s*|\s*\(\s*|\)/).map((x) => x.trim()).filter(Boolean);
      let b = null;
      for (const mk of makes) { b = brands.find((x) => norm(x.name) === norm(mk)) || brands.find((x) => norm(x.name).startsWith(norm(mk)) || norm(mk).startsWith(norm(x.name))); if (b) break; }
      if (b) {
        found.brand = [String(b.id), b.name];
        const mm = r.model && (b.models.find((x) => norm(x.name) === norm(r.model)) || b.models.find((x) => norm(x.name).startsWith(norm(r.model)) || norm(r.model).startsWith(norm(x.name))));
        if (mm) found.model = [String(mm.id), mm.name];
      }
      if (YEARS.includes(+r.year)) found.year = [String(r.year), r.year];
      const f = r.fuel; if (f && fuels[f]) found.fuel = [f, fuels[f]];
      const bt = VIN_BODY.find(([re]) => re.test(r.body || ''))?.[1]; if (bt) found.body = [bt, bodies[bt]];
      const t = r.gearbox || '';
      const gb = /cvt|continuously/i.test(t) ? 'variator' : /dual|dct|automated manual|robot/i.test(t) ? 'robot' : /auto/i.test(t) ? 'automatic' : /manual/i.test(t) ? 'manual' : f === 'electric' ? 'automatic' : '';
      if (gb) found.gearbox = [gb, gearboxes[gb]];
      const dv = r.drive || '';
      const dt = /awd|4wd|4x4|all/i.test(dv) ? 'awd' : /fwd|front/i.test(dv) ? 'front' : /rwd|rear/i.test(dv) ? 'rear' : '';
      if (dt) found.drive = [dt, drives[dt]];
      if (r.power_hp > 0) found.power_hp = [String(r.power_hp), r.power_hp + ' a.g.'];
      if (r.engine_l > 0 && f !== 'electric') found.engine_l = [String(r.engine_l), r.engine_l + ' L'];
      if (r.color) {
        const az = COLOR_EN[norm(r.color)] || r.color;
        const c = colors.find((x) => norm(x.name) === norm(az) || norm(x.name).startsWith(norm(az)));
        if (c) found.color = [String(c.id), c.name];
      }
      if (r.market && ORIGINS.includes(r.market)) found.origin = [r.market, r.market];

      const filled = [], kept = [];
      const labels = { brand: 'Marka', model: 'Model', year: 'İl', fuel: 'Yanacaq', body: 'Ban', engine_l: 'Mühərrik', gearbox: 'Qutu', drive: 'Ötürücü', power_hp: 'Güc', color: 'Rəng', origin: 'Bazar' };
      // VIN is authoritative: a recognised VIN describes a (possibly different) car, so its data replaces earlier
      // choices, and spec fields it doesn't know are cleared instead of being left over from the previous car.
      const patch = {};
      if (found.brand) for (const k of ['model', 'year', 'body', 'fuel', 'gearbox', 'drive', 'engine_l', 'power_hp', 'battery_kwh', 'origin']) patch[k] = '';
      for (const [k, [v, label]] of Object.entries(found)) {
        patch[k] = v;
        filled.push(d[k] && d[k] !== v ? `${labels[k]}: ${label} (əvvəl başqa idi)` : `${labels[k]}: ${label}`);
      }
      setD((p) => ({ ...p, ...patch }));
      const info = { sources: r.sources || [], country: r.country, plant: r.plant, market: r.market, marketWhy: r.market_why, checkOk: r.check_digit_ok, noColor: !r.color };
      if (!r.make && !filled.length) setVinMsg({ type: 'warn', ...info, text: 'VIN deşifrə olunmadı — heç bir mənbədə məlumat tapılmadı. Zəhmət olmasa sahələri özünüz doldurun.' });
      else setVinMsg({ type: 'ok', filled, kept, ...info, raw: [r.make, r.model, r.year].filter(Boolean).join(' ') });
    } catch {
      setVinMsg({ type: 'warn', text: 'VIN xidmətinə qoşulmaq olmadı. Zəhmət olmasa sahələri özünüz doldurun.' });
    } finally { setVinBusy(false); }
  }

  // ---- submit ----
  async function submit() {
    for (let s = 0; s < REVIEW; s++) if (!stepValid(s)) { go(s); setShowErr(true); return; }
    setSending(true); setServerErr({});
    const num = (v) => (v === '' || v == null ? null : Number(v));
    // check the anti-fraud quotas BEFORE uploading photos — otherwise a refused listing leaves files in S3
    if (!editing) {
      const why = await limitBlock();
      if (why) { setServerErr({ _: why }); setSending(false); return; }
    }
    // upload the photos now (already-uploaded ones are reused on a retry)
    const urls = [];
    try {
      const todo = photos.filter((p) => !p.error);
      for (let i = 0; i < todo.length; i++) {
        const ph = todo[i];
        setUploadMsg(`Şəkillər yüklənir… ${i + 1}/${todo.length}`);
        if (ph.url) { urls.push(ph.url); continue; }
        const patch = (x) => setPhotos((all) => all.map((y) => (y.id === ph.id ? { ...y, ...x } : y)));
        const url = await uploadFile(ph.blob, (progress) => patch({ progress }));
        patch({ url, progress: 100 });
        urls.push(url);
      }
    } catch (e) {
      setUploadMsg('');
      setServerErr({ _: `Şəkil yüklənmədi: ${e.message}. Elan göndərilmədi — yenidən cəhd edin.` });
      setSending(false);
      return;
    }
    setUploadMsg('Elan göndərilir…');
    try {
      const body = {
        brand_id: +d.brand, model_id: +d.model, city_id: +d.city, color_id: d.color && d.color !== 'other' ? +d.color : null, year: +d.year,
        mileage_km: d.is_new ? 0 : +d.mileage_km, engine_l: d.fuel === 'electric' ? null : num(d.engine_l), power_hp: num(d.power_hp),
        body: d.body, fuel: d.fuel, gearbox: d.gearbox, drive: d.drive || null, is_new: !!d.is_new,
        credit: d.credit, barter: d.barter, price: +d.price, currency: d.currency, description: d.description.trim(),
        feature_ids: d.features, seller_name: d.name.trim(), seller_phone: '+994' + digits(d.phone),
        vin: d.vin || null, battery_kwh: isEV ? num(d.battery_kwh) : null, market_origin: d.origin || null,
        has_damage: d.has_damage, is_painted: d.is_painted, owners_count: num(d.owners_count),
        image_urls: urls,
      };
      if (editing) {
        const r = await fetch(`/api/me/listings/${editId}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(data.error || `Xəta (HTTP ${r.status})`), { data });
        setDone({ id: editId, status: data.status });
        return;
      }
      const res = await api.create(body);
      clearDraft();
      setDone(res.id);
    } catch (e) {
      const f = e.data?.fields;
      if (f) {
        const local = Object.fromEntries(Object.entries(f).map(([k, v]) => [SERVER_TO_LOCAL[k] || k, v]));
        setServerErr(local);
        go(Math.min(...Object.keys(f).map((k) => FIELD_STEP[k] ?? S_PRICE)));
      } else setServerErr({ _: e.message || 'Xəta baş verdi, yenidən cəhd edin' });
    } finally { setSending(false); setUploadMsg(''); }
  }

  function resetAll() {
    clearDraft(); setD(EMPTY); setPhotos([]); setStep(0); setReached(0); setRestored(false); setVinMsg(null); setServerErr({}); setShowErr(false);
  }

  // ---- derived for preview / checklist ----
  const mainPhoto = photos[0]?.preview || photos[0]?.url;
  const checklist = [
    [`Ən az ${MIN_PHOTOS} şəkil`, photos.filter((p) => p.url || p.blob).length >= MIN_PHOTOS, S_PHOTOS],
    ['Marka və model', !!(d.brand && d.model), 1], ['Buraxılış ili', !!d.year, 1], ['Ban növü', !!d.body, 1], ['Şəhər', !!d.city, 1],
    ['Yanacaq və qutu', !!(d.fuel && d.gearbox), 2],
    ['Vəziyyət / yürüş', d.is_new === true || (d.is_new === false && !!d.mileage_km), 3],
    ['Qiymət', !!+d.price, S_PRICE], ['Ad və telefon', !!d.name.trim() && digits(d.phone).length === 9, S_PRICE],
  ];
  const optionalTips = [
    !d.vin && 'VIN əlavə edin — “VIN var” nişanı etibar yaradır',
    !d.color && 'Rəngi seçin',
    d.features.length === 0 && 'Təchizatı qeyd edin',
    d.description.length < 80 && 'Ətraflı təsvir yazın',
  ].filter(Boolean);
  const doneCount = checklist.filter((c) => c[1]).length;

  if (done && editing) {
    const live = done.status === 'active';
    return (
      <div className="nl-success">
        <div className="nl-success-icon" aria-hidden="true">✓</div>
        <h1>{live ? 'Dəyişikliklər saxlanıldı' : 'Elan yenidən yoxlamaya göndərildi'}</h1>
        <p>{live
          ? `Elan №${done.id} saytda yenilənmiş qiymətlə görünür.`
          : `Elan №${done.id} dəyişdirildi və moderasiyadan sonra (adətən 15 dəqiqə ərzində) yenidən dərc ediləcək. Status: gözləmədə.`}</p>
        <div className="nl-success-actions">
          <Link to="/elanlarim" className="btn btn-primary">Mənim elanlarım</Link>
          {live && <Link to={`/elan/${done.id}`} className="btn btn-ghost">Elana bax</Link>}
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="nl-success">
        <div className="nl-success-icon" aria-hidden="true">✓</div>
        <h1>Elanınız moderasiyaya göndərildi</h1>
        <p>Elan №{done} yoxlamadan sonra (adətən 15 dəqiqə ərzində) saytda dərc ediləcək. Status: <b>gözləmədə</b>.</p>
        <div className="nl-success-actions">
          <Link to="/" className="btn btn-primary">Ana səhifəyə qayıt</Link>
          <button className="btn btn-ghost" onClick={() => { resetAll(); setDone(null); }}>Yeni elan yerləşdir</button>
        </div>
      </div>
    );
  }

  const featFiltered = featureList.filter((f) => f.name.toLowerCase().includes(featQ.toLowerCase()));
  const Section = ({ title, s, rows }) => (
    <section className="nl-review-sec">
      <header><h3>{title}</h3><button type="button" className="link" onClick={() => go(s)}>Düzəliş et</button></header>
      <dl>{rows.filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );

  return (
    <div className="nl" ref={topRef}>
      <div className="nl-head">
        <h1 className="page-title">Yeni elan</h1>
        <p className="nl-sub">Bir neçə dəqiqəyə hazır olacaq. Qaralama avtomatik yadda saxlanılır.</p>
      </div>

      {restored && (
        <div className="nl-banner" role="status">
          <span>Qaralama bərpa edildi</span>
          <button type="button" className="link" onClick={() => setRestored(false)}>Davam et</button>
          <span aria-hidden="true">·</span>
          <button type="button" className="link" onClick={resetAll}>Sil</button>
        </div>
      )}

      <nav className="nl-steps" aria-label="Addımlar">
        <ol>
          {STEPS.map((s, i) => {
            const can = i <= reached && i !== step;
            const state = i === step ? 'current' : i < reached || (i <= reached && stepValid(i)) ? 'done' : 'todo';
            return (
              <li key={s} className={state}>
                <button type="button" disabled={!can} aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>
                  <span className="nl-dot">{state === 'done' && i !== step ? '✓' : i + 1}</span><span className="nl-step-label">{s}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="nl-bar"><i style={{ width: (step / REVIEW) * 100 + '%' }} /></div>
      </nav>

      <div className="nl-layout">
        <div className="nl-main">
          <div className="nl-card">
            {step === S_PHOTOS && (
              <>
                <h2>Şəkillər</h2>
                <p className="nl-lead">Keyfiyyətli şəkillər elanı 3 dəfə çox baxılan edir. Önü, arxanı, yanları, salonu və panel göstəricilərini çəkin. Birinci şəkil əsas şəkil olur — sıranı sürükləyərək və ya ← → ilə dəyişin.</p>
                <Photos photos={photos} setPhotos={(f) => { setPhotos(f); setServerErr((e) => ({ ...e, photos: undefined })); }} error={err('photos')} />
              </>
            )}

            {step === S_VIN && (
              <>
                <h2>VIN-kod</h2>
                <p className="nl-lead">Avtomobilin VIN-kodunu daxil edin — marka, model, il, yanacaq, ban, qutu və mühərrik məlumatlarını avtomatik dolduraq. VIN adətən texpasportda, ön şüşənin aşağı küncündə və ya sürücü qapısının dirəyində yazılır.</p>
                <div className="nl-field nl-vin">
                  <label htmlFor="nl-vin">VIN-kod (17 simvol)</label>
                  <input id="nl-vin" className="nl-vin-big" value={d.vin} maxLength={17} placeholder="məs. 5YJ3E1EA7KF317000" spellCheck="false" autoCapitalize="characters" autoFocus
                    aria-invalid={!!err('vin')} disabled={d.no_vin}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }}
                    onChange={(e) => { set('vin', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setVinMsg(null); setDecodedVin(null); }} />
                  <small className="nl-help">{d.vin.length}/17 · VIN göstərilən elanlar “VIN var” nişanı alır və daha çox etibar qazanır.</small>
                  {err('vin') && <div className="nl-err">{err('vin')}</div>}
                  {vinBusy && <div className="nl-vin-msg ok" role="status">VIN deşifrə olunur…</div>}
                </div>
                <div className="nl-or" aria-hidden="true"><span>və ya</span></div>
                <button type="button" role="switch" aria-checked={d.no_vin} className={'nl-novin' + (d.no_vin ? ' on' : '')}
                  onClick={() => { setD((p) => ({ ...p, no_vin: !p.no_vin, vin: !p.no_vin ? '' : p.vin })); setVinMsg(null); setDecodedVin(null); }}>
                  <span className="nl-novin-box" aria-hidden="true">{d.no_vin ? '✓' : ''}</span>
                  <span className="nl-novin-text">
                    <b>VIN-im yoxdur və ya sonra əlavə edəcəm</b>
                    <small>Məlumatları növbəti addımda özünüz dolduracaqsınız. VIN-i elanı redaktə edərkən də əlavə edə bilərsiniz.</small>
                  </span>
                </button>
              </>
            )}

            {step === 1 && (
              <>
                <h2>Avtomobil</h2>
                {d.vin && (
                  <div className={'nl-vin-msg ' + (vinMsg?.type || 'ok')} role="status">
                    <b>VIN: {d.vin}</b>{vinMsg?.raw ? ` — ${vinMsg.raw}` : ''}
                    {vinMsg?.text && <div>{vinMsg.text}</div>}
                    {vinMsg?.filled?.length > 0 && <div>✓ Avtomatik dolduruldu: {vinMsg.filled.join(', ')}. Yoxlayın, səhv varsa dəyişin.</div>}
                    {vinMsg?.filled && !vinMsg.filled.length && <div>Yeni doldurulası sahə tapılmadı — qalan sahələri özünüz seçin.</div>}
                    {vinMsg?.kept?.length > 0 && <div className="nl-muted">Yenilənmədi — {vinMsg.kept.join(', ')})</div>}
                    {(vinMsg?.country || vinMsg?.plant) && <div>🏭 İstehsal: {vinMsg.plant || vinMsg.country}</div>}
                    {vinMsg?.market && <div>🌍 Bazar (təxmini): <b>{vinMsg.market}</b> — {vinMsg.marketWhy}. Dubay və ya rəsmi diler üçündürsə, aşağıda dəyişin.</div>}
                    {vinMsg?.noColor && <div className="nl-muted">🎨 Rəng VIN-də kodlanmır — aşağıdan özünüz seçin.</div>}
                    {vinMsg?.checkOk === false && <div className="nl-muted">⚠️ VIN-in yoxlama rəqəmi uyğun gəlmir — VIN-i bir də yoxlayın (Avropa/Asiya maşınlarında bu normal ola bilər).</div>}
                    {vinMsg?.sources?.length > 0 && <div className="nl-vin-src">Yoxlanılan mənbələr: {vinMsg.sources.map((x) => <span key={x.name} className={x.ok ? 'ok' : 'no'}>{x.ok ? '✓' : '✕'} {x.name}{x.note ? ` (${x.note})` : ''}</span>)}</div>}
                    <button type="button" className="link" onClick={() => go(S_VIN)}>VIN-i dəyiş</button>
                  </div>
                )}
                <div className="nl-grid">
                  <BrandCombo brands={brands} value={d.brand} error={err('brand')} onChange={(v) => { setD((p) => ({ ...p, brand: v, model: p.brand === v ? p.model : '' })); }} />
                  <div className="nl-field">
                    <label htmlFor="nl-model">Model<span className="nl-req"> *</span></label>
                    <select id="nl-model" value={d.model} disabled={!d.brand} aria-invalid={!!err('model')} onChange={(e) => set('model', e.target.value)}>
                      <option value="">{d.brand ? 'Model seçin' : 'Əvvəlcə marka'}</option>
                      {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    {err('model') && <div className="nl-err">{err('model')}</div>}
                  </div>
                  <div className="nl-field">
                    <label htmlFor="nl-year">Buraxılış ili<span className="nl-req"> *</span></label>
                    <select id="nl-year" value={d.year} aria-invalid={!!err('year')} onChange={(e) => set('year', e.target.value)}>
                      <option value="">İl seçin</option>
                      {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                    {err('year') && <div className="nl-err">{err('year')}</div>}
                  </div>
                  <div className="nl-field">
                    <label htmlFor="nl-city">Şəhər<span className="nl-req"> *</span></label>
                    <select id="nl-city" value={d.city} aria-invalid={!!err('city')} onChange={(e) => set('city', e.target.value)}>
                      <option value="">Şəhər seçin</option>
                      {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    {err('city') && <div className="nl-err">{err('city')}</div>}
                  </div>
                </div>

                <Pills id="nl-body" label="Ban növü" options={Object.entries(bodies)} value={d.body} onChange={(v) => set('body', v)} error={err('body')} />

                <fieldset className="nl-field">
                  <legend>Rəng <span className="nl-opt">istəyə bağlı</span></legend>
                  <div className="nl-swatches" role="radiogroup" aria-label="Rəng">
                    {colors.map((c) => (
                      <button type="button" key={c.id} role="radio" aria-checked={d.color === String(c.id)} title={c.name}
                        className={'nl-swatch' + (d.color === String(c.id) ? ' on' : '')} onClick={() => set('color', d.color === String(c.id) ? '' : String(c.id))}>
                        <i style={{ background: c.hex || 'var(--border)' }} /><span>{c.name}</span>
                      </button>
                    ))}
                    <button type="button" role="radio" aria-checked={d.color === 'other'} className={'nl-swatch' + (d.color === 'other' ? ' on' : '')} onClick={() => set('color', d.color === 'other' ? '' : 'other')}>
                      <i className="nl-swatch-other" /><span>Digər</span>
                    </button>
                  </div>
                </fieldset>

                <Pills id="nl-origin" optional label="Hansı bazar üçün yığılıb" options={ORIGINS.map((o) => [o, o])} value={d.origin} onChange={(v) => set('origin', v)} error={err('origin')} />
              </>
            )}

            {step === 2 && (
              <>
                <h2>Texniki göstəricilər</h2>
                <Pills id="nl-fuel" label="Yanacaq növü" options={Object.entries(fuels)} value={d.fuel} onChange={(v) => set('fuel', v)} error={err('fuel')} />
                <Pills id="nl-gear" label="Sürətlər qutusu" options={Object.entries(gearboxes)} value={d.gearbox} onChange={(v) => set('gearbox', v)} error={err('gearbox')} />
                <Pills id="nl-drive" optional label="Ötürücü" options={Object.entries(drives)} value={d.drive} onChange={(v) => set('drive', v)} error={err('drive')} />
                <div className="nl-grid">
                  {d.fuel !== 'electric' && (
                    <div className="nl-field">
                      <label htmlFor="nl-eng">Mühərrik həcmi, L <span className="nl-opt">istəyə bağlı</span></label>
                      <input id="nl-eng" type="number" inputMode="decimal" step="0.1" min="0.6" max="9.9" placeholder="2.0" value={d.engine_l} aria-invalid={!!err('engine_l')} onChange={(e) => set('engine_l', e.target.value)} />
                      {err('engine_l') && <div className="nl-err">{err('engine_l')}</div>}
                    </div>
                  )}
                  <div className="nl-field">
                    <label htmlFor="nl-hp">Güc, a.g. <span className="nl-opt">istəyə bağlı</span></label>
                    <input id="nl-hp" type="number" inputMode="numeric" min="1" placeholder="180" value={d.power_hp} onChange={(e) => set('power_hp', digits(e.target.value).slice(0, 4))} />
                  </div>
                  {isEV && (
                    <div className="nl-field">
                      <label htmlFor="nl-kwh">Batareya tutumu, kVt·s <span className="nl-opt">istəyə bağlı</span></label>
                      <input id="nl-kwh" type="number" inputMode="decimal" step="0.1" min="1" max="300" placeholder="75" value={d.battery_kwh} aria-invalid={!!err('battery_kwh')} onChange={(e) => set('battery_kwh', e.target.value)} />
                      <small className="nl-help">Alıcılar elektromobildə ilk bunu soruşur — təxmini yürüş məsafəsi bundan hesablanır.</small>
                      {err('battery_kwh') && <div className="nl-err">{err('battery_kwh')}</div>}
                    </div>
                  )}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h2>Vəziyyət və təchizat</h2>
                <fieldset className="nl-field">
                  <legend>Vəziyyəti<span className="nl-req"> *</span></legend>
                  <div className="nl-seg" role="radiogroup" aria-label="Vəziyyəti">
                    <button type="button" role="radio" aria-checked={d.is_new === true} className={d.is_new === true ? 'on' : ''} onClick={() => set('is_new', true)}>Yeni</button>
                    <button type="button" role="radio" aria-checked={d.is_new === false} className={d.is_new === false ? 'on' : ''} onClick={() => set('is_new', false)}>Sürülmüş</button>
                  </div>
                  {err('is_new') && <div className="nl-err">{err('is_new')}</div>}
                </fieldset>
                {d.is_new === false && (
                  <div className="nl-grid">
                    <div className="nl-field">
                      <label htmlFor="nl-km">Yürüş, km<span className="nl-req"> *</span></label>
                      <input id="nl-km" inputMode="numeric" placeholder="85 000" value={group(d.mileage_km)} aria-invalid={!!err('mileage_km')} onChange={(e) => set('mileage_km', digits(e.target.value).slice(0, 7))} />
                      {err('mileage_km') && <div className="nl-err">{err('mileage_km')}</div>}
                    </div>
                    <div className="nl-field">
                      <label htmlFor="nl-own">Sahib sayı <span className="nl-opt">istəyə bağlı</span></label>
                      <select id="nl-own" value={d.owners_count} onChange={(e) => set('owners_count', e.target.value)}>
                        <option value="">Göstərilməyib</option>
                        {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                        <option value="4">4 və daha çox</option>
                      </select>
                    </div>
                  </div>
                )}
                <div className="nl-toggles">
                  <Toggle label="Vuruğu var" hint="Qəza keçirib / kuzov zədəsi" checked={d.has_damage} onChange={(v) => set('has_damage', v)} />
                  <Toggle label="Rənglənib" hint="Bir və ya bir neçə detal" checked={d.is_painted} onChange={(v) => set('is_painted', v)} />
                </div>

                <fieldset className="nl-field">
                  <legend>Təchizat <span className="nl-opt">{d.features.length} seçilib</span></legend>
                  <input className="nl-feat-search" type="search" placeholder="Təchizatda axtar…" aria-label="Təchizatda axtar" value={featQ} onChange={(e) => setFeatQ(e.target.value)} />
                  <div className="nl-feats">
                    {featFiltered.map((f) => (
                      <label key={f.id} className={'nl-feat' + (d.features.includes(f.id) ? ' on' : '')}>
                        <input type="checkbox" checked={d.features.includes(f.id)}
                          onChange={() => set('features', d.features.includes(f.id) ? d.features.filter((x) => x !== f.id) : [...d.features, f.id])} />
                        {f.name}
                      </label>
                    ))}
                    {featFiltered.length === 0 && <div className="nl-muted">Tapılmadı</div>}
                  </div>
                </fieldset>
              </>
            )}

            {step === S_PRICE && (
              <>
                <h2>Qiymət və əlaqə</h2>
                <div className="nl-field">
                  <label htmlFor="nl-price">Qiymət<span className="nl-req"> *</span></label>
                  <div className="nl-price">
                    <input id="nl-price" inputMode="numeric" placeholder="25 000" value={group(d.price)} aria-invalid={!!err('price')} onChange={(e) => set('price', digits(e.target.value).slice(0, 9))} />
                    <div className="nl-seg sm" role="radiogroup" aria-label="Valyuta">
                      {['AZN', 'USD', 'EUR'].map((c) => <button type="button" key={c} role="radio" aria-checked={d.currency === c} className={d.currency === c ? 'on' : ''} onClick={() => set('currency', c)}>{c}</button>)}
                    </div>
                  </div>
                  {err('price') && <div className="nl-err">{err('price')}</div>}
                  <MarketHint d={d} brandName={brand?.name} modelName={model?.name} />
                </div>
                <div className="nl-toggles">
                  <Toggle label="Kredit mümkündür" checked={d.credit} onChange={(v) => set('credit', v)} />
                  <Toggle label="Barter mümkündür" checked={d.barter} onChange={(v) => set('barter', v)} />
                </div>
                <div className="nl-field">
                  <label htmlFor="nl-desc">Təsvir <span className="nl-opt">istəyə bağlı</span></label>
                  <textarea id="nl-desc" rows="6" maxLength={MAX_DESC} value={d.description} onChange={(e) => set('description', e.target.value)}
                    placeholder="Servis tarixçəsi, son texniki baxış, əlavə avadanlıq, niyə satırsınız…" />
                  <div className="nl-desc-foot">
                    <small className="nl-help">Məsləhət: servis tarixçəsini, dəyişdirilmiş hissələri, təkərləri və real qüsurları qeyd edin. Telefon nömrəsini təsvirə yazmayın.</small>
                    <small className={d.description.length > MAX_DESC - 200 ? 'warn' : ''}>{d.description.length}/{MAX_DESC}</small>
                  </div>
                </div>
                <div className="nl-grid">
                  <div className="nl-field">
                    <label htmlFor="nl-name">Adınız<span className="nl-req"> *</span></label>
                    <input id="nl-name" autoComplete="name" value={d.name} aria-invalid={!!err('name')} onChange={(e) => set('name', e.target.value)} />
                    {err('name') && <div className="nl-err">{err('name')}</div>}
                  </div>
                  <div className="nl-field">
                    <label htmlFor="nl-phone">Telefon<span className="nl-req"> *</span></label>
                    <input id="nl-phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="+994 50 123 45 67" aria-invalid={!!err('phone')}
                      value={d.phone ? fmtPhone(d.phone) : ''}
                      onChange={(e) => { let n = digits(e.target.value); if (n.startsWith('994')) n = n.slice(3); else if (n.startsWith('0')) n = n.slice(1); set('phone', n.slice(0, 9)); }} />
                    {err('phone') && <div className="nl-err">{err('phone')}</div>}
                  </div>
                </div>
              </>
            )}

            {step === REVIEW && (
              <>
                <h2>Yoxlayın və göndərin</h2>
                <section className="nl-review-sec">
                  <header><h3>Şəkillər ({photos.length})</h3><button type="button" className="link" onClick={() => go(S_PHOTOS)}>Düzəliş et</button></header>
                  <div className="nl-review-photos">{photos.map((p, i) => <img key={p.id} src={p.preview || p.url} alt={`Şəkil ${i + 1}`} />)}</div>
                </section>
                <Section title="Avtomobil" s={1} rows={[['Marka / model', [brand?.name, model?.name].filter(Boolean).join(' ')], ['İl', d.year], ['Ban', bodies[d.body]], ['Şəhər', city?.name],
                  ['Rəng', d.color === 'other' ? 'Digər' : color?.name], ['Bazar', d.origin], ['VIN', d.vin]]} />
                <Section title="Texniki" s={2} rows={[['Yanacaq', fuels[d.fuel]], ['Sürətlər qutusu', gearboxes[d.gearbox]], ['Ötürücü', drives[d.drive]],
                  ['Mühərrik', d.fuel !== 'electric' && d.engine_l ? d.engine_l + ' L' : ''], ['Güc', d.power_hp ? d.power_hp + ' a.g.' : ''], ['Batareya', isEV && d.battery_kwh ? d.battery_kwh + ' kVt·s' : '']]} />
                <Section title="Vəziyyət və təchizat" s={3} rows={[['Vəziyyəti', d.is_new ? 'Yeni' : d.is_new === false ? 'Sürülmüş' : ''], ['Yürüş', d.is_new === false && d.mileage_km ? fmtKm(+d.mileage_km) : ''],
                  ['Sahib sayı', d.owners_count], ['Vuruğu', d.has_damage ? 'Var' : 'Yoxdur'], ['Rənglənib', d.is_painted ? 'Bəli' : 'Xeyr'],
                  ['Təchizat', featureList.filter((f) => d.features.includes(f.id)).map((f) => f.name).join(', ')]]} />
                <Section title="Qiymət və əlaqə" s={S_PRICE} rows={[['Qiymət', +d.price ? fmtPrice({ price: +d.price, currency: d.currency }) : ''], ['Kredit / barter', [d.credit && 'Kredit', d.barter && 'Barter'].filter(Boolean).join(', ') || '—'],
                  ['Təsvir', d.description.trim()], ['Satıcı', d.name], ['Telefon', d.phone ? fmtPhone(d.phone) : '']]} />
                <p className="nl-muted nl-terms">“Elanı yerləşdir” düyməsini basmaqla elanın moderasiyadan keçəcəyini və məlumatların doğru olduğunu təsdiq edirsiniz.</p>
              </>
            )}

            {serverErr._ && <div className="nl-err nl-err-box" role="alert">{serverErr._}</div>}
            {showErr && Object.keys(errorsFor(step)).length > 0 && <div className="nl-err nl-err-box" role="alert">Davam etmək üçün qırmızı ilə qeyd olunan sahələri tamamlayın.</div>}
          </div>

          <div className="nl-actions">
            <button type="button" className="btn btn-ghost" disabled={step === 0} onClick={() => go(step - 1)}>← Geri</button>
            <span className="nl-actions-meta">{step < REVIEW ? `${step + 1} / ${REVIEW}` : 'Son addım'}</span>
            {step < REVIEW
              ? <button type="button" className="btn btn-primary" disabled={vinBusy} onClick={next}>{vinBusy ? 'Deşifrə olunur…' : step === S_VIN && d.vin ? 'VIN-i deşifrə et →' : step === REVIEW - 1 ? 'Yoxlamaya keç →' : 'Davam et →'}</button>
              : <button type="button" className="btn btn-primary" disabled={sending} onClick={submit}>{sending ? (uploadMsg || 'Göndərilir…') : editing ? 'Dəyişiklikləri saxla' : 'Elanı yerləşdir'}</button>}
          </div>
        </div>

        <aside className={'nl-side' + (previewOpen ? ' open' : '')} aria-label="Önizləmə">
          <button type="button" className="nl-side-toggle" aria-expanded={previewOpen} onClick={() => setPreviewOpen((o) => !o)}>
            Önizləmə · {doneCount}/{checklist.length} hazır <span aria-hidden="true">{previewOpen ? '▴' : '▾'}</span>
          </button>
          <div className="nl-side-body">
            <div className="nl-side-title">Alıcılar elanınızı belə görəcək</div>
            <div className="card nl-preview">
              <div className="card-img">
                {mainPhoto ? <img src={mainPhoto} alt="" className="car-photo" /> : <div className="nl-preview-empty">Şəkil yoxdur</div>}
                <div className="card-tags">
                  {d.is_new && <span className="tag tag-new">Yeni</span>}
                  {d.vin && VIN_RE.test(d.vin) && <span className="tag tag-vin">VIN var</span>}
                </div>
                <div className="card-flags">{d.credit && <span title="Kredit">%</span>}{d.barter && <span title="Barter">⇄</span>}</div>
              </div>
              <div className="card-body">
                <div className="card-price">{+d.price ? fmtPrice({ price: +d.price, currency: d.currency }) : '— ₼'}</div>
                <div className="card-title">{brand?.name || 'Marka'} {model?.name || 'Model'}</div>
                <div className="card-meta">{d.year || 'İl'}, {d.fuel === 'electric' ? 'EV' : d.engine_l ? d.engine_l + ' L' : '— L'}, {d.is_new ? fmtKm(0) : d.mileage_km ? fmtKm(+d.mileage_km) : '— km'}</div>
                <div className="card-foot">{city?.name || 'Şəhər'}, bu gün</div>
              </div>
            </div>
            <ul className="nl-check">
              {checklist.map(([label, ok, s]) => (
                <li key={label} className={ok ? 'ok' : ''}>
                  <span aria-hidden="true">{ok ? '✓' : '○'}</span>
                  {ok || s > reached ? label : <button type="button" className="link" onClick={() => go(s)}>{label}</button>}
                </li>
              ))}
            </ul>
            {optionalTips.length > 0 && (
              <div className="nl-tips"><b>Elanı gücləndirin</b><ul>{optionalTips.map((t) => <li key={t}>{t}</li>)}</ul></div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

// Posting requires a Teslahubs ID account (server enforces it too: POST /api/listings → 401).
export default function NewListing() {
  const { user, ready } = useAuth();
  const { id: editId } = useParams();
  if (!ready) return <div className="empty">Yüklənir…</div>;
  if (!user) {
    return (
      <div className="login-gate">
        <h2>Elan yerləşdirmək üçün daxil olun</h2>
        <p className="muted">Hesabınız yoxdursa, bir dəqiqəyə qeydiyyatdan keçin — elanlarınızı sonra idarə edə biləcəksiniz.</p>
        <Link className="btn btn-primary" to="/giris?next=/yeni-elan">Daxil ol</Link>
        <Link className="btn btn-ghost" to="/giris?mode=qeydiyyat&next=/yeni-elan">Qeydiyyat</Link>
      </div>
    );
  }
  return editId ? <EditLoader id={editId} /> : <NewListingForm />;
}

// /elan/:id/redakte — loads the owner's listing into the form
function EditLoader({ id }) {
  const [state, setState] = useState({ data: null, err: '' });
  useEffect(() => {
    fetch(`/api/me/listings/${id}/edit`, { credentials: 'include' })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`); return d; })
      .then((data) => setState({ data, err: '' }))
      .catch((e) => setState({ data: null, err: e.message }));
  }, [id]);
  if (state.err) return <div className="empty">Elan açılmadı: {state.err}. <Link to="/elanlarim">Mənim elanlarım</Link></div>;
  if (!state.data) return <div className="empty">Yüklənir…</div>;
  if (!['pending', 'active', 'rejected'].includes(state.data.status)) {
    return <div className="empty">Ləğv edilmiş elanı redaktə etmək olmaz. <Link to="/elanlarim">Mənim elanlarım</Link></div>;
  }
  return (
    <>
      <div className={'nl-edit-banner' + (state.data.status === 'rejected' ? ' bad' : '')}>
        ✏️ Elan №{id} redaktə olunur.{' '}
        {state.data.status === 'active'
          ? 'Yalnız qiyməti dəyişsəniz, elan saytda qalacaq; digər dəyişikliklər yenidən yoxlamaya göndəriləcək.'
          : state.data.status === 'rejected' ? 'Rədd səbəbini düzəldin — saxlayandan sonra elan yenidən yoxlamaya gedəcək.' : 'Elan hələ yoxlamadadır.'}
      </div>
      <NewListingForm editId={id} initial={state.data} />
    </>
  );
}
