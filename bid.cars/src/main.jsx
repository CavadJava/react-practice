import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Link } from 'react-router-dom';
import Search from './pages/Search.jsx';
import LotPage from './pages/LotPage.jsx';
import Watchlist from './pages/Watchlist.jsx';
import MyBids from './pages/MyBids.jsx';
import Calculator from './pages/Calculator.jsx';
import { useWatchlist, useBids } from './store.js';
import './styles.css';

function App() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('bidcars.theme') || 'light'; } catch { return 'light'; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('bidcars.theme', theme); } catch {} }, [theme]);
  const w = useWatchlist(); const b = useBids(); const nb = Object.keys(b.all).length;
  return (
    <BrowserRouter>
      <header className="header"><div className="container header-inner">
        <Link to="/" className="logo"><span className="logo-mark">B</span>Bid<span className="accent">Cars</span></Link>
        <nav className="nav">
          <NavLink to="/" end>Search</NavLink>
          <NavLink to="/watchlist">Watchlist{w.list.length > 0 && <span className="badge">{w.list.length}</span>}</NavLink>
          <NavLink to="/bids">My bids{nb > 0 && <span className="badge">{nb}</span>}</NavLink>
          <NavLink to="/calculator">Calculator</NavLink>
        </nav>
        <div className="header-actions">
          <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">{theme === 'dark' ? '☀' : '☾'}</button>
        </div>
      </div></header>
      <main className="container">
        <Routes>
          <Route path="/" element={<Search />} />
          <Route path="/:lang/search/results" element={<Search />} />
          <Route path="/lot/:id" element={<LotPage />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="/bids" element={<MyBids />} />
          <Route path="/calculator" element={<Calculator />} />
        </Routes>
      </main>
      <footer className="footer">BidCars demo · Copart & IAAI style auction data is simulated</footer>
    </BrowserRouter>
  );
}
createRoot(document.getElementById('root')).render(<App />);
