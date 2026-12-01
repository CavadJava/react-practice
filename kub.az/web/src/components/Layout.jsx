import { useState, useEffect } from 'react';
import { Link, Outlet, useNavigate, useSearchParams, useLocation } from 'react-router-dom';

export default function Layout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    if (pathname === '/elanlar') setQ(params.get('q') ?? '');
  }, [pathname, params]);

  useEffect(() => window.scrollTo(0, 0), [pathname]);

  const submit = (e) => {
    e.preventDefault();
    const next = pathname === '/elanlar' ? new URLSearchParams(params) : new URLSearchParams();
    q.trim() ? next.set('q', q.trim()) : next.delete('q');
    next.delete('page');
    navigate(`/elanlar?${next}`);
  };

  return (
    <>
      <header className="header">
        <div className="container header__inner">
          <Link to="/" className="logo" aria-label="EvAxtar ana səhifə">
            <span className="logo__mark">E</span>
            <span>EvAxtar</span>
          </Link>
          {pathname !== '/' && <form className="searchbar" onSubmit={submit} role="search" onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Məsələn: iPhone 15, 3 otaqlı mənzil…"
              aria-label="Axtarış"
            />
            <button type="submit">Axtar</button>
          </form>}
          {pathname === '/' ? (
            <nav className="topnav">
              <Link to="/?q=mənzil satılır" reloadDocument>Satış</Link>
              <Link to="/?q=mənzil kirayə" reloadDocument>Kirayə</Link>
              <Link to="/?q=yeni tikili" reloadDocument>Yeni tikili</Link>
            </nav>
          ) : (
            <Link to="/yeni-elan" className="btn btn--primary">+ Yeni elan</Link>
          )}
        </div>
      </header>
      <main className="container main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container">© {new Date().getFullYear()} EvAxtar — daşınmaz əmlak axtarışı</div>
      </footer>
    </>
  );
}
