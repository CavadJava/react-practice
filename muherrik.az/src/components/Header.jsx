import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useAdminSession, setAdminToken } from '../adminSession.js';
import { useUnreadChats } from './Messages.jsx';
import { NotificationBell, NotifToasts, useNotifCount } from './Notifications.jsx';
import { useEffect, useState } from 'react';

export default function Header({ favCount }) {
  const { user, ready, logout } = useAuth();
  // moderator area: site-user actions (login, new listing) don't belong there
  const onAdminPage = useLocation().pathname.startsWith('/admin');
  const adminOn = useAdminSession();
  const navigate = useNavigate();
  const isAdmin = onAdminPage || adminOn; // moderator: no site-user login / new listing
  const unread = useUnreadChats(!!user && !isAdmin);
  const notifs = useNotifCount(!!user && !isAdmin);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/" className="logo" aria-label="Masinbaz.az — ana səhifə"><span className="logo-mark">M</span><span className="logo-t">Masinbaz<span className="accent">.az</span></span></Link>
        <nav className="nav">
          <NavLink to="/elanlar">Elanlar</NavLink>
          <NavLink to="/sarj">Şarj xəritəsi</NavLink>
          <NavLink to="/kalkulyator">Kalkulyator</NavLink>
          <NavLink to="/bazar">Bazar</NavLink>
          <NavLink to="/qiymetlendir">Qiymətləndir</NavLink>
          <NavLink to="/kredit">Kredit</NavLink>
          <NavLink to="/secilmisler">Seçilmişlər {favCount > 0 && <span className="badge">{favCount}</span>}</NavLink>
        </nav>
        <div className="header-actions">
          <button className="icon-btn hdr-theme" onClick={() => setDark(!dark)} aria-label="Tema">{dark ? '☀️' : '🌙'}</button>
          {isAdmin ? (
            <>
              {onAdminPage
                ? <Link to="/" className="btn btn-ghost">← Sayta qayıt</Link>
                : <Link to="/admin" className="btn btn-ghost">🛡 İdarəetmə</Link>}
              {adminOn && <button className="btn btn-ghost" onClick={() => { setAdminToken(''); navigate('/admin'); }}>Çıxış</button>}
            </>
          ) : user ? (
            <>
              <NotificationBell count={notifs} />
              <NotifToasts />
              <Link to="/mesajlar" className="hdr-chat" title="Mesajlar" aria-label={`Mesajlar${unread ? `, ${unread} oxunmamış` : ''}`}>💬{unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}</Link>
              <Link to="/elanlarim" className="user-av" title={user.name || 'Hesabım'} aria-label={`${user.name || 'Hesab'} — mənim hesabım`}>
                {(user.name || user.email || '?').trim()[0]?.toUpperCase()}
              </Link>
              <NavLink to="/elanlarim" className="btn btn-ghost hdr-my">Mənim elanlarım</NavLink>
              <button className="btn btn-ghost hdr-out" onClick={logout} aria-label="Çıxış" title="Çıxış"><span className="hdr-out-i" aria-hidden="true">⎋</span><span className="hdr-t">Çıxış</span></button>
            </>
          ) : ready && <Link to="/giris" className="btn btn-ghost">Daxil ol</Link>}
          {!isAdmin && <Link to="/yeni-elan" className="btn btn-primary hdr-new" aria-label="Yeni elan"><span aria-hidden="true">+</span><span className="hdr-t"> Yeni elan</span></Link>}
        </div>
      </div>
    </header>
  );
}
