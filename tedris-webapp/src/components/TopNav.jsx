import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { navGroups, groupOfSection, routeUrl } from '../data/content.js';
import { toggleTheme, currentTheme, THEME_LABELS } from '../theme.js';

const THEME_ICONS = { light: '☀', warm: '🌅', dark: '☾' };
import SearchBox from './SearchBox.jsx';

export default function TopNav() {
  const location = useLocation();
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
        {navGroups.map((g) => (
          <div key={g.label} className="nav-group">
            <button
              type="button"
              className={`nav-group-btn${activeGroup === g ? ' active' : ''}`}
              onClick={() => setOpenGroup(openGroup === g.label ? null : g.label)}
            >
              {g.label}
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
                    {s.title}
                    <span className="count">{s.count}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="nav-right">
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
      </div>
    </header>
  );
}
