import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { routeUrl } from '../data/content.js';
import { authedFetch, canRead } from '../auth.js';

let indexPromise = null;
function loadIndex() {
  if (!indexPromise) {
    indexPromise = authedFetch('/search-index.json')
      .then((r) => r.json())
      .then((items) =>
        items
          .filter((it) => canRead(it.path))
          .map((it) => ({
          ...it,
          titleLc: it.title.toLowerCase(),
          hay: `${it.title} ${it.path} ${it.excerpt}`.toLowerCase(),
        })),
      )
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

function search(items, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits = [];
  for (const it of items) {
    if (!terms.every((t) => it.hay.includes(t))) continue;
    const score = terms.filter((t) => it.titleLc.includes(t)).length;
    hits.push({ it, score });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, 20).map((h) => h.it);
}

export default function SearchBox() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [items, setItems] = useState(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const ensureIndex = () => {
    if (!items) loadIndex().then(setItems, () => setItems([]));
  };

  const results = useMemo(() => (items ? search(items, query) : []), [items, query]);

  useEffect(() => setCursor(0), [query]);

  const go = (it) => {
    navigate(routeUrl(it.path));
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === 'Enter' && results[cursor]) {
      go(results[cursor]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div className="search">
      <span className="search-icon">⌕</span>
      <input
        ref={inputRef}
        value={query}
        placeholder="Axtar"
        onFocus={() => {
          ensureIndex();
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <span className="search-kbd">
        <kbd>⌘</kbd>
        <kbd>K</kbd>
      </span>
      {open && query.trim() && (
        <div className="search-results">
          {!items && <div className="search-empty">Yüklənir…</div>}
          {items && results.length === 0 && <div className="search-empty">Nəticə yoxdur</div>}
          {results.map((it, i) => (
            <button
              type="button"
              key={it.path}
              className={i === cursor ? 'active' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(it)}
              onMouseEnter={() => setCursor(i)}
            >
              <strong>{it.title}</strong>
              <small>{it.path}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
