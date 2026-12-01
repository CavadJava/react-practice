import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { estimate, MAX_DOWN_PCT, nf, termsFor, useCreditConfig } from '../credit.js';
import './credit.css';

// Credit calculator. With `listingId` it can also send the seller a credit request (a chat message).
//   price      — fixed car price in ₼ (listing page); omitted → the user types a price (standalone page)
//   listingId  — enables "Satıcıya kredit sorğusu göndər"
//   compact    — tighter layout for the listing sidebar and the landing page
export default function CreditCalculator({ price: fixedPrice, listingId, creditOffered, compact }) {
  const cfg = useCreditConfig();
  const { user } = useAuth();
  const loc = useLocation();
  const [priceIn, setPriceIn] = useState(30000);
  const price = fixedPrice ?? (Number(priceIn) || 0);
  const minPct = cfg?.min_down_pct ?? 20;
  const terms = termsFor(cfg?.max_term ?? 84);

  const [downPct, setDownPct] = useState(30);
  const [term, setTerm] = useState(48);
  const [rateEdit, setRateEdit] = useState(null); // null = use the admin default
  const rate = rateEdit ?? cfg?.rate ?? 16;

  // keep inputs valid when the config arrives or the price changes
  const pct = Math.min(MAX_DOWN_PCT, Math.max(minPct, downPct));
  const t = terms.includes(term) ? term : terms[terms.length - 1];
  const down = Math.round((price * pct) / 100);
  const r = useMemo(() => estimate({ price, down, term: t, rate }), [price, down, t, rate]);
  const bar = r.cost > 0 ? [['down', down], ['loan', r.loan], ['int', r.interest]].map(([k, v]) => [k, (v / r.cost) * 100]) : [];

  const [state, setState] = useState({ busy: false, err: '', done: null });
  useEffect(() => { setState((s) => (s.done ? { busy: false, err: '', done: null } : s)); }, [listingId]);
  const setDownAzn = (v) => { const n = Number(v) || 0; if (price > 0) setDownPct(Math.min(MAX_DOWN_PCT, Math.max(minPct, (n / price) * 100))); };

  async function send() {
    setState({ busy: true, err: '', done: null });
    try {
      const res = await fetch('/api/credit/requests', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listing_id: listingId, down_payment: down, term_months: t }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Xəta (HTTP ${res.status})`);
      setState({ busy: false, err: '', done: d });
    } catch (e) { setState({ busy: false, err: e.message, done: null }); }
  }

  const valid = price > 0;
  return (
    <div className={'cc' + (compact ? ' compact' : '')}>
      {fixedPrice == null && (
        <label className="cc-field">
          <span>Avtomobilin qiyməti</span>
          <div className="cc-money"><input type="number" inputMode="numeric" min="1000" step="500" value={priceIn} onChange={(e) => setPriceIn(e.target.value)} /><i>₼</i></div>
        </label>
      )}

      <div className="cc-field">
        <span>İlkin ödəniş <b>{Math.round(pct)}%</b></span>
        <input type="range" min={minPct} max={MAX_DOWN_PCT} step="1" value={Math.round(pct)} onChange={(e) => setDownPct(Number(e.target.value))}
          aria-label="İlkin ödəniş faizi" style={{ '--p': ((pct - minPct) / (MAX_DOWN_PCT - minPct)) * 100 + '%' }} />
        <div className="cc-money"><input type="number" inputMode="numeric" value={down} onChange={(e) => setDownAzn(e.target.value)} aria-label="İlkin ödəniş, manatla" /><i>₼</i></div>
        <small className="muted">Minimum {minPct}% ({nf((price * minPct) / 100)} ₼)</small>
      </div>

      <div className="cc-field">
        <span>Müddət</span>
        <div className="cc-terms" role="radiogroup" aria-label="Kredit müddəti">
          {terms.map((x) => (
            <button type="button" key={x} role="radio" aria-checked={x === t} className={x === t ? 'on' : ''} onClick={() => setTerm(x)}>
              {x % 12 === 0 ? `${x / 12} il` : `${x} ay`}
            </button>
          ))}
        </div>
      </div>

      <label className="cc-field cc-rate">
        <span>Illik faiz (təxmini)</span>
        <div className="cc-money"><input type="number" inputMode="decimal" min="0" max="60" step="0.5" value={rate} onChange={(e) => setRateEdit(e.target.value === '' ? 0 : Number(e.target.value))} /><i>%</i></div>
        {rateEdit != null && cfg && rateEdit !== cfg.rate && <button type="button" className="linkbtn small" onClick={() => setRateEdit(null)}>Standart ({cfg.rate}%) qaytar</button>}
      </label>

      <div className="cc-result" aria-live="polite">
        <div className="cc-monthly"><small>Təxmini aylıq ödəniş</small><b>{valid ? nf(r.monthly) : '—'} <i>₼</i></b></div>
        <dl>
          <div><dt>Kredit məbləği</dt><dd>{nf(r.loan)} ₼</dd></div>
          <div><dt>Faiz ödənişi</dt><dd>{nf(r.interest)} ₼</dd></div>
          <div><dt>Kreditin cəmi</dt><dd>{nf(r.total)} ₼</dd></div>
          <div><dt>Maşının ümumi dəyəri</dt><dd>{nf(r.cost)} ₼</dd></div>
        </dl>
        {valid && (
          <div className="cc-bar" role="img" aria-label={`İlkin ödəniş ${nf(down)} ₼, əsas borc ${nf(r.loan)} ₼, faiz ${nf(r.interest)} ₼`}>
            {bar.map(([k, w]) => <i key={k} className={'b-' + k} style={{ width: w + '%' }} />)}
          </div>
        )}
        <div className="cc-legend"><span className="b-down">İlkin</span><span className="b-loan">Əsas borc</span><span className="b-int">Faiz</span></div>
      </div>

      {listingId != null && (
        <div className="cc-send">
          {state.done ? (
            <div className="cc-ok">
              <b>✓ Sorğu satıcıya göndərildi</b>
              <p>Aylıq təxmini {nf(state.done.monthly)} ₼ ({t} ay). Cavabı söhbətdə görəcəksiniz.</p>
              {state.done.conversation_id ? <Link className="btn btn-primary block" to={`/mesajlar?c=${state.done.conversation_id}`}>Söhbətə keç</Link> : <Link className="btn btn-primary block" to="/mesajlar">Mesajlara keç</Link>}
            </div>
          ) : (
            <>
              {user
                ? <button type="button" className="btn btn-primary block" disabled={state.busy || !valid} onClick={send}>{state.busy ? 'Göndərilir…' : '💳 Satıcıya kredit sorğusu göndər'}</button>
                : <Link className="btn btn-primary block" to={`/giris?next=${encodeURIComponent(loc.pathname)}`}>Sorğu göndərmək üçün daxil olun</Link>}
              {rateEdit != null && cfg && rateEdit !== cfg.rate && <small className="muted">Sorğuda standart təxmini faiz ({cfg.rate}%) göstərilir.</small>}
              {creditOffered === false && <small className="muted">Satıcı kredit şərti göstərməyib — yenə də soruşa bilərsiniz.</small>}
              {state.err && <div className="cc-err" role="alert">{state.err}</div>}
            </>
          )}
        </div>
      )}
      <p className="cc-note">⚠️ Hesablama təxminidir. Faktiki faiz, komissiya və sığorta şərtləri kredit verən təşkilat və satıcı ilə razılaşdırılır. Masinbaz.az kredit təşkilatı deyil.</p>
    </div>
  );
}
