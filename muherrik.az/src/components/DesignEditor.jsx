import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminFetch, startPreview } from '../designPreview.js';
import { fmtDateAz } from '../format.js';
import { refreshLayout } from '../layout.js';
import { useCounts } from '../blocks.js';
import { TopBarView } from './TopBar.jsx';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import './design.css';

// 🎨 Design editor — draft → preview → approve.
//  • a scaled mock of a listing page; drag the handles to change widths/heights (keyboard: focus a handle, ←/→/↑/↓)
//  • drag banners between Sol / Sağ / Hər iki tərəf / Deaktiv (or onto the rails in the mock)
//  • nothing reaches visitors until "Təsdiqlə və dərc et"; every approval is a version you can load back
const SCREENS = [1366, 1440, 1920, 2560];
const ZONES = [['left', 'Sol sütun'], ['right', 'Sağ sütun'], ['both', 'Hər iki tərəf'], ['top', 'Üfüqi bloklar'], ['off', 'Deaktiv']];
const STEP = { ads_total_w: 10, container_w: 10, ad_w: 2, ad_h: 10, hero_pad_y: 1, card_min: 5, ad_gap: 1, side_pad: 1, header_h: 2, logo_size: 1, nav_gap: 1, footer_pad: 2, card_img_pct: 1, card_radius: 1, card_pad: 1, card_gap: 1, rail_card_w: 5, rail_pad: 1, rail_radius: 1 };
// groups edited on the "🧩 Komponentlər" tab (the rest on "📐 Ölçülər və bannerlər")
const COMPONENT_GROUPS = ['Başlıq və menyu', 'Elan kartları', 'VIP karuseli', 'Footer'];
const MIN_CONTENT = 720;
const zoneOf = (p) => (p.active ? p.slot : 'off');
const sameLayout = (a, b) => a && b && Object.keys(a).every((k) => a[k] === b[k]);

export default function DesignEditor() {
  const [data, setData] = useState(null);
  const [lay, setLay] = useState(null);
  const [places, setPlaces] = useState({});
  const [note, setNote] = useState('');
  const [screen, setScreen] = useState(1920);
  const [mode, setMode] = useState('ads');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState('');
  const [blocks, setBlocks] = useState(null);
  const [tab, setTab] = useState('layout');
  const counts = useCounts();

  const load = useCallback(() => adminFetch('/design').then((d) => {
    setData(d);
    setLay({ ...(d.draft?.layout || d.live.layout) });
    const pl = {};
    d.banners.forEach((b) => { pl[b.id] = { slot: b.slot, active: b.active, weight: b.weight, ...(d.draft?.banners?.[b.id] || {}) }; });
    setPlaces(pl);
    setNote(d.draft?.note || '');
    setBlocks(JSON.parse(JSON.stringify(d.draft?.blocks || d.live.blocks)));
  }).catch((e) => setMsg({ t: e.message, bad: true })), []);
  useEffect(() => { load(); }, [load]);

  const defs = useMemo(() => Object.fromEntries((data?.defs || []).map((x) => [x.key, x])), [data]);
  const clamp = (k, v) => { const d = defs[k]; const st = STEP[k] || 1; return Math.min(d.max, Math.max(d.min, Math.round(v / st) * st)); };
  const setK = (k, v) => setLay((l) => ({ ...l, [k]: clamp(k, v) }));

  // banner placement changes vs live (what the draft stores)
  const changedBanners = useMemo(() => {
    const out = {};
    (data?.banners || []).forEach((b) => {
      const p = places[b.id];
      if (p && (p.slot !== b.slot || p.active !== b.active || p.weight !== b.weight)) out[b.id] = p;
    });
    return out;
  }, [data, places]);
  const savedLayout = data?.draft?.layout || data?.live.layout;
  const savedBanners = JSON.stringify(data?.draft?.banners || {});
  const savedBlocks = JSON.stringify(data?.draft?.blocks || data?.live.blocks || null);
  const blocksChanged = !!data && JSON.stringify(blocks) !== savedBlocks;
  const dirty = !!data && (!sameLayout(lay, savedLayout) || JSON.stringify(changedBanners) !== savedBanners || note !== (data.draft?.note || '') || blocksChanged);
  const differsFromLive = !!data && (!sameLayout(lay, data.live.layout) || Object.keys(changedBanners).length > 0 || JSON.stringify(blocks) !== JSON.stringify(data.live.blocks));
  const content = lay ? lay.ads_total_w - 2 * lay.side_pad - 2 * (lay.ad_w + lay.ad_gap) : 0;
  const problem = !lay ? '' : content < MIN_CONTENT ? `Reklam sütunları arasında elanlar üçün cəmi ${content} px qalır (ən azı ${MIN_CONTENT}).`
    : lay.ad_min_screen < lay.ads_total_w - 400 ? `“Hansı ekran enindən görünsün” ən azı ${lay.ads_total_w - 400} px olmalıdır.` : '';

  async function saveDraft(quiet) {
    setBusy(true);
    try {
      await adminFetch('/design/draft', { method: 'PUT', body: JSON.stringify({ layout: lay, banners: changedBanners, blocks, note }) });
      await load();
      if (!quiet) setMsg({ t: '✓ Qaralama yadda saxlanıldı — saytda hələ dəyişiklik yoxdur', bad: false });
      return true;
    } catch (e) { setMsg({ t: e.message, bad: true }); return false; } finally { setBusy(false); }
  }
  async function preview() {
    if ((dirty || !data.draft) && !(await saveDraft(true))) return;
    startPreview();
    window.open('/elanlar', '_blank'); // the new tab inherits this tab's sessionStorage (admin token + preview flag)
    setMsg({ t: '👁 Önizləmə yeni tabda açıldı. Orada “Təsdiqlə və dərc et” də var.', bad: false });
  }
  function diffText() {
    const live = data.live.layout;
    const lines = Object.keys(lay).filter((k) => lay[k] !== live[k]).map((k) => `• ${defs[k]?.label}: ${live[k]} → ${lay[k]} px`);
    const name = Object.fromEntries(ZONES);
    data.banners.forEach((b) => {
      const p = changedBanners[b.id];
      if (!p) return;
      const from = name[zoneOf(b)], to = name[zoneOf(p)];
      lines.push(`• Banner “${b.title}”: ${from !== to ? `${from} → ${to}` : ''}${p.weight !== b.weight ? ` çəki ${b.weight} → ${p.weight}` : ''}`);
    });
    const lb = data.live.blocks;
    if (JSON.stringify(blocks.topbar) !== JSON.stringify(lb.topbar)) {
      lines.push(`• Yuxarı zolaq: ${blocks.topbar.enabled ? 'açıq' : 'söndürülüb'}, ${blocks.topbar.items.length} link`);
    }
    if (JSON.stringify(blocks.listings) !== JSON.stringify(lb.listings)) {
      lines.push(`• Elanlar səhifəsi: ${blocks.listings.filter((b) => b.enabled).map((b) => (b.type === 'collection' ? `${b.icon || '🗂'} ${b.title}` : BLOCK_NAME[b.type])).join(' → ')}`);
    }
    return lines.join('\n') || '• (dəyişiklik yoxdur)';
  }
  async function publish() {
    if (!window.confirm(`Bu dəyişikliklər canlı sayta tətbiq olunsun?\n\n${diffText()}\n\nBütün ziyarətçilər yeni görünüşü görəcək. Sonra versiyalardan geri qayıtmaq olar.`)) return;
    if ((dirty || !data.draft) && !(await saveDraft(true))) return;
    setBusy(true);
    try {
      const r = await adminFetch('/design/publish', { method: 'POST', body: JSON.stringify({ note }) });
      await load(); refreshLayout();
      setMsg({ t: `✓ v${r.version} dərc olundu${r.banners_moved ? ` · ${r.banners_moved} banner yerini dəyişdi` : ''}`, bad: false });
    } catch (e) { setMsg({ t: e.message, bad: true }); } finally { setBusy(false); }
  }
  async function discard() {
    if (!window.confirm('Qaralama silinsin? Redaktor canlı vəziyyətə qayıdacaq.')) return;
    await adminFetch('/design/draft', { method: 'DELETE' }).catch(() => {});
    await load(); setMsg({ t: 'Qaralama silindi', bad: false });
  }
  async function loadVersion(v) {
    if (dirty && !window.confirm('Saxlanmamış dəyişikliklər itəcək. Davam edilsin?')) return;
    await adminFetch(`/design/versions/${v.id}/load`, { method: 'POST' });
    await load(); setMsg({ t: `v${v.id} qaralamaya yükləndi — önizləyin və təsdiqləyin`, bad: false });
  }

  // ---- banner drag & drop ----
  const moveTo = (id, zone) => setPlaces((p) => ({ ...p, [id]: zone === 'off' ? { ...p[id], active: false } : { ...p[id], slot: zone, active: true } }));
  const dropProps = (zone) => ({
    onDragOver: (e) => { e.preventDefault(); setDragOver(zone); },
    onDragLeave: () => setDragOver((z) => (z === zone ? '' : z)),
    onDrop: (e) => { e.preventDefault(); setDragOver(''); const id = e.dataTransfer.getData('text/plain'); if (id) moveTo(Number(id), zone); },
  });

  if (!data || !lay || !blocks) return <div className="empty">{msg.t || 'Yüklənir…'}</div>;
  const lastV = data.versions[0];
  const status = data.draft
    ? `Qaralama: ${fmtDateAz(data.draft.updated_at, { time: true })} · ${data.draft.updated_by}${dirty ? ' · saxlanmamış dəyişiklik var' : ''}`
    : dirty ? 'Saxlanmamış dəyişiklik var' : 'Qaralama yoxdur — redaktor canlı vəziyyəti göstərir';

  return (
    <div className="dz">
      <div className="dz-flow" aria-label="İş axını">
        <span className={'dz-step' + (dirty || data.draft ? ' on' : '')}>1 · Qaralama</span>
        <span className="dz-arrow">→</span>
        <span className={'dz-step' + (data.draft ? ' on' : '')}>2 · Önizləmə</span>
        <span className="dz-arrow">→</span>
        <span className="dz-step">3 · Təsdiq</span>
        <span className="dz-status">{status}</span>
        <span className="dz-live">Canlı: {lastV ? `v${lastV.id} · ${fmtDateAz(lastV.published_at)}` : 'standart'}</span>
      </div>

      <div className="dz-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'layout'} className={tab === 'layout' ? 'on' : ''} onClick={() => setTab('layout')}>📐 Ölçülər və bannerlər</button>
        <button role="tab" aria-selected={tab === 'blocks'} className={tab === 'blocks' ? 'on' : ''} onClick={() => setTab('blocks')}>🧱 Bloklar və yuxarı zolaq{blocksChanged ? ' •' : ''}</button>
        <button role="tab" aria-selected={tab === 'parts'} className={tab === 'parts' ? 'on' : ''} onClick={() => setTab('parts')}>🧩 Komponentlər</button>
      </div>

      {tab === 'parts' && <ComponentsEditor lay={lay} setK={setK} setLay={setLay} defs={data.defs} live={data.live.layout} />}

      {tab === 'blocks' && <BlocksEditor blocks={blocks} setBlocks={setBlocks} counts={counts} />}
      {tab === 'layout' && <>
      <div className="dz-bar">
        <div className="dz-seg" role="tablist" aria-label="Səhifə növü">
          <button className={mode === 'ads' ? 'on' : ''} onClick={() => setMode('ads')}>Reklamlı səhifə</button>
          <button className={mode === 'plain' ? 'on' : ''} onClick={() => setMode('plain')}>Reklamsız səhifə</button>
        </div>
        <div className="dz-seg" role="tablist" aria-label="Ekran eni">
          {SCREENS.map((w) => <button key={w} className={screen === w ? 'on' : ''} onClick={() => setScreen(w)}>{w}px</button>)}
        </div>
        <span className="muted small">Kənarları dartın · bannerləri sütunlara sürükləyin</span>
      </div>

      <Canvas lay={lay} setK={setK} screen={screen} mode={mode} banners={data.banners} places={places} dropProps={dropProps} dragOver={dragOver} />

      {problem && <div className="dz-warn" role="alert">⚠️ {problem}</div>}

      <div className="dz-cols">
        <section className="dz-card">
          <h3>Banner yerləşməsi <span className="muted small">— sürükləyin və ya siyahıdan seçin</span></h3>
          {data.banners.length === 0 ? <p className="muted small">Banner yoxdur. 📢 Reklam bölməsində banner yükləyin.</p> : (
            <div className="dz-zones">
              {ZONES.map(([z, t]) => (
                <div key={z} className={'dz-zone z-' + z + (dragOver === z ? ' over' : '')} {...dropProps(z)}>
                  <b>{t}</b>
                  {data.banners.filter((b) => zoneOf(places[b.id]) === z).map((b) => (
                    <div key={b.id} className={'dz-chip' + (changedBanners[b.id] ? ' changed' : '')} draggable
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(b.id)); e.dataTransfer.effectAllowed = 'move'; }}>
                      <img src={b.image_url} alt="" />
                      <span className="dz-chip-t"><b title={b.title}>{b.title}</b>{!b.in_window && <small>tarix xaricində</small>}</span>
                      <label title="Çəki (göstərilmə payı)">⚖<input type="number" min="1" max="100" value={places[b.id].weight}
                        onChange={(e) => setPlaces((p) => ({ ...p, [b.id]: { ...p[b.id], weight: Math.min(100, Math.max(1, Number(e.target.value) || 1)) } }))} /></label>
                      <select aria-label={`${b.title} — yer`} value={zoneOf(places[b.id])} onChange={(e) => moveTo(b.id, e.target.value)}>
                        {ZONES.map(([k, tt]) => <option key={k} value={k}>{tt}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dz-card">
          <h3>Dəqiq ölçülər <span className="muted small">— px</span></h3>
          <div className="dz-nums">
            {(data.defs || []).filter((x) => !COMPONENT_GROUPS.includes(x.group)).map((x) => (
              <label key={x.key} className={lay[x.key] !== data.live.layout[x.key] ? 'changed' : ''} title={x.hint}>
                <span>{x.label}</span>
                <input type="number" min={x.min} max={x.max} value={lay[x.key]} onChange={(e) => setLay((l) => ({ ...l, [x.key]: Number(e.target.value) }))}
                  onBlur={(e) => setK(x.key, Number(e.target.value))} />
              </label>
            ))}
          </div>
          <div className="dz-calc">Elanlar üçün qalan en: <b className={content < MIN_CONTENT ? 'bad' : ''}>{content} px</b></div>
        </section>
      </div>

      </>}

      <div className="dz-actions">
        <input className="dz-note" maxLength={300} placeholder="Qeyd (məs. “Dekabr kampaniyası üçün geniş bannerlər”)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn btn-ghost" disabled={busy || !dirty || !!problem} onClick={() => saveDraft(false)}>💾 Qaralamanı yadda saxla</button>
        <button className="btn btn-ghost" disabled={busy || !!problem || (!differsFromLive && !data.draft)} onClick={preview}>👁 Saytda önizlə</button>
        <button className="btn btn-primary" disabled={busy || !!problem || (!differsFromLive && !data.draft)} onClick={publish}>✓ Təsdiqlə və dərc et</button>
        {(data.draft || dirty) && <button className="btn btn-ghost adm-udel" disabled={busy} onClick={discard}>Qaralamanı sil</button>}
      </div>
      {msg.t && <div className={msg.bad ? 'adm-err' : 'adm-notice'} role="status">{msg.t}</div>}

      <section className="dz-card dz-vers">
        <h3>Versiyalar</h3>
        {data.versions.length === 0 ? <p className="muted small">Hələ dərc edilmiş versiya yoxdur.</p> : (
          <ol>
            {data.versions.map((v, i) => (
              <li key={v.id}>
                <b>v{v.id}</b>{i === 0 && <span className="uc uc-a">canlı</span>}
                <span className="muted small">{fmtDateAz(v.published_at, { time: true })} · {v.published_by}</span>
                {v.note && <span className="small">“{v.note}”</span>}
                {i > 0 && <button className="linkbtn small" onClick={() => loadVersion(v)}>Qaralamaya yüklə ↺</button>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

// ---------- scaled page mock with drag handles ----------
function Canvas({ lay, setK, screen, mode, banners, places, dropProps, dragOver }) {
  const ref = useRef(null);
  const [cw, setCw] = useState(900);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setCw(e.contentRect.width));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const s = cw / screen;
  const rails = mode === 'ads' && screen >= lay.ad_min_screen;
  const pageW = rails ? Math.min(lay.ads_total_w, screen) : Math.min(lay.container_w, screen);
  const contentPx = rails ? pageW - 2 * lay.side_pad - 2 * (lay.ad_w + lay.ad_gap) : pageW - 2 * lay.side_pad;
  const cols = Math.max(1, Math.floor((contentPx + 16) / (lay.card_min + 16)));
  const cardPx = (contentPx - 16 * (cols - 1)) / cols;
  const heroH = (lay.hero_pad_y * 2 + 150) * s;
  const H = Math.max(lay.ad_h + 180, 900) * s;
  const firstIn = (side) => banners.find((b) => places[b.id]?.active && (places[b.id].slot === side || places[b.id].slot === 'both'));

  const rail = (side) => {
    const b = firstIn(side);
    return (
      <div className={'dz-rail' + (dragOver === side ? ' over' : '')} style={{ width: lay.ad_w * s, height: lay.ad_h * s }} {...dropProps(side)}>
        {b ? <img src={b.image_url} alt="" /> : <span>{lay.ad_w}×{lay.ad_h}</span>}
        {side === 'left' && <>
          <Handle axis="x" label="Banner eni" value={lay.ad_w} onDrag={(dx, v0) => setK('ad_w', v0 + dx / s)} k="ad_w" setK={setK} className="h-right" />
          <Handle axis="y" label="Banner hündürlüyü" value={lay.ad_h} onDrag={(dy, v0) => setK('ad_h', v0 + dy / s)} k="ad_h" setK={setK} className="h-bottom" />
        </>}
      </div>
    );
  };

  return (
    <div className="dz-canvas" ref={ref} style={{ height: H }}>
      <div className="dz-screen-label">{screen}px ekran{mode === 'ads' && !rails && <> · <b>reklam sütunları gizlənir</b> (həd {lay.ad_min_screen}px)</>}</div>
      <div className="dz-header" style={{ height: 64 * s }}>
        <div style={{ width: Math.min(lay.container_w, screen) * s - 2 * lay.side_pad * s }}><i /><i /><i /></div>
      </div>
      <div className="dz-page" style={{ width: pageW * s, padding: `0 ${lay.side_pad * s}px`, gap: rails ? lay.ad_gap * s : 0, marginTop: 24 * s }}>
        <span className="dz-dim top">{pageW}px</span>
        {rails && rail('left')}
        <div className="dz-content">
          <div className="dz-hero" style={{ height: heroH, borderRadius: lay.hero_radius * s }}>
            <span>Axtarış zolağı · boşluq {lay.hero_pad_y}px</span>
            <Handle axis="y" label="Axtarış zolağının şaquli boşluğu" value={lay.hero_pad_y} onDrag={(dy, v0) => setK('hero_pad_y', v0 + dy / (2 * s))} k="hero_pad_y" setK={setK} className="h-bottom" />
          </div>
          <div className="dz-grid" style={{ gridTemplateColumns: `repeat(${cols}, ${cardPx * s}px)`, gap: 16 * s, marginTop: 16 * s }}>
            {Array.from({ length: cols * 2 }).map((_, i) => (
              <div key={i} className="dz-cardm" style={{ height: cardPx * s * 0.95 }}>
                {i === 0 && <Handle axis="x" label="Kartın minimum eni" value={lay.card_min} onDrag={(dx, v0) => setK('card_min', v0 + dx / s)} k="card_min" setK={setK} className="h-right" />}
              </div>
            ))}
          </div>
          <span className="dz-dim mid">{Math.round(contentPx)}px · {cols} kart/sətir</span>
        </div>
        {rails && rail('right')}
        <Handle axis="x" label={rails ? 'Reklamlı səhifənin ümumi eni' : 'Saytın maksimum eni'} value={rails ? lay.ads_total_w : lay.container_w}
          onDrag={(dx, v0) => setK(rails ? 'ads_total_w' : 'container_w', v0 + (2 * dx) / s)} k={rails ? 'ads_total_w' : 'container_w'} setK={setK} className="h-page" />
      </div>
    </div>
  );
}

// Draggable handle (pointer + keyboard). onDrag(delta in screen px, value at drag start)
function Handle({ axis, label, value, onDrag, k, setK, className }) {
  const start = useRef(null);
  const down = (e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, v: value };
  };
  const move = (e) => { if (start.current) onDrag(axis === 'x' ? e.clientX - start.current.x : e.clientY - start.current.y, start.current.v); };
  const up = () => { start.current = null; };
  const key = (e) => {
    const step = (STEP[k] || 1) * (e.shiftKey ? 10 : 1);
    const map = axis === 'x' ? { ArrowRight: step, ArrowLeft: -step } : { ArrowDown: step, ArrowUp: -step };
    if (map[e.key] != null) { e.preventDefault(); setK(k, value + map[e.key]); }
  };
  return (
    <span className={'dz-h ' + axis + ' ' + className} role="slider" tabIndex={0} aria-label={label} aria-valuenow={value} title={`${label}: ${value}px — dartın və ya oxlarla dəyişin`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <em>{value}</em>
    </span>
  );
}

// ---------- 🧱 blocks: topbar links + /elanlar containers ----------
const BLOCK_NAME = { deals: '🔥 Bazardan ucuz', vip: '⭐ VIP', collection: '🗂 Kolleksiya', ad: '📢 Reklam bloku', results: '🚗 Elanlar' };
const COUNT_OPTS = [['', 'Say göstərmə'], ['all', 'Bütün elanlar'], ['new24', 'Son 24 saat'], ['vip', 'VIP / Premium'], ['credit', 'Kreditlə'],
  ['electric', 'Elektromobillər'], ['barter', 'Barter'], ['new_cars', 'Yeni maşınlar']];
const rid = (p) => p + Math.random().toString(36).slice(2, 8);
const move = (arr, from, to) => { const a = [...arr]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; };

function BlocksEditor({ blocks, setBlocks, counts }) {
  const [drag, setDrag] = useState(null); // { list: 'top'|'blocks', id }
  const tb = blocks.topbar;
  const setTb = (patch) => setBlocks((b) => ({ ...b, topbar: { ...b.topbar, ...patch } }));
  const setItem = (id, patch) => setTb({ items: tb.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) });
  const L = blocks.listings;
  const setL = (list) => setBlocks((b) => ({ ...b, listings: list }));
  const setBlock = (id, patch) => setL(L.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const has = (t) => L.some((x) => x.type === t);

  // HTML5 drag & drop reorder within one list (+ ↑/↓ buttons for keyboard users)
  const dnd = (list, id, arr, set) => ({
    draggable: true,
    onDragStart: (e) => { setDrag({ list, id }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); },
    onDragOver: (e) => {
      if (drag?.list !== list || drag.id === id) return;
      e.preventDefault();
      const from = arr.findIndex((x) => x.id === drag.id), to = arr.findIndex((x) => x.id === id);
      if (from >= 0 && to >= 0) set(move(arr, from, to));
    },
    onDragEnd: () => setDrag(null),
    className: drag?.id === id ? 'dragging' : '',
  });
  const nudge = (arr, set, id, d) => { const i = arr.findIndex((x) => x.id === id); const j = i + d; if (j >= 0 && j < arr.length) set(move(arr, i, j)); };

  return (
    <div className="bk">
      <section className="dz-card">
        <div className="bk-head">
          <h3>Yuxarı zolaq <span className="muted small">— başlıqdan yuxarıda, bütün səhifələrdə</span></h3>
          <label className="bk-switch"><input type="checkbox" checked={tb.enabled} onChange={(e) => setTb({ enabled: e.target.checked })} /> Saytda göstər</label>
          <select value={tb.style} onChange={(e) => setTb({ style: e.target.value })} aria-label="Zolağın üslubu">
            <option value="dark">Tünd</option><option value="brand">Brend rəngi</option><option value="light">Açıq</option>
          </select>
        </div>
        <div className={'bk-prev' + (tb.enabled ? '' : ' off')}>
          {tb.items.length ? <TopBarView bar={{ ...tb, enabled: true }} counts={counts} /> : <span className="muted small">Link yoxdur</span>}
          {!tb.enabled && <span className="bk-off">söndürülüb — saytda görünmür</span>}
        </div>
        <div className="bk-list">
          {tb.items.map((it) => (
            <div key={it.id} {...dnd('top', it.id, tb.items, (a) => setTb({ items: a }))} className={'bk-row ' + (drag?.id === it.id ? 'dragging' : '')}>
              <span className="bk-grip" title="Sürükləyin" aria-hidden="true">⋮⋮</span>
              <input className="bk-icon" value={it.icon} maxLength={4} onChange={(e) => setItem(it.id, { icon: e.target.value })} aria-label="İkon" />
              <input value={it.label} maxLength={40} onChange={(e) => setItem(it.id, { label: e.target.value })} aria-label="Mətn" placeholder="Mətn" />
              <input value={it.href} onChange={(e) => setItem(it.id, { href: e.target.value })} aria-label="Link" placeholder="/elanlar?… və ya https://…" />
              <select value={it.count} onChange={(e) => setItem(it.id, { count: e.target.value })} aria-label="Say">
                {COUNT_OPTS.map(([k, t]) => <option key={k} value={k}>{t}{k && counts[k] != null ? ` (${counts[k]})` : ''}</option>)}
              </select>
              <span className="bk-ord">
                <button type="button" onClick={() => nudge(tb.items, (a) => setTb({ items: a }), it.id, -1)} aria-label="Yuxarı">↑</button>
                <button type="button" onClick={() => nudge(tb.items, (a) => setTb({ items: a }), it.id, 1)} aria-label="Aşağı">↓</button>
              </span>
              <button type="button" className="bk-del" onClick={() => setTb({ items: tb.items.filter((x) => x.id !== it.id) })} aria-label="Sil">×</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost" disabled={tb.items.length >= 8}
          onClick={() => setTb({ items: [...tb.items, { id: rid('t-'), icon: '🔗', label: 'Yeni link', href: '/elanlar', count: '' }] })}>+ Link əlavə et</button>
        <span className="muted small"> ən çox 8 link · say sahəsi elanların canlı sayını göstərir</span>
      </section>

      <section className="dz-card">
        <div className="bk-head"><h3>Elanlar səhifəsi (/elanlar) <span className="muted small">— axtarış zolağından sonra, yuxarıdan aşağı sıra</span></h3></div>
        <div className="bk-blocks">
          {L.map((b) => (
            <div key={b.id} {...dnd('blocks', b.id, L, setL)} className={'bk-block t-' + b.type + (b.enabled ? '' : ' disabled') + (drag?.id === b.id ? ' dragging' : '')}>
              <div className="bk-block-head">
                <span className="bk-grip" aria-hidden="true">⋮⋮</span>
                <b>{b.type === 'collection' ? `🗂 ${b.icon || ''} ${b.title || 'Kolleksiya'}` : BLOCK_NAME[b.type]}</b>
                {b.type !== 'results' && <label className="bk-switch"><input type="checkbox" checked={b.enabled} onChange={(e) => setBlock(b.id, { enabled: e.target.checked })} /> göstər</label>}
                <span className="bk-ord">
                  <button type="button" onClick={() => nudge(L, setL, b.id, -1)} aria-label="Yuxarı">↑</button>
                  <button type="button" onClick={() => nudge(L, setL, b.id, 1)} aria-label="Aşağı">↓</button>
                </span>
                {b.type !== 'results' && <button type="button" className="bk-del" onClick={() => setL(L.filter((x) => x.id !== b.id))} aria-label="Bloku sil">×</button>}
              </div>
              {(b.type === 'deals' || b.type === 'vip') && (
                <div className="bk-fields">
                  <label>Başlıq<input value={b.title} maxLength={60} onChange={(e) => setBlock(b.id, { title: e.target.value })} /></label>
                  <label>Alt başlıq<input value={b.subtitle || ''} maxLength={120} placeholder={b.type === 'deals' ? 'boş = “N elan bazar medianından ucuzdur”' : ''} onChange={(e) => setBlock(b.id, { subtitle: e.target.value })} /></label>
                  <label>Elan sayı<input type="number" min="4" max="24" value={b.limit} onChange={(e) => setBlock(b.id, { limit: Number(e.target.value) })} /></label>
                </div>
              )}
              {b.type === 'collection' && <CollectionFields b={b} set={(patch) => setBlock(b.id, patch)} />}
              {b.type === 'ad' && (
                <div className="bk-fields">
                  <label>Hündürlük, px<input type="number" min="60" max="300" step="10" value={b.height} onChange={(e) => setBlock(b.id, { height: Number(e.target.value) })} /></label>
                  <span className="muted small bk-hint">Bannerlər: 📢 Reklam → yer “Üfüqi”. Banner yoxdursa saytın öz təklifləri göstərilir. Tövsiyə: 1200 × {b.height}.</span>
                </div>
              )}
              {b.type === 'results' && <span className="muted small bk-hint">Elan siyahısı, sıralama və “Daha çox” — gizlədilə bilməz, yalnız yeri dəyişir.</span>}
            </div>
          ))}
        </div>
        <div className="bk-add">
          <button type="button" className="btn btn-ghost" disabled={L.length >= 12}
            onClick={() => setL([...L.filter((x) => x.type !== 'results'), { id: rid('c-'), type: 'collection', enabled: true, icon: '⚡', title: 'Elektromobillər', subtitle: '', limit: 12, sort: 'date', filter: { fuel: 'electric' } }, ...L.filter((x) => x.type === 'results')])}>+ 🗂 Kolleksiya</button>
          <button type="button" className="btn btn-ghost" disabled={L.length >= 12} onClick={() => setL([...L, { id: rid('ad-'), type: 'ad', enabled: true, height: 120 }])}>+ 📢 Reklam bloku</button>
          {!has('vip') && <button type="button" className="btn btn-ghost" onClick={() => setL([{ id: 'vip', type: 'vip', enabled: true, title: 'VIP', subtitle: 'Önə çıxarılmış elanlar', limit: 12 }, ...L])}>+ ⭐ VIP bloku</button>}
          {!has('deals') && <button type="button" className="btn btn-ghost" onClick={() => setL([{ id: 'deals', type: 'deals', enabled: true, title: 'Bazardan ucuz', limit: 12 }, ...L])}>+ 🔥 Bazardan ucuz</button>}
        </div>
      </section>
    </div>
  );
}

// ---------- 🧩 components: navbar, listing card, VIP rail, footer — real-size mocks with drag handles ----------
export function ComponentsEditor({ lay, setK, setLay, defs, live }) {
  const groups = COMPONENT_GROUPS.map((g) => [g, defs.filter((d) => d.group === g)]);
  const nums = (g) => (
    <div className="dz-nums cp-nums">
      {defs.filter((d) => d.group === g).map((x) => (
        <label key={x.key} className={lay[x.key] !== live[x.key] ? 'changed' : ''} title={x.hint}>
          <span>{x.label}</span>
          <input type="number" min={x.min} max={x.max} value={lay[x.key]} onChange={(e) => setLay((l) => ({ ...l, [x.key]: Number(e.target.value) }))}
            onBlur={(e) => setK(x.key, Number(e.target.value))} />
        </label>
      ))}
    </div>
  );
  const cardW = lay.card_min + 30;
  const imgH = (cardW * lay.card_img_pct) / 100;
  const card = (i, w = cardW, handles = false) => (
    <div className="cp-card" style={{ width: w, borderRadius: lay.card_radius }} key={i}>
      <div className="cp-img" style={{ height: (w * lay.card_img_pct) / 100 }}>
        <span>🚗</span>
        {handles && <Handle axis="y" label="Şəklin hündürlüyü" value={lay.card_img_pct} k="card_img_pct" setK={setK} className="h-bottom"
          onDrag={(dy, v0) => setK('card_img_pct', v0 + (dy / w) * 100)} />}
      </div>
      <div className="cp-body" style={{ padding: `${lay.card_pad - 2}px ${lay.card_pad}px ${lay.card_pad}px` }}>
        <b style={{ fontSize: lay.card_price }}>38 500 ₼</b>
        <span className="cp-t">Toyota Camry</span>
        <small>2019, 2.5 L, 86 000 km</small>
        {handles && <Handle axis="x" label="Daxili boşluq" value={lay.card_pad} k="card_pad" setK={setK} className="h-pad" onDrag={(dx, v0) => setK('card_pad', v0 + dx)} />}
      </div>
      {handles && <>
        <Handle axis="x" label="Kartın eni" value={lay.card_min} k="card_min" setK={setK} className="h-right" onDrag={(dx, v0) => setK('card_min', v0 + dx)} />
        <Handle axis="x" label="Künc radiusu" value={lay.card_radius} k="card_radius" setK={setK} className="h-corner" onDrag={(dx, v0) => setK('card_radius', v0 - dx / 2)} />
      </>}
    </div>
  );
  return (
    <div className="cp">
      <p className="muted small">Real ölçüdə maketlər. Mavi tutacaqları dartın (və ya fokuslayıb ←/→/↑/↓, Shift = ×10). Dəyişikliklər qaralamaya düşür — “Saytda önizlə” ilə bütün səhifələrdə yoxlayın.</p>

      <section className="dz-card">
        <h3>🧭 Başlıq və menyu (navbar)</h3>
        <div className="cp-stage">
          <div className="cp-header" style={{ height: lay.header_h }}>
            <span className="cp-logo" style={{ fontSize: lay.logo_font }}>
              <i style={{ width: lay.logo_size, height: lay.logo_size, fontSize: lay.logo_size * 0.625 }}>M
                <Handle axis="x" label="Loqo nişanının ölçüsü" value={lay.logo_size} k="logo_size" setK={setK} className="h-right" onDrag={(dx, v0) => setK('logo_size', v0 + dx)} />
              </i>Masinbaz<em>.az</em>
            </span>
            <nav style={{ gap: lay.nav_gap, fontSize: lay.nav_font }}>
              {['Elanlar', 'Şarj xəritəsi', 'Kalkulyator', 'Kredit'].map((t, i) => (
                <span key={t} className={i === 0 ? 'on' : ''}>{t}
                  {i === 0 && <Handle axis="x" label="Menyu bəndləri arası" value={lay.nav_gap} k="nav_gap" setK={setK} className="h-right" onDrag={(dx, v0) => setK('nav_gap', v0 + dx)} />}
                </span>
              ))}
            </nav>
            <span className="cp-btn">+ Yeni elan</span>
            <Handle axis="y" label="Başlığın hündürlüyü" value={lay.header_h} k="header_h" setK={setK} className="h-bottom" onDrag={(dy, v0) => setK('header_h', v0 + dy)} />
          </div>
        </div>
        {nums('Başlıq və menyu')}
      </section>

      <section className="dz-card">
        <h3>🃏 Elan kartı</h3>
        <div className="cp-stage cp-cards">
          {card(0, cardW, true)}
          <span className="cp-gap" style={{ width: lay.card_gap }}>
            <Handle axis="x" label="Kartlar arası məsafə" value={lay.card_gap} k="card_gap" setK={setK} className="h-mid" onDrag={(dx, v0) => setK('card_gap', v0 + dx)} />
          </span>
          {card(1)}
        </div>
        <span className="muted small">Kart: {cardW - 30}px-dən enli · şəkil {Math.round(imgH)}px ({lay.card_img_pct}%)</span>
        {nums('Elan kartları')}
      </section>

      <section className="dz-card">
        <h3>⭐ VIP karuseli · Önə çıxarılmış elanlar</h3>
        <div className="cp-stage">
          <div className="cp-rail" style={{ padding: lay.rail_pad, borderRadius: lay.rail_radius }}>
            <Handle axis="x" label="Karuselin daxili boşluğu" value={lay.rail_pad} k="rail_pad" setK={setK} className="h-pad" onDrag={(dx, v0) => setK('rail_pad', v0 + dx)} />
            <Handle axis="x" label="Karuselin künc radiusu" value={lay.rail_radius} k="rail_radius" setK={setK} className="h-corner" onDrag={(dx, v0) => setK('rail_radius', v0 - dx / 2)} />
            <div className="cp-rail-head"><b>⭐ VIP</b><small>Önə çıxarılmış elanlar</small><span>‹ ›</span></div>
            <div className="cp-rail-track">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="cp-rail-item" style={{ width: lay.rail_card_w }}>
                  {card(i, lay.rail_card_w)}
                  {i === 0 && <Handle axis="x" label="Karusel kartının eni" value={lay.rail_card_w} k="rail_card_w" setK={setK} className="h-right" onDrag={(dx, v0) => setK('rail_card_w', v0 + dx)} />}
                </div>
              ))}
            </div>
          </div>
        </div>
        {nums('VIP karuseli')}
        <span className="muted small">Karuselin səhifədəki yerini “🧱 Bloklar” tabında sürükləyib dəyişin.</span>
      </section>

      <section className="dz-card">
        <h3>⬇️ Footer</h3>
        <div className="cp-stage">
          <div className="cp-footer" style={{ padding: lay.footer_pad, fontSize: lay.footer_font }}>
            © 2026 Masinbaz.az — Azərbaycanın avtomobil bazarı
            <Handle axis="y" label="Footer boşluğu" value={lay.footer_pad} k="footer_pad" setK={setK} className="h-bottom" onDrag={(dy, v0) => setK('footer_pad', v0 + dy / 2)} />
          </div>
        </div>
        {nums('Footer')}
      </section>
      {groups.length === 0 && null}
    </div>
  );
}

// ---------- 🗂 collection: filter builder + presets + live count ----------
const FLAG = (label) => ({ label, kind: 'flag' });
const FILTERS = {
  brand: { label: 'Marka', kind: 'brand' }, model: { label: 'Model', kind: 'model' }, fuel: { label: 'Yanacaq', kind: 'select', opts: fuels },
  body: { label: 'Ban növü', kind: 'select', opts: bodies }, gearbox: { label: 'Sürətlər qutusu', kind: 'select', opts: gearboxes },
  drive: { label: 'Ötürücü', kind: 'select', opts: { front: 'Ön', rear: 'Arxa', awd: 'Tam (4x4)' } }, city: { label: 'Şəhər', kind: 'city' },
  seller: { label: 'Satıcı', kind: 'select', opts: { dealer: 'Salon (diler)', private: 'Şəxsi satıcı' } },
  is_new: { label: 'Vəziyyət', kind: 'select', opts: { 1: 'Yeni', 0: 'Sürülmüş' } },
  posted: { label: 'Yerləşdirilib', kind: 'select', opts: { 24: 'Son 24 saat', 72: 'Son 3 gün', 168: 'Son 7 gün' } },
  availability: { label: 'Mövcudluq', kind: 'select', opts: { available: 'Satışdadır', order: 'Sifarişlə' } },
  price_min: { label: 'Qiymət, min ₼', kind: 'num' }, price_max: { label: 'Qiymət, maks ₼', kind: 'num' },
  year_min: { label: 'İl, -dən', kind: 'num' }, year_max: { label: 'İl, -dək', kind: 'num' }, km_max: { label: 'Yürüş, maks km', kind: 'num' },
  hp_min: { label: 'Güc, min a.g.', kind: 'num' }, color: { label: 'Rəng', kind: 'text' }, q: { label: 'Açar söz', kind: 'text' },
  credit: FLAG('Kreditlə'), barter: FLAG('Barter'), vip: FLAG('VIP / Premium'), premium: FLAG('Yalnız Premium'), deal: FLAG('Bazardan ucuz'),
  no_damage: FLAG('Vuruğu yoxdur'), not_painted: FLAG('Rənglənməyib'), for_parts: FLAG('Ehtiyat hissələri üçün'),
};
const PRESETS = [
  ['⚡', 'Elektromobillər', { fuel: 'electric' }], ['⚡', 'Tesla elektromobilləri', { brand: 'Tesla', fuel: 'electric' }],
  ['🏢', 'Salon təklifləri', { seller: 'dealer' }], ['💳', 'Kreditlə satılanlar', { credit: '1' }], ['🆕', 'Yeni maşınlar', { is_new: '1' }],
  ['🚙', 'Krossoverlər', { body: 'crossover' }], ['💎', 'Premium elanlar', { premium: '1' }], ['💰', '20 000 ₼-dək', { price_max: '20000' }],
];
const SORTS = [['date', 'Ən yeni'], ['deal', 'Ən sərfəli'], ['priceAsc', 'Ucuzdan'], ['priceDesc', 'Bahadan'], ['km', 'Az yürüş'], ['year', 'Yeni il']];
let refCache = null;
const loadRefs = () => (refCache = refCache || Promise.all([
  fetch('/api/brands').then((r) => (r.ok ? r.json() : [])).catch(() => []),
  fetch('/api/cities').then((r) => (r.ok ? r.json() : [])).catch(() => []),
]));

function CollectionFields({ b, set }) {
  const [refs, setRefs] = useState({ brands: [], cities: [] });
  const [count, setCount] = useState(null);
  useEffect(() => { loadRefs().then(([brands, cities]) => setRefs({ brands, cities })); }, []);
  const filter = b.filter || {};
  const fkey = JSON.stringify(filter);
  useEffect(() => { // live "how many listings match" (debounced)
    setCount(null);
    const t = setTimeout(() => {
      fetch('/api/listings?' + new URLSearchParams({ ...filter, limit: 1 })).then((r) => (r.ok ? r.json() : null)).then((d) => setCount(d ? d.total : null)).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [fkey]); // eslint-disable-line react-hooks/exhaustive-deps
  const setF = (k, v) => { const n = { ...filter }; if (v === '' || v == null) delete n[k]; else n[k] = String(v); if (k === 'brand') delete n.model; set({ filter: n }); };
  const unused = Object.keys(FILTERS).filter((k) => !(k in filter));
  const models = refs.brands.find((x) => x.name === filter.brand)?.models || [];
  const valueInput = (k) => {
    const d = FILTERS[k] || { kind: 'text' };
    const v = filter[k] ?? '';
    if (d.kind === 'flag') return <span className="cl-flag">✓ bəli</span>;
    if (d.kind === 'select') return <select value={v} onChange={(e) => setF(k, e.target.value)}>{Object.entries(d.opts).map(([ok, ot]) => <option key={ok} value={ok}>{ot}</option>)}</select>;
    if (d.kind === 'brand') return <select value={v} onChange={(e) => setF(k, e.target.value)}><option value="">— seçin —</option>{refs.brands.map((x) => <option key={x.id} value={x.name}>{x.name}{x.count ? ` (${x.count})` : ''}</option>)}</select>;
    if (d.kind === 'model') return models.length ? <select value={v} onChange={(e) => setF(k, e.target.value)}><option value="">— seçin —</option>{models.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</select> : <input value={v} placeholder="əvvəl marka seçin" onChange={(e) => setF(k, e.target.value)} />;
    if (d.kind === 'city') return <select value={v} onChange={(e) => setF(k, e.target.value)}><option value="">— seçin —</option>{refs.cities.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select>;
    return <input type={d.kind === 'num' ? 'number' : 'text'} value={v} onChange={(e) => setF(k, e.target.value)} />;
  };
  const firstVal = (k) => { const d = FILTERS[k]; return d?.kind === 'flag' ? '1' : d?.kind === 'select' ? Object.keys(d.opts)[0] : ''; };
  return (
    <div className="cl">
      <div className="cl-presets">
        <span className="muted small">Hazır şablon:</span>
        {PRESETS.map(([ic, t, f]) => (
          <button type="button" key={t} className="cl-chip" onClick={() => set({ icon: ic, title: t, filter: { ...f } })}>{ic} {t}</button>
        ))}
      </div>
      <div className="bk-fields cl-head">
        <label>İkon<input value={b.icon || ''} maxLength={4} onChange={(e) => set({ icon: e.target.value })} /></label>
        <label>Başlıq<input value={b.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Alt başlıq<input value={b.subtitle || ''} maxLength={120} placeholder="boş = “N elan”" onChange={(e) => set({ subtitle: e.target.value })} /></label>
        <label>Sıralama<select value={b.sort || 'date'} onChange={(e) => set({ sort: e.target.value })}>{SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Elan sayı<input type="number" min="4" max="24" value={b.limit} onChange={(e) => set({ limit: Number(e.target.value) })} /></label>
      </div>
      <div className="cl-filters">
        {Object.keys(filter).map((k) => (
          <div key={k} className="cl-row">
            <b>{FILTERS[k]?.label || k}</b>
            {valueInput(k)}
            <button type="button" className="bk-del" onClick={() => setF(k, '')} aria-label={`${FILTERS[k]?.label || k} filtrini sil`}>×</button>
          </div>
        ))}
        <select className="cl-add" value="" onChange={(e) => { const k = e.target.value; if (k) set({ filter: { ...filter, [k]: firstVal(k) } }); }} aria-label="Filtr əlavə et">
          <option value="">+ Filtr əlavə et…</option>
          {unused.map((k) => <option key={k} value={k}>{FILTERS[k].label}</option>)}
        </select>
      </div>
      <div className={'cl-count' + (count === 0 ? ' zero' : '')}>
        {count == null ? 'Sayılır…' : count === 0 ? '⚠️ Bu filtrlə aktiv elan yoxdur — blok saytda görünməyəcək' : `✓ Bu filtrlə ${count} aktiv elan · saytda ilk ${Math.min(count, b.limit)} göstəriləcək`}
        {count > 0 && <a href={'/elanlar?' + new URLSearchParams(filter)} target="_blank" rel="noreferrer">siyahıya bax ↗</a>}
      </div>
    </div>
  );
}
