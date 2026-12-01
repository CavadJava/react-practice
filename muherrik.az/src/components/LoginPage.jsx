import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { clearRef, getRef, normRef, setRef, useRefInfo, validRef } from '../referral.js';
import './refwelcome.css';
import { useAuth, MIN_PASSWORD } from '../auth.jsx';
import './login.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

// "+994 50 123 45 67" as the user types; stores only digits after +994
function formatPhone(digits) {
  const d = digits.slice(0, 9);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return parts.join(' ');
}

function passwordStrength(p) {
  if (!p) return { score: 0, label: '' };
  let s = 0;
  if (p.length >= MIN_PASSWORD) s++;
  if (p.length >= 11) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^a-zA-Z0-9]/.test(p)) s++;
  const score = p.length < MIN_PASSWORD ? 1 : Math.min(4, Math.max(2, s));
  return { score, label: ['', 'Zəif', 'Orta', 'Yaxşı', 'Güclü'][score] };
}

export function Field({ label, hint, error, children, optional }) {
  return (
    <label className={'af-field' + (error ? ' has-error' : '')}>
      <span className="af-label">{label}{optional && <em> — istəyə bağlı</em>}</span>
      {children}
      {error ? <span className="af-error">{error}</span> : hint ? <span className="af-hint">{hint}</span> : null}
    </label>
  );
}

export function PasswordInput({ value, onChange, autoComplete, onBlur, id }) {
  const [show, setShow] = useState(false);
  return (
    <div className="af-pass">
      <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={onChange} onBlur={onBlur} />
      <button type="button" className="af-eye" onClick={() => setShow(!show)} aria-label={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'} tabIndex={-1}>
        {show ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A10 10 0 0112 5c5 0 9 4.5 10 7a13 13 0 01-3.1 4.2M6.1 6.1C3.9 7.6 2.5 9.8 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
        )}
      </button>
    </div>
  );
}

const PERKS = [
  ['🚗', 'Elanlarınızı idarə edin', 'Yerləşdirin, redaktə edin, satıldı kimi işarələyin'],
  ['⭐', 'Seçilmişlər hər cihazda', 'Bəyəndiyiniz maşınlar hesabınızda saxlanılır'],
  ['🔔', 'Yeni elan bildirişləri', 'Axtarışınıza uyğun maşın çıxanda ilk siz bilin'],
  ['🔒', 'Bir hesab — bütün Teslahubs', 'Teslahubs ID ilə digər xidmətlərə də daxil olun'],
];

export default function LoginPage() {
  const { user, ready, login, register } = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next')?.startsWith('/') && !params.get('next').startsWith('//') ? params.get('next') : '/';
  const navigate = useNavigate();
  // an invite code in the URL or remembered from /?ref=… opens registration by default
  const [refCode, setRefCode] = useState(() => (validRef(params.get('ref')) ? normRef(params.get('ref')) : getRef()));
  const refInfo = useRefInfo(refCode);
  const [mode, setMode] = useState(params.get('mode') === 'qeydiyyat' || (refCode && params.get('mode') !== 'giris') ? 'register' : 'login');
  const [f, setF] = useState({ identifier: '', password: '', name: '', username: '', email: '', phone: '', agree: false });
  const [touched, setTouched] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const touch = (k) => () => setTouched((t) => ({ ...t, [k]: true }));
  const strength = useMemo(() => passwordStrength(f.password), [f.password]);

  const errors = useMemo(() => {
    const e = {};
    if (mode === 'login') {
      if (!f.identifier.trim()) e.identifier = 'İstifadəçi adı və ya e-poçt daxil edin';
      if (!f.password) e.password = 'Şifrəni daxil edin';
    } else {
      if (f.name.trim().length < 2) e.name = 'Ad və soyadınızı daxil edin';
      if (!USERNAME_RE.test(f.username.trim())) e.username = '3–32 simvol: hərf, rəqəm, nöqtə, _ və -';
      if (!EMAIL_RE.test(f.email.trim())) e.email = 'Düzgün e-poçt ünvanı daxil edin';
      if (f.phone && f.phone.replace(/\D/g, '').length !== 9) e.phone = 'Nömrə 9 rəqəmdən ibarət olmalıdır';
      if (f.password.length < MIN_PASSWORD) e.password = `Şifrə ən azı ${MIN_PASSWORD} simvol olmalıdır`;
      if (!f.agree) e.agree = 'Qaydalarla razılaşmalısınız';
      if (refCode && refInfo && !refInfo.valid) e.ref = 'Dəvət kodu tapılmadı — düzəldin və ya silin';
    }
    return e;
  }, [f, mode]);

  if (ready && user) return <Navigate to={next} replace />;

  const show = (k) => (touched[k] || touched._submit) && errors[k];

  function switchMode(m) {
    setMode(m); setErr(''); setTouched({});
    setF((p) => ({ ...p, password: '' }));
  }

  async function submit(e) {
    e.preventDefault();
    setTouched((t) => ({ ...t, _submit: true }));
    if (Object.keys(errors).length) return;
    setBusy(true); setErr('');
    try {
      if (mode === 'register') { if (refCode) setRef(refCode); else clearRef(); }
      if (mode === 'login') await login(f.identifier.trim(), f.password);
      else await register({
        name: f.name.trim(), username: f.username.trim(), email: f.email.trim(),
        phone: f.phone ? '+994' + f.phone.replace(/\D/g, '') : '', password: f.password,
      });
      navigate(next, { replace: true });
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <aside className="auth-brand">
        <Link to="/" className="auth-logo"><span className="logo-mark">M</span>Masinbaz<span className="accent">.az</span></Link>
        <div className="auth-brand-body">
          <h2>{mode === 'register' && refInfo?.valid ? `🎁 ${refInfo.inviter} sizi dəvət etdi` : mode === 'login' ? 'Yenidən xoş gəldiniz' : 'Avtomobilinizi satmağın ən rahat yolu'}</h2>
          <p>{mode === 'login' ? 'Hesabınıza daxil olun və elanlarınızı idarə edin.' : 'Pulsuz hesab yaradın — ilk elanınızı bir neçə dəqiqəyə yerləşdirin.'}</p>
          <ul className="auth-perks">
            {PERKS.map(([i, t, d]) => (
              <li key={t}><span className="auth-perk-ic">{i}</span><div><b>{t}</b><small>{d}</small></div></li>
            ))}
          </ul>
        </div>
        <div className="auth-brand-foot">
          <div><b>100%</b><small>pulsuz qeydiyyat</small></div>
          <div><b>24/7</b><small>elan yerləşdirmə</small></div>
          <div><b>1</b><small>hesab, bütün xidmətlər</small></div>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-top">
          <Link to="/" className="auth-back">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            Ana səhifə
          </Link>
          <Link to="/" className="auth-logo auth-logo-sm"><span className="logo-mark">M</span>Masinbaz<span className="accent">.az</span></Link>
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          <h1>{mode === 'login' ? 'Daxil ol' : 'Hesab yarat'}</h1>
          <p className="auth-sub">
            {mode === 'login' ? 'Hesabınız yoxdur? ' : 'Artıq hesabınız var? '}
            <button type="button" className="link" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? 'Qeydiyyatdan keçin' : 'Daxil olun'}
            </button>
          </p>

          <div className="auth-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => switchMode('login')}>Daxil ol</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => switchMode('register')}>Qeydiyyat</button>
            <span className={'auth-tab-ink' + (mode === 'register' ? ' right' : '')} />
          </div>

          {mode === 'register' && refInfo?.valid && (
            <div className="auth-ref"><span>🎁</span><div><b>{refInfo.inviter}</b> sizi dəvət etdi. Qeydiyyatdan keçin və ilk elanınız təsdiqlənəndə <b>+{refInfo.bonus} xal</b> qazanın.</div></div>
          )}

          {err && (
            <div className="auth-alert" role="alert">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
              {err}
            </div>
          )}

          {mode === 'login' ? (
            <>
              <Field label="İstifadəçi adı və ya e-poçt" error={show('identifier')}>
                <input autoComplete="username" value={f.identifier} onChange={set('identifier')} onBlur={touch('identifier')} autoFocus placeholder="ad@nümunə.az" />
              </Field>
              <Field label="Şifrə" error={show('password')}>
                <PasswordInput value={f.password} onChange={set('password')} onBlur={touch('password')} autoComplete="current-password" />
              </Field>
              <div className="auth-row">
                <span className="muted small">Şifrəni unutmusunuz? Dəstəyə yazın.</span>
              </div>
            </>
          ) : (
            <>
              <Field label="Ad, soyad" error={show('name')}>
                <input autoComplete="name" value={f.name} onChange={set('name')} onBlur={touch('name')} autoFocus placeholder="Elvin Məmmədov" />
              </Field>
              <div className="auth-grid">
                <Field label="İstifadəçi adı" error={show('username')}>
                  <input autoComplete="username" value={f.username} onChange={set('username')} onBlur={touch('username')} placeholder="elvin.m" autoCapitalize="none" spellCheck="false" />
                </Field>
                <Field label="Telefon" optional error={show('phone')}>
                  <div className="af-phone">
                    <span>+994</span>
                    <input type="tel" inputMode="numeric" autoComplete="tel-national" value={f.phone}
                      onChange={(e) => setF((p) => ({ ...p, phone: formatPhone(e.target.value.replace(/\D/g, '').replace(/^994/, '').replace(/^0/, '')) }))}
                      onBlur={touch('phone')} placeholder="50 123 45 67" />
                  </div>
                </Field>
              </div>
              <Field label="E-poçt" error={show('email')}>
                <input type="email" autoComplete="email" value={f.email} onChange={set('email')} onBlur={touch('email')} placeholder="ad@nümunə.az" autoCapitalize="none" spellCheck="false" />
              </Field>
              <Field label="Şifrə" error={show('password')} hint={`Ən azı ${MIN_PASSWORD} simvol. Böyük/kiçik hərf, rəqəm və simvol daha güclü edir.`}>
                <PasswordInput value={f.password} onChange={set('password')} onBlur={touch('password')} autoComplete="new-password" />
                {f.password && (
                  <div className={'af-meter s' + strength.score}>
                    <div><i /><i /><i /><i /></div><span>{strength.label}</span>
                  </div>
                )}
              </Field>
              {refCode || touched._ref ? (
                <Field label="Dəvət kodu" optional error={show('ref')}>
                  <input className="auth-ref-in" value={refCode} maxLength={12} placeholder="ABC2345"
                    onChange={(e) => setRefCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())} onBlur={touch('ref')} />
                  {refInfo?.valid && <span className="auth-ref-st ok">✓ {refInfo.inviter} tərəfindən dəvət — ilk elanınız təsdiqlənəndə +{refInfo.bonus} xal</span>}
                </Field>
              ) : (
                <button type="button" className="link small" style={{ justifySelf: 'start' }} onClick={() => setTouched((t) => ({ ...t, _ref: true }))}>Dəvət kodum var</button>
              )}
              <label className={'auth-check' + (show('agree') ? ' has-error' : '')}>
                <input type="checkbox" checked={f.agree} onChange={set('agree')} />
                <span>İstifadə qaydaları və məxfilik siyasəti ilə razıyam</span>
              </label>
            </>
          )}

          <button className="btn btn-primary auth-submit" disabled={busy}>
            {busy && <span className="auth-spin" />}
            {busy ? 'Gözləyin…' : mode === 'login' ? 'Daxil ol' : 'Hesab yarat'}
          </button>

          <div className="auth-id">
            <span className="auth-id-badge">ID</span>
            <p><b>Teslahubs ID</b> ilə {mode === 'login' ? 'daxil olursunuz' : 'hesab yaradılır'} — eyni hesab digər Teslahubs xidmətlərində də işləyir.</p>
          </div>
        </form>

        <footer className="auth-foot">© {new Date().getFullYear()} Masinbaz.az · <Link to="/">Elanlara bax</Link></footer>
      </main>
    </div>
  );
}
