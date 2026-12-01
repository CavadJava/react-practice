import { useCallback, useEffect, useRef, useState } from 'react';
import './rewards.css';
import { useSiteSettings } from '../siteSettings.js';

// Bonus points ("Masinbaz xalı") — earned by verified actions, spent on Bump / VIP / Premium.
async function req(path, opts = {}) {
  const res = await fetch('/api/me' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || `Xəta (HTTP ${res.status})`);
  return d;
}

const REASON = {
  'listing.approved': 'Elan təsdiqləndi',
  'listing.quality': 'Keyfiyyətli elan bonusu',
  'listing.sold': 'Maşın satıldı',
  'listing.rejected': 'Elan rədd edildi',
  'redeem.bump': 'İrəli çəkildi',
  'redeem.vip': 'VIP aktivləşdirildi',
  'redeem.premium': 'Premium aktivləşdirildi',
  'admin.gift': 'Masinbaz hədiyyəsi',
  'referral.inviter': 'Dəvət etdiyiniz dost elan yerləşdirdi',
  'referral.invitee': 'Dəvətlə qoşulma bonusu',
};
const ICON = { bump: '⬆️', vip: '👑', premium: '💎' };

export function usePoints(enabled) {
  const [d, setD] = useState(null);
  const load = useCallback(() => req('/points').then(setD).catch(() => {}), []);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  return [d, load];
}

export function PointsCard({ d }) {
  const [open, setOpen] = useState(false);
  if (!d) return null;
  const r = d.rules;
  const vip = d.offers.find((o) => o.kind === 'vip');
  const pct = Math.min(100, Math.round((d.balance / vip.cost) * 100));
  return (
    <section className="pts">
      <div className="pts-main">
        <div className="pts-bal">
          <small>Masinbaz xalı</small>
          <b>{d.balance}</b>
        </div>
        <div className="pts-goal">
          <div className="pts-bar"><i style={{ width: pct + '%' }} /></div>
          <span className="small">{d.balance >= vip.cost ? '👑 VIP üçün xalınız çatır — aktiv elanda “Xalla irəli çək” basın' : `VIP üçün ${vip.cost - d.balance} xal qalıb`}</span>
        </div>
        <button className="btn btn-ghost" onClick={() => setOpen(!open)}>{open ? 'Bağla' : 'Necə qazanım?'}</button>
      </div>
      {open && (
        <div className="pts-more">
          <ul className="pts-rules">
            <li><b>+{r.approved}</b> elanınız yoxlamadan keçəndə <small>(ayda {r.approved_cap} elana qədər)</small></li>
            <li><b>+{r.quality}</b> 8+ şəkil və ətraflı təsvirli elan üçün</li>
            <li><b>+{r.sold}</b> maşın saytda ən azı 3 gün qaldıqdan sonra satılanda <small>(ayda {r.sold_cap})</small></li>
            <li className="neg"><b>{r.rejected}</b> elan qaydaları pozduğu üçün rədd edilərsə</li>
          </ul>
          <p className="small muted">Mesaj yazmaq, baxış və ya giriş xal qazandırmır — xal yalnız yoxlanılan real fəaliyyətə verilir. Spam və saxta elanlar xalı dondurur.</p>
          <div className="pts-offers">
            {d.offers.map((o) => <span key={o.kind}>{ICON[o.kind]} {o.title} — <b>{o.cost}</b></span>)}
          </div>
          {d.history.length > 0 && (
            <table className="pts-hist"><tbody>
              {d.history.map((e, i) => (
                <tr key={i}>
                  <td>{new Date(e.at).toLocaleDateString('az-AZ')}</td>
                  <td>{REASON[e.reason] || e.reason}{e.ref_id ? ` · №${e.ref_id}` : ''}</td>
                  <td className={e.delta > 0 ? 'plus' : 'minus'}>{e.delta > 0 ? '+' : ''}{e.delta}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
      )}
    </section>
  );
}

// Per-listing "spend points" menu.
export function PromoteButton({ l, points, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const wrap = useRef(null);
  // close on outside click / Escape (the menu used to close only via its own button)
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!points) return null;
  async function buy(o) {
    if (!window.confirm(`${o.title} — ${o.cost} xal silinəcək. Davam edilsin?`)) return;
    setBusy(o.kind); setErr('');
    try {
      await req(`/listings/${l.id}/promote`, { method: 'POST', body: JSON.stringify({ kind: o.kind }) });
      setOpen(false); onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  return (
    <span className="promo-wrap" ref={wrap}>
      <button className="btn btn-ghost promo-btn" aria-expanded={open} onClick={() => setOpen(!open)}>⭐ Xalla irəli çək</button>
      {open && (
        <div className="promo-pop" role="dialog" aria-label="Xalla irəli çək">
          <div className="promo-head"><b>Xalla irəli çək</b><button type="button" className="promo-x" onClick={() => setOpen(false)} aria-label="Bağla">×</button></div>
          {points.offers.map((o) => {
            const active = (o.kind === 'vip' && l.is_vip) || (o.kind === 'premium' && l.is_premium);
            return (
              <button key={o.kind} disabled={!!busy || active || points.balance < o.cost} onClick={() => buy(o)}>
                <span>{ICON[o.kind]} {o.title}</span>
                <b>{active ? 'aktivdir' : `${o.cost} xal`}</b>
              </button>
            );
          })}
          <small className="muted">Balans: {points.balance} xal</small>
          {err && <div className="promo-err">{err}</div>}
        </div>
      )}
    </span>
  );
}

// "Dostunu dəvət et" — share link + stats.
export function InviteCard() {
  const [d, setD] = useState(null);
  const [copied, setCopied] = useState(false);
  const site = useSiteSettings();
  useEffect(() => { req('/referral').then(setD).catch(() => {}); }, []);
  if (!d) return null;
  const link = `${window.location.origin}/?ref=${d.code}`;
  const text = `Maşınını Masinbaz.az-da pulsuz sat! Bu linklə qoşul, ilk elanın təsdiqlənəndə ${d.rules.invitee} bonus xal qazan: ${link}`;
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { window.prompt('Linki kopyalayın:', link); }
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: 'Masinbaz.az', text, url: link }); } catch { /* cancelled */ } } else copy();
  }
  return (
    <section className="inv">
      <div className="inv-head">
        <div>
          <h3>🎁 Dostunu dəvət et — <span>+{d.rules.inviter} xal</span></h3>
          <p className="small muted">Dostun linklə qoşulub ilk elanı təsdiqlənəndə sən <b>+{d.rules.inviter}</b>, o isə <b>+{d.rules.invitee}</b> xal alır. Ayda {d.rules.cap} dəvətə qədər.</p>
        </div>
        <div className="inv-stats">
          <div><b>{d.invited}</b><small>qoşulub</small></div>
          <div><b>{d.paid}</b><small>elan yerləşdirib</small></div>
          <div><b>+{d.earned}</b><small>qazanılıb</small></div>
        </div>
      </div>
      <div className="inv-link">
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
        <button className="btn btn-primary" onClick={copy}>{copied ? '✓ Kopyalandı' : 'Kopyala'}</button>
        <button className="btn btn-ghost" onClick={share}>Paylaş</button>
        {site['share.whatsapp'] && <a className="btn btn-ghost inv-wa" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
        {site['share.telegram'] && <a className="btn btn-ghost" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Telegram</a>}
      </div>
      {d.referred_by && <p className="small muted">Siz {d.referred_by} tərəfindən dəvət olunmusunuz — ilk elanınız təsdiqlənəndə +{d.rules.invitee} xal alacaqsınız.</p>}
    </section>
  );
}
