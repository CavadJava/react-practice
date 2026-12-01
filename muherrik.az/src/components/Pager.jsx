import { useEffect, useState } from 'react';

// ---------- shared pagination ----------
// page-size choice is remembered per section (browser only)
export function useLimit(key, def) {
  const [limit, setL] = useState(() => { try { return Number(localStorage.getItem('adm_limit_' + key)) || def; } catch { return def; } });
  const setLimit = (v) => { setL(v); try { localStorage.setItem('adm_limit_' + key, String(v)); } catch { /* ignore */ } };
  return [limit, setLimit];
}

// « ‹ 1 … 4 5 [6] 7 8 … 13 › »  ·  "121–140 / 245"  ·  page size  ·  jump to page
export default function Pager({ page, total, limit, onPage, onLimit, sizes = [10, 20, 50, 100], compact }) {
  const pages = Math.max(1, Math.ceil((total || 0) / (limit || 1)));
  const [jump, setJump] = useState('');
  // the page we are on no longer exists (e.g. every item on the last page was deleted) → fall back to the last one
  useEffect(() => { if (total > 0 && page > pages) onPage(pages); }, [total, page, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!total || page > pages) return null;
  const go = (p) => {
    const n = Math.min(pages, Math.max(1, p));
    if (n !== page) { onPage(n); if (!compact) window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  const nums = [];
  const win = compact ? 1 : 2;
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= win) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <nav className={'pg' + (compact ? ' compact' : '')} aria-label="Səhifələr">
      <span className="pg-info">{from}–{to} <small>/ {total}</small></span>
      {pages > 1 && (
        <div className="pg-nums">
          {!compact && <button disabled={page <= 1} onClick={() => go(1)} aria-label="İlk səhifə" title="İlk səhifə">«</button>}
          <button disabled={page <= 1} onClick={() => go(page - 1)} aria-label="Əvvəlki">‹</button>
          {nums.map((n, i) => (n === '…'
            ? <span key={'e' + i} className="pg-gap">…</span>
            : <button key={n} className={n === page ? 'on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => go(n)}>{n}</button>))}
          <button disabled={page >= pages} onClick={() => go(page + 1)} aria-label="Növbəti">›</button>
          {!compact && <button disabled={page >= pages} onClick={() => go(pages)} aria-label="Son səhifə" title="Son səhifə">»</button>}
        </div>
      )}
      {!compact && (
        <div className="pg-tools">
          {onLimit && (
            <select value={limit} onChange={(e) => onLimit(Number(e.target.value))} aria-label="Səhifədə">
              {sizes.map((n) => <option key={n} value={n}>{n} / səhifə</option>)}
            </select>
          )}
          {pages > 5 && (
            <form onSubmit={(e) => { e.preventDefault(); if (jump) go(Number(jump)); setJump(''); }}>
              <input type="number" min={1} max={pages} placeholder="Səh." value={jump} onChange={(e) => setJump(e.target.value)} aria-label="Səhifəyə keç" />
            </form>
          )}
        </div>
      )}
    </nav>
  );
}
