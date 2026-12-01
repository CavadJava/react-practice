import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { authedFetch } from '../auth.js';

const QUIZ_URL = '/content/oracle-sql-course/interview/quiz.json';

// Brauzer yaddaşı yalnız rahatlıq üçündür (qeyd, mövqe). Əlçatmazdırsa səssizcə keçilir.
function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
  return null;
}

function Md({ text }) {
  return (
    <div className="markdown iv-md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Notes({ storageKey }) {
  const [value, setValue] = useState(() => store(storageKey) || '');
  useEffect(() => setValue(store(storageKey) || ''), [storageKey]);
  return (
    <div className="iv-notes">
      <label>✍️ Öz cavabın</label>
      <textarea
        value={value}
        placeholder="Cavabını və ya SQL-ini bura yaz…"
        spellCheck={false}
        onChange={(e) => {
          setValue(e.target.value);
          store(storageKey, e.target.value);
        }}
      />
    </div>
  );
}

function Reveal({ label, text }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`iv-reveal${open ? ' open' : ''}`}>
      <button type="button" className="iv-reveal-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? '🙈' : '👁'} {label}
        <span>{open ? 'Gizlət' : 'Göstər'}</span>
      </button>
      {open && <Md text={text} />}
    </div>
  );
}

function ModulePicker({ modules }) {
  return (
    <main className="iv-wrap">
      <h1>Oracle SQL — Interview</h1>
      <p className="iv-sub">Modulu seç, suallar ardıcıl gələcək. Cavablar gizlidir, özün aç.</p>
      <div className="iv-grid">
        {modules.map((m) => {
          const seen = Number(store(`iv:pos:${m.n}`)) || 0;
          return (
            <Link key={m.n} to={`/interview/${m.n}`} className="iv-card">
              <strong>Modul {m.n}</strong>
              <span>{m.title.replace(/^Modul \d+\s*[—–-]\s*/, '')}</span>
              <small>
                {m.questions.length} sual{seen > 0 ? ` · ${seen + 1}-ci sualdan davam` : ''}
              </small>
            </Link>
          );
        })}
      </div>
    </main>
  );
}

function Player({ module: mod, modules }) {
  const navigate = useNavigate();
  const total = mod.questions.length;
  const [idx, setIdx] = useState(() => {
    const saved = Number(store(`iv:pos:${mod.n}`)) || 0;
    return Math.min(Math.max(saved, 0), total - 1);
  });
  const q = mod.questions[idx];

  const go = useCallback(
    (i) => {
      const next = Math.min(Math.max(i, 0), total - 1);
      setIdx(next);
      store(`iv:pos:${mod.n}`, String(next));
      window.scrollTo(0, 0);
    },
    [mod.n, total],
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('textarea, input')) return;
      if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'ArrowLeft') go(idx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, idx]);

  const hasQuestionText = q.blocks.some((b) => b.type === 'md');

  return (
    <main className="iv-wrap">
      <div className="iv-top">
        <Link to="/interview" className="iv-back">← Modullar</Link>
        <select
          className="iv-select"
          value={mod.n}
          aria-label="Modul seç"
          onChange={(e) => navigate(`/interview/${e.target.value}`)}
        >
          {modules.map((m) => (
            <option key={m.n} value={m.n}>
              Modul {m.n} — {m.title.replace(/^Modul \d+\s*[—–-]\s*/, '')}
            </option>
          ))}
        </select>
      </div>

      <div className="iv-progress" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={idx + 1}>
        <div style={{ width: `${((idx + 1) / total) * 100}%` }} />
      </div>
      <div className="iv-dots">
        {mod.questions.map((x, i) => (
          <button
            key={x.id}
            type="button"
            className={`${i === idx ? 'on' : ''}`}
            onClick={() => go(i)}
            aria-label={`Sual ${i + 1}`}
            aria-current={i === idx}
          >
            {i + 1}
          </button>
        ))}
      </div>

      <h2 className="iv-title">
        <span>Sual {idx + 1} / {total}</span>
        {q.title}
      </h2>

      {!hasQuestionText && <p className="iv-hint">Sualı özün cavabla, sonra cavabı aç.</p>}
      {q.blocks.map((b, i) => {
        const key = `${mod.n}-${q.id}-${i}`;
        if (b.type === 'md') return <Md key={key} text={b.text} />;
        if (b.type === 'notes') return <Notes key={key} storageKey={`iv:note:${mod.n}:${q.id}`} />;
        return <Reveal key={key} label={b.label} text={b.text} />;
      })}
      {!q.blocks.some((b) => b.type === 'notes') && <Notes storageKey={`iv:note:${mod.n}:${q.id}`} />}

      <div className="iv-nav">
        <button type="button" onClick={() => go(idx - 1)} disabled={idx === 0}>← Geri</button>
        <button type="button" className="primary" onClick={() => go(idx + 1)} disabled={idx === total - 1}>
          İrəli →
        </button>
      </div>
      <p className="iv-keys">Klaviatura: ← geri, → irəli</p>
    </main>
  );
}

export default function InterviewPage() {
  const { mod } = useParams();
  const [state, setState] = useState({ status: 'loading', modules: [] });

  useEffect(() => {
    let cancelled = false;
    authedFetch(QUIZ_URL)
      .then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then((data) => !cancelled && setState({ status: 'ok', modules: data.modules }))
      .catch(() => !cancelled && setState({ status: 'error', modules: [] }));
    return () => {
      cancelled = true;
    };
  }, []);

  const current = useMemo(
    () => state.modules.find((m) => String(m.n) === String(mod)),
    [state.modules, mod],
  );

  if (state.status === 'loading') return <p className="notice">Yüklənir…</p>;
  if (state.status === 'error') return <p className="notice">Interview məzmunu yüklənmədi.</p>;
  if (mod && !current) return <p className="notice">Belə modul tapılmadı.</p>;
  if (current) return <Player key={current.n} module={current} modules={state.modules} />;
  return <ModulePicker modules={state.modules} />;
}
