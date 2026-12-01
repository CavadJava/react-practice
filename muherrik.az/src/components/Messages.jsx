import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import CarImage, { thumbUrl } from './CarImage.jsx';
import './messages.css';

// Buyer ↔ seller chat. /mesajlar?c=<conversation id>   (polls every 4 s while open)
const POLL_MS = 4000;
const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
const money = (c) => `${nf(c.listing_price)} ${{ USD: '$', EUR: '€' }[c.currency] || '₼'}`;

async function req(path, opts = {}) {
  const res = await fetch('/api/chats' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error || `Xəta (HTTP ${res.status})`), { status: res.status });
  return d;
}

function when(d, full) {
  const t = new Date(d);
  const today = new Date().toDateString() === t.toDateString();
  if (full) return t.toLocaleString('az-AZ', { dateStyle: 'medium', timeStyle: 'short' });
  return today ? t.toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit' });
}
const dayKey = (d) => new Date(d).toDateString();
const dayLabel = (d) => {
  const t = new Date(d), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return 'Bu gün';
  if (t.toDateString() === y.toDateString()) return 'Dünən';
  return t.toLocaleDateString('az-AZ', { day: 'numeric', month: 'long', year: 'numeric' });
};

function Thread({ convId, onSent, onBack }) {
  const [conv, setConv] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [lastRead, setLastRead] = useState(0);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [menu, setMenu] = useState(false);
  const lastId = useRef(0);
  const endRef = useRef(null);
  const boxRef = useRef(null);

  const pull = useCallback(async (initial) => {
    try {
      const d = await req(`/${convId}/messages?after=${initial ? 0 : lastId.current}`);
      setConv(d.conversation);
      setLastRead(d.last_read_mine || 0);
      setBlocked(!!d.blocked_by_me);
      if (d.items.length) {
        lastId.current = d.items[d.items.length - 1].id;
        setMsgs((m) => (initial ? d.items : [...m, ...d.items.filter((x) => !m.some((y) => y.id === x.id))]));
      } else if (initial) setMsgs([]);
    } catch (e) { setErr(e.message); }
  }, [convId]);

  useEffect(() => {
    lastId.current = 0; setMsgs([]); setConv(null); setErr('');
    pull(true);
    const t = setInterval(() => document.visibilityState === 'visible' && pull(false), POLL_MS);
    return () => clearInterval(t);
  }, [convId, pull]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  async function send(e) {
    e?.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setErr('');
    try {
      const m = await req(`/${convId}/messages`, { method: 'POST', body: JSON.stringify({ text: t }) });
      setText('');
      lastId.current = Math.max(lastId.current, m.id);
      setMsgs((x) => [...x, m]);
      onSent?.();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); boxRef.current?.focus(); }
  }

  async function toggleBlock() {
    setMenu(false);
    if (!blocked && !window.confirm(`${conv.other_name} bloklansın? O sizə yaza bilməyəcək.`)) return;
    try { const r = await req(`/${convId}/block`, { method: 'POST', body: JSON.stringify({ blocked: !blocked }) }); setBlocked(r.blocked); }
    catch (e2) { setErr(e2.message); }
  }
  async function report(reason) {
    setMenu(false);
    if (!window.confirm('Şikayət göndərilsin? İstifadəçi həm də bloklanacaq və moderatorlar yoxlayacaq.')) return;
    try { await req(`/${convId}/report`, { method: 'POST', body: JSON.stringify({ reason }) }); setBlocked(true); setErr(''); window.alert('Şikayətiniz qəbul edildi. Təşəkkür edirik!'); }
    catch (e2) { setErr(e2.message); }
  }

  if (!conv) return <div className="ch-thread ch-loading">{err || 'Yüklənir…'}</div>;
  return (
    <div className="ch-thread">
      <header className="ch-thead">
        <button className="ch-back" onClick={onBack} aria-label="Geri">‹</button>
        <div className="ch-avatar">{conv.other_name[0]?.toUpperCase()}</div>
        <div className="ch-who">
          <b>{conv.other_name}</b>
          <span className="muted small">{conv.role === 'buyer' ? 'Satıcı' : 'Alıcı'}</span>
        </div>
        <Link to={conv.listing_active ? `/elan/${conv.listing_id}` : '#'} className={'ch-listing' + (conv.listing_active ? '' : ' off')}
          onClick={(e) => !conv.listing_active && e.preventDefault()}>
          <span className="ch-lthumb"><CarImage src={conv.listing_image ? thumbUrl(conv.listing_image) : undefined} alt="" /></span>
          <span><b>{money(conv)}</b><small>{conv.listing_title}{conv.listing_active ? '' : ' · elan aktiv deyil'}</small></span>
        </Link>
        <div className="ch-more">
          <button className="ch-dots" onClick={() => setMenu(!menu)} aria-label="Əlavə">⋮</button>
          {menu && (
            <div className="ch-menu" onMouseLeave={() => setMenu(false)}>
              <button onClick={() => report('spam')}>🚫 Spam kimi şikayət et</button>
              <button onClick={() => report('fraud')}>⚠️ Fırıldaqçılıq şübhəsi</button>
              <button onClick={() => report('abuse')}>🤬 Təhqir / kobudluq</button>
              <button onClick={toggleBlock}>{blocked ? '🔓 Blokdan çıxar' : '⛔ Blokla'}</button>
            </div>
          )}
        </div>
      </header>
      <div className="ch-safety">🔒 Heç vaxt əvvəlcədən pul köçürməyin, kart məlumatı və SMS kodu göndərməyin. Maşına yerində baxın.</div>

      <div className="ch-msgs">
        {msgs.length === 0 && <div className="ch-hint">Söhbəti başladın — salamlaşın və maşınla bağlı sualınızı yazın.</div>}
        {msgs.map((m, i) => (
          <div key={m.id}>
            {(i === 0 || dayKey(msgs[i - 1].at) !== dayKey(m.at)) && <div className="ch-day"><span>{dayLabel(m.at)}</span></div>}
            <div className={'ch-msg' + (m.mine ? ' mine' : '')}>
              <div className="ch-bubble" title={when(m.at, true)}>
                {m.body}
                <span className="ch-meta">{when(m.at)}{m.mine && <i className={m.id <= lastRead ? 'read' : ''}>{m.id <= lastRead ? ' ✓✓' : ' ✓'}</i>}</span>
              </div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {err && <div className="ch-err">{err}</div>}
      {blocked ? (
        <div className="ch-blocked">Bu istifadəçini bloklamısınız. <button className="linkbtn" onClick={toggleBlock}>Blokdan çıxar</button></div>
      ) : (
      <form className="ch-compose" onSubmit={send}>
        <textarea ref={boxRef} rows={1} placeholder="Mesaj yazın…" value={text} maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="btn btn-primary" disabled={busy || !text.trim()} aria-label="Göndər">
          <svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-2.5-6.5z" /></svg>
        </button>
      </form>
      )}
    </div>
  );
}

export default function Messages() {
  const { user, ready } = useAuth();
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const active = Number(sp.get('c')) || null;
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(() => req('').then((d) => setList(d.items)).catch((e) => setErr(e.message)), []);
  useEffect(() => {
    if (!user) return undefined;
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS * 2);
    return () => clearInterval(t);
  }, [user, load]);

  if (!ready) return <div className="empty">Yüklənir…</div>;
  if (!user) return <Navigate to={`/giris?next=${encodeURIComponent('/mesajlar' + (active ? `?c=${active}` : ''))}`} replace />;

  const items = (list || []).filter((c) => !q || `${c.other_name} ${c.listing_title}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className={'ch' + (active ? ' has-active' : '')}>
      <aside className="ch-side">
        <div className="ch-side-head">
          <h1>Mesajlar</h1>
          <input placeholder="Axtar: ad və ya maşın" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {err && <div className="ch-err">{err}</div>}
        {!list ? <div className="ch-empty">Yüklənir…</div> : items.length === 0 ? (
          <div className="ch-empty">
            <div className="ch-empty-ic">💬</div>
            <b>{q ? 'Tapılmadı' : 'Hələ yazışma yoxdur'}</b>
            {!q && <p className="muted small">Bəyəndiyiniz elanda “Satıcıya yaz” düyməsini basın.</p>}
          </div>
        ) : (
          <ul className="ch-list">
            {items.map((c) => (
              <li key={c.id}>
                <button className={'ch-item' + (c.id === active ? ' on' : '') + (c.unread ? ' unread' : '')} onClick={() => setSp({ c: String(c.id) })}>
                  <span className="ch-ithumb"><CarImage src={c.listing_image ? thumbUrl(c.listing_image) : undefined} alt="" /></span>
                  <span className="ch-ibody">
                    <span className="ch-irow"><b>{c.other_name}</b><time>{when(c.last_at)}</time></span>
                    <span className="ch-ititle">{c.listing_title} · {money(c)}</span>
                    <span className="ch-irow">
                      <span className="ch-ilast">{c.last_mine && 'Siz: '}{c.last_text || '—'}</span>
                      {c.unread > 0 && <em>{c.unread}</em>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className="ch-main">
        {active ? <Thread convId={active} onSent={load} onBack={() => navigate('/mesajlar')} /> : (
          <div className="ch-placeholder">
            <div className="ch-empty-ic">💬</div>
            <h3>Söhbət seçin</h3>
            <p className="muted">Soldakı siyahıdan yazışmanı açın.</p>
          </div>
        )}
      </section>
    </div>
  );
}

// "Satıcıya yaz" on a listing page — small inline composer that opens the conversation.
export function ContactSeller({ listingId, sellerName }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('Salam! Elan hələ aktualdırmı?');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (!user) {
    return <Link className="btn btn-ghost block ch-cta" to={`/giris?next=${encodeURIComponent(`/elan/${listingId}`)}`}>💬 Satıcıya yaz</Link>;
  }
  if (!open) return <button type="button" className="btn btn-ghost block ch-cta" onClick={() => setOpen(true)}>💬 Satıcıya yaz</button>;

  async function go(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await req('', { method: 'POST', body: JSON.stringify({ listing_id: listingId, text }) });
      navigate(`/mesajlar?c=${r.conversation_id}`);
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }
  return (
    <form className="ch-quick" onSubmit={go}>
      <label className="small muted">{sellerName ? `${sellerName} adlı satıcıya mesaj` : 'Satıcıya mesaj'}</label>
      <textarea rows={3} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} autoFocus />
      <div className="ch-quick-chips">
        {['Son qiymət nə qədərdir?', 'Maşına baxmaq olarmı?', 'Barter mümkündürmü?'].map((t) => (
          <button type="button" key={t} className="chip" onClick={() => setText(t)}>{t}</button>
        ))}
      </div>
      {err && <div className="ch-err">{err}</div>}
      <div className="ch-quick-act">
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Ləğv et</button>
        <button className="btn btn-primary" disabled={busy || !text.trim()}>{busy ? 'Göndərilir…' : 'Göndər'}</button>
      </div>
    </form>
  );
}

// Header badge: total unread, polled.
export function useUnreadChats(enabled) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) { setN(0); return undefined; }
    const tick = () => document.visibilityState === 'visible' && req('/unread').then((d) => setN(d.unread)).catch(() => {});
    tick();
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
  }, [enabled]);
  return n;
}
