import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import { fmtPrice, fmtKm } from './CarCard.jsx';
import './admin.css';
import { refreshSiteSettings } from '../siteSettings.js';
import Pager, { useLimit } from './Pager.jsx';
import { resetCreditConfig } from '../credit.js';
import { useLayout } from '../layout.js';
import DesignEditor from './DesignEditor.jsx';

import { getAdminToken as getToken, setAdminToken as setToken, useAdminSession } from '../adminSession.js';

async function adminReq(path, opts = {}) {
  const res = await fetch('/api/admin' + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken(), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.fields ? Object.values(data.fields)[0] : data.error || res.statusText), { status: res.status });
  return data;
}

function Login({ onDone }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
      const d = await res.json().catch(() => ({}));
      if (res.status === 404) throw new Error('Admin paneli serverdə aktiv deyil (ADMIN_USERNAME / ADMIN_PASSWORD təyin olunmayıb)');
      if (!res.ok) throw new Error(d.error || 'Giriş alınmadı');
      setToken(d.token); onDone();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }
  return (
    <form className="adm-login" onSubmit={submit}>
      <h1>Moderasiya</h1>
      <label>İstifadəçi adı<input autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} autoFocus /></label>
      <label>Şifrə<input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
      {err && <div className="adm-err">{err}</div>}
      <button className="btn btn-primary block" disabled={busy || !u || !p}>{busy ? 'Yoxlanılır…' : 'Daxil ol'}</button>
    </form>
  );
}

function completeness(l) {
  const c = [(l.images?.length || 0) >= 5, (l.description || '').trim().length >= 80, !!l.vin, (l.features?.length || 0) >= 3, !!l.power_hp];
  return Math.round((c.filter(Boolean).length / c.length) * 100);
}

function Item({ l, status, onDone, checked, onToggle, onUser, onHistory }) {
  const a = l.admin || {};
  const [promo, setPromo] = useState({ vip: !!l.is_vip, premium: !!l.is_premium });
  async function togglePromo(k) {
    setBusy(true); setErr('');
    try {
      const r = await adminReq(`/listings/${l.id}/promo`, { method: 'POST', body: JSON.stringify({ [k]: !promo[k] }) });
      setPromo({ vip: r.is_vip, premium: r.is_premium });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState(0);

  async function remove() {
    const imported = l.seller?.phone === '+994000000000';
    const msg = `№${l.id} ${l.brand} ${l.model} elanı və şəkilləri HƏMİŞƏLİK silinsin?`
      + (imported ? '\n\nDiqqət: bu turbo.az idxalıdır — növbəti idxalda yenidən gələ bilər.' : '');
    if (!window.confirm(msg)) return;
    setBusy(true); setErr('');
    try {
      await adminReq(`/listings/${l.id}`, { method: 'DELETE' });
      onDone(l.id);
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  async function act(kind) {
    setBusy(true); setErr('');
    try {
      await adminReq(`/listings/${l.id}/${kind}`, { method: 'POST', body: JSON.stringify(kind === 'reject' ? { reason } : {}) });
      onDone(l.id);
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <article className={'adm-item' + (checked ? ' sel' : '')}>
      <label className="adm-check" title="Seç"><input type="checkbox" checked={checked} onChange={() => onToggle(l.id)} /></label>
      <div className="adm-photos">
        {l.images.length ? (
          <>
            <a href={l.images[photo]} target="_blank" rel="noreferrer"><img src={l.images[photo]} alt="" /></a>
            {l.images.length > 1 && (
              <div className="adm-thumbs">
                {l.images.map((u, i) => <button key={u} className={i === photo ? 'on' : ''} onClick={() => setPhoto(i)}><img src={u} alt="" /></button>)}
              </div>
            )}
          </>
        ) : <div className="adm-nophoto">Şəkil yoxdur</div>}
      </div>
      <div className="adm-body">
        <div className="adm-head">
          <h3>{l.brand} {l.model}, {l.year}</h3>
          <b>{fmtPrice(l)}</b>
        </div>
        <div className="muted small">№{l.id} · {new Date(l.created_at).toLocaleString('az-AZ')} · {l.city}</div>
        <div className="adm-specs">
          <span>{fmtKm(l.mileage_km)}</span><span>{bodies[l.body] || l.body}</span><span>{fuels[l.fuel] || l.fuel}</span>
          <span>{gearboxes[l.gearbox] || l.gearbox}</span>{l.engine_l && <span>{l.engine_l} L</span>}{l.vin && <span>VIN {l.vin}</span>}
        </div>
        <div className="adm-promo">
          <button type="button" className={'pill' + (promo.vip ? ' on vip' : '')} aria-pressed={promo.vip} disabled={busy} onClick={() => togglePromo('vip')}>⭐ VIP</button>
          <button type="button" className={'pill' + (promo.premium ? ' on prem' : '')} aria-pressed={promo.premium} disabled={busy} onClick={() => togglePromo('premium')}>💎 Premium</button>
          <span className="muted small">yalnız admin təyin edir</span>
        </div>
        <div className="adm-chips">
          {a.seats && <span>💺 {a.seats} yer</span>}
          {a.availability === 'order' && <span>📦 Sifarişlə</span>}
          {a.for_parts && <span className="warn">⚠ Qəzalı</span>}
          {l.has_damage && <span className="warn">Vuruğu var</span>}
          {a.is_painted && <span>Rənglənib</span>}
          <span className={'q q' + Math.round(completeness(l) / 25)}>Tamlıq {completeness(l)}%</span>
        </div>
        {l.description && <p className="adm-desc">{l.description}</p>}

        <div className="adm-owner">
          <div className="adm-owner-av">{(a.owner_name || l.seller?.name || '?')[0]?.toUpperCase()}</div>
          <div className="adm-owner-body">
            {a.imported ? <b>turbo.az idxalı</b> : (
              <button type="button" className="link" onClick={() => onUser?.({ id: a.owner_id, name: a.owner_name || a.owner_email || `#${a.owner_id}` })}
                title="Bu istifadəçinin bütün elanları">{a.owner_name || '—'}</button>
            )}
            {a.owner_identity && <span className="adm-idb" title={a.owner_identity}>ID</span>}
            <div className="muted small">
              {[a.owner_email, l.seller?.phone && <a key="t" href={'tel:' + l.seller.phone}>{l.seller.phone}</a>].filter(Boolean).reduce((acc, x, i) => (i ? [...acc, ' · ', x] : [x]), [])}
              {l.seller?.name && l.seller.name !== a.owner_name && <> · əlaqə: {l.seller.name}</>}
            </div>
          </div>
          <button type="button" className="adm-hist" onClick={() => onHistory?.(l.id)} title="Bu elanın tarixçəsi">🕘 Tarixçə</button>
        </div>

        {l.status === 'rejected' && (
          <div className="adm-reason"><b>Rədd səbəbi:</b> {l.reject_reason || '—'}</div>
        )}
        {a.moderated_at && (
          <div className="muted small">Moderasiya: {a.moderated_by || '—'} · {new Date(a.moderated_at).toLocaleString('az-AZ')}</div>
        )}

        {(status === 'pending' || status === 'rejected') && (
          rejecting ? (
            <div className="adm-reject">
              <textarea rows="2" placeholder="Səbəb (satıcıya göstəriləcək): məs. şəkillər maşına aid deyil" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
              <div className="adm-actions">
                <button className="btn btn-ghost" onClick={() => setRejecting(false)} disabled={busy}>Ləğv et</button>
                <button className="btn btn-danger" onClick={() => act('reject')} disabled={busy || !reason.trim()}>Rədd et</button>
              </div>
            </div>
          ) : (
            <div className="adm-actions">
              {status === 'pending' && <button className="btn btn-ghost" onClick={() => setRejecting(true)} disabled={busy}>✕ Rədd et</button>}
              <button className="btn btn-primary" onClick={() => act('approve')} disabled={busy}>✓ Təsdiqlə</button>
            </div>
          )
        )}
        <div className="adm-foot">
          {status === 'active' ? <Link className="link" to={`/elan/${l.id}`}>Saytda bax →</Link> : <span />}
          <button className="adm-del" onClick={remove} disabled={busy} title="Elanı həmişəlik sil">🗑 Sil</button>
        </div>
        {err && <div className="adm-err">{err}</div>}
      </div>
    </article>
  );
}

const SOURCES = [['own', 'Saytdan'], ['imported', 'turbo.az'], ['', 'Hamısı']];
const TABS = [['pending', 'Gözləyir'], ['active', 'Təsdiqlənib'], ['rejected', 'Rədd edilib'], ['sold', 'Ləğv edilmiş']];

const BULK_LABEL = { approve: 'təsdiqlənsin', reject: 'ləğv edilsin', delete: 'HƏMİŞƏLİK silinsin' };

function BulkBar({ ids, status, onDone, onClear }) {
  const [mode, setMode] = useState(''); // '' | 'reject'
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!ids.length) { setMode(''); setErr(''); } }, [ids.length]);
  if (!ids.length) return null;

  async function run(action) {
    if (action !== 'reject' && !window.confirm(`Seçilmiş ${ids.length} elan ${BULK_LABEL[action]}?`)) return;
    setBusy(true); setErr('');
    try {
      const r = await adminReq('/listings/bulk', { method: 'POST', body: JSON.stringify({ ids, action, reason }) });
      setMode(''); setReason('');
      onDone(r);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="adm-bulk">
      <b>{ids.length} seçilib</b>
      <button className="link" onClick={onClear} disabled={busy}>Seçimi təmizlə</button>
      <span className="adm-bulk-sp" />
      {mode === 'reject' ? (
        <>
          <input placeholder="Ləğv səbəbi (məs. dublikat, spam)" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <button className="btn btn-ghost" onClick={() => setMode('')} disabled={busy}>Geri</button>
          <button className="btn btn-danger" onClick={() => run('reject')} disabled={busy || !reason.trim()}>Ləğv et</button>
        </>
      ) : (
        <>
          {(status === 'pending' || status === 'rejected') && <button className="btn btn-primary" onClick={() => run('approve')} disabled={busy}>✓ Təsdiqlə</button>}
          {(status === 'pending' || status === 'active') && <button className="btn btn-ghost" onClick={() => setMode('reject')} disabled={busy}>⊘ Ləğv et</button>}
          <button className="btn btn-danger" onClick={() => run('delete')} disabled={busy}>🗑 Sil</button>
        </>
      )}
      {err && <div className="adm-err adm-bulk-err">{err}</div>}
    </div>
  );
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(!!getToken());
  const adminOn = useAdminSession();
  useEffect(() => { if (!adminOn) { setAuthed(false); setData(null); } }, [adminOn]); // logged out from the header
  const [status, setStatus] = useState('pending');
  const [source, setSource] = useState('own'); // default: hide turbo.az imports
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('listings', 20);
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState({});
  const [err, setErr] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const [notice, setNotice] = useState('');
  // ?bolme=dizayn opens a section directly (e.g. coming back from the design preview tab)
  const [section, setSection] = useState(() => ({ dizayn: 'design' }[new URLSearchParams(window.location.search).get('bolme')] || 'listings'));
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  useEffect(() => { const t = setTimeout(() => setQd(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const [userF, setUserF] = useState(null); // { id, name } — listings of one user
  const [logF, setLogF] = useState({});      // journal filter, e.g. { listing_id }

  const logout = useCallback(() => { setToken(''); setAuthed(false); setData(null); }, []);

  const load = useCallback(async () => {
    setErr('');
    try {
      const uq = userF ? `&user_id=${userF.id}` : '';
      const [d, c] = await Promise.all([
        adminReq(`/listings?status=${status}&source=${userF ? '' : source}&page=${page}&limit=${limit}&q=${encodeURIComponent(qd)}${uq}`),
        adminReq(`/counts?source=${userF ? '' : source}${uq}`),
      ]);
      setData(d); setCounts(c); setSel(new Set());
    } catch (e) {
      if (e.status === 401) logout(); else setErr(e.message);
    }
  }, [status, source, page, limit, qd, userF, logout]);

  useEffect(() => { if (authed && section === 'listings') load(); }, [authed, section, load]);
  const showUser = (u) => { setUserF(u); setSection('listings'); setStatus('pending'); setPage(1); setData(null); };
  const showHistory = (listingId) => { setLogF({ listing_id: listingId }); setSection('log'); };

  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pageIds = data?.items.map((x) => x.id) || [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => sel.has(id));
  const toggleAll = () => setSel(allOnPage ? new Set() : new Set(pageIds));
  const bulkDone = (r) => {
    const verb = { approve: 'təsdiqləndi', reject: 'ləğv edildi', delete: 'silindi' }[r.action];
    setNotice(`${r.affected} elan ${verb}` + (r.affected < r.requested ? ` (${r.requested - r.affected} elan bu əməliyyata uyğun statusda deyildi)` : ''));
    load();
  };

  const removed = (id) => {
    setData((d) => ({ ...d, items: d.items.filter((x) => x.id !== id), total: d.total - 1 }));
    load();
  };

  return (
    <div className="adm">
      <div className="adm-top">
        <h1 className="page-title">İdarəetmə</h1>
        <button className="btn btn-ghost" onClick={logout}>Çıxış</button>
      </div>
      <nav className="adm-nav">
        {[['listings', '📋 Elanlar'], ['users', '👥 İstifadəçilər'], ['fraud', '🛡 Fraud'], ['credit', '💳 Kredit'], ['ads', '📢 Reklam'], ['design', '🎨 Dizayn'], ['logs', '🧯 Loglar'], ['settings', '⚙️ Ayarlar'], ['log', '🕘 Jurnal']].map(([k, t]) => (
          <button key={k} className={section === k ? 'on' : ''} onClick={() => { setSection(k); if (k === 'log') setLogF({}); }}>{t}</button>
        ))}
      </nav>
      {section === 'users' && <UsersView onOpen={showUser} onLog={(id) => { setLogF({ user_id: id }); setSection('log'); }} />}
      {section === 'settings' && <SettingsView onDesign={() => setSection('design')} />}
      {section === 'design' && <DesignEditor />}
      {section === 'logs' && <LogsView />}
      {section === 'credit' && <CreditAdmin />}
      {section === 'ads' && <BannersAdmin />}
      {section === 'fraud' && <FraudView onLog={(id) => { setLogF({ user_id: id }); setSection('log'); }} />}
      {section === 'log' && <JournalView filter={logF} setFilter={setLogF} onUser={showUser} />}
      {section === 'listings' && <>
      {userF && (
        <div className="adm-userf">👤 <b>{userF.name}</b> istifadəçisinin elanları
          <button className="link" onClick={() => { setUserF(null); setPage(1); setData(null); }}>× filtri sil</button>
        </div>
      )}
      <div className="adm-search">
        <input placeholder="Axtar: №190, marka/model, satıcı adı və ya e-poçt" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {!userF && <div className="seg adm-source">
        {SOURCES.map(([k, t]) => (
          <button key={k} className={source === k ? 'active' : ''} onClick={() => { setSource(k); setPage(1); setData(null); }}>{t}</button>
        ))}
      </div>}
      <div className="adm-tabs">
        {TABS.map(([k, t]) => (
          <button key={k} className={status === k ? 'on' : ''} onClick={() => { setStatus(k); setPage(1); setData(null); }}>
            {t} <span className="badge">{counts[k] ?? '…'}</span>
          </button>
        ))}
        <button className="adm-refresh" onClick={load} title="Yenilə">↻</button>
      </div>
      {err && <div className="adm-err">{err}</div>}
      {notice && <div className="adm-notice" onClick={() => setNotice('')}>{notice} ✕</div>}
      {data?.items.length > 0 && (
        <label className="adm-all"><input type="checkbox" checked={allOnPage} onChange={toggleAll} /> Bu səhifədəkilərin hamısını seç ({pageIds.length})</label>
      )}
      <BulkBar ids={[...sel]} status={status} onDone={bulkDone} onClear={() => setSel(new Set())} />
      {!data ? <div className="empty">Yüklənir…</div>
        : data.items.length === 0 ? <div className="empty">{status === 'pending' ? '🎉 Gözləyən elan yoxdur' : 'Elan yoxdur'}</div>
        : data.items.map((l) => <Item key={l.id} l={l} status={status} onDone={removed} checked={sel.has(l.id)} onToggle={toggle} onUser={showUser} onHistory={showHistory} />)}
      {data && <Pager page={page} total={data.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
      </>}
    </div>
  );
}

// ---------- İstifadəçilər ----------
const ST_LABEL = { pending: ['Gözləyir', 'p'], active: ['Aktiv', 'a'], rejected: ['Rədd', 'r'], sold: ['Ləğv', 's'] };
const when = (d) => (d ? new Date(d).toLocaleString('az-AZ', { dateStyle: 'short', timeStyle: 'short' }) : '—');

function UsersView({ onOpen, onLog }) {
  const [limUser, setLimUser] = useState(null);
  const [q, setQ] = useState('');
  const [qd, setQd] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('users', 30);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setQd(q.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    setErr('');
    adminReq(`/users?q=${encodeURIComponent(qd)}&page=${page}&limit=${limit}`).then(setD).catch((e) => setErr(e.message));
  }, [qd, page, limit, tick]);

  async function remove(u) {
    const who = u.name || u.email || u.phone || `#${u.id}`;
    const lines = [`"${who}" istifadəçisi HƏMİŞƏLİK silinsin?`];
    if (u.total) lines.push(`Onunla birlikdə ${u.total} elanı və şəkilləri də silinəcək.`);
    if (u.identity_user_id) lines.push('Qeyd: Teslahubs ID hesabı qalır — yenidən daxil olsa, boş profil yaranacaq. Girişi tam bağlamaq üçün hesabı identity panelində deaktiv edin.');
    if (!window.confirm(lines.join('\n\n'))) return;
    setBusy(u.id); setErr(''); setMsg('');
    try {
      const r = await adminReq(`/users/${u.id}`, { method: 'DELETE' });
      setMsg(`"${who}" silindi` + (r.listings ? ` (${r.listings} elan ilə birlikdə)` : ''));
      setTick((t) => t + 1);
    } catch (e) { setErr(e.message); } finally { setBusy(0); }
  }
  return (
    <div>
      {limUser && <UserLimits u={limUser} onClose={() => setLimUser(null)} />}
      <Broadcast />
      <div className="adm-search"><input placeholder="Ad, e-poçt və ya telefon" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <div className="adm-err">{err}</div>}
      {msg && <div className="adm-notice" onClick={() => setMsg('')}>{msg} ✕</div>}
      {!d ? <div className="empty">Yüklənir…</div> : d.items.length === 0 ? <div className="empty">İstifadəçi tapılmadı</div> : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>İstifadəçi</th><th>Elanlar</th><th>Qeydiyyat</th><th>Son giriş</th><th /></tr></thead>
            <tbody>
              {d.items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="adm-u">
                      <span className="adm-owner-av">{(u.name || u.email || '?')[0]?.toUpperCase()}</span>
                      <div>
                        <b>{u.name || '—'}</b> {u.identity_user_id && <span className="adm-idb" title={u.identity_user_id}>ID</span>}
                        <div className="muted small">{[u.email, u.phone].filter(Boolean).join(' · ') || `#${u.id}`}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="adm-ucounts">
                      {u.total === 0 ? <span className="muted small">—</span> : Object.entries(ST_LABEL).map(([k, [t, c]]) => u.counts?.[k] ? <span key={k} className={'uc uc-' + c}>{t} {u.counts[k]}</span> : null)}
                    </div>
                  </td>
                  <td className="small">{when(u.created_at)}</td>
                  <td className="small">{when(u.last_login_at)}</td>
                  <td className="adm-uact">
                    <button className="btn btn-ghost" disabled={!u.total} onClick={() => onOpen({ id: u.id, name: u.name || u.email || `#${u.id}` })}>Elanları</button>
                    <button className="btn btn-ghost" onClick={() => onLog(String(u.id))}>Jurnal</button>
                    <button className="btn btn-ghost" onClick={() => setLimUser(u)}>Limitlər</button>
                    <button className="btn btn-ghost adm-udel" disabled={busy === u.id} onClick={() => remove(u)} title="İstifadəçini sil">🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d && <Pager page={page} total={d.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
    </div>
  );
}

// ---------- Jurnal ----------
const ACTIONS = {
  'listing.create': ['📝', 'Elan yerləşdirdi', 'c'], 'listing.approve': ['✓', 'Təsdiqlədi', 'a'], 'listing.reject': ['✕', 'Rədd etdi', 'r'],
  'listing.cancel': ['⊘', 'Ləğv etdi', 's'], 'listing.delete': ['🗑', 'Sildi', 'r'], 'user.login': ['↪', 'Daxil oldu', 'n'], 'listing.edit': ['✏️', 'Elanı redaktə etdi', 'c'], 'listing.promo': ['⭐', 'VIP/Premium dəyişdi', 'a'], 'user.delete': ['🗑', 'İstifadəçini sildi', 'r'], 'admin.login': ['🔑', 'Admin girişi', 'n'],
};

function JournalView({ filter, setFilter, onUser }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('journal', 50);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const key = JSON.stringify(filter);
  useEffect(() => setPage(1), [key]);
  useEffect(() => {
    setErr('');
    const qs = new URLSearchParams({ ...filter, page: String(page), limit: String(limit) }).toString();
    adminReq(`/activity?${qs}`).then(setD).catch((e) => setErr(e.message));
  }, [key, page, limit]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (k, v) => setFilter((f) => { const n = { ...f }; v ? (n[k] = v) : delete n[k]; return n; });
  return (
    <div>
      <div className="adm-logf">
        <select value={filter.kind || ''} onChange={(e) => put('kind', e.target.value)} aria-label="Kim">
          <option value="">Hamı</option><option value="admin">Admin</option><option value="user">İstifadəçilər</option>
        </select>
        <select value={filter.action || ''} onChange={(e) => put('action', e.target.value)} aria-label="Əməliyyat">
          <option value="">Bütün əməliyyatlar</option>
          {Object.entries(ACTIONS).map(([k, [, t]]) => <option key={k} value={k}>{t}</option>)}
        </select>
        {filter.listing_id && <span className="adm-fchip">Elan №{filter.listing_id} <button onClick={() => put('listing_id', '')}>×</button></span>}
        {filter.user_id && <span className="adm-fchip">İstifadəçi #{filter.user_id} <button onClick={() => put('user_id', '')}>×</button></span>}
        <span className="muted small">{d ? `${d.total} qeyd` : ''}</span>
      </div>
      {err && <div className="adm-err">{err}</div>}
      {!d ? <div className="empty">Yüklənir…</div> : d.items.length === 0 ? <div className="empty">Qeyd yoxdur</div> : (
        <ol className="adm-log">
          {d.items.map((e) => {
            const [ic, label, tone] = ACTIONS[e.action] || ['•', e.action, 'n'];
            const det = e.details || {};
            return (
              <li key={e.id} className={'lg lg-' + tone}>
                <span className="lg-ic">{ic}</span>
                <div className="lg-body">
                  <div>
                    {e.actor_kind === 'user'
                      ? <button className="link" onClick={() => onUser({ id: +e.actor_id, name: e.actor_name || `#${e.actor_id}` })}>{e.actor_name || `#${e.actor_id}`}</button>
                      : <b>{e.actor_name || 'admin'}</b>}
                    {' '}<span className={'lg-kind k-' + e.actor_kind}>{e.actor_kind === 'admin' ? 'admin' : 'istifadəçi'}</span>
                    {' '}{label.toLowerCase()}
                    {e.listing_id && <> — <button className="link" onClick={() => put('listing_id', String(e.listing_id))}>№{e.listing_id}{e.listing ? ` ${e.listing}` : ' (silinib)'}</button></>}
                  </div>
                  {e.action === 'user.delete' && (
                    <div className="muted small">{[det.name, det.email, det.phone].filter(Boolean).join(' · ') || `#${det.user_id}`}{det.listings ? ` · ${det.listings} elan` : ''}</div>
                  )}
                  {e.action === 'listing.promo' && <div className="muted small">VIP: {det.vip ? 'bəli' : 'xeyr'} · Premium: {det.premium ? 'bəli' : 'xeyr'}</div>}
                  {e.action === 'listing.edit' && det.status && <div className="muted small">Yeni status: {det.status === 'active' ? 'aktiv (yalnız qiymət)' : 'yenidən yoxlamada'}</div>}
                  {(det.reason || det.bulk || det.price || det.ip) && (
                    <div className="muted small">
                      {det.reason && <>Səbəb: “{det.reason}” </>}
                      {det.bulk && <>· toplu əməliyyat </>}
                      {det.price && <>· {det.price} {det.currency || 'AZN'} </>}
                      {det.ip && <>· IP {det.ip}</>}
                    </div>
                  )}
                </div>
                <time className="muted small" dateTime={e.at}>{when(e.at)}</time>
              </li>
            );
          })}
        </ol>
      )}
      {d && <Pager page={page} total={d.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
    </div>
  );
}

// ---------- Fraud / spam ----------
// "23 saat qalıb" / "5 gün qalıb" / "müddətsiz"
function left(until) {
  if (!until) return 'müddətsiz';
  const h = (new Date(until) - Date.now()) / 3600000;
  if (h <= 0) return 'bitir';
  return h >= 48 ? `${Math.ceil(h / 24)} gün qalıb` : h >= 1 ? `${Math.ceil(h)} saat qalıb` : `${Math.ceil(h * 60)} dəq qalıb`;
}

const KIND = {
  'chat.ban': ['Avtomatik qadağa', 0],
  'limit.listing.per_day': ['Gündəlik elan limiti', 3], 'limit.listing.per_day_new': ['Yeni hesab elan limiti', 3],
  'limit.listing.max_open': ['Aktiv elan limiti', 1], 'limit.listing.max_pending': ['Yoxlamada elan limiti', 2],
  'limit.listing.edits_per_day': ['Redaktə limiti', 2], 'limit.upload.per_hour': ['Şəkil yükləmə limiti', 3],
  'limit.chat.msgs_per_min': ['Mesaj sürəti limiti', 3],
  'chat.report': ['Şikayət', 10], 'chat.mass': ['Kütləvi eyni mesaj', 8], 'chat.link': ['Link göndərmə', 6],
  'chat.flood': ['Çox satıcıya yazma', 4], 'chat.duplicate': ['Təkrar mesaj', 2], 'chat.unanswered': ['Cavabsız ard-arda', 2],
  'chat.empty': ['Boş/mənasız mesaj', 1],
};

function FraudView({ onLog }) {
  const [days, setDays] = useState(7);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('fraud', 25);
  const [evPage, setEvPage] = useState(1);
  const [evTotal, setEvTotal] = useState(0);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);
  const [ev, setEv] = useState([]);
  const [tick, setTick] = useState(0);
  useEffect(() => { setErr(''); adminReq(`/fraud?days=${days}&page=${page}&limit=${limit}`).then(setD).catch((e) => setErr(e.message)); }, [days, page, limit, tick]);
  useEffect(() => { setEvPage(1); }, [open]);
  useEffect(() => {
    if (open) adminReq(`/users/${open}/fraud?page=${evPage}&limit=20`).then((r) => { setEv(r.items); setEvTotal(r.total); }).catch(() => setEv([]));
  }, [open, evPage]);

  async function restrict(u, what, on) {
    let reason = '';
    let days = 0;
    if (on) {
      reason = window.prompt(what === 'block' ? 'Hesab tam bloklansın (elanları gizlədilir). Səbəb:' : 'Yazışma qadağası. Səbəb:', 'spam');
      if (reason === null) return;
      if (what === 'chat') {
        const d = window.prompt('Neçə gün? (1, 7, 30 … — 0 = müddətsiz)', '1');
        if (d === null) return;
        days = Math.max(0, Math.min(365, parseInt(d, 10) || 0));
      }
    }
    try { await adminReq(`/users/${u.id}/restrict`, { method: 'POST', body: JSON.stringify({ what, on, reason, days }) }); setTick((t) => t + 1); }
    catch (e) { setErr(e.message); }
  }
  async function gift(u) {
    const v = window.prompt(`${u.name || '#' + u.id} — neçə xal? (mənfi = geri al)`, '100');
    if (!v) return;
    const note = window.prompt('Qeyd (istifadəçi görəcək):', 'Kampaniya') || '';
    try { await adminReq(`/users/${u.id}/points`, { method: 'POST', body: JSON.stringify({ delta: Number(v), note }) }); setTick((t) => t + 1); }
    catch (e) { setErr(e.message); }
  }
  const risk = (s) => (s >= 30 ? 'hi' : s >= 10 ? 'mid' : 'lo');
  return (
    <div>
      <div className="adm-search fr-head">
        <span className="muted small">Boş, təkrar, kütləvi, linkli mesajlar və şikayətlər avtomatik qeydə alınır. 24 saatda 5 ciddi pozuntu və ya 3 fərqli şikayət → avtomatik yazışma qadağası: 1-ci dəfə 24 saat, 2-ci 7 gün, 3-cü (30 gün ərzində) müddətsiz.</span>
        <select value={days} onChange={(e) => { setDays(Number(e.target.value)); setPage(1); }}>
          <option value={1}>Son 24 saat</option><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option>
        </select>
      </div>
      {err && <div className="adm-err">{err}</div>}
      {!d ? <div className="empty">Yüklənir…</div> : d.items.length === 0 ? <div className="empty">✅ Şübhəli fəaliyyət yoxdur</div> : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>İstifadəçi</th><th>Risk</th><th>Pozuntular</th><th>Status</th><th>Xal</th><th /></tr></thead>
            <tbody>
              {d.items.map((u) => (
                <Fragment key={u.id}>
                  <tr>
                    <td><b>{u.name || '—'}</b><div className="muted small">{u.email || `#${u.id}`} · qeydiyyat {when(u.created_at)}</div></td>
                    <td><span className={'fr-score ' + risk(u.score)}>{u.score}</span></td>
                    <td><div className="adm-ucounts">
                      {Object.entries(u.kinds || {}).map(([k, n]) => <span key={k} className="uc" title={k}>{KIND[k]?.[0] || k} ×{n}</span>)}
                      {u.reports > 0 && <span className="uc uc-r">şikayətçi: {u.reports}</span>}
                    </div></td>
                    <td className="small">
                      {u.blocked_at ? <span className="uc uc-r">⛔ bloklanıb</span> : u.chat_banned_at ? <span className="uc uc-p" title={u.chat_ban_until ? when(u.chat_ban_until) : ''}>🔇 yazışma qadağası · {left(u.chat_ban_until)}</span> : <span className="muted">aktiv</span>}
                      {u.block_reason && <div className="muted">{u.block_reason}</div>}
                    </td>
                    <td>{u.points}</td>
                    <td className="adm-uact">
                      <button className="btn btn-ghost" onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? 'Gizlət' : 'Hadisələr'}</button>
                      <button className="btn btn-ghost" onClick={() => restrict(u, 'chat', !u.chat_banned_at)}>{u.chat_banned_at ? '🔊 Qadağanı götür' : '🔇 Yazışmanı bağla'}</button>
                      <button className="btn btn-ghost adm-udel" onClick={() => restrict(u, 'block', !u.blocked_at)}>{u.blocked_at ? 'Blokdan çıxar' : '⛔ Blokla'}</button>
                      <button className="btn btn-ghost" onClick={() => gift(u)}>± Xal</button>
                      <button className="btn btn-ghost" onClick={() => onLog(String(u.id))}>Jurnal</button>
                    </td>
                  </tr>
                  {open === u.id && (
                    <tr><td colSpan={6}>
                      <div className="fr-ev">
                        {ev.length === 0 ? <span className="muted small">Hadisə yoxdur</span> : ev.map((e) => (
                          <div key={e.id}><span className="muted small">{when(e.at)}</span> <b>{KIND[e.kind]?.[0] || e.kind}</b>
                            {e.detail?.text && <q>{e.detail.text}</q>}{e.detail?.reason && <em> səbəb: {e.detail.reason}</em>}</div>
                        ))}
                        <Pager compact page={evPage} total={evTotal} limit={20} onPage={setEvPage} />
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d && <Pager page={page} total={d.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} sizes={[10, 25, 50, 100]} />}
    </div>
  );
}

// ---------- 📢 announcement to all users ----------
function Broadcast() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', body: '', link: '' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!window.confirm(`"${f.title}" bütün istifadəçilərə göndərilsin?`)) return;
    setBusy(true); setMsg('');
    try {
      const r = await adminReq('/notify', { method: 'POST', body: JSON.stringify(f) });
      setMsg(`✓ ${r.sent} istifadəçiyə göndərildi`); setF({ title: '', body: '', link: '' }); setOpen(false);
    } catch (e2) { setMsg(e2.message); } finally { setBusy(false); }
  }
  if (!open) return <div className="adm-bc-row"><button className="btn btn-ghost" onClick={() => setOpen(true)}>📢 Hamıya bildiriş göndər</button>{msg && <span className="small">{msg}</span>}</div>;
  return (
    <form className="adm-bc" onSubmit={send}>
      <input required maxLength={150} placeholder="Başlıq, məs: Yeni xidmət — xalla Premium!" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea rows={2} maxLength={1000} placeholder="Mətn (istəyə görə)" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      <input placeholder="Link (istəyə görə), məs: /elanlarim" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} />
      <div className="adm-bc-act">
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Ləğv et</button>
        <button className="btn btn-primary" disabled={busy || !f.title.trim()}>{busy ? 'Göndərilir…' : 'Göndər'}</button>
      </div>
      {msg && <div className="adm-err">{msg}</div>}
    </form>
  );
}

// ---------- ⚙️ Site settings (feature switches) ----------
function SettingsView({ onDesign }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { adminReq('/settings').then(setD).catch((e) => setErr(e.message)); }, []);
  async function toggle(key) {
    const next = !d.values[key];
    setBusy(key); setErr('');
    try {
      const r = await adminReq('/settings', { method: 'PUT', body: JSON.stringify({ [key]: next }) });
      setD({ ...d, values: r.values });
      refreshSiteSettings();
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  if (!d) return <div className="empty">{err || 'Yüklənir…'}</div>;
  return (
    <div className="adm-set">
      <p className="muted small">Dəyişiklik dərhal qüvvəyə minir və Jurnala yazılır.</p>
      {err && <div className="adm-err">{err}</div>}
      <div className="lim">
        <h3>📐 Görünüş ölçüləri</h3>
        <p className="muted small">Konteyner, reklam sütunları, axtarış zolağı və kart ölçüləri indi <b>🎨 Dizayn</b> bölməsində idarə olunur: qaralama → saytda önizləmə → təsdiq, versiyalarla geri qaytarma.</p>
        <button className="btn btn-primary" onClick={onDesign}>🎨 Dizayn redaktorunu aç</button>
      </div>
      <LimitsEditor />
      <h3>Funksiyalar</h3>
      {d.defs.map((s) => (
        <label key={s.key} className="adm-set-row">
          <span><b>{s.label}</b><small className="muted">{s.hint}</small></span>
          <button type="button" role="switch" aria-checked={!!d.values[s.key]} disabled={busy === s.key}
            className={'adm-switch' + (d.values[s.key] ? ' on' : '')} onClick={() => toggle(s.key)}>
            <i />
          </button>
          <em className={d.values[s.key] ? 'on' : ''}>{d.values[s.key] ? 'Aktiv' : 'Deaktiv'}</em>
        </label>
      ))}
    </div>
  );
}

// ---------- Limits (global) ----------
function groupDefs(defs) {
  const g = {};
  defs.forEach((d) => { (g[d.group] = g[d.group] || []).push(d); });
  return Object.entries(g);
}

function LimitsEditor() {
  const [d, setD] = useState(null);
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { adminReq('/limits').then((r) => { setD(r); setDraft(r.values); }).catch((e) => setMsg(e.message)); }, []);
  if (!d) return msg ? <div className="adm-err">{msg}</div> : null;
  const dirty = Object.keys(draft).filter((k) => Number(draft[k]) !== d.values[k]);
  async function save() {
    setBusy(true); setMsg('');
    try {
      const body = Object.fromEntries(dirty.map((k) => [k, Number(draft[k])]));
      const r = await adminReq('/limits', { method: 'PUT', body: JSON.stringify(body) });
      setD(r); setDraft(r.values); setMsg('✓ Yadda saxlanıldı');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function reset(k) {
    const r = await adminReq('/limits', { method: 'PUT', body: JSON.stringify({ [k]: null }) });
    setD(r); setDraft(r.values);
  }
  return (
    <div className="lim">
      <h3>🛡 İstifadəçi limitləri (fraud qorunması)</h3>
      <p className="muted small">Hamıya aiddir. Ayrı istifadəçiyə (məs. avtosalon) fərqli limit üçün: İstifadəçilər → “Limitlər”. Limitə dəyən hər cəhd Fraud bölməsində görünür.</p>
      {groupDefs(d.defs).map(([g, defs]) => (
        <div key={g} className="lim-group">
          <h4>{g}</h4>
          {defs.map((x) => (
            <div key={x.key} className={'lim-row' + (Number(draft[x.key]) !== d.values[x.key] ? ' dirty' : '')}>
              <span><b>{x.label}</b><small className="muted">{x.unit} · standart {x.default}</small></span>
              <input type="number" min={x.min} max={x.max} value={draft[x.key] ?? ''} onChange={(e) => setDraft({ ...draft, [x.key]: e.target.value })} />
              {d.values[x.key] !== x.default
                ? <button type="button" className="linkbtn small" onClick={() => reset(x.key)} title="Standart dəyərə qaytar">↺</button>
                : <span className="lim-sp" />}
            </div>
          ))}
        </div>
      ))}
      <div className="lim-act">
        {msg && <span className="small">{msg}</span>}
        <button className="btn btn-primary" disabled={busy || dirty.length === 0} onClick={save}>{dirty.length ? `Yadda saxla (${dirty.length})` : 'Dəyişiklik yoxdur'}</button>
      </div>
    </div>
  );
}

// ---------- Limits (one user) ----------
function UserLimits({ u, onClose }) {
  const [d, setD] = useState(null);
  const [draft, setDraft] = useState({});
  const [err, setErr] = useState('');
  const reload = useCallback(() => {
    adminReq(`/users/${u.id}/limits`).then((r) => { setD(r); setDraft((x) => (Object.keys(x).length ? x : r.overrides)); }).catch((e) => setErr(e.message));
  }, [u.id]);
  useEffect(() => { reload(); }, [reload]);
  async function save() {
    setErr('');
    const body = {};
    d.defs.forEach((x) => {
      const v = draft[x.key];
      const had = x.key in d.overrides;
      if (v === '' || v == null) { if (had) body[x.key] = null; } else if (Number(v) !== d.overrides[x.key]) body[x.key] = Number(v);
    });
    if (!Object.keys(body).length) { onClose(); return; }
    try { await adminReq(`/users/${u.id}/limits`, { method: 'PUT', body: JSON.stringify(body) }); onClose(); }
    catch (e) { setErr(e.message); }
  }
  return (
    <div className="lim-modal" onClick={onClose}>
      <div className="lim-box" onClick={(e) => e.stopPropagation()}>
        <h3>Fərdi limitlər — {u.name || u.email || `#${u.id}`}</h3>
        <p className="muted small">Boş = ümumi limit. Rəqəm yazsanız, yalnız bu istifadəçi üçün keçərlidir (məs. avtosalona 100 aktiv elan).</p>
        {err && <div className="adm-err">{err}</div>}
        {d?.points && <PointsBlock p={d.points} u={u} onChange={reload} />}
        {!d ? <div className="empty">Yüklənir…</div> : groupDefs(d.defs).map(([g, defs]) => (
          <div key={g} className="lim-group">
            <h4>{g}</h4>
            {defs.map((x) => (
              <div key={x.key} className={'lim-row' + (draft[x.key] != null && draft[x.key] !== '' ? ' dirty' : '')}>
                <span><b>{x.label}</b><small className="muted">indi: {d.effective[x.key]} {x.unit}
                  {d.points?.usage?.[x.key] != null && <> · <span className={d.points.usage[x.key] >= d.effective[x.key] ? 'lim-full' : 'lim-used'}>istifadə: {d.points.usage[x.key]}/{d.effective[x.key]}</span></>}</small></span>
                <input type="number" min={x.min} max={x.max} placeholder={String(d.effective[x.key])} value={draft[x.key] ?? ''}
                  onChange={(e) => setDraft({ ...draft, [x.key]: e.target.value })} />
                <span className="lim-sp" />
              </div>
            ))}
          </div>
        ))}
        <div className="lim-act">
          <button className="btn btn-ghost" onClick={onClose}>Bağla</button>
          <button className="btn btn-primary" onClick={save} disabled={!d}>Yadda saxla</button>
        </div>
      </div>
    </div>
  );
}

// ---------- 🧯 Server logs (grouped problems + plain-language cause) ----------
const CAT = { db: '🗄 Baza', code: '🐞 Kod xətası', infra: '🌐 İnfrastruktur', storage: '🖼 S3 / şəkillər', auth: '🔐 Giriş', client: '👤 İstifadəçi tərəfi', other: '❔ Digər' };

function LogsView() {
  const [f, setF] = useState({ status: 'open', level: '', days: 7, q: '' });
  const [qd, setQd] = useState('');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);
  const [entries, setEntries] = useState(null);
  const [tick, setTick] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('logs', 20);
  const [ePage, setEPage] = useState(1);
  const [eTotal, setETotal] = useState(0);
  useEffect(() => { const t = setTimeout(() => setQd(f.q.trim()), 350); return () => clearTimeout(t); }, [f.q]);
  useEffect(() => setPage(1), [f.status, f.level, f.days, qd]);
  useEffect(() => {
    setErr('');
    adminReq(`/logs/issues?status=${f.status}&level=${f.level}&days=${f.days}&q=${encodeURIComponent(qd)}&page=${page}&limit=${limit}`).then(setD).catch((e) => setErr(e.message));
  }, [f.status, f.level, f.days, qd, page, limit, tick]);
  useEffect(() => setEPage(1), [open]);
  useEffect(() => {
    setEntries(null);
    if (open) adminReq(`/logs?fingerprint=${open}&page=${ePage}&limit=20`).then((r) => { setEntries(r.items); setETotal(r.total); }).catch(() => setEntries([]));
  }, [open, ePage]);

  async function resolve(it, resolved) {
    const note = resolved ? window.prompt('Qeyd (nə edildi?) — istəyə görə:', '') : '';
    if (note === null) return;
    try { await adminReq(`/logs/issues/${it.fingerprint}/resolve`, { method: 'POST', body: JSON.stringify({ resolved, note }) }); setTick((t) => t + 1); }
    catch (e) { setErr(e.message); }
  }

  return (
    <div className="lg">
      <div className="lg-summary">
        {d && <>
          <div className={d.open ? 'bad' : 'ok'}><b>{d.open}</b><small>açıq problem ({d.days} gün)</small></div>
          <div className={d.errors_24h ? 'bad' : 'ok'}><b>{d.errors_24h}</b><small>xəta son 24 saatda</small></div>
        </>}
        <p className="muted small">Serverdəki xəta (ERROR) və xəbərdarlıqlar (WARN) avtomatik yazılır, eyni problem qruplaşdırılır. “Həll edildi” qeyd etdiyiniz problem yenidən baş versə, avtomatik açılır. Loglar 30 gün saxlanılır.</p>
      </div>
      <div className="adm-search lg-filters">
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="open">Açıq</option><option value="resolved">Həll edilmiş</option><option value="all">Hamısı</option>
        </select>
        <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>
          <option value="">Bütün səviyyələr</option><option value="ERROR">Yalnız xətalar</option><option value="WARN">Yalnız xəbərdarlıqlar</option>
        </select>
        <select value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}>
          <option value={1}>24 saat</option><option value={7}>7 gün</option><option value={30}>30 gün</option>
        </select>
        <input placeholder="Axtar: mətn, ünvan, fayl" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>
      {err && <div className="adm-err">{err}</div>}
      {!d ? <div className="empty">Yüklənir…</div> : d.items.length === 0 ? (
        <div className="empty">✅ {f.status === 'open' ? 'Açıq problem yoxdur' : 'Heç nə tapılmadı'}</div>
      ) : (
        <div className="lg-list">
          {d.items.map((it) => (
            <article key={it.fingerprint} className={`lg-card sev-${it.explain.severity}` + (it.resolved_at ? ' done' : '')}>
              <header>
                <span className={'lg-lvl ' + it.level.toLowerCase()}>{it.level === 'ERROR' ? 'Xəta' : 'Xəbərdarlıq'}</span>
                <span className="lg-cat">{CAT[it.explain.category] || it.explain.category}</span>
                <h3>{it.explain.title}</h3>
                <span className="lg-count" title={`İlk: ${when(it.first_at)}`}>×{it.count}{it.count_24h > 0 && <small> · 24 saatda {it.count_24h}</small>}</span>
              </header>
              <div className="lg-why">
                <p><b>Nədən qaynaqlanır:</b> {it.explain.cause}</p>
                <p><b>Nə etməli:</b> {it.explain.fix}</p>
              </div>
              <div className="lg-meta">
                <code title="Xəta mətni">{it.msg}{it.err ? ` — ${it.err}` : ''}</code>
                <span>{it.source && <>📄 {it.source}</>} {it.path && <>· 🔗 {it.path}</>} · son: {when(it.last_at)}</span>
                {it.resolved_at && <span className="lg-res">✓ Həll edildi: {when(it.resolved_at)} ({it.resolved_by}){it.note ? ` — ${it.note}` : ''}</span>}
              </div>
              <div className="lg-act">
                <button className="btn btn-ghost" onClick={() => setOpen(open === it.fingerprint ? null : it.fingerprint)}>{open === it.fingerprint ? 'Gizlət' : `Hadisələr (${it.count})`}</button>
                {it.resolved_at
                  ? <button className="btn btn-ghost" onClick={() => resolve(it, false)}>Yenidən aç</button>
                  : <button className="btn btn-primary" onClick={() => resolve(it, true)}>✓ Həll edildi</button>}
              </div>
              {open === it.fingerprint && (
                <div className="lg-entries">
                  {!entries ? <span className="muted small">Yüklənir…</span> : entries.map((e) => (
                    <details key={e.id}>
                      <summary><time>{when(e.at)}</time> {e.method && <b>{e.method}</b>} {e.path} {e.err && <span className="muted">— {e.err.slice(0, 140)}</span>}</summary>
                      <pre>{JSON.stringify({ msg: e.msg, err: e.err, source: e.source, ...e.attrs }, null, 2)}</pre>
                    </details>
                  ))}
                  <Pager compact page={ePage} total={eTotal} limit={20} onPage={setEPage} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {d && <Pager page={page} total={d.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
    </div>
  );
}

// ⭐ user's bonus points inside the "Fərdi limitlər" dialog
const PT_REASON = {
  'listing.approved': 'Elan təsdiqləndi', 'listing.quality': 'Keyfiyyətli elan', 'listing.sold': 'Satış', 'listing.rejected': 'Elan rədd edildi',
  'redeem.bump': 'İrəli çək', 'redeem.vip': 'VIP', 'redeem.premium': 'Premium', 'admin.gift': 'Admin', 'referral.inviter': 'Dəvət (dost elan verdi)',
  'referral.invitee': 'Dəvətlə qoşulma',
};
function PointsBlock({ p, u, onChange }) {
  async function gift() {
    const v = window.prompt(`${u.name || '#' + u.id} — neçə xal? (mənfi = geri al)`, '100');
    if (!v) return;
    const note = window.prompt('Qeyd (istifadəçi görəcək):', 'Kampaniya') || '';
    try { await adminReq(`/users/${u.id}/points`, { method: 'POST', body: JSON.stringify({ delta: Number(v), note }) }); onChange(); }
    catch (e) { window.alert(e.message); }
  }
  return (
    <div className="pb">
      <div className="pb-head">
        <div><small>Balans</small><b>{p.balance}</b></div>
        <div><small>Cəmi qazanılıb</small><b className="plus">+{p.earned}</b></div>
        <div><small>Xərclənib</small><b className="minus">−{p.spent}</b></div>
        <button type="button" className="btn btn-ghost" onClick={gift}>± Xal ver / al</button>
      </div>
      {p.history.length > 0 ? (
        <details className="pb-hist">
          <summary>Son xal hərəkətləri ({p.history.length})</summary>
          <table><tbody>
            {p.history.map((e, i) => (
              <tr key={i}>
                <td>{when(e.at)}</td>
                <td>{PT_REASON[e.reason] || e.reason}{e.ref_id ? ` · №${e.ref_id}` : ''}{e.note ? ` — ${e.note}` : ''}</td>
                <td className={e.delta > 0 ? 'plus' : 'minus'}>{e.delta > 0 ? '+' : ''}{e.delta}</td>
              </tr>
            ))}
          </tbody></table>
        </details>
      ) : <p className="muted small">Hələ xal hərəkəti yoxdur.</p>}
    </div>
  );
}


// ---------- 💳 Credit: calculator defaults + buyers' credit requests ----------
const CR_ST = { new: ['Yeni', 'p'], processing: ['Baxılır', 'a'], closed: ['Bağlanıb', 's'] };
const azn = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');

function CreditAdmin() {
  const [cfg, setCfg] = useState(null);
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useLimit('credit', 20);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => { adminReq('/credit/config').then((r) => { setCfg(r); setDraft(r.config); }).catch((e) => setMsg(e.message)); }, []);
  useEffect(() => { setPage(1); }, [status]);
  useEffect(() => {
    setErr('');
    adminReq(`/credit/requests?status=${status}&page=${page}&limit=${limit}`).then(setD).catch((e) => setErr(e.message));
  }, [status, page, limit, tick]);

  const dirty = cfg && ['rate', 'min_down_pct', 'max_term'].some((k) => Number(draft[k]) !== cfg.config[k]);
  async function save() {
    setMsg('');
    try {
      const r = await adminReq('/credit/config', { method: 'PUT', body: JSON.stringify({ rate: Number(draft.rate), min_down_pct: Number(draft.min_down_pct), max_term: Number(draft.max_term) }) });
      setCfg(r); setDraft(r.config); resetCreditConfig(); setMsg('✓ Yadda saxlanıldı — kalkulyator yeni dəyərlərlə işləyir');
    } catch (e) { setMsg(e.message); }
  }
  async function setSt(row, st) {
    try { await adminReq(`/credit/requests/${row.id}/status`, { method: 'POST', body: JSON.stringify({ status: st }) }); setTick((t) => t + 1); }
    catch (e) { setErr(e.message); }
  }
  const counts = d?.counts || {};

  return (
    <div className="cra">
      <div className="lim">
        <h3>💳 Kalkulyator ayarları</h3>
        <p className="muted small">Bunlar <b>təxmini</b> dəyərlərdir — saytda hesablama bu rəqəmlərdən başlayır, istifadəçi faizi özü dəyişə bilər. Faktiki kredit şərtlərini kredit verən təşkilat müəyyən edir.</p>
        {cfg ? (
          <>
            {[['rate', 'Orta illik faiz', '%', 0, 60, 0.5], ['min_down_pct', 'Minimum ilkin ödəniş', '% (qiymətin)', 0, 80, 1], ['max_term', 'Maksimum müddət', 'ay', 6, 120, 6]].map(([k, label, unit, mn, mx, st]) => (
              <div key={k} className={'lim-row' + (Number(draft[k]) !== cfg.config[k] ? ' dirty' : '')}>
                <span><b>{label}</b><small className="muted">{unit} · standart {cfg.defaults[k]}</small></span>
                <input type="number" min={mn} max={mx} step={st} value={draft[k] ?? ''} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
                <span className="lim-sp" />
              </div>
            ))}
            <div className="lim-act">
              {msg && <span className="small">{msg}</span>}
              <button className="btn btn-primary" disabled={!dirty} onClick={save}>{dirty ? 'Yadda saxla' : 'Dəyişiklik yoxdur'}</button>
            </div>
          </>
        ) : <div className="empty">{msg || 'Yüklənir…'}</div>}
      </div>

      <h3>Kredit sorğuları {d && <span className="muted small">({d.total})</span>}</h3>
      <div className="adm-statusbar" role="tablist">
        {[['', 'Hamısı'], ['new', `Yeni${counts.new ? ` (${counts.new})` : ''}`], ['processing', `Baxılır${counts.processing ? ` (${counts.processing})` : ''}`], ['closed', `Bağlanıb${counts.closed ? ` (${counts.closed})` : ''}`]].map(([k, t]) => (
          <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{t}</button>
        ))}
      </div>
      {err && <div className="adm-err">{err}</div>}
      {!d ? <div className="empty">Yüklənir…</div> : d.items.length === 0 ? <div className="empty">Kredit sorğusu yoxdur</div> : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Elan</th><th>Alıcı</th><th>Hesablama</th><th>Status</th><th>Tarix</th></tr></thead>
            <tbody>
              {d.items.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/elan/${r.listing_id}`} target="_blank"><b>№{r.listing_id}</b> {r.title}</Link><div className="muted small">{azn(r.price_azn)} ₼</div></td>
                  <td><b>{r.user_name || '—'}</b><div className="muted small">{r.user_email || `#${r.user_id}`}</div></td>
                  <td className="small">ilkin <b>{azn(r.down_azn)} ₼</b> ({Math.round((r.down_azn / r.price_azn) * 100)}%)<br />{r.term_months} ay · {r.annual_rate}% → <b>~{azn(r.monthly_azn)} ₼/ay</b></td>
                  <td>
                    <span className={'uc uc-' + CR_ST[r.status][1]}>{CR_ST[r.status][0]}</span>
                    <div className="cra-st">
                      {Object.entries(CR_ST).filter(([k]) => k !== r.status).map(([k, [t]]) => <button key={k} className="linkbtn small" onClick={() => setSt(r, k)}>→ {t}</button>)}
                    </div>
                  </td>
                  <td className="small">{when(r.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d && <Pager page={page} total={d.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
    </div>
  );
}

// ---------- 📢 Ad banners (side rails) ----------
const SLOT = { left: 'Sol', right: 'Sağ', both: 'Hər iki tərəf', top: 'Üfüqi (səhifə bloku)' };
const bakuDate = (iso, isEnd) => {
  if (!iso) return '';
  const t = new Date(iso);
  if (isEnd) t.setTime(t.getTime() - 1); // stored as the start of the NEXT day → show the last day it runs
  return t.toLocaleDateString('sv-SE', { timeZone: 'Asia/Baku' }); // YYYY-MM-DD
};
const blankBanner = { title: '', image_url: '', link_url: '', slot: 'both', weight: 1, active: true, starts_at: '', ends_at: '' };
function bannerState(b) {
  const now = Date.now();
  if (!b.active) return ['Deaktiv', 's'];
  if (b.starts_at && new Date(b.starts_at) > now) return ['Planlaşdırılıb', 'p'];
  if (b.ends_at && new Date(b.ends_at) <= now) return ['Müddəti bitib', 'r'];
  return ['Saytda', 'a'];
}
const toForm = (b) => ({ title: b.title, image_url: b.image_url, link_url: b.link_url || '', slot: b.slot, weight: b.weight, active: b.active,
  starts_at: bakuDate(b.starts_at), ends_at: bakuDate(b.ends_at, true) });

function BannersAdmin() {
  const lay = useLayout();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null); // null | { id?, ...form }
  const [fieldErr, setFieldErr] = useState({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => adminReq('/banners').then((d) => setItems(d.items)).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function upload(file) {
    if (!file) return;
    setBusy(true); setFieldErr({});
    try {
      const fd = new FormData(); fd.append('file', file);
      const res = await fetch('/api/admin/uploads', { method: 'POST', headers: { Authorization: 'Bearer ' + getToken() }, body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.fields?.file || d.error || 'Yükləmə alınmadı');
      setEdit((e) => ({ ...e, image_url: d.url }));
    } catch (e) { setFieldErr({ image_url: e.message }); } finally { setBusy(false); }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true); setFieldErr({}); setErr('');
    const { id, ...body } = edit;
    try {
      await adminReq(id ? `/banners/${id}` : '/banners', { method: id ? 'PUT' : 'POST', body: JSON.stringify({ ...body, weight: Number(body.weight) || 1 }) });
      setEdit(null); load();
    } catch (e2) {
      // adminReq throws the first field message; re-read all field errors for inline display
      setErr(e2.message);
    } finally { setBusy(false); }
  }
  async function toggle(b) {
    try { await adminReq(`/banners/${b.id}`, { method: 'PUT', body: JSON.stringify({ ...toForm(b), active: !b.active }) }); load(); }
    catch (e) { setErr(e.message); }
  }
  async function remove(b) {
    if (!window.confirm(`"${b.title}" banneri və şəkli silinsin?`)) return;
    try { await adminReq(`/banners/${b.id}`, { method: 'DELETE' }); load(); } catch (e) { setErr(e.message); }
  }
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div className="bna">
      <div className="bna-head">
        <p className="muted small">Bannerlər elan səhifələrində solda və sağda ({lay.ad_min_screen}px+ ekranlarda) göstərilir. Ölçü: <b>{lay.ad_w} × {lay.ad_h}</b> (aydın görünüş üçün {lay.ad_w * 2} × {lay.ad_h * 2}; dəyişmək: Ayarlar → Görünüş ölçüləri), JPEG / PNG / WebP, 8 MB-a qədər. Bir neçə banner olanda çəkiyə görə növbələşir. Kliklər və göstərilmələr hər ziyarətçi üçün 10 dəqiqədə bir dəfə sayılır.</p>
        {!edit && <button className="btn btn-primary" onClick={() => setEdit({ ...blankBanner })}>+ Yeni banner</button>}
      </div>
      {err && <div className="adm-err">{err}</div>}

      {edit && (
        <form className="bna-form" onSubmit={save}>
          <div className="bna-prev">
            {edit.image_url ? <img src={edit.image_url} alt="" /> : <div className="ad-ph"><span>Şəkil yoxdur</span><small>{lay.ad_w} × {lay.ad_h}</small></div>}
            <label className="btn btn-ghost bna-file">{busy ? 'Yüklənir…' : edit.image_url ? 'Şəkli dəyiş' : 'Şəkil yüklə'}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
            </label>
            {fieldErr.image_url && <div className="adm-err">{fieldErr.image_url}</div>}
          </div>
          <div className="bna-fields">
            <label>Ad (daxili ad və şəklin alt mətni)<input required minLength={2} maxLength={120} value={edit.title} onChange={set('title')} placeholder="məs. AutoLux salon — dekabr kampaniyası" /></label>
            <label>Link (klik edəndə açılır, istəyə görə)<input value={edit.link_url} onChange={set('link_url')} placeholder="https://… və ya /kredit" /></label>
            <div className="bna-row">
              <label>Yer<select value={edit.slot} onChange={set('slot')}>{Object.entries(SLOT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <label>Çəki (göstərilmə payı)<input type="number" min="1" max="100" value={edit.weight} onChange={set('weight')} /></label>
            </div>
            <div className="bna-row">
              <label>Başlama tarixi<input type="date" value={edit.starts_at} onChange={set('starts_at')} /></label>
              <label>Bitmə tarixi (daxil)<input type="date" value={edit.ends_at} onChange={set('ends_at')} /></label>
            </div>
            <label className="bna-check"><input type="checkbox" checked={edit.active} onChange={set('active')} /> Aktiv</label>
            <div className="bna-act">
              <button type="button" className="btn btn-ghost" onClick={() => { setEdit(null); setErr(''); }}>Ləğv et</button>
              <button className="btn btn-primary" disabled={busy || !edit.image_url}>{edit.id ? 'Yadda saxla' : 'Banneri yarat'}</button>
            </div>
          </div>
        </form>
      )}

      {!items ? <div className="empty">Yüklənir…</div> : items.length === 0 ? (
        <div className="empty">Banner yoxdur — reklam sütunlarında “Reklam yeri” göstərilir.</div>
      ) : (
        <div className="bna-list">
          {items.map((b) => {
            const [st, cls] = bannerState(b);
            const ctr = b.impressions ? ((b.clicks / b.impressions) * 100).toFixed(1).replace('.', ',') : '—';
            return (
              <article key={b.id} className={'bna-card' + (b.live ? '' : ' off')}>
                <img src={b.image_url} alt="" loading="lazy" />
                <div className="bna-info">
                  <div><b>{b.title}</b> <span className={'uc uc-' + cls}>{st}</span></div>
                  <div className="muted small">{SLOT[b.slot]} · çəki {b.weight}{b.starts_at ? ` · ${bakuDate(b.starts_at)}-dən` : ''}{b.ends_at ? ` · ${bakuDate(b.ends_at, true)}-dək` : ''}</div>
                  {b.link_url && <div className="small bna-link">🔗 {b.link_url}</div>}
                  <div className="bna-stats">
                    <span><b>{b.impressions.toLocaleString('az-AZ')}</b> göstərilmə</span>
                    <span><b>{b.clicks.toLocaleString('az-AZ')}</b> klik</span>
                    <span><b>{ctr}{ctr !== '—' ? '%' : ''}</b> CTR</span>
                  </div>
                  <div className="bna-btns">
                    <button className="btn btn-ghost" onClick={() => { setEdit({ id: b.id, ...toForm(b) }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>✏️ Redaktə</button>
                    <button className="btn btn-ghost" onClick={() => toggle(b)}>{b.active ? '⏸ Deaktiv et' : '▶ Aktiv et'}</button>
                    <button className="btn btn-ghost adm-udel" onClick={() => remove(b)}>🗑 Sil</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

