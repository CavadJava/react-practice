import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fmtDateAz, fmtNum } from '../format.js';
import './pricedialog.css';

// Owner: raise or lower the price of a listing. Every change is kept in the price history (visible to buyers).
// A price-only change does not send the listing back to moderation.
const CUR = { AZN: '₼', USD: '$', EUR: '€' };
const SRC = { create: 'İlk qiymət', owner: 'Siz dəyişdiniz', system: 'Sistem' };
const money = (v, c) => `${fmtNum(v)} ${CUR[c] || '₼'}`;
const pct = (a, b) => (b ? ((a - b) / b) * 100 : 0);
const pctTxt = (p) => `${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0).replace('.', ',')}%`;

export default function PriceDialog({ listing, onClose, onSaved }) {
  const [info, setInfo] = useState(null);
  const [price, setPrice] = useState(String(listing.price));
  const [cur, setCur] = useState(listing.currency || 'AZN');
  const [state, setState] = useState({ busy: false, err: '', confirm: null, ok: '' });
  const input = useRef(null);
  const api = (path, opts) => fetch(`/api/me/listings/${listing.id}${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || `Xəta (HTTP ${r.status})`), { data: d, status: r.status }); return d; });

  useEffect(() => {
    api('/prices').then((d) => { setInfo(d); setPrice(String(d.price)); setCur(d.currency); }).catch((e) => setState((s) => ({ ...s, err: e.message })));
    input.current?.focus();
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [listing.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const curPrice = info?.price ?? listing.price;
  const curCur = info?.currency ?? listing.currency;
  const n = Number(price);
  const same = n === curPrice && cur === curCur;
  const diff = cur === curCur && n > 0 && !same ? pct(n, curPrice) : null;
  const left = info ? Math.max(0, info.changes_limit - info.changes_today) : null;
  const preset = (p) => { setPrice(String(Math.max(100, Math.round((curPrice * (1 + p / 100)) / 100) * 100))); setCur(curCur); setState((s) => ({ ...s, confirm: null, err: '', ok: '' })); };

  async function save(e, confirm = false) {
    e?.preventDefault();
    setState({ busy: true, err: '', confirm: null, ok: '' });
    try {
      const d = await api('/price', { method: 'POST', body: JSON.stringify({ price: n, currency: cur, confirm }) });
      setInfo((x) => ({ ...x, ...d }));
      setState({ busy: false, err: '', confirm: null, ok: `✓ Yeni qiymət: ${money(d.price, d.currency)}` });
      onSaved?.(d);
    } catch (err) {
      if (err.data?.need_confirm) setState({ busy: false, err: '', confirm: err.message, ok: '' });
      else setState({ busy: false, err: err.message, confirm: null, ok: '' });
    }
  }

  const hist = info?.history || [];
  return createPortal(
    <div className="pd-backdrop" onClick={onClose}>
      <div className="pd" role="dialog" aria-modal="true" aria-labelledby="pd-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="pd-x" onClick={onClose} aria-label="Bağla">×</button>
        <h2 id="pd-title">Qiyməti dəyiş</h2>
        <p className="pd-sub">{listing.brand} {listing.model}, {listing.year} · indiki qiymət <b>{money(curPrice, curCur)}</b></p>

        <form onSubmit={save} className="pd-form">
          <div className="pd-row">
            <input ref={input} type="number" inputMode="numeric" min="1" step="100" value={price} aria-label="Yeni qiymət"
              onChange={(e) => { setPrice(e.target.value); setState((s) => ({ ...s, confirm: null, err: '', ok: '' })); }} />
            <select value={cur} onChange={(e) => setCur(e.target.value)} aria-label="Valyuta">
              <option value="AZN">₼ AZN</option><option value="USD">$ USD</option><option value="EUR">€ EUR</option>
            </select>
          </div>
          <div className="pd-presets">
            {[-10, -5, -2, 2, 5].map((p) => <button type="button" key={p} className={p < 0 ? 'down' : 'up'} onClick={() => preset(p)}>{p > 0 ? '+' : '−'}{Math.abs(p)}%</button>)}
          </div>
          {diff != null && (
            <div className={'pd-diff ' + (diff < 0 ? 'down' : 'up')}>
              {diff < 0 ? '↓ Endirim' : '↑ Artım'}: {money(Math.abs(n - curPrice), cur)} ({pctTxt(diff)})
            </div>
          )}
          {state.confirm && (
            <div className="pd-confirm" role="alert">
              <p>⚠️ {state.confirm}</p>
              <button type="button" className="btn btn-primary" onClick={() => save(null, true)}>Bəli, {money(n, cur)} düzgündür</button>
            </div>
          )}
          {state.err && <div className="pd-err" role="alert">{state.err}</div>}
          {state.ok && <div className="pd-ok" role="status">{state.ok}</div>}
          <button className="btn btn-primary block" disabled={state.busy || !(n > 0) || same || left === 0}>
            {state.busy ? 'Yadda saxlanılır…' : same ? 'Yeni qiyməti yazın' : 'Qiyməti yenilə'}
          </button>
          <p className="pd-note">
            Elan aktiv qalır və yenidən yoxlamaya getmir. Hər dəyişiklik qiymət tarixçəsində saxlanılır və alıcılara görünür.
            {left != null && <> Bu gün daha <b>{left}</b> dəfə dəyişə bilərsiniz.</>}
          </p>
        </form>

        <h3 className="pd-h">Qiymət tarixçəsi</h3>
        {!info ? <div className="pd-empty">Yüklənir…</div> : hist.length === 0 ? <div className="pd-empty">Tarixçə yoxdur</div> : (
          <ol className="pd-hist">
            {[...hist].reverse().map((p, i, arr) => {
              const prev = arr[i + 1];
              const d = prev ? pct(p.price_azn, prev.price_azn) : null;
              return (
                <li key={i}>
                  <time>{fmtDateAz(p.changed_at, { time: true })}</time>
                  <b>{p.price != null ? money(p.price, p.currency) : `${fmtNum(p.price_azn)} ₼`}</b>
                  {p.currency && p.currency !== 'AZN' && <small className="muted">≈ {fmtNum(p.price_azn)} ₼</small>}
                  {d != null && Math.abs(d) >= 0.05 && <span className={'pd-chg ' + (d < 0 ? 'down' : 'up')}>{d < 0 ? '↓' : '↑'} {pctTxt(d)}</span>}
                  <small className="pd-src">{SRC[p.source] || (i === arr.length - 1 ? 'İlk qiymət' : '')}</small>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>,
    document.body,
  );
}
