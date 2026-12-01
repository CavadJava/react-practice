import { Link, useLocation } from 'react-router-dom';
import { useBlocks, useCounts } from '../blocks.js';
import { fmtNum } from '../format.js';

// Strip above the header: admin-defined links with live counts (🎨 Dizayn → Bloklar). Off unless approved.
export function TopBarView({ bar, counts }) {
  if (!bar?.enabled || !bar.items?.length) return null;
  return (
    <nav className={'tbar tbar-' + (bar.style || 'dark')} aria-label="Sürətli keçidlər">
      <div className="tbar-in">
        {bar.items.map((it) => {
          const n = it.count ? counts?.[it.count] : null;
          const body = (
            <>
              {it.icon && <span className="tbar-ic" aria-hidden="true">{it.icon}</span>}
              <span>{it.label}</span>
              {n != null && <b className="tbar-n">{fmtNum(n)}</b>}
            </>
          );
          return it.href.startsWith('http')
            ? <a key={it.id} href={it.href} target="_blank" rel="noopener noreferrer">{body}</a>
            : <Link key={it.id} to={it.href}>{body}</Link>;
        })}
      </div>
    </nav>
  );
}

export default function TopBar() {
  const { topbar } = useBlocks();
  const counts = useCounts();
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin')) return null;
  return <TopBarView bar={topbar} counts={counts} />;
}
