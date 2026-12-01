import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { clearRef, getRef, useRefInfo } from '../referral.js';
import './refwelcome.css';

// Landing for invite links (/?ref=CODE): a guest sees who invited them and is led to registration.
// Shown once per browser session; invalid codes are dropped silently.
const SEEN = 'mb_ref_seen';

export default function RefWelcome() {
  const { user, ready } = useAuth();
  const { pathname } = useLocation();
  const [code] = useState(getRef);
  const [open, setOpen] = useState(() => { try { return !sessionStorage.getItem(SEEN); } catch { return true; } });
  const info = useRefInfo(open && !user ? code : '');

  useEffect(() => { if (info && !info.valid) clearRef(); }, [info]);
  const close = () => { setOpen(false); try { sessionStorage.setItem(SEEN, '1'); } catch { /* ignore */ } };
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  if (!open || !ready || user || !code || !info?.valid || pathname.startsWith('/giris') || pathname.startsWith('/admin')) return null;
  const reg = `/giris?mode=qeydiyyat&next=${encodeURIComponent('/yeni-elan')}`;

  return createPortal(
    <div className="rw-backdrop" onClick={close}>
      <div className="rw" role="dialog" aria-modal="true" aria-labelledby="rw-title" onClick={(e) => e.stopPropagation()}>
        <button className="rw-x" onClick={close} aria-label="Bağla">×</button>
        <div className="rw-gift">🎁</div>
        <h2 id="rw-title"><b>{info.inviter}</b> sizi Masinbaz.az-a dəvət etdi</h2>
        <p className="rw-lead">Pulsuz qeydiyyatdan keçin, ilk elanınız yoxlamadan keçəndə <b>+{info.bonus} bonus xal</b> qazanın.</p>
        <ul className="rw-steps">
          <li><span>1</span><div><b>Hesab yaradın</b><small>1 dəqiqə, tamamilə pulsuz</small></div></li>
          <li><span>2</span><div><b>Maşınınızı yerləşdirin</b><small>şəkillər birbaşa telefonunuzdan</small></div></li>
          <li><span>3</span><div><b>+{info.bonus} xal qazanın</b><small>xalla elanınızı VIP və ya irəli çəkin</small></div></li>
        </ul>
        <div className="rw-code">Dəvət kodu: <code>{info.code}</code> <span className="rw-ok">✓ avtomatik tətbiq olunacaq</span></div>
        <Link className="btn btn-primary rw-cta" to={reg} onClick={close}>Qeydiyyatdan keç</Link>
        <div className="rw-alt">
          <Link to={`/giris?next=${encodeURIComponent(pathname)}`} onClick={close}>Artıq hesabım var</Link>
          <button className="linkbtn" onClick={close}>Əvvəlcə elanlara baxım</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
