import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import './notifications.css';

// In-app notifications: 🔔 in the header (dropdown) + /bildirisler page. Polls every 20 s.
// Optional browser (OS) notifications when the tab is in the background and the user allowed it.
const POLL_MS = 8000; // fast enough that a chat message pops up within seconds

async function req(path, opts = {}) {
  const res = await fetch('/api/notifications' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || `Xəta (HTTP ${res.status})`);
  return d;
}

const ICON = {
  'listing.approved': '✅', 'listing.rejected': '❌', 'listing.expiring': '⏰', 'chat.message': '💬',
  points: '⭐', 'promo.expired': '⌛', account: '🛡', system: '📢',
};
const TAB = [['', 'Hamısı'], ['unread', 'Oxunmamış'], ['listing', 'Elanlar'], ['chat', 'Mesajlar'], ['points', 'Xallar']];

function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'indicə';
  if (s < 3600) return `${Math.floor(s / 60)} dəq əvvəl`;
  if (s < 86400) return `${Math.floor(s / 3600)} saat əvvəl`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} gün əvvəl`;
  return new Date(d).toLocaleDateString('az-AZ');
}
// strip a leading emoji from the title — we show our own icon
const clean = (t) => t.replace(/^[^\p{L}\p{N}№]+/u, '');

const canOS = () => typeof window !== 'undefined' && 'Notification' in window;

// unread count + live alerts: in-page toast (+ sound for chat) and an OS notification when the tab is hidden.
// Chat notifications are refreshed in place (same id), so "new" = a different id OR a newer timestamp.
export function useNotifCount(enabled) {
  const [n, setN] = useState(0);
  const last = useRef(null);
  const tick = useCallback(() => {
    if (!enabled) return;
    req('/unread').then((d) => {
      setN(d.unread);
      const key = d.latest_id ? `${d.latest_id}@${d.latest_at}` : '';
      if (last.current !== null && key && key !== last.current) {
        const it = { id: d.latest_id, title: d.latest_title, body: d.latest_body, kind: d.latest_kind, link: d.latest_link };
        window.dispatchEvent(new CustomEvent('mb-toast', { detail: it }));
        if (document.visibilityState !== 'visible' && canOS() && Notification.permission === 'granted') {
          try { new Notification(clean(it.title || 'Masinbaz.az'), { body: it.body || '', icon: '/favicon.svg', tag: 'mb-' + key }); } catch { /* ignore */ }
        }
      }
      last.current = key;
    }).catch(() => {});
  }, [enabled]);
  useEffect(() => {
    if (!enabled) { setN(0); last.current = null; return undefined; }
    tick();
    const t = setInterval(tick, POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('mb-notif', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('mb-notif', tick); };
  }, [enabled, tick]);
  return n;
}

// short two-tone "ding" (Web Audio — no file needed; silently skipped if the browser blocks audio)
function ding() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1320, 0.12]].forEach(([f, t0]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t0);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + 0.25);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* ignore */ }
}

// Toasts in the corner — one per new notification, auto-hide after 7 s, click opens it.
export function NotifToasts() {
  const [items, setItems] = useState([]);
  const loc = useLocation();
  const here = useRef('');
  here.current = loc.pathname + loc.search;
  const openItem = useOpen();
  useEffect(() => {
    const on = (e) => {
      const it = e.detail;
      if (it.link && here.current === it.link) return; // already looking at that conversation
      if (it.kind === 'chat.message') ding();
      const key = it.id + '-' + Date.now();
      setItems((x) => [...x.filter((y) => y.id !== it.id), { ...it, key }].slice(-3));
      setTimeout(() => setItems((x) => x.filter((y) => y.key !== key)), 7000);
    };
    window.addEventListener('mb-toast', on);
    return () => window.removeEventListener('mb-toast', on);
  }, []);
  if (!items.length) return null;
  return (
    <div className="nf-toasts" role="status" aria-live="polite">
      {items.map((it) => (
        <div key={it.key} className={'nf-toast k-' + it.kind.replace('.', '-')}>
          <button className="nf-toast-main" onClick={() => { setItems((x) => x.filter((y) => y.key !== it.key)); openItem({ ...it, read_at: null }); }}>
            <span className="nf-ic">{ICON[it.kind] || '🔔'}</span>
            <span className="nf-txt">
              <b>{clean(it.title || '')}</b>
              {it.body && <span className="nf-body">{it.body}</span>}
              {it.kind === 'chat.message' && <small className="nf-reply">Cavab vermək üçün klikləyin →</small>}
            </span>
          </button>
          <button className="nf-del" aria-label="Bağla" onClick={() => setItems((x) => x.filter((y) => y.key !== it.key))}>×</button>
        </div>
      ))}
    </div>
  );
}
const changed = () => window.dispatchEvent(new Event('mb-notif'));

function Row({ it, onOpen, onDelete }) {
  return (
    <li className={'nf-row' + (it.read_at ? '' : ' unread')}>
      <button className="nf-main" onClick={() => onOpen(it)}>
        <span className="nf-ic">{ICON[it.kind] || '🔔'}</span>
        <span className="nf-txt">
          <b>{clean(it.title)}</b>
          {it.body && <span className="nf-body">{it.body}</span>}
          <time>{ago(it.at)}</time>
        </span>
        {!it.read_at && <i className="nf-dot" aria-label="oxunmamış" />}
      </button>
      {onDelete && <button className="nf-del" onClick={() => onDelete(it)} aria-label="Sil" title="Sil">×</button>}
    </li>
  );
}

function useOpen() {
  const navigate = useNavigate();
  return async (it, after) => {
    if (!it.read_at) { try { await req('/read', { method: 'POST', body: JSON.stringify({ ids: [it.id] }) }); } catch { /* ignore */ } changed(); }
    after?.();
    if (it.link) navigate(it.link);
  };
}

function OSPrompt() {
  const [perm, setPerm] = useState(canOS() ? Notification.permission : 'unsupported');
  if (perm !== 'default') return null;
  return (
    <button className="nf-os" onClick={() => Notification.requestPermission().then(setPerm)}>
      🔔 Brauzer bildirişlərini aç — sayt bağlı olsa belə yeni mesajdan xəbər tutun
    </button>
  );
}

// ---------- header bell ----------
export function NotificationBell({ count }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const ref = useRef(null);
  const openItem = useOpen();
  useEffect(() => {
    if (!open) return undefined;
    req('?limit=8').then((d) => setItems(d.items)).catch(() => setItems([]));
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open, count]);
  async function readAll() {
    await req('/read', { method: 'POST', body: JSON.stringify({ all: true }) }).catch(() => {});
    setItems((x) => x?.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
    changed();
  }
  return (
    <div className="nf-bell" ref={ref}>
      <button className="hdr-chat" onClick={() => setOpen(!open)} aria-label={`Bildirişlər${count ? `, ${count} yeni` : ''}`} aria-expanded={open} title="Bildirişlər">
        🔔{count > 0 && <em>{count > 99 ? '99+' : count}</em>}
      </button>
      {open && (
        <div className="nf-pop" role="dialog" aria-label="Bildirişlər">
          <div className="nf-pop-head">
            <b>Bildirişlər</b>
            {count > 0 && <button className="linkbtn" onClick={readAll}>Hamısını oxunmuş et</button>}
          </div>
          <OSPrompt />
          {!items ? <div className="nf-empty">Yüklənir…</div> : items.length === 0 ? (
            <div className="nf-empty"><span>🔕</span>Hələ bildiriş yoxdur</div>
          ) : (
            <ul className="nf-list">{items.map((it) => <Row key={it.id} it={it} onOpen={(x) => openItem(x, () => setOpen(false))} />)}</ul>
          )}
          <Link className="nf-all" to="/bildirisler" onClick={() => setOpen(false)}>Bütün bildirişlər →</Link>
        </div>
      )}
    </div>
  );
}

// ---------- page ----------
export default function NotificationsPage() {
  const { user, ready } = useAuth();
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [tab, setTab] = useState('');
  const [err, setErr] = useState('');
  const openItem = useOpen();

  const load = useCallback((before) => {
    req(`?limit=30${before ? `&before=${before}` : ''}`).then((d) => {
      setItems((x) => (before ? [...(x || []), ...d.items] : d.items));
      setMore(d.items.length === 30);
      setUnread(d.unread);
    }).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { if (user) load(); }, [user, load]);
  // a new notification arrived (header poll) or the bell marked things read → refresh the list
  useEffect(() => {
    const on = () => load();
    window.addEventListener('mb-toast', on);
    window.addEventListener('mb-notif', on);
    return () => { window.removeEventListener('mb-toast', on); window.removeEventListener('mb-notif', on); };
  }, [load]);

  if (!ready) return <div className="empty">Yüklənir…</div>;
  if (!user) return <Navigate to="/giris?next=/bildirisler" replace />;

  async function readAll() {
    const d = await req('/read', { method: 'POST', body: JSON.stringify({ all: true }) });
    setUnread(d.unread);
    setItems((x) => x.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
    changed();
  }
  async function del(it) {
    const d = await req(`/${it.id}`, { method: 'DELETE' });
    setUnread(d.unread);
    setItems((x) => x.filter((i) => i.id !== it.id));
    changed();
  }
  const shown = (items || []).filter((i) => !tab || (tab === 'unread' ? !i.read_at : i.kind.startsWith(tab)));

  return (
    <div className="nf-page">
      <header className="nf-page-head">
        <div>
          <h1>Bildirişlər</h1>
          <p className="muted">{unread ? `${unread} oxunmamış bildiriş` : 'Hamısı oxunub ✓'}</p>
        </div>
        {unread > 0 && <button className="btn btn-ghost" onClick={readAll}>Hamısını oxunmuş et</button>}
      </header>
      <OSPrompt />
      <div className="nf-tabs">
        {TAB.map(([k, t]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      {err && <div className="ch-err">{err}</div>}
      {!items ? <div className="empty">Yüklənir…</div> : shown.length === 0 ? (
        <div className="nf-empty big"><span>🔕</span>{tab ? 'Bu bölmədə bildiriş yoxdur' : 'Hələ bildiriş yoxdur. Elanınız təsdiqlənəndə, mesaj gələndə və xal qazananda burada görəcəksiniz.'}</div>
      ) : (
        <ul className="nf-list page">
          {shown.map((it) => <Row key={it.id} it={it} onOpen={(x) => { openItem(x); setItems((a) => a.map((i) => (i.id === x.id ? { ...i, read_at: new Date().toISOString() } : i))); }} onDelete={del} />)}
        </ul>
      )}
      {more && !tab && <div className="nf-more"><button className="btn btn-ghost" onClick={() => load(items[items.length - 1].id)}>Daha çox</button></div>}
    </div>
  );
}
