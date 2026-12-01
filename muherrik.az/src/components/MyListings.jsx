import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { fmtPrice, fmtKm } from '../format.js';
import CarImage, { thumbUrl } from './CarImage.jsx';
import './mylistings.css';
import PriceDialog from './PriceDialog.jsx';
import { InviteCard, PointsCard, PromoteButton, usePoints } from './Rewards.jsx';

// Owner dashboard ("Mənim elanlarım"): profile card + KPIs + listings with a journey timeline,
// market position and a completeness score with the next best action.

const STATUS = {
  pending: { label: 'Gözləmədə', cls: 'st-pending', icon: '⏳' },
  active: { label: 'Aktiv', cls: 'st-active', icon: '🟢' },
  sold: { label: 'Ləğv edilib', cls: 'st-sold', icon: '⊘' },
  expired: { label: 'Müddəti bitib', cls: 'st-expired', icon: '⌛' },
  rejected: { label: 'Rədd edilib', cls: 'st-rejected', icon: '✕' },
};
const TABS = [
  ['', 'Hamısı', null],
  ['pending', 'Gözləmədə', ['pending']],
  ['active', 'Aktiv', ['active']],
  ['expired', 'Müddəti bitmiş', ['expired']],
  ['cancelled', 'Ləğv edilmiş', ['sold']],
  ['rejected', 'Rədd edilmiş', ['rejected']],
];
const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
// active period: 1 month after approval → then status "expired"
const DAY = 864e5;
const daysLeft = (d) => Math.ceil((new Date(d) - Date.now()) / DAY);
const dateAz = (d) => new Date(d).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '👤';
const daysAgo = (d) => {
  const n = Math.floor((Date.now() - new Date(d)) / 864e5);
  return n <= 0 ? 'bu gün' : n === 1 ? 'dünən' : `${n} gün əvvəl`;
};

async function req(path, opts) {
  const res = await fetch('/api/me/listings' + path, { credentials: 'include', ...opts });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error || `Xəta baş verdi (HTTP ${res.status})`), { status: res.status });
  return d;
}

// What makes a listing convincing to buyers — and what to do next.
function quality(l) {
  const checks = [
    [(l.images?.length || 0) >= 5, 'Ən azı 5 şəkil əlavə edin — çoxşəkilli elanlara daha çox baxılır'],
    [(l.description || '').trim().length >= 80, 'Təsviri genişləndirin: servis tarixçəsi, vəziyyət, satış səbəbi'],
    [!!l.vin, 'VIN-kod əlavə edin — alıcı etibarı artır'],
    [(l.features?.length || 0) >= 3, 'Təchizatı qeyd edin (kamera, lyuk, dəri salon…)'],
    [!!l.power_hp, 'Mühərrikin gücünü göstərin'],
  ];
  const done = checks.filter(([ok]) => ok).length;
  return { pct: Math.round((done / checks.length) * 100), next: checks.find(([ok]) => !ok)?.[1] || null };
}

function Journey({ status }) {
  const bad = status === 'rejected';
  const steps = ['Göndərildi', 'Yoxlanılır', bad ? 'Rədd edildi' : 'Dərc olundu'];
  const pending = status === 'pending';
  const state = (i) => (i === 0 ? 'done' : i === 1 ? (pending ? 'now' : 'done') : pending ? '' : 'done');
  return (
    <ol className={'mj' + (bad ? ' bad' : '')} aria-label="Elanın mərhələsi">
      {steps.map((t, i) => {
        const s = state(i);
        return <li key={t} className={s}><i>{s === 'done' ? (bad && i === 2 ? '✕' : '✓') : i + 1}</i><span>{t}</span></li>;
      })}
    </ol>
  );
}

function Market({ m }) {
  if (!m) return <span className="mk mk-na" title="Müqayisə üçün kifayət qədər oxşar elan yoxdur">Bazar: məlumat azdır</span>;
  const d = m.diff_pct;
  const tone = d <= -7 ? 'good' : d >= 7 ? 'bad' : 'fair';
  const text = tone === 'good' ? `Bazardan ${Math.abs(d)}% ucuz` : tone === 'bad' ? `Bazardan ${d}% baha` : 'Bazar qiymətində';
  return <span className={'mk mk-' + tone} title={`Median ${nf(m.median_azn)} ₼ · ${m.n} oxşar elan`}>{text}</span>;
}

export default function MyListings() {
  const { user, ready, logout } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('');
  const [busy, setBusy] = useState(0);
  const [priceFor, setPriceFor] = useState(null); // listing whose price dialog is open

  const [points, loadPoints] = usePoints(!!user);
  const load = useCallback(() => { setErr(''); req('').then(setData).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { if (user) load(); }, [user, load]);

  const all = useMemo(() => data?.items || [], [data]);
  const kpi = useMemo(() => {
    const active = all.filter((l) => l.status === 'active');
    const priced = active.filter((l) => l.market);
    return {
      views: all.reduce((s, l) => s + (l.views || 0), 0),
      active: active.length,
      pending: all.filter((l) => l.status === 'pending').length,
      rejected: all.filter((l) => l.status === 'rejected').length,
      market: priced.length ? Math.round(priced.reduce((s, l) => s + l.market.diff_pct, 0) / priced.length) : null,
    };
  }, [all]);

  if (!ready) return <div className="empty">Yüklənir…</div>;
  if (!user) return <Navigate to="/giris?next=/elanlarim" replace />;

  async function act(l, kind) {
    const msg = kind === 'delete'
      ? `№${l.id} ${l.brand} ${l.model} elanı HƏMİŞƏLİK silinsin?`
      : `№${l.id} ${l.brand} ${l.model} elanı ləğv edilsin (məs. satılıb)? Elan saytdan götürüləcək.`;
    if (!window.confirm(msg)) return;
    setBusy(l.id); setErr('');
    try {
      await req(kind === 'delete' ? `/${l.id}` : `/${l.id}/sold`, { method: kind === 'delete' ? 'DELETE' : 'POST' });
      load();
    } catch (e) { setErr(e.message); } finally { setBusy(0); }
  }

  async function renew(l) {
    setBusy(l.id); setErr('');
    try {
      const d = await req(`/${l.id}/renew`, { method: 'POST' });
      setErr(''); load();
      window.alert(`✓ №${l.id} elanı ${dateAz(d.expires_at)} tarixinədək aktivdir.`);
    } catch (e) { setErr(e.message); } finally { setBusy(0); }
  }

  const covers = TABS.find(([k]) => k === tab)?.[2];
  const items = all.filter((l) => !covers || covers.includes(l.status));
  const countOf = (sts) => (sts ? all.filter((l) => sts.includes(l.status)).length : all.length);

  return (
    <div className="dash">
      {/* ---------- profile ---------- */}
      <aside className="dash-side">
        <div className="pcard">
          <div className="pcard-cover" />
          <div className="pcard-avatar">{initials(user.name)}</div>
          <h2>{user.name || 'Hesabım'}</h2>
          {user.email && <div className="muted small pcard-mail">{user.email}</div>}
          <span className="pcard-id"><b>ID</b> Teslahubs hesabı</span>
          <div className="pcard-stats">
            <div><b>{all.length}</b><small>elan</small></div>
            <div><b>{nf(kpi.views)}</b><small>baxış</small></div>
            <div><b>{kpi.active}</b><small>aktiv</small></div>
          </div>
          <Link to="/yeni-elan" className="btn btn-primary block">+ Yeni elan</Link>
        </div>
        <nav className="pnav">
          <Link to="/secilmisler">♡ Seçilmişlər</Link>
          <Link to="/muqayise">⇄ Müqayisə</Link>
          <Link to="/qiymetlendir">₼ Maşınım neçəyə gedər?</Link>
          <button type="button" onClick={logout}>↪ Çıxış</button>
        </nav>
      </aside>

      {/* ---------- main ---------- */}
      <section className="dash-main">
        {priceFor && <PriceDialog listing={priceFor} onClose={() => setPriceFor(null)} onSaved={() => load()} />}
        <header className="dash-head">
          <h1>Salam, {user.name?.split(' ')[0] || 'dost'} 👋</h1>
          <p className="muted">Elanlarınızın vəziyyəti və növbəti addımlar bir yerdə.</p>
        </header>

        <div className="kpis">
          <div className="kpi"><span>👁</span><div><b>{nf(kpi.views)}</b><small>ümumi baxış</small></div></div>
          <div className="kpi"><span>🟢</span><div><b>{kpi.active}</b><small>saytda aktiv</small></div></div>
          <div className="kpi"><span>⏳</span><div><b>{kpi.pending}</b><small>yoxlamada</small></div></div>
          <div className="kpi">
            <span>📊</span>
            <div>
              <b className={kpi.market == null ? '' : kpi.market <= -7 ? 'good' : kpi.market >= 7 ? 'bad' : ''}>
                {kpi.market == null ? '—' : kpi.market > 0 ? `+${kpi.market}%` : `${kpi.market}%`}
              </b>
              <small>bazara nisbətən</small>
            </div>
          </div>
        </div>

        <LimitBar />
        <PointsCard d={points} />
        <InviteCard />

        {err && <div className="my-err">{err}</div>}
        {data && tab !== 'rejected' && kpi.rejected > 0 && (
          <button type="button" className="my-alert" onClick={() => setTab('rejected')}>
            <span>⚠️</span><span><b>{kpi.rejected} elanınız rədd edilib.</b> Səbəbinə baxın, düzəldib yenidən yerləşdirin →</span>
          </button>
        )}

        <div className="seg dash-tabs" role="tablist">
          {TABS.map(([k, t, sts]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
              {t}<em>{data ? countOf(sts) : '…'}</em>
            </button>
          ))}
        </div>

        {!data ? (err ? null : <div className="empty">Yüklənir…</div>) : all.length === 0 ? (
          <div className="dash-empty">
            <div className="dash-empty-art">🚗💨</div>
            <h3>İlk elanınızı yerləşdirin</h3>
            <p className="muted">3 addım: maşın → texniki məlumat → qiymət. Moderasiyadan sonra saytda görünəcək.</p>
            <Link to="/yeni-elan" className="btn btn-primary">Elan yerləşdir</Link>
          </div>
        ) : items.length === 0 ? (
          <div className="empty">Bu bölmədə elan yoxdur.</div>
        ) : (
          <div className="lst">
            {items.map((l) => {
              const st = STATUS[l.status] || { label: l.status, cls: '', icon: '' };
              const q = quality(l);
              const live = l.status === 'active';
              return (
                <article key={l.id} className={'lc ' + st.cls}>
                  <div className="lc-media">
                    <CarImage src={l.images?.[0] && thumbUrl(l.images[0])} alt={`${l.brand} ${l.model}`} color={l.color || undefined} body={l.body} />
                    <span className={'lc-badge ' + st.cls}>{st.icon} {st.label}</span>
                    <span className="lc-photos">📷 {l.images?.length || 0}</span>
                  </div>

                  <div className="lc-info">
                    <div className="lc-row">
                      <h3>{l.brand} {l.model} <span className="muted">· {l.year}</span></h3>
                      <span className="muted small">№{l.id} · {daysAgo(l.created_at)}</span>
                    </div>
                    <div className="lc-price">{fmtPrice(l)} {live && <Market m={l.market} />}</div>
                    <div className="lc-meta">{fmtKm(l.mileage_km)} · {l.city}{live ? ` · 👁 ${l.views}` : ''}</div>

                    {['pending', 'active', 'rejected'].includes(l.status) && <Journey status={l.status} />}

                    {l.status === 'rejected' && (
                      <div className="my-reason">
                        <div className="my-reason-h">❌ Rədd səbəbi</div>
                        <p>{l.reject_reason || 'Moderator səbəb göstərməyib.'}</p>
                        <small>Səbəbi aradan qaldırıb elanı yenidən yerləşdirə bilərsiniz.</small>
                      </div>
                    )}
                    {l.status === 'sold' && <div className="lc-note">Elan sizin tərəfinizdən ləğv edilib və saytda göstərilmir.</div>}
                    {l.status === 'expired' && (
                      <div className="lc-note lc-expired">⌛ Elanın 1 aylıq müddəti {l.expires_at ? dateAz(l.expires_at) + ' tarixində ' : ''}bitib və saytda göstərilmir. Maşın hələ satılmayıbsa, daha 1 ay aktivləşdirin — yenidən yoxlamaya getmir.</div>
                    )}
                    {live && l.expires_at && (() => {
                      const n = daysLeft(l.expires_at);
                      return <div className={'lc-exp' + (n <= 3 ? ' soon' : '')}>⏳ {n <= 0 ? 'bu gün bitir' : `${n} gün qalıb`} · {dateAz(l.expires_at)} tarixinədək aktivdir</div>;
                    })()}
                  </div>

                  <div className="lc-side">
                    <div className="qring" style={{ '--p': q.pct }} title="Elanın tamlığı">
                      <b>{q.pct}%</b><small>tamlıq</small>
                    </div>
                    {q.next && l.status !== 'sold' && <p className="lc-tip">💡 {q.next}</p>}
                    <div className="lc-actions">
                      {live && <Link to={`/elan/${l.id}`} className="btn btn-ghost">Bax</Link>}
                      {['pending', 'active'].includes(l.status) && <button type="button" className="btn btn-ghost" onClick={() => setPriceFor(l)}>₼ Qiyməti dəyiş</button>}
                      {['pending', 'active', 'rejected'].includes(l.status) && <Link to={`/elan/${l.id}/redakte`} className="btn btn-ghost">✏️ Redaktə</Link>}
                      {live && <PromoteButton l={l} points={points} onDone={() => { load(); loadPoints(); }} />}
                      {(l.status === 'expired' || (live && l.expires_at && daysLeft(l.expires_at) <= 3)) && (
                        <button type="button" className="btn btn-primary" disabled={busy === l.id} onClick={() => renew(l)}>{l.status === 'expired' ? '🔄 Daha 1 ay aktivləşdir' : '🔄 1 ay uzat'}</button>
                      )}
                      {live && <button className="btn btn-ghost" disabled={busy === l.id} onClick={() => act(l, 'sold')}>⊘ Ləğv et</button>}
                      <button className="btn btn-ghost lc-del" disabled={busy === l.id} onClick={() => act(l, 'delete')}>🗑 Sil</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// "Bu gün 1/2 elan · yoxlamada 1/3 · aktiv 3/10" — users see their quotas before hitting them.
function LimitBar() {
  const [d, setD] = useState(null);
  useEffect(() => { fetch('/api/me/limits', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {}); }, []);
  if (!d) return null;
  const { limits: l, usage: u } = d;
  const perDay = u.fresh ? l['listing.per_day_new'] : l['listing.per_day'];
  const items = [
    ['Bu gün yerləşdirilib', u.created_24h, perDay],
    ['Yoxlamada', u.pending, l['listing.max_pending']],
    ['Aktiv + yoxlamada', u.open, l['listing.max_open']],
  ];
  return (
    <div className="lim-bar" title="Fırıldaqçılığın qarşısını almaq üçün limitlər">
      {items.map(([t, n, m]) => (
        <span key={t} className={n >= m ? 'full' : ''}>{t}: <b>{n}/{m}</b></span>
      ))}
      {u.fresh && <span className="muted small">Yeni hesablar üçün limit ilk 7 gün azdır</span>}
    </div>
  );
}
