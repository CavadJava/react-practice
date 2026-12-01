import { Routes, Route, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import Home from './components/Home.jsx';
import ListingDetail from './components/ListingDetail.jsx';
import NewListing from './components/NewListing.jsx';
import Favorites from './components/Favorites.jsx';
import Compare, { CompareBar } from './components/Compare.jsx';
import MarketStats from './components/MarketStats.jsx';
import ChargingMap from './components/ChargingMap.jsx';
import CostCalculator from './components/CostCalculator.jsx';
import AdminPage from './components/AdminPage.jsx';
import LoginPage from './components/LoginPage.jsx';
import PortalLogin from './components/PortalLogin.jsx';
import Valuation from './components/Valuation.jsx';
import MyListings from './components/MyListings.jsx';
import Messages from './components/Messages.jsx';
import NotificationsPage from './components/Notifications.jsx';
import RefWelcome from './components/RefWelcome.jsx';
import Landing from './components/Landing.jsx';
import AdRail from './components/AdRail.jsx';
import PreviewBar from './components/PreviewBar.jsx';
import TopBar from './components/TopBar.jsx';
import { useSiteSettings } from './siteSettings.js';
import { useLayout, useMinWidth } from './layout.js';
import CreditPage from './components/CreditPage.jsx';

function useFavorites() {
  const [favs, setFavs] = useState(() => {
    try { return JSON.parse(localStorage.getItem('favs') || '[]'); } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {} }, [favs]);
  const toggle = (id) => setFavs((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  return { favs, toggle };
}

export default function App() {
  const fav = useFavorites();
  const adsOn = useSiteSettings()['ads.rails'] !== false; // default on until settings load
  const lay = useLayout(); // admin-tuned dimensions → CSS variables
  const wide = useMinWidth(lay.ad_min_screen); // rails only on screens at least this wide
  const { pathname } = useLocation();
  // Auth page is a focused full-screen layout with its own logo / "Ana səhifə" / footer
  if (pathname === '/giris') return <LoginPage />;
  // Sub-store (diler / mağaza) login — same full-screen layout, reachable only by its link.
  if (/^\/m\/[^/]+\/giris\/?$/.test(pathname)) {
    return (
      <Routes>
        <Route path="/m/:slug/giris" element={<PortalLogin />} />
      </Routes>
    );
  }
  // side ad rails: listing-related pages only, wide screens only (CSS), admin can switch them off
  const adRoute = /^\/(elanlar|secilmisler|kredit|qiymetlendir|bazar)\/?$/.test(pathname) || /^\/elan\/\d+\/?$/.test(pathname);
  const main = (
    <main className={pathname === '/' ? 'landing-main' : 'container'}>
      <Routes>
        <Route path="/" element={<Landing fav={fav} />} />
        <Route path="/elanlar" element={<Home fav={fav} />} />
        <Route path="/elan/:id" element={<ListingDetail fav={fav} />} />
        <Route path="/yeni-elan" element={<NewListing />} />
        <Route path="/elan/:id/redakte" element={<NewListing />} />
        <Route path="/sarj" element={<ChargingMap />} />
        <Route path="/kalkulyator" element={<CostCalculator />} />
        <Route path="/bazar" element={<MarketStats />} />
        <Route path="/secilmisler" element={<Favorites fav={fav} />} />
        <Route path="/muqayise" element={<Compare />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/giris" element={<LoginPage />} />
        <Route path="/qiymetlendir" element={<Valuation />} />
        <Route path="/kredit" element={<CreditPage />} />
        <Route path="/elanlarim" element={<MyListings />} />
        <Route path="/mesajlar" element={<Messages />} />
        <Route path="/bildirisler" element={<NotificationsPage />} />
      </Routes>
    </main>
  );
  return (
    <>
      <PreviewBar />
      <TopBar />
      <Header favCount={fav.favs.length} />
      <RefWelcome />
      {adsOn && adRoute && wide ? <div className="with-ads"><AdRail side="left" />{main}<AdRail side="right" /></div> : main}
      <CompareBar />
      <footer className="footer">© {new Date().getFullYear()} Masinbaz.az — Azərbaycanın avtomobil bazarı</footer>
    </>
  );
}
