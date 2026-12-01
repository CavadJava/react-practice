import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import Search from './pages/Search.jsx';
// Listing page (pages/CarDetail.jsx) is kept but hidden: listings open on turbo.az.
function ToTurbo() {
  const { id } = useParams();
  useEffect(() => { window.location.replace(`https://turbo.az/autos/${encodeURIComponent(id)}`); }, [id]);
  return null;
}
import Compare, { CompareBar } from './pages/Compare.jsx';
import Favorites from './pages/Favorites.jsx';
import Valuation from './pages/Valuation.jsx';
import { useCompare } from './compare.js';
import { useFavorites } from './favorites.js';
import { LIVE } from './api.js';
import './styles.css';

function Header() {
  const cmp = useCompare();
  const fav = useFavorites();
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('theme') === 'dark'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
  }, [dark]);
  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/autos" className="logo"><span className="logo-mark">A</span>AvtoAxtar<span className="accent">.az</span></Link>
        <nav className="nav">
          <NavLink to="/autos" end>Elanlar</NavLink>
          {LIVE && <>
            <NavLink to="/bazar">Bazar qiyməti</NavLink>
            <NavLink to="/secilmisler">Seçilmişlər {fav.items.length > 0 && <span className="badge">{fav.items.length}</span>}</NavLink>
            <NavLink to="/muqayise">Müqayisə {cmp.ids.length > 0 && <span className="badge">{cmp.ids.length}</span>}</NavLink>
          </>}
        </nav>
        <div className="header-actions">
          <button className="icon-btn" onClick={() => setDark(!dark)} aria-label="Tema">{dark ? '☀️' : '🌙'}</button>
          <a href="https://turbo.az/autos/new" target="_blank" rel="noopener noreferrer" className="btn btn-primary">+ Yeni elan</a>
        </div>
      </div>
    </header>
  );
}

function Layout() {
  const { pathname } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  return (
    <>
      <Header />
      <main className="container"><Outlet /></main>
      {LIVE && <CompareBar />}
      <footer className="footer">© {new Date().getFullYear()} AvtoAxtar — turbo.az üçün axtarış filtri. Elanlar turbo.az-da göstərilir; bütün hüquqlar müvafiq sahiblərinə məxsusdur.</footer>
    </>
  );
}

function NotFound() {
  return (
    <div className="empty" style={{ marginTop: 24 }}>
      <h3>Səhifə tapılmadı</h3>
      <Link to="/autos" className="btn btn-primary">Axtarışa qayıt</Link>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/autos" replace />} />
          <Route path="autos" element={<Search />} />
          <Route path="autos/:id" element={<ToTurbo />} />
          {/* these pages need listings from turbo.az: off in the filter-only build */}
          <Route path="muqayise" element={LIVE ? <Compare /> : <Navigate to="/autos" replace />} />
          <Route path="secilmisler" element={LIVE ? <Favorites /> : <Navigate to="/autos" replace />} />
          <Route path="bazar" element={LIVE ? <Valuation /> : <Navigate to="/autos" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
