import { useEffect, useState } from 'react';
import { trNav } from '../data/navI18n.js';
import { Link, useLocation } from 'react-router-dom';
import { navGroups, groupOfSection, routeUrl } from '../data/content.js';

// Only sections the current user can see; empty groups are dropped.
function visibleGroups() {
  return navGroups
    .map((g) => ({ ...g, items: g.items.filter(isVisibleNode) }))
    .filter((g) => g.items.length);
}
import { toggleTheme, currentTheme, THEME_LABELS } from '../theme.js';

const THEME_ICONS = { light: '☀', warm: '🌅', dark: '☾' };
import SearchBox from './SearchBox.jsx';
import LangSwitch from './LangSwitch.jsx';
import { useI18n } from '../i18n.js';
import { logout, isAdmin, isVisibleNode, profileLabel } from '../auth.js';

export default function TopNav() {
  const location = useLocation();
  const { t, lang } = useI18n();
  const [openGroup, setOpenGroup] = useState(null);
  const [themeLabel, setThemeLabel] = useState(() => THEME_LABELS[currentTheme()]);
  const section = decodeURIComponent(location.pathname.split('/')[1] || '');
  const activeGroup = groupOfSection(section);

  useEffect(() => setOpenGroup(null), [location.pathname]);

  useEffect(() => {
    if (!openGroup) return;
    const close = (e) => {
      if (!e.target.closest('.nav-group')) setOpenGroup(null);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openGroup]);

  return (
    <header className="topnav">
      <Link to="/" className="brand">
        <span className="brand-logo">T</span>
        <span className="brand-text">
          <strong>Tədris</strong>
          <small>Webapp</small>
        </span>
      </Link>

      <nav className="nav-groups">
        {visibleGroups().map((g) => (
          <div key={g.label} className="nav-group">
            <button
              type="button"
              className={`nav-group-btn${activeGroup === g ? ' active' : ''}`}
              onClick={() => setOpenGroup(openGroup === g.label ? null : g.label)}
            >
              {trNav(g.label, lang)}
              <span className="caret">▾</span>
            </button>
            {openGroup === g.label && (
              <div className="nav-menu">
                {g.items.map((s) => (
                  <Link
                    key={s.name}
                    to={routeUrl(s.path)}
                    className={s.name === section ? 'active' : ''}
                  >
                    {trNav(s.title, lang)}
                    <span className="count">{s.count}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <Link
        to="/interview"
        className={`nav-group-btn nav-interview${location.pathname.startsWith('/interview') ? ' active' : ''}`}
      >
        Interview
      </Link>
      <Link
        to="/community"
        className={`nav-group-btn nav-interview${location.pathname.startsWith('/community') ? ' active' : ''}`}
      >
        Community
      </Link>

      <div className="nav-right">
        <LangSwitch />
        <button
          type="button"
          className="theme-btn"
          onClick={() => {
            toggleTheme();
            setThemeLabel(THEME_LABELS[currentTheme()]);
          }}
          aria-label="Tema dəyiş"
          title={`Tema: ${themeLabel}`}
        >
          {THEME_ICONS[currentTheme()] || '◐'}
        </button>
        <SearchBox />
        <span className="profile-label" title="Profil">{profileLabel()}</span>
        {isAdmin() && (
          <Link to="/admin" className="logout-btn">{t('permissions')}</Link>
        )}
        <button type="button" className="logout-btn" onClick={() => logout()} title={t('logout')}>
          {t('logout')}
        </button>
      </div>
    </header>
  );
}
