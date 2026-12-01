import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth, PRODUCT_ID } from '../auth.jsx';
import { Field, PasswordInput } from './LoginPage.jsx';
import './login.css';

// Sub-store (diler / mağaza) login at /m/:slug/giris. The store's owner picks
// which identifiers its members log in with; we only show those.
const METHODS = {
  tin: { label: 'VÖEN', placeholder: '10 rəqəm', inputMode: 'numeric', autoComplete: 'off' },
  username: { label: 'İstifadəçi adı', placeholder: 'istifadəçi adı', inputMode: 'text', autoComplete: 'username' },
  fin: { label: 'FİN kod', placeholder: '7 simvol', inputMode: 'text', autoComplete: 'off' },
  phone: { label: 'Telefon', placeholder: '+994 50 123 45 67', inputMode: 'tel', autoComplete: 'tel' },
};

export default function PortalLogin() {
  const { slug } = useParams();
  const { user, ready, portalLogin } = useAuth();
  const navigate = useNavigate();
  const [portal, setPortal] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | missing
  const [method, setMethod] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/v1/portal/${encodeURIComponent(slug)}`)
      .then((r) => r.json().catch(() => ({})))
      .then((b) => {
        if (!alive) return;
        const p = b?.data;
        const methods = (p?.login_methods || []).filter((m) => METHODS[m]);
        if (!b?.success || p.product_id !== PRODUCT_ID || methods.length === 0) return setState('missing');
        setPortal({ ...p, login_methods: methods });
        setMethod(methods[0]);
        setState('ok');
      })
      .catch(() => alive && setState('missing'));
    return () => { alive = false; };
  }, [slug]);

  if (ready && user && state !== 'loading') return <Navigate to="/elanlarim" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) return setError('Bütün xanaları doldurun');
    setBusy(true);
    try {
      await portalLogin(slug, method, identifier, password);
      navigate('/elanlarim', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const kindLabel = portal?.kind === 'diler' ? 'Diler' : portal?.kind === 'magaza' ? 'Mağaza' : 'Sub-mağaza';
  const m = METHODS[method];

  return (
    <div className="auth">
      <aside className="auth-brand">
        <Link to="/" className="auth-logo"><span className="logo-mark">M</span>Masinbaz<span className="accent">.az</span></Link>
        <div className="auth-brand-body">
          <h2>{portal ? portal.name : 'Sub-mağaza girişi'}</h2>
          <p>{kindLabel} paneli — elanlarınızı idarə edin.</p>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-top">
          <Link to="/" className="auth-back">← Ana səhifə</Link>
          <Link to="/" className="auth-logo auth-logo-sm"><span className="logo-mark">M</span>Masinbaz<span className="accent">.az</span></Link>
        </div>

        {state === 'loading' && <div className="auth-form"><span className="auth-spin" /></div>}

        {state === 'missing' && (
          <div className="auth-form">
            <h1>Səhifə tapılmadı</h1>
            <p className="auth-sub">Bu giriş linki mövcud deyil və ya deaktiv edilib. Linki sizə verən mağaza ilə əlaqə saxlayın.</p>
            <Link to="/" className="btn btn-primary auth-submit">Ana səhifəyə qayıt</Link>
          </div>
        )}

        {state === 'ok' && (
          <form className="auth-form" onSubmit={submit} noValidate>
            <h1>{portal.name}</h1>
            <p className="auth-sub">{kindLabel} girişi</p>

            {portal.login_methods.length > 1 && (
              <div className="auth-tabs portal-tabs" role="tablist">
                {portal.login_methods.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={method === k}
                    className={method === k ? 'on' : ''}
                    onClick={() => { setMethod(k); setIdentifier(''); setError(''); }}
                  >
                    {METHODS[k].label}
                  </button>
                ))}
              </div>
            )}

            {error && <div className="auth-alert" role="alert">{error}</div>}

            <Field label={m.label}>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(method === 'fin' ? e.target.value.toUpperCase() : e.target.value)}
                placeholder={m.placeholder}
                inputMode={m.inputMode}
                autoComplete={m.autoComplete}
                autoFocus
              />
            </Field>
            <Field label="Şifrə">
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>

            <button className="btn btn-primary auth-submit" disabled={busy}>
              {busy && <span className="auth-spin" />}
              Daxil ol
            </button>
            <p className="muted small">Şifrənizi unutmusunuzsa, mağaza rəhbərinə müraciət edin.</p>
          </form>
        )}
        <footer className="auth-foot">© {new Date().getFullYear()} Masinbaz.az · <Link to="/">Elanlara bax</Link></footer>
      </main>
    </div>
  );
}
