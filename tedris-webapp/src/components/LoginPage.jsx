import { useState } from 'react';
import { login, register } from '../auth.js';
import LangSwitch from './LangSwitch.jsx';
import { useI18n } from '../i18n.js';

export default function LoginPage() {
  const { t } = useI18n();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [error, setError] = useState(null);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-logo auth-logo">T</div>
        <h1>Tədris</h1>
        <p className="home-lead">{t('loginLead')}</p>
        <div className="auth-lang"><LangSwitch /></div>

        <nav className="auth-tabs">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            disabled={mode === 'login'}
          >
            Hesabım var
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); }}
            disabled={mode === 'register'}
          >
            Qeydiyyat
          </button>
        </nav>

        {error && <p className="auth-error" role="alert">{error}</p>}

        {mode === 'login' ? (
          <LoginForm onError={setError} />
        ) : (
          <RegisterForm onError={setError} />
        )}
      </div>
    </div>
  );
}

function LoginForm({ onError }) {
  const { t } = useI18n();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    onError(null);
    setBusy(true);
    try {
      await login(identifier.trim(), password);
    } catch (err) {
      onError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="login-identifier">İstifadəçi adı və ya e-poçt</label>
      <input
        id="login-identifier"
        autoComplete="username"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
      />

      <label htmlFor="login-password">Parol</label>
      <input
        id="login-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <button type="submit" className="auth-submit" disabled={busy}>
        {busy ? t('checking') : t('login')}
      </button>
    </form>
  );
}

function RegisterForm({ onError }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim() || !username.trim() || !email.trim() || !password) return;
    onError(null);
    setBusy(true);
    try {
      await register({
        name: name.trim(),
        username: username.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
    } catch (err) {
      onError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="register-name">Ad</label>
      <input id="register-name" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="register-username">İstifadəçi adı</label>
      <input id="register-username" value={username} onChange={(e) => setUsername(e.target.value)} />

      <label htmlFor="register-email">E-poçt</label>
      <input id="register-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label htmlFor="register-phone">Telefon (istəyə bağlı)</label>
      <input id="register-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />

      <label htmlFor="register-password">Parol (ən azı 7 simvol)</label>
      <input
        id="register-password"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <button type="submit" className="auth-submit" disabled={busy}>
        {busy ? 'Yaradılır…' : 'Hesab yarat'}
      </button>
    </form>
  );
}
