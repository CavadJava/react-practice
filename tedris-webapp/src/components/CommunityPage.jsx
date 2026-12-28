// Community: a Q&A space tied to the course tree. Users ask questions on a
// course or lesson, others answer and like; the asker can accept an answer.
// Post text is Markdown rendered WITHOUT raw HTML, so user input never
// becomes markup.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sections, nodesByPath, routeUrl } from '../data/content.js';
import { isVisibleNode, canRead, isAdmin } from '../auth.js';
import * as api from '../community.js';
import { getTemplates, saveTemplates, resetTemplates, fillTemplate } from '../communityTemplates.js';

const PAGE = 20;
const SORTS = [
  { id: 'new', label: 'Ən yeni' },
  { id: 'top', label: 'Populyar' },
  { id: 'unanswered', label: 'Cavabsız' },
  { id: 'solved', label: 'Həll edilmiş' },
  { id: 'views', label: 'Ən çox baxılan' },
];

// The caller's own lists (?mine=…), shown in the sidebar and as a page heading.
const MINE = [
  { id: 'asked', icon: '❓', label: 'Soruşduqlarım', empty: 'Hələ sual verməmisiniz.' },
  { id: 'answered', icon: '💬', label: 'Cavab verdiklərim', empty: 'Hələ heç bir suala cavab yazmamısınız.' },
  { id: 'viewed', icon: '👁', label: 'Baxdıqlarım', empty: 'Açdığınız suallar burada görünəcək.' },
  { id: 'liked', icon: '♥', label: 'Bəyəndiklərim', empty: 'Bəyəndiyiniz suallar burada görünəcək.' },
  { id: 'saved', icon: '🔖', label: 'Saxladıqlarım', empty: 'Sualı sonra oxumaq üçün “Saxla” düyməsini basın.' },
  { id: 'interview', icon: '🎤', label: 'Interview cavablarım', empty: 'Hələ heç bir interview sualına cavab verməmisiniz.' },
];

export const LEVELS = [
  { id: 'junior', label: 'Junior' },
  { id: 'middle', label: 'Middle' },
  { id: 'senior', label: 'Senior' },
];
const levelLabel = (id) => LEVELS.find((l) => l.id === id)?.label || id;

function LevelBadge({ level }) {
  if (!level) return null;
  return <span className={`cm-level ${level}`}>{levelLabel(level)}</span>;
}

// ---------- helpers ----------

function topicParts(path) {
  if (!path) return { section: '', lesson: '' };
  const node = nodesByPath.get(path);
  const section = nodesByPath.get(path.split('/')[0]);
  return {
    section: section?.title || path.split('/')[0],
    lesson: node && section !== node ? node.title : '',
  };
}

function topicTitle(path) {
  const { section, lesson } = topicParts(path);
  return lesson ? `${section} › ${lesson}` : section;
}

const rtf = typeof Intl.RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat('az', { numeric: 'auto' }) : null;
function ago(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const sec = Math.round((t - Date.now()) / 1000);
  const abs = Math.abs(sec);
  if (rtf) {
    if (abs < 45) return 'indicə';
    if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
    if (abs < 604800) return rtf.format(Math.round(sec / 86400), 'day');
  }
  return new Date(t).toLocaleDateString('az-AZ', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fullDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('az-AZ', { dateStyle: 'long', timeStyle: 'short' });
}

function hue(str = '') {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

function plain(md = '') {
  return md
    .replace(/```[\s\S]*?(```|$)/g, ' [kod] ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, ' ')
    .replace(/[#>*_~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Runs fn when deps change; returns [{data, error, loading}, setState].
function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    run()
      .then((data) => live && setState({ data, error: '', loading: false }))
      .catch((e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => {
      live = false;
    };
  }, [run]);
  return [state, setState];
}

// ---------- small UI ----------

function Avatar({ nick, size = 32 }) {
  const n = nick || '?';
  return (
    <span
      className="cm-avatar"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue(n)} 62% 48%)` }}
      aria-hidden="true"
    >
      {n.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Author({ nick, name, withAvatar = false, size = 22 }) {
  const inner = (
    <>
      {withAvatar && <Avatar nick={nick || name} size={size} />}
      <span>{nick ? `@${nick}` : name}</span>
    </>
  );
  if (!nick) return <span className="cm-author">{inner}</span>;
  return (
    <Link to={`/community/u/${encodeURIComponent(nick)}`} className="cm-author">
      {inner}
    </Link>
  );
}

function Time({ iso, edited }) {
  return (
    <span className="cm-time" title={fullDate(iso)}>
      {ago(iso)}
      {edited && <span title={`Redaktə: ${fullDate(edited)}`}> · redaktə edilib</span>}
    </span>
  );
}

function TopicBadge({ topic }) {
  const { section, lesson } = topicParts(topic);
  return (
    <Link to={`/community?topic=${encodeURIComponent(topic)}`} className="cm-badge" title={topicTitle(topic)}>
      <span className="cm-badge-sec">{section}</span>
      {lesson && <span className="cm-badge-les">{lesson}</span>}
    </Link>
  );
}

const mdComponents = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ),
  img: ({ alt }) => <span className="cm-meta">[şəkil: {alt}]</span>,
  // "> 💡 …", "> ⚠️ …", "> ✅ …", "> ❌ …" render as coloured callouts.
  blockquote: ({ node, children }) => {
    const first = node?.children?.find((c) => c.type === 'element')?.children?.[0];
    const text = first?.type === 'text' ? first.value.trim() : '';
    const kind = text.startsWith('💡') ? 'tip' : text.startsWith('⚠') ? 'warn' : text.startsWith('✅') ? 'ok' : text.startsWith('❌') ? 'bad' : '';
    return <blockquote className={kind ? `cm-callout ${kind}` : undefined}>{children}</blockquote>;
  },
  table: ({ children }) => (
    <div className="cm-table-wrap">
      <table>{children}</table>
    </div>
  ),
};

function Md({ children }) {
  return (
    <div className="markdown cm-md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

function Skeleton({ rows = 3 }) {
  return (
    <ul className="cm-feed" aria-busy="true" aria-label="Yüklənir">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="cm-post cm-skel">
          <span className="cm-skel-line w60" />
          <span className="cm-skel-line w90" />
          <span className="cm-skel-line w40" />
        </li>
      ))}
    </ul>
  );
}

function Empty({ title, text, action }) {
  return (
    <div className="cm-empty">
      <div className="cm-empty-icon">💬</div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

function LikeButton({ post, onChange, big = false }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`cm-like${post.liked ? ' on' : ''}${big ? ' big' : ''}`}
      disabled={busy}
      aria-pressed={post.liked}
      title={post.liked ? 'Bəyənməni geri al' : 'Faydalıdır'}
      onClick={async () => {
        setBusy(true);
        const prev = post;
        onChange({ ...post, liked: !post.liked, like_count: post.like_count + (post.liked ? -1 : 1) });
        try {
          const r = await api.toggleLike(post.id);
          onChange({ ...prev, liked: r.liked, like_count: r.like_count });
        } catch {
          onChange(prev);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="cm-like-icon">{post.liked ? '♥' : '♡'}</span>
      <span>{post.like_count}</span>
    </button>
  );
}

function SaveButton({ post, onChange, withLabel = false }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`cm-save${post.bookmarked ? ' on' : ''}`}
      disabled={busy}
      aria-pressed={post.bookmarked}
      title={post.bookmarked ? 'Saxlanılanlardan çıxar' : 'Sonra oxumaq üçün saxla'}
      onClick={async () => {
        setBusy(true);
        const prev = post;
        onChange({ ...post, bookmarked: !post.bookmarked });
        try {
          const r = await api.toggleBookmark(post.id);
          onChange({ ...prev, bookmarked: r.bookmarked });
        } catch {
          onChange(prev);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span aria-hidden="true">{post.bookmarked ? '🔖' : '🏷'}</span>
      {withLabel && <span>{post.bookmarked ? 'Saxlanılıb' : 'Saxla'}</span>}
    </button>
  );
}

// ---------- templates ----------

// Dialog where a user edits their own template set (kept in this browser).
function TemplateManager({ kind, onClose, onSaved }) {
  const [list, setList] = useState(() => getTemplates(kind).map((t) => ({ ...t })));
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState(() => (window.innerWidth < 900 ? 'edit' : 'split'));
  const cur = list[sel];
  const patch = (k, v) => setList((l) => l.map((t, i) => (i === sel ? { ...t, [k]: v } : t)));
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="cm-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cm-modal" role="dialog" aria-modal="true" aria-label="Şablonları redaktə et">
        <div className="cm-modal-head">
          <h3>{kind === 'post' ? 'Sual şablonları' : 'Cavab şablonları'}</h3>
          <button type="button" className="cm-act" aria-label="Bağla" onClick={onClose}>✕</button>
        </div>
        <div className="cm-tm">
          <ul className="cm-tm-list">
            {list.map((t, i) => (
              <li key={t.id}>
                <button type="button" className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>{t.name || 'Adsız şablon'}</button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="cm-tm-add"
                onClick={() => {
                  setList((l) => [...l, { id: `own-${Date.now()}`, name: 'Yeni şablon', title: '', body: '' }]);
                  setSel(list.length);
                }}
              >
                + Yeni şablon
              </button>
            </li>
          </ul>
          {cur ? (
            <div className="cm-tm-edit">
              <label className="cm-label" htmlFor="tm-name">Ad</label>
              <input id="tm-name" className="cm-input" value={cur.name} maxLength={60} onChange={(e) => patch('name', e.target.value)} />
              {kind === 'post' && (
                <>
                  <label className="cm-label" htmlFor="tm-title">Başlıq (istəyə görə)</label>
                  <input id="tm-title" className="cm-input" value={cur.title || ''} maxLength={200} onChange={(e) => patch('title', e.target.value)} />
                </>
              )}
              <div className="cm-tm-bodyhead">
                <label className="cm-label" htmlFor="tm-body">Mətn</label>
                <div className="cm-seg" role="tablist" aria-label="Görünüş">
                  {[
                    ['split', 'Yan-yana'],
                    ['edit', 'Redaktə'],
                    ['preview', 'Önizləmə'],
                  ].map(([m, label]) => (
                    <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className={`cm-tm-panes ${mode}`}>
                {mode !== 'preview' && (
                  <textarea id="tm-body" className="cm-tm-body" rows={14} value={cur.body} onChange={(e) => patch('body', e.target.value)} />
                )}
                {mode !== 'edit' && (
                  <div className="cm-tm-preview" aria-label="Önizləmə">
                    {kind === 'post' && cur.title && <h4 className="cm-tm-ptitle">{fillTemplate(cur.title, 'Nümunə dərs')}</h4>}
                    {cur.body.trim() ? <Md>{fillTemplate(cur.body, 'Nümunə dərs')}</Md> : <p className="cm-meta">Mətn boşdur.</p>}
                  </div>
                )}
              </div>
              <span className="cm-hint">{'{{mövzu}}'} yazdığınız yerə dərsin adı qoyulur.</span>
              <div className="cm-actions start">
                <button
                  type="button"
                  className="cm-act danger"
                  onClick={() => {
                    setList((l) => l.filter((_, i) => i !== sel));
                    setSel(0);
                  }}
                >
                  Bu şablonu sil
                </button>
              </div>
            </div>
          ) : (
            <p className="cm-meta cm-tm-edit">Şablon yoxdur. “+ Yeni şablon” ilə əlavə edin.</p>
          )}
        </div>
        <div className="cm-modal-foot">
          <button
            type="button"
            className="cm-btn ghost"
            onClick={() => {
              if (!window.confirm('Bütün dəyişikliklər silinsin və standart şablonlar qaytarılsın?')) return;
              const d = resetTemplates(kind);
              setList(d.map((t) => ({ ...t })));
              setSel(0);
              onSaved(d);
            }}
          >
            Standarta qaytar
          </button>
          <span className="cm-grow" />
          <button type="button" className="cm-btn ghost" onClick={onClose}>Ləğv et</button>
          <button
            type="button"
            className="cm-btn primary"
            onClick={() => {
              const clean = list.filter((t) => t.name.trim() || t.body.trim());
              saveTemplates(kind, clean);
              onSaved(clean);
              onClose();
            }}
          >
            Yadda saxla
          </button>
        </div>
      </div>
    </div>
  );
}

// "📋 Şablon" menu in the editor bar.
function TemplateMenu({ kind, topic, value, onApply }) {
  const [open, setOpen] = useState(false);
  const [managing, setManaging] = useState(false);
  const [list, setList] = useState(() => getTemplates(kind));
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const apply = (t) => {
    setOpen(false);
    if (value.trim() && !window.confirm('Yazdığınız mətn şablonla əvəz olunsun?')) return;
    onApply({ ...t, body: fillTemplate(t.body, topic), title: fillTemplate(t.title, topic) });
  };
  return (
    <div className="cm-tpl" ref={box}>
      <button type="button" className={`cm-tpl-btn${open ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        📋 Şablon <span className="caret">▾</span>
      </button>
      {open && (
        <div className="cm-tpl-menu" role="menu">
          {list.length === 0 && <p className="cm-meta">Şablon yoxdur.</p>}
          {list.map((t) => (
            <button key={t.id} type="button" role="menuitem" onClick={() => apply(t)}>
              <strong>{t.name}</strong>
              <span>{plain(fillTemplate(t.body, topic)).slice(0, 70)}</span>
            </button>
          ))}
          <button
            type="button"
            className="cm-tpl-manage"
            onClick={() => {
              setOpen(false);
              setManaging(true);
            }}
          >
            ✎ Şablonları redaktə et
          </button>
        </div>
      )}
      {managing && <TemplateManager kind={kind} onClose={() => setManaging(false)} onSaved={setList} />}
    </div>
  );
}

// First-time hint: empty editor shows template chips to start from.
function TemplateChips({ kind, topic, onApply }) {
  const list = getTemplates(kind).slice(0, 4);
  if (!list.length) return null;
  return (
    <div className="cm-tpl-chips">
      <span>Şablonla başla:</span>
      {list.map((t) => (
        <button key={t.id} type="button" onClick={() => onApply({ ...t, body: fillTemplate(t.body, topic), title: fillTemplate(t.title, topic) })}>
          {t.name}
        </button>
      ))}
    </div>
  );
}

// ---------- editor ----------

function Editor({ value, onChange, placeholder, rows = 7, onSubmit, id, templateKind, topic, onTemplate }) {
  const [tab, setTab] = useState('write');
  const ref = useRef(null);
  const wrap = (before, after = before, ph = 'mətn') => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b) || ph;
    onChange(value.slice(0, a) + before + sel + after + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + sel.length);
    });
  };
  return (
    <div className="cm-editor">
      <div className="cm-editor-bar">
        <div className="cm-seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'write'} className={tab === 'write' ? 'on' : ''} onClick={() => setTab('write')}>
            Yaz
          </button>
          <button type="button" role="tab" aria-selected={tab === 'preview'} className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}>
            Önizləmə
          </button>
        </div>
        {tab === 'write' && templateKind && (
          <TemplateMenu
            kind={templateKind}
            topic={topic}
            value={value}
            onApply={(t) => {
              onChange(t.body);
              onTemplate?.(t);
              requestAnimationFrame(() => ref.current?.focus());
            }}
          />
        )}
        {tab === 'write' && (
          <div className="cm-tools">
            <button type="button" title="Qalın" onClick={() => wrap('**')}><b>B</b></button>
            <button type="button" title="Kursiv" onClick={() => wrap('_')}><i>I</i></button>
            <button type="button" title="Kod" onClick={() => wrap('`')}>{'<>'}</button>
            <button type="button" title="Kod bloku" onClick={() => wrap('\n```sql\n', '\n```\n', 'SELECT * FROM employees;')}>{'{ }'}</button>
            <button type="button" title="Siyahı" onClick={() => wrap('\n- ', '', 'element')}>•</button>
            <button type="button" title="Cədvəl" onClick={() => wrap('\n| Sütun 1 | Sütun 2 | Sütun 3 |\n|---|---|---|\n| ', ' |  |  |\n|  |  |  |\n', 'dəyər')}>▦</button>
            <button type="button" title="Məsləhət (mavi qutu)" onClick={() => wrap('\n> 💡 **Məsləhət:** ', '\n', 'mətn')}>💡</button>
            <button type="button" title="Diqqət (sarı qutu)" onClick={() => wrap('\n> ⚠️ **Diqqət:** ', '\n', 'mətn')}>⚠️</button>
            <button type="button" title="Düzgün (yaşıl qutu)" onClick={() => wrap('\n> ✅ **Düzgün:** ', '\n', 'mətn')}>✅</button>
            <button type="button" title="Səhv (qırmızı qutu)" onClick={() => wrap('\n> ❌ **Səhv:** ', '\n', 'mətn')}>❌</button>
            <button type="button" title="Link" onClick={() => wrap('[', '](https://)', 'link')}>🔗</button>
          </div>
        )}
      </div>
      {tab === 'write' && templateKind && !value.trim() && (
        <TemplateChips
          kind={templateKind}
          topic={topic}
          onApply={(t) => {
            onChange(t.body);
            onTemplate?.(t);
            requestAnimationFrame(() => ref.current?.focus());
          }}
        />
      )}
      {tab === 'write' ? (
        <textarea
          id={id}
          ref={ref}
          rows={rows}
          value={value}
          maxLength={10000}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSubmit) {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
      ) : (
        <div className="cm-preview">{value.trim() ? <Md>{value}</Md> : <p className="cm-meta">Önizləmə üçün mətn yoxdur.</p>}</div>
      )}
      <div className="cm-editor-foot">
        <span>Markdown dəstəklənir · Ctrl/⌘ + Enter göndərir</span>
        <span className={value.length > 9500 ? 'warn' : ''}>{value.length}/10000</span>
      </div>
    </div>
  );
}

// Lesson <select> grouped by folder: "Kod Review › Junior › Ən çox soruşulan".
// Each group starts with a "Hamısı" option (the folder path filters all of
// its lessons), titles lose the repeated "Tapşırıq:" prefix and the coloured
// difficulty dot becomes a word.
const DOTS = { '🟢': 'asan', '🟡': 'orta', '🔴': 'çətin' };
function lessonLabel(title) {
  let t = title.replace(/^Tapşırıq:\s*/, '');
  const dot = t.match(/\s*(🟢|🟡|🔴)\s*$/u);
  if (dot) t = `${t.slice(0, dot.index)} · ${DOTS[dot[1]]}`;
  return t;
}
// "🟢 Junior Kod Review Tapşırıqları" under "Kod Review" -> "Junior";
// "🟢 Junior — Ən Çox Verilən 25 Sual" under "… › Junior" -> "Ən Çox Verilən 25 Sual".
function folderLabel(title, trail) {
  let t = title.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const parts = t.split(/\s+—\s+/);
  t = parts.length > 1 && trail.some((x) => x === parts[0].trim()) ? parts.slice(1).join(' — ') : parts[0];
  for (const x of trail) if (t !== x && t.includes(x)) t = t.replace(x, '').trim();
  t = t.replace(/\s*Tapşırıqları$/, '').trim();
  return t || title;
}
function lessonGroups(section) {
  const groups = [];
  (function walk(nodes, trail, folderPath) {
    const files = nodes.filter((n) => n.type === 'file' && canRead(n.path));
    if (files.length) groups.push({ label: trail.join(' › ') || 'Ümumi', path: folderPath, items: files });
    for (const n of nodes) if (n.type !== 'file' && n.children) walk(n.children, [...trail, folderLabel(n.title || n.name, trail)], n.path);
  })(section.children || [], [], null);
  return groups;
}

function TopicPicker({ value, onChange, compact = false }) {
  const visibleSections = useMemo(() => sections.filter(isVisibleNode), []);
  const sectionPath = value ? value.split('/')[0] : '';
  const groups = useMemo(() => {
    const s = nodesByPath.get(sectionPath);
    return s ? lessonGroups(s) : [];
  }, [sectionPath]);
  return (
    <div className={`cm-topic${compact ? ' compact' : ''}`}>
      <select aria-label="Kurs" value={sectionPath} onChange={(e) => onChange(e.target.value)}>
        <option value="">{compact ? 'Bütün kurslar' : '— Kurs seç —'}</option>
        {visibleSections.map((s) => (
          <option key={s.path} value={s.path}>{s.title}</option>
        ))}
      </select>
      {sectionPath && (
        <select aria-label="Dərs" value={value} onChange={(e) => onChange(e.target.value || sectionPath)}>
          <option value={sectionPath}>{compact ? 'Bütün dərslər' : 'Kurs üzrə ümumi sual'}</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={`📁 ${g.label}`}>
              {g.path && g.items.length > 1 && (
                <option value={g.path}>Hamısı — {g.label.split(' › ').pop()} ({g.items.length})</option>
              )}
              {g.items.map((f) => (
                <option key={f.path} value={f.path}>{lessonLabel(f.title)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}

// ---------- composer ----------

export function NewPost({ topic, onCreated, fixed = false, onCancel, autoOpen = false, label = '+ Sual ver', interview = false }) {
  const [open, setOpen] = useState(autoOpen);
  const [level, setLevel] = useState('middle');
  const [model, setModel] = useState('');
  const [t, setT] = useState(topic || '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [tplTitle, setTplTitle] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setT(topic || ''), [topic]);

  if (!open) {
    return (
      <button type="button" className="cm-ask-bar" onClick={() => setOpen(true)}>
        <span className="cm-ask-plus">+</span>
        <span>{label}</span>
      </button>
    );
  }
  const close = () => {
    setOpen(false);
    setErr('');
    onCancel?.();
  };
  const submit = async () => {
    setErr('');
    if (!t) return setErr('Sualın aid olduğu kursu seçin.');
    if (title.trim().length < 8) return setErr('Başlıq ən azı 8 simvol olsun — sualı qısa və aydın ifadə edin.');
    if (body.trim().length < 15) return setErr('Sualı bir az ətraflı yazın (ən azı 15 simvol).');
    if (tplBody && body.trim() === tplBody.trim()) return setErr('Şablonu öz məlumatınızla doldurun.');
    if (tplTitle && title.trim() === tplTitle.trim() && title.includes('…')) return setErr('Başlıqdakı “…” yerlərini öz sualınıza uyğun düzəldin.');
    setBusy(true);
    try {
      const p = await api.createPost(t, title, body, interview ? { kind: 'interview', difficulty: level, model_answer: model } : {});
      setTitle('');
      setBody('');
      setModel('');
      setTplBody('');
      setTplTitle('');
      setOpen(autoOpen);
      onCreated(p);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="cm-composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="cm-field">
        <span className="cm-label">Mövzu</span>
        {fixed ? <TopicBadge topic={t} /> : <TopicPicker value={t} onChange={setT} />}
      </div>
      <div className="cm-field">
        <label className="cm-label" htmlFor="cm-title">Başlıq</label>
        <input
          id="cm-title"
          className="cm-input"
          value={title}
          maxLength={200}
          placeholder="Məs.: WHERE ilə HAVING arasında fərq nədir?"
          onChange={(e) => setTitle(e.target.value)}
        />
        <span className="cm-hint">{title.length}/200</span>
      </div>
      <div className="cm-field">
        <label className="cm-label" htmlFor="cm-body">Təfərrüat</label>
        <Editor
          id="cm-body"
          value={body}
          onChange={setBody}
          onSubmit={submit}
          templateKind={interview ? undefined : 'post'}
          topic={topicParts(t).lesson || topicParts(t).section}
          onTemplate={(tp) => {
            setTplBody(tp.body);
            if (tp.title && (!title.trim() || title === tplTitle)) {
              setTitle(tp.title);
              setTplTitle(tp.title);
            }
          }}
          placeholder={
            interview
              ? 'Tapşırığın şərti, giriş/çıxış nümunələri, məhdudiyyətlər…'
              : 'Nə etməyə çalışırsınız, nə gözləyirdiniz və nə alındı? Kodu və xəta mesajını əlavə edin.'
          }
        />
      </div>
      {interview && (
        <>
          <div className="cm-field">
            <span className="cm-label">Çətinlik</span>
            <div className="cm-seg cm-levels" role="radiogroup" aria-label="Çətinlik">
              {LEVELS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={level === l.id} className={level === l.id ? 'on' : ''} onClick={() => setLevel(l.id)}>
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <div className="cm-field">
            <label className="cm-label" htmlFor="cm-model">Nümunə cavab <span className="cm-hint">(namizəd öz cavabını göndərəndən sonra görür)</span></label>
            <Editor id="cm-model" value={model} onChange={setModel} rows={6} placeholder="Gözlənilən həll, mürəkkəblik (Big-O), edge case-lər…" />
          </div>
        </>
      )}
      {err && <p className="cm-error" role="alert">{err}</p>}
      <div className="cm-actions">
        <button type="button" className="cm-btn ghost" onClick={close}>Ləğv et</button>
        <button type="submit" className="cm-btn primary" disabled={busy}>{busy ? 'Paylaşılır…' : interview ? 'Interview sualını paylaş' : 'Sualı paylaş'}</button>
      </div>
    </form>
  );
}

// ---------- feed ----------

export function PostItem({ post: p, onChange, showTopic = true, focus = false, num }) {
  const solved = Boolean(p.solved_reply_id);
  if (p.kind === 'interview') {
    return (
      <li className={`cm-post iv${focus ? ' cm-focus' : ''}`} id={`post-${p.id}`}>
        {num && <span className="cm-num">#{num}</span>}
        <div className="cm-post-stats">
          <LikeButton post={p} onChange={onChange} />
          <Link to={`/community/post/${p.id}`} className={`cm-answers${p.answered_by_me ? ' solved' : ''}`} title={p.answered_by_me ? 'Cavab vermisiniz' : 'Cavab verin'}>
            <strong>{p.answered_by_me ? '✓' : '🎤'}</strong>
            <span>{p.answered_by_me ? 'cavab' : 'cavabla'}</span>
          </Link>
        </div>
        <div className="cm-post-main">
          <div className="cm-post-top">
            <LevelBadge level={p.difficulty} />
            <Link to={`/community/post/${p.id}`} className="cm-post-title">{p.title}</Link>
            <SaveButton post={p} onChange={onChange} />
          </div>
          <p className="cm-excerpt">{plain(p.body)}</p>
          <div className="cm-post-meta">
            {showTopic && <TopicBadge topic={p.topic} />}
            <span className="cm-post-by">
              {isAdmin() && <span className="cm-views">{p.reply_count} namizəd</span>}
              <Time iso={p.created_at} />
              <span className="cm-views" title={`${p.view_count} baxış`}>👁 {p.view_count}</span>
            </span>
          </div>
        </div>
      </li>
    );
  }
  return (
    <li className="cm-post">
      <div className="cm-post-stats">
        <LikeButton post={p} onChange={onChange} />
        <Link
          to={`/community/post/${p.id}`}
          className={`cm-answers${solved ? ' solved' : p.reply_count ? ' has' : ''}`}
          title={solved ? 'Həll edilib' : `${p.reply_count} cavab`}
        >
          <strong>{solved ? '✓' : p.reply_count}</strong>
          <span>{solved ? 'həll' : 'cavab'}</span>
        </Link>
      </div>
      <div className="cm-post-main">
        <div className="cm-post-top">
          <Link to={`/community/post/${p.id}`} className="cm-post-title">{p.title}</Link>
          <SaveButton post={p} onChange={onChange} />
        </div>
        <p className="cm-excerpt">{plain(p.body)}</p>
        <div className="cm-post-meta">
          {showTopic && <TopicBadge topic={p.topic} />}
          <span className="cm-post-by">
            <Author nick={p.author_nick} name={p.author_name} withAvatar size={20} />
            <Time iso={p.created_at} />
            <span className="cm-views" title={`${p.view_count} baxış`}>👁 {p.view_count}</span>
          </span>
        </div>
      </div>
    </li>
  );
}

// start: initial offset (opening the list around a question); focusId is
// highlighted and scrolled to; numbered=true shows #n (position in the list).
function Feed({ query, empty, showTopic = true, start = 0, focusId, numbered = false }) {
  const [items, setItems] = useState([]);
  const [from, setFrom] = useState(start);
  const [prev, setPrev] = useState(false);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const key = JSON.stringify(query) + '|' + start;

  useEffect(() => {
    let live = true;
    setLoading(true);
    setErr('');
    api
      .listPosts({ ...query, limit: PAGE, offset: start || undefined })
      .then((r) => {
        if (!live) return;
        setFrom(start);
        setItems(r.items);
        setTotal(r.total);
        setHasMore(r.has_more);
      })
      .catch((e) => live && setErr(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const loadMore = async () => {
    setMore(true);
    try {
      const r = await api.listPosts({ ...query, limit: PAGE, offset: from + items.length });
      setItems((l) => [...l, ...r.items.filter((p) => !l.some((x) => x.id === p.id))]);
      setHasMore(r.has_more);
    } catch (e) {
      setErr(e.message);
    } finally {
      setMore(false);
    }
  };

  const loadPrev = async () => {
    setPrev(true);
    try {
      const off = Math.max(0, from - PAGE);
      const r = await api.listPosts({ ...query, limit: from - off, offset: off || undefined });
      setItems((l) => [...r.items.filter((p) => !l.some((x) => x.id === p.id)), ...l]);
      setFrom(off);
    } catch (e) {
      setErr(e.message);
    } finally {
      setPrev(false);
    }
  };

  useEffect(() => {
    if (!loading && focusId) document.getElementById(`post-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [loading, focusId]);

  if (loading) return <Skeleton />;
  if (err) return <p className="cm-error" role="alert">{err}</p>;
  if (items.length === 0) return empty;
  const update = (np) => setItems((l) => l.map((x) => (x.id === np.id ? np : x)));
  return (
    <>
      <p className="cm-count">{total} sual{from > 0 && ` · #${from + 1}-dən göstərilir`}</p>
      {from > 0 && (
        <button type="button" className="cm-btn ghost cm-more" onClick={loadPrev} disabled={prev}>
          {prev ? 'Yüklənir…' : `↑ Əvvəlki suallar (${from})`}
        </button>
      )}
      <ul className="cm-feed">
        {items.map((p, i) => (
          <PostItem key={p.id} post={p} onChange={update} showTopic={showTopic} focus={p.id === focusId} num={numbered ? from + i + 1 : undefined} />
        ))}
      </ul>
      {hasMore && (
        <button type="button" className="cm-btn ghost cm-more" onClick={loadMore} disabled={more}>
          {more ? 'Yüklənir…' : 'Daha çox göstər'}
        </button>
      )}
    </>
  );
}

function Sidebar({ active = '' }) {
  const [{ data: st }] = useAsync(() => api.getStats(), []);
  const [{ data: me }] = useAsync(() => api.getMe(), []);
  const [{ data: act }] = useAsync(() => api.getActivity(), [active]);
  return (
    <aside className="cm-aside">
      {me && (
        <Link to="/community/me" className="cm-card cm-mecard">
          <Avatar nick={me.nick} size={40} />
          <span>
            <strong>@{me.nick}</strong>
            <small>{me.post_count} sual · {me.reply_count} cavab</small>
          </span>
          <span className="cm-chev">›</span>
        </Link>
      )}
      <nav className="cm-card cm-mine" aria-label="Mənim fəaliyyətim">
        <h3 className="cm-card-h">Mənim fəaliyyətim</h3>
        <Link to="/community" className={!active ? 'on' : ''}>
          <span aria-hidden="true">🏠</span>
          <span>Bütün suallar</span>
        </Link>
        {MINE.map((m) => (
          <Link key={m.id} to={`/community?mine=${m.id}`} className={active === m.id ? 'on' : ''}>
            <span aria-hidden="true">{m.icon}</span>
            <span>{m.label}</span>
            <span className="cm-mine-n">{act ? act[m.id] : ''}</span>
          </Link>
        ))}
      </nav>
      <div className="cm-card">
        <h3 className="cm-card-h">Statistika</h3>
        <div className="cm-statgrid">
          <div><strong>{st?.posts ?? '–'}</strong><span>sual</span></div>
          <div><strong>{st?.replies ?? '–'}</strong><span>cavab</span></div>
          <div><strong>{st?.solved ?? '–'}</strong><span>həll</span></div>
          <div><strong>{st?.members ?? '–'}</strong><span>üzv</span></div>
        </div>
      </div>
      {st?.top_contributors?.length > 0 && (
        <div className="cm-card">
          <h3 className="cm-card-h">Ən aktiv üzvlər</h3>
          <ol className="cm-leaders">
            {st.top_contributors.map((c, i) => (
              <li key={c.nick}>
                <span className={`cm-rank r${i + 1}`}>{i + 1}</span>
                <Author nick={c.nick} withAvatar size={24} />
                <span className="cm-score" title="Bal: sual 2 · cavab 3 · qəbul olunmuş cavab 10 · like 1">{c.score}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="cm-card cm-tips">
        <h3 className="cm-card-h">Yaxşı sual necə yazılır</h3>
        <ul>
          <li>Başlıqda problemi bir cümlə ilə yazın.</li>
          <li>Nə etdiyinizi və nə gözlədiyinizi izah edin.</li>
          <li>Kodu <code>```</code> bloku içində paylaşın.</li>
          <li>Kömək edən cavabı <b>✓ qəbul edin</b>.</li>
        </ul>
      </div>
    </aside>
  );
}

function Home() {
  const [params, setParams] = useSearchParams();
  const topic = params.get('topic') || '';
  const sort = params.get('sort') || (params.get('kind') === 'interview' ? 'lesson' : 'new');
  const q = params.get('q') || '';
  const mine = MINE.find((m) => m.id === params.get('mine'));
  const iv = params.get('kind') === 'interview' || mine?.id === 'interview';
  const level = params.get('level') || '';
  const focus = Number(params.get('focus')) || 0;
  const at = Number(params.get('at')) || 0;
  const admin = isAdmin();
  const [search, setSearch] = useState(q);
  const [asking, setAsking] = useState(params.get('ask') === '1');
  const navigate = useNavigate();

  const set = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (next.get('sort') === 'new') next.delete('sort');
    next.delete('ask');
    next.delete('focus');
    next.delete('at');
    setParams(next, { replace: true });
  };

  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    const id = setTimeout(() => {
      if (search.trim() !== q) set({ q: search.trim() });
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const ask = () => {
    setAsking(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="cm-shell">
      <header className="cm-hero">
        <div>
          <h1>{mine ? `${mine.icon} ${mine.label}` : iv ? '🎤 Interview' : 'Community'}</h1>
          <p>
            {mine ? (
              <Link to="/community">← Bütün suallara qayıt</Link>
            ) : iv ? (
              'Interviewer sual verir, siz cavabınızı yazırsınız. Cavabınızı yalnız siz və interviewer görür.'
            ) : (
              'Dərslər üzrə sual ver, təcrübəni paylaş, başqalarına kömək et.'
            )}
          </p>
        </div>
        {(!iv || admin) && (
          <button type="button" className="cm-btn primary lg" onClick={ask}>{iv ? '+ Interview sualı' : '+ Sual ver'}</button>
        )}
      </header>

      <div className="cm-grid">
        <section className="cm-main">
          {!mine && (
            <div className="cm-kind" role="tablist" aria-label="Bölmə">
              <button type="button" role="tab" aria-selected={!iv} className={!iv ? 'on' : ''} onClick={() => set({ kind: '', level: '', sort: '' })}>💬 Suallar</button>
              <button type="button" role="tab" aria-selected={iv} className={iv ? 'on' : ''} onClick={() => set({ kind: 'interview', sort: '' })}>🎤 Interview</button>
            </div>
          )}
          {asking && (!iv || admin) && (
            <NewPost
              autoOpen
              interview={iv}
              topic={topic || (iv ? 'algorithms' : '')}
              onCancel={() => setAsking(false)}
              onCreated={(p) => navigate(`/community/post/${p.id}`)}
            />
          )}

          <div className="cm-filters">
            <div className="cm-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={search}
                placeholder="Suallarda axtar…"
                aria-label="Suallarda axtar"
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <TopicPicker compact value={topic} onChange={(t) => set({ topic: t })} />
          </div>

          {iv && <ResumeCard course={topic.split('/')[0]} />}
          {iv && (
            <div className="cm-chips cm-levelbar">
              {[{ id: '', label: 'Bütün səviyyələr' }, ...LEVELS].map((l) => (
                <button key={l.id || 'all'} type="button" className={`cm-level-chip ${l.id}${level === l.id ? ' on' : ''}`} onClick={() => set({ level: l.id })}>
                  {l.label}
                </button>
              ))}
            </div>
          )}
          <div className="cm-tabs" role="tablist">
            {(mine && ['viewed', 'saved'].includes(mine.id)
              ? [{ id: 'new', label: mine.id === 'viewed' ? 'Son baxılan' : 'Son saxlanılan' }, ...SORTS.slice(1)]
              : iv
                ? [{ id: 'lesson', label: '📚 Dərs sırası' }, ...SORTS.filter((s) => !['unanswered', 'solved'].includes(s.id))]
                : SORTS
            ).map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={sort === s.id} className={sort === s.id ? 'on' : ''} onClick={() => set({ sort: s.id })}>
                {s.label}
              </button>
            ))}
          </div>

          {(topic || q) && (
            <div className="cm-chips">
              {topic && (
                <span className="cm-chip">
                  {topicTitle(topic)}
                  {nodesByPath.get(topic) && <Link to={routeUrl(topic)} title="Dərsə keç">↗</Link>}
                  <button type="button" aria-label="Mövzu filterini sil" onClick={() => set({ topic: '' })}>×</button>
                </span>
              )}
              {q && (
                <span className="cm-chip">
                  “{q}”
                  <button type="button" aria-label="Axtarışı sil" onClick={() => setSearch('')}>×</button>
                </span>
              )}
            </div>
          )}

          <Feed
            start={focus ? Math.max(0, at - 3) : 0}
            focusId={focus}
            numbered={iv && sort === 'lesson'}
            query={
              mine?.id === 'interview'
                ? { topic, sort, q, mine: 'answered', kind: 'interview' }
                : { topic, sort, q, mine: mine?.id, kind: iv ? 'interview' : undefined, difficulty: iv ? level : undefined }
            }
            empty={
              <Empty
                title={q ? 'Heç nə tapılmadı' : mine && sort === 'new' ? 'Siyahı boşdur' : sort === 'unanswered' ? 'Cavabsız sual yoxdur 🎉' : 'Hələ sual yoxdur'}
                text={q ? 'Başqa açar söz yoxlayın və ya sualı özünüz verin.' : mine ? mine.empty : 'Bu mövzuda ilk sualı siz verin.'}
                action={(!iv || admin) && <button type="button" className="cm-btn primary" onClick={ask}>{iv ? 'Interview sualı ver' : 'Sual ver'}</button>}
              />
            }
          />
        </section>
        <Sidebar active={mine?.id || ''} />
      </div>
    </div>
  );
}

// ---------- post detail ----------

function InlineEdit({ initialTitle, initialBody, withTitle, onSave, onCancel, level, onLevel }) {
  const [title, setTitle] = useState(initialTitle || '');
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await onSave(title, body);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <div className="cm-inline-edit">
      {withTitle && <input className="cm-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label="Başlıq" />}
      {level && (
        <div className="cm-seg cm-levels" role="radiogroup" aria-label="Çətinlik">
          {LEVELS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={level === l.id} className={level === l.id ? 'on' : ''} onClick={() => onLevel(l.id)}>
              {l.label}
            </button>
          ))}
        </div>
      )}
      <Editor value={body} onChange={setBody} onSubmit={save} rows={6} />
      {err && <p className="cm-error">{err}</p>}
      <div className="cm-actions">
        <button type="button" className="cm-btn ghost" onClick={onCancel}>Ləğv et</button>
        <button type="button" className="cm-btn primary" disabled={busy} onClick={save}>{busy ? 'Saxlanılır…' : 'Yadda saxla'}</button>
      </div>
    </div>
  );
}

function CopyLink() {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cm-act"
      onClick={() => {
        navigator.clipboard?.writeText(window.location.href).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? '✓ Kopyalandı' : '🔗 Link'}
    </button>
  );
}

function Answer({ r, canAccept, onAccept, onDelete, onSaved }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={`cm-answer${r.accepted ? ' accepted' : ''}`} id={`answer-${r.id}`}>
      {r.accepted && <div className="cm-accepted-tag">✓ Qəbul olunmuş cavab</div>}
      <div className="cm-answer-head">
        <Author nick={r.author_nick} name={r.author_name} withAvatar size={28} />
        <Time iso={r.created_at} edited={r.edited_at} />
      </div>
      {editing ? (
        <InlineEdit
          initialBody={r.body}
          onCancel={() => setEditing(false)}
          onSave={async (_, body) => {
            const res = await api.editReply(r.id, body);
            onSaved({ ...r, body: res.body, edited_at: res.edited_at });
            setEditing(false);
          }}
        />
      ) : (
        <Md>{r.body}</Md>
      )}
      {!editing && (canAccept || r.can_edit || r.can_delete) && (
        <div className="cm-row-actions">
          {canAccept && (
            <button type="button" className={`cm-act accept${r.accepted ? ' on' : ''}`} onClick={() => onAccept(r.accepted ? 0 : r.id)}>
              {r.accepted ? 'Qəbulu geri al' : '✓ Həll kimi qəbul et'}
            </button>
          )}
          {r.can_edit && <button type="button" className="cm-act" onClick={() => setEditing(true)}>Redaktə</button>}
          {r.can_delete && <button type="button" className="cm-act danger" onClick={() => onDelete(r.id)}>Sil</button>}
        </div>
      )}
    </li>
  );
}

// ---------- interview ----------

function Stars({ value, onChange, size = 22 }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <span className="cm-stars" role={onChange ? 'radiogroup' : 'img'} aria-label={`${value} / 5`} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} bal`}
            style={{ fontSize: size }}
            className={n <= shown ? 'on' : ''}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n === value ? 0 : n)}
          >
            ★
          </button>
        ) : (
          <span key={n} style={{ fontSize: size }} className={n <= value ? 'on' : ''}>★</span>
        ),
      )}
    </span>
  );
}

const SCORE_TEXT = ['', 'Zəif', 'Kafi', 'Yaxşı', 'Çox yaxşı', 'Əla'];

function ScoreCard({ r }) {
  if (!r.score) return <div className="cm-pending">⏳ Cavabınız interviewer tərəfindən qiymətləndirilməyi gözləyir.</div>;
  return (
    <div className="cm-scorecard">
      <div className="cm-scorecard-head">
        <Stars value={r.score} />
        <strong>{r.score}/5 · {SCORE_TEXT[r.score]}</strong>
        <Time iso={r.reviewed_at} />
      </div>
      {r.feedback && <Md>{r.feedback}</Md>}
    </div>
  );
}

// Admin: grade one candidate answer.
function ReviewBox({ r, onSaved }) {
  const [score, setScore] = useState(r.score || 0);
  const [feedback, setFeedback] = useState(r.feedback || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const dirty = score !== (r.score || 0) || feedback !== (r.feedback || '');
  return (
    <div className="cm-review">
      <div className="cm-review-head">
        <span className="cm-label">Qiymət</span>
        <Stars value={score} onChange={setScore} />
        <span className="cm-meta">{score ? `${score}/5 · ${SCORE_TEXT[score]}` : 'seçilməyib'}</span>
      </div>
      <Editor value={feedback} onChange={setFeedback} rows={3} placeholder="Rəy: güclü tərəflər, nəyi yaxşılaşdırmaq olar, mürəkkəblik…" />
      {err && <p className="cm-error">{err}</p>}
      <div className="cm-actions">
        {ok && !dirty && <span className="cm-ok">✓ Saxlanıldı</span>}
        <button
          type="button"
          className="cm-btn primary"
          disabled={busy || !dirty}
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              const res = await api.reviewReply(r.id, score, feedback);
              onSaved({ ...r, score: res.score, feedback: res.feedback, reviewed_at: res.score ? new Date().toISOString() : '' });
              setOk(true);
            } catch (e) {
              setErr(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {score ? 'Qiymətləndir' : r.score ? 'Qiyməti sil' : 'Qiymətləndir'}
        </button>
      </div>
    </div>
  );
}

function ModelAnswer({ post, setPost }) {
  const admin = isAdmin();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.model_answer || '');
  if (post.model_answer_hidden) {
    return <div className="cm-locked">🔒 Nümunə cavab siz öz cavabınızı göndərəndən sonra açılacaq.</div>;
  }
  if (!post.model_answer && !admin) return null;
  return (
    <details className="cm-model" open={admin}>
      <summary>📘 Nümunə cavab</summary>
      {editing ? (
        <div className="cm-inline-edit">
          <Editor value={text} onChange={setText} rows={6} />
          <div className="cm-actions">
            <button type="button" className="cm-btn ghost" onClick={() => setEditing(false)}>Ləğv et</button>
            <button
              type="button"
              className="cm-btn primary"
              onClick={async () => {
                setPost(await api.editPost(post.id, post.title, post.body, { model_answer: text }));
                setEditing(false);
              }}
            >
              Yadda saxla
            </button>
          </div>
        </div>
      ) : (
        <>
          {post.model_answer ? <Md>{post.model_answer}</Md> : <p className="cm-meta">Nümunə cavab yazılmayıb.</p>}
          {admin && (
            <button type="button" className="cm-act" onClick={() => { setText(post.model_answer || ''); setEditing(true); }}>
              ✎ Nümunə cavabı redaktə et
            </button>
          )}
        </>
      )}
    </details>
  );
}

function InterviewAnswers({ post, setPost, topic }) {
  const admin = isAdmin();
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const updateReply = (nr) => setPost((p) => ({ ...p, replies: p.replies.map((x) => (x.id === nr.id ? nr : x)) }));
  const removeReply = async (rid) => {
    if (!window.confirm('Cavabınız silinsin?')) return;
    try {
      await api.deleteReply(rid);
      setPost(await api.getPost(post.id));
    } catch (e) {
      setErr(e.message);
    }
  };
  const send = async () => {
    if (answer.trim().length < 2) return;
    setBusy(true);
    setErr('');
    try {
      await api.createReply(post.id, answer);
      setAnswer('');
      // refetch: the model answer opens now that we have answered
      setPost(await api.getPost(post.id));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (admin) {
    const graded = post.replies.filter((r) => r.score).length;
    return (
      <>
        <ModelAnswer post={post} setPost={setPost} />
        <h2 className="cm-section-h">
          Namizədlərin cavabları ({post.replies.length}) <span className="cm-meta">· {graded} qiymətləndirilib</span>
        </h2>
        {err && <p className="cm-error">{err}</p>}
        {post.replies.length === 0 ? (
          <Empty title="Hələ cavab yoxdur" text="Namizədlər cavab yazanda burada görünəcək." />
        ) : (
          <ul className="cm-answers-list">
            {post.replies.map((r) => (
              <li key={r.id} className={`cm-answer${r.score ? ' graded' : ''}`} id={`answer-${r.id}`}>
                <div className="cm-answer-head">
                  <Author nick={r.author_nick} name={r.author_name} withAvatar size={28} />
                  <Time iso={r.created_at} edited={r.edited_at} />
                  {r.score ? <span className="cm-scorepill">★ {r.score}/5</span> : <span className="cm-scorepill wait">gözləyir</span>}
                </div>
                <Md>{r.body}</Md>
                <ReviewBox r={r} onSaved={updateReply} />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  const mineReply = post.replies[0];
  return (
    <>
      {mineReply ? (
        <>
          <h2 className="cm-section-h">Sizin cavabınız</h2>
          <ul className="cm-answers-list">
            <Answer r={mineReply} canAccept={false} onAccept={() => {}} onDelete={removeReply} onSaved={updateReply} />
          </ul>
          <ScoreCard r={mineReply} />
        </>
      ) : (
        <form
          className="cm-composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label className="cm-label" htmlFor="cm-ivans">Cavabınız</label>
          <p className="cm-private">🔒 Cavabınızı yalnız siz və interviewer görür. Hər suala bir cavab verilir; qiymətləndirilənə qədər redaktə edə bilərsiniz.</p>
          <Editor
            id="cm-ivans"
            value={answer}
            onChange={setAnswer}
            onSubmit={send}
            rows={8}
            templateKind="reply"
            topic={topic}
            placeholder="Yanaşmanızı izah edin, kodu yazın, zaman/yaddaş mürəkkəbliyini göstərin."
          />
          {err && <p className="cm-error" role="alert">{err}</p>}
          <div className="cm-actions">
            <button type="submit" className="cm-btn primary" disabled={busy || answer.trim().length < 2}>
              {busy ? 'Göndərilir…' : 'Cavabı göndər'}
            </button>
          </div>
        </form>
      )}
      <ModelAnswer post={post} setPost={setPost} />
    </>
  );
}

// "Qaldığın yerdən davam et": per level, the last interview question the user
// opened and the next one not yet opened (course/lesson order), with progress.
// Views are recorded by the backend whenever a question is opened.
export function ResumeCard({ course = '' }) {
  const [state] = useAsync(
    () =>
      Promise.all(
        LEVELS.map(async (l) => {
          const base = { kind: 'interview', topic: course, difficulty: l.id, limit: 1 };
          const [seen, next] = await Promise.all([api.listPosts({ ...base, mine: 'viewed' }), api.listPosts({ ...base, mine: 'unviewed', sort: 'lesson' })]);
          const total = seen.total + next.total;
          // position of the last opened question in lesson order (#22/25)
          // "next" = the question after the last opened one; first unopened otherwise
          let pos = 0;
          let after = next.items[0];
          // walk the lesson-ordered list (50 per request) to find its position
          for (let off = 0; seen.items[0] && off < total && !pos; off += 50) {
            const page = await api.listPosts({ ...base, sort: 'lesson', limit: 50, offset: off || undefined });
            const i = page.items.findIndex((p) => p.id === seen.items[0].id);
            if (i >= 0) {
              pos = off + i + 1;
              after = page.items[i + 1] || (await api.listPosts({ ...base, sort: 'lesson', limit: 1, offset: pos })).items[0] || next.items[0];
            }
          }
          return { level: l, last: seen.items[0], next: after, seen: seen.total, total, pos };
        }),
      ),
    [course],
  );
  const rows = (state.data || []).filter((r) => r.total > 0);
  if (state.loading || state.error || !rows.length || !rows.some((r) => r.seen > 0)) return null;
  return (
    <section className="cm-resume" aria-label="Qaldığın yerdən davam et">
      <h3>▶ Qaldığın yerdən davam et</h3>
      {rows.map((r) => (
        <div key={r.level.id} className="cm-resume-row">
          <span className={`cm-level ${r.level.id}`}>{r.level.label}</span>
          <div className="cm-resume-prog" title={`${r.seen}/${r.total} baxılıb`}>
            <i style={{ width: `${Math.round((r.seen / r.total) * 100)}%` }} />
          </div>
          <span className="cm-meta">{r.seen}/{r.total}</span>
          <div className="cm-resume-links">
            {r.last && r.pos > 0 && (
              <Link
                to={`/community?kind=interview${course ? `&topic=${encodeURIComponent(course)}` : ''}&level=${r.level.id}&sort=lesson&focus=${r.last.id}&at=${r.pos - 1}`}
                className="cm-resume-list"
                title="Siyahıda bu sualın yerini göstər"
              >
                📋 Siyahıda
              </Link>
            )}
            {r.last && <Link to={`/community/post/${r.last.id}`} className="cm-resume-last" title={r.last.title}>Son: {r.pos ? `#${r.pos}/${r.total} · ` : ''}{r.last.title}</Link>}
            {r.next ? (
              <Link to={`/community/post/${r.next.id}`} className="cm-resume-next" title={r.next.title}>{r.seen ? 'Növbəti →' : 'Başla →'}</Link>
            ) : (
              <span className="cm-meta">✓ hamısına baxılıb</span>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

// On an interview question: the next not-yet-opened question of the same
// level in this course, in lesson order.
function NextQuestion({ post }) {
  // next question of the same level in course order: first within this
  // lesson, then the first question of the following lessons
  const [state] = useAsync(async () => {
    const base = { kind: 'interview', difficulty: post.difficulty, sort: 'lesson' };
    const here = await api.listPosts({ ...base, topic: post.topic, limit: 50 });
    const i = here.items.findIndex((p) => p.id === post.id);
    if (i >= 0 && here.items[i + 1]) return { next: here.items[i + 1], label: `${i + 2}/${here.total} · bu dərsdə` };
    const course = await api.listPosts({ ...base, topic: post.topic.split('/')[0], mine: 'unviewed', limit: 1 });
    return course.items[0] ? { next: course.items[0], label: `baxılmamış · ${course.total} qalıb` } : null;
  }, [post.id]);
  const r = state.data;
  if (!r) return null;
  return (
    <Link to={`/community/post/${r.next.id}`} className="cm-next-q">
      <span className="cm-meta">Növbəti {post.difficulty} sual ({r.label})</span>
      <strong>{r.next.title} →</strong>
    </Link>
  );
}

// Shown on course pages that have interview questions (algorithms,
// arxitektura): that topic's questions, filterable by level.
export const INTERVIEW_COURSES = ['algorithms', 'arxitektura', 'design-pattern_springboot', 'kafka', 'Developerment-Archtiecture'];
export function InterviewQuestions({ topic }) {
  const [level, setLevel] = useState('');
  const [state, setState] = useAsync(() => api.listPosts({ topic, kind: 'interview', difficulty: level, sort: 'lesson', limit: 5 }), [topic, level]);
  const items = state.data?.items || [];
  const total = state.data?.total || 0;
  if (!state.loading && !total && !level && !isAdmin()) return null;
  return (
    <section className="cm-lesson cm-ivblock">
      <div className="cm-lesson-head">
        <h2>🎤 Interview sualları {total > 0 && <span className="cm-pill">{total}</span>}</h2>
        <Link to={`/community?kind=interview&topic=${encodeURIComponent(topic)}${level ? `&level=${level}` : ''}`}>Hamısına bax →</Link>
      </div>
      <ResumeCard course={topic} />
      <div className="cm-chips cm-levelbar">
        {[{ id: '', label: 'Hamısı' }, ...LEVELS].map((l) => (
          <button key={l.id || 'all'} type="button" className={`cm-level-chip ${l.id}${level === l.id ? ' on' : ''}`} onClick={() => setLevel(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      {isAdmin() && (
        <NewPost key={topic} topic={topic} fixed interview label="Interview sualı ver (admin)…" onCreated={(p) => setState((s) => ({ ...s, data: { items: [p, ...items], total: total + 1 } }))} />
      )}
      {state.loading ? (
        <Skeleton rows={1} />
      ) : state.error ? (
        <p className="cm-error">{state.error}</p>
      ) : items.length === 0 ? (
        <p className="cm-meta">{level ? 'Bu səviyyədə sual yoxdur.' : 'Bu mövzuda hələ interview sualı yoxdur.'}</p>
      ) : (
        <ul className="cm-feed">
          {items.map((p) => (
            <PostItem key={p.id} post={p} showTopic={false} onChange={(np) => setState((s) => ({ ...s, data: { ...s.data, items: items.map((x) => (x.id === np.id ? np : x)) } }))} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PostDetail({ id }) {
  const navigate = useNavigate();
  const [{ data: post, error, loading }, setState] = useAsync(() => api.getPost(id), [id]);
  const setPost = (fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn }));
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (post) document.title = `${post.title} · Community`;
  }, [post]);

  if (loading && !post) return <div className="cm-shell"><Skeleton rows={2} /></div>;
  if (error || !post) {
    return (
      <div className="cm-shell">
        <Empty title="Sual tapılmadı" text={error} action={<Link to="/community" className="cm-btn primary">Community-yə qayıt</Link>} />
      </div>
    );
  }

  const parts = topicParts(post.topic);
  const answers = [...post.replies].sort((a, b) => (b.accepted ? 1 : 0) - (a.accepted ? 1 : 0));
  const canAccept = post.can_edit || post.can_delete;

  const removePost = async () => {
    if (!window.confirm('Bu sual və bütün cavabları silinsin?')) return;
    try {
      await api.deletePost(post.id);
      navigate(`/community?topic=${encodeURIComponent(post.topic)}`);
    } catch (e) {
      setErr(e.message);
    }
  };
  const removeReply = async (rid) => {
    if (!window.confirm('Bu cavab silinsin?')) return;
    try {
      await api.deleteReply(rid);
      setPost((p) => ({
        ...p,
        replies: p.replies.filter((r) => r.id !== rid),
        reply_count: p.reply_count - 1,
        solved_reply_id: p.solved_reply_id === rid ? 0 : p.solved_reply_id,
      }));
    } catch (e) {
      setErr(e.message);
    }
  };
  const accept = async (rid) => {
    try {
      await api.solvePost(post.id, rid);
      setPost((p) => ({ ...p, solved_reply_id: rid, replies: p.replies.map((r) => ({ ...r, accepted: r.id === rid })) }));
    } catch (e) {
      setErr(e.message);
    }
  };
  const sendReply = async () => {
    if (reply.trim().length < 2) return;
    setErr('');
    setBusy(true);
    try {
      const r = await api.createReply(post.id, reply);
      setPost((p) => ({ ...p, replies: [...p.replies, r], reply_count: p.reply_count + 1 }));
      setReply('');
      requestAnimationFrame(() => document.getElementById(`answer-${r.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cm-shell">
      <nav className="cm-crumbs" aria-label="Naviqasiya">
        <Link to="/community">Community</Link>
        <span>›</span>
        <Link to={`/community?topic=${encodeURIComponent(post.topic.split('/')[0])}`}>{parts.section}</Link>
        {parts.lesson && (
          <>
            <span>›</span>
            <Link to={`/community?topic=${encodeURIComponent(post.topic)}`}>{parts.lesson}</Link>
          </>
        )}
      </nav>

      <div className="cm-grid">
        <section className="cm-main">
          <article className="cm-question">
            <div className="cm-q-head">
              {post.kind === 'interview' ? (
                <span className="cm-status-row">
                  <span className="cm-status iv">🎤 Interview</span>
                  <LevelBadge level={post.difficulty} />
                </span>
              ) : post.solved_reply_id ? (
                <span className="cm-status solved">✓ Həll edilib</span>
              ) : (
                <span className="cm-status open">Açıq sual</span>
              )}
              <h1>{post.title}</h1>
              <div className="cm-q-meta">
                <Author nick={post.author_nick} name={post.author_name} withAvatar size={28} />
                <Time iso={post.created_at} edited={post.edited_at} />
                <span className="cm-views">👁 {post.view_count} baxış</span>
                {nodesByPath.get(post.topic) && (
                  <Link to={routeUrl(post.topic)} className="cm-lesson-link">📖 Dərsə keç</Link>
                )}
              </div>
            </div>

            {editing ? (
              <InlineEdit
                withTitle
                initialTitle={post.title}
                initialBody={post.body}
                onCancel={() => setEditing(false)}
                onSave={async (title, body) => {
                  setPost(await api.editPost(post.id, title, body));
                  setEditing(false);
                }}
                level={post.kind === 'interview' && isAdmin() ? post.difficulty : undefined}
                onLevel={async (d) => setPost(await api.editPost(post.id, post.title, post.body, { difficulty: d }))}
              />
            ) : (
              <Md>{post.body}</Md>
            )}

            {!editing && (
              <div className="cm-row-actions">
                <LikeButton post={post} onChange={(np) => setPost((p) => ({ ...p, liked: np.liked, like_count: np.like_count }))} big />
                <SaveButton post={post} onChange={(np) => setPost((p) => ({ ...p, bookmarked: np.bookmarked }))} withLabel />
                <CopyLink />
                {post.can_edit && <button type="button" className="cm-act" onClick={() => setEditing(true)}>Redaktə</button>}
                {post.can_delete && <button type="button" className="cm-act danger" onClick={removePost}>Sil</button>}
              </div>
            )}
          </article>

          {post.kind === 'interview' && <NextQuestion post={post} />}
          {post.kind === 'interview' ? (
            <InterviewAnswers post={post} setPost={setPost} topic={parts.lesson || parts.section} />
          ) : (
          <>
          <h2 className="cm-section-h">{post.replies.length ? `${post.replies.length} cavab` : 'Hələ cavab yoxdur'}</h2>
          {err && <p className="cm-error" role="alert">{err}</p>}
          {post.replies.length > 0 && (
            <ul className="cm-answers-list">
              {answers.map((r) => (
                <Answer
                  key={r.id}
                  r={r}
                  canAccept={canAccept}
                  onAccept={accept}
                  onDelete={removeReply}
                  onSaved={(nr) => setPost((p) => ({ ...p, replies: p.replies.map((x) => (x.id === nr.id ? nr : x)) }))}
                />
              ))}
            </ul>
          )}

          <form
            className="cm-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendReply();
            }}
          >
            <label className="cm-label" htmlFor="cm-reply">Cavabınız</label>
            <Editor
              id="cm-reply"
              value={reply}
              onChange={setReply}
              onSubmit={sendReply}
              rows={5}
              templateKind="reply"
              topic={parts.lesson || parts.section}
              placeholder="Cavabınızı izah edin; lazım olsa kod nümunəsi əlavə edin."
            />
            <div className="cm-actions">
              <button type="submit" className="cm-btn primary" disabled={busy || reply.trim().length < 2}>
                {busy ? 'Göndərilir…' : 'Cavabı göndər'}
              </button>
            </div>
          </form>
          </>
          )}
        </section>
        <Sidebar />
      </div>
    </div>
  );
}

// ---------- profile ----------

function NickEditor({ profile, onSaved }) {
  const [nick, setNick] = useState(profile.nick);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="cm-nick"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        setSaved(false);
        setBusy(true);
        try {
          onSaved(await api.updateMe(nick));
          setSaved(true);
        } catch (e2) {
          setErr(e2.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="cm-label" htmlFor="cm-nick">Nick</label>
      <div className="cm-nick-row">
        <span className="cm-nick-input">
          <span>@</span>
          <input id="cm-nick" value={nick} maxLength={30} pattern="[A-Za-z0-9_.]{3,30}" onChange={(e) => setNick(e.target.value)} required />
        </span>
        <button type="submit" className="cm-btn primary" disabled={busy || nick === profile.nick}>Yadda saxla</button>
      </div>
      <span className="cm-hint">3–30 simvol: hərf, rəqəm, _ və .</span>
      {saved && <span className="cm-ok">✓ Nick yeniləndi</span>}
      {err && <span className="cm-error">{err}</span>}
    </form>
  );
}

function Profile({ nick }) {
  const [{ data: profile, error }, setState] = useAsync(() => (nick ? api.getUser(nick) : api.getMe()), [nick]);
  const [tab, setTab] = useState('new');
  if (error) {
    return (
      <div className="cm-shell">
        <Empty title="İstifadəçi tapılmadı" text={error} action={<Link to="/community" className="cm-btn primary">Community</Link>} />
      </div>
    );
  }
  if (!profile) return <div className="cm-shell"><Skeleton rows={2} /></div>;
  const h = hue(profile.nick);
  return (
    <div className="cm-shell">
      <nav className="cm-crumbs">
        <Link to="/community">Community</Link>
        <span>›</span>
        <span>@{profile.nick}</span>
      </nav>
      <section className="cm-profile">
        <div className="cm-profile-banner" style={{ background: `linear-gradient(120deg, hsl(${h} 60% 52%), hsl(${(h + 50) % 360} 60% 45%))` }} />
        <div className="cm-profile-body">
          <Avatar nick={profile.nick} size={84} />
          <div className="cm-profile-id">
            <h1>@{profile.nick}</h1>
            {profile.name && <p className="cm-meta">{profile.name}</p>}
            <p className="cm-meta">Üzv: {new Date(profile.created_at).toLocaleDateString('az-AZ', { month: 'long', year: 'numeric' })}</p>
          </div>
        </div>
        <div className="cm-statgrid wide">
          <div><strong>{profile.post_count}</strong><span>sual</span></div>
          <div><strong>{profile.reply_count}</strong><span>cavab</span></div>
          <div><strong>{profile.likes_received}</strong><span>like alıb</span></div>
        </div>
        {profile.is_me && <NickEditor profile={profile} onSaved={(p) => setState((s) => ({ ...s, data: p }))} />}
      </section>

      <div className="cm-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'on' : ''} onClick={() => setTab('new')}>
          {profile.is_me ? 'Mənim suallarım' : 'Sualları'}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'top'} className={tab === 'top' ? 'on' : ''} onClick={() => setTab('top')}>
          Populyar
        </button>
      </div>
      <Feed
        query={{ author: profile.user_id, sort: tab }}
        empty={
          <Empty
            title="Hələ sual yoxdur"
            text={profile.is_me ? 'İlk sualınızı verin — community kömək edəcək.' : ''}
            action={profile.is_me && <Link to="/community?ask=1" className="cm-btn primary">Sual ver</Link>}
          />
        }
      />
    </div>
  );
}

// ---------- lesson embed ----------

// Shown under a lesson: that lesson's latest questions and a form to ask one.
export function LessonQuestions({ topic }) {
  const [state, setState] = useAsync(() => api.listPosts({ topic, limit: 5 }), [topic]);
  const items = state.data?.items || [];
  const total = state.data?.total || 0;
  const setItems = (next, delta = 0) => setState((s) => ({ ...s, data: { items: next, total: total + delta } }));
  return (
    <section className="cm-lesson">
      <div className="cm-lesson-head">
        <h2>💬 Bu dərs üzrə suallar {total > 0 && <span className="cm-pill">{total}</span>}</h2>
        <Link to={`/community?topic=${encodeURIComponent(topic)}`}>Hamısına bax →</Link>
      </div>
      <NewPost key={topic} topic={topic} fixed label="Bu dərsdə nəyisə başa düşmədiniz? Sual verin…" onCreated={(p) => setItems([p, ...items], 1)} />
      {state.loading ? (
        <Skeleton rows={1} />
      ) : state.error ? (
        <p className="cm-error">{state.error}</p>
      ) : items.length === 0 ? (
        <p className="cm-meta">Hələ sual yoxdur. İlk sualı siz verin.</p>
      ) : (
        <ul className="cm-feed">
          {items.map((p) => (
            <PostItem key={p.id} post={p} showTopic={false} onChange={(np) => setItems(items.map((x) => (x.id === np.id ? np : x)))} />
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CommunityPage({ view }) {
  const { id, nick } = useParams();
  useEffect(() => {
    if (!id) document.title = 'Community · Tədris';
  }, [id]);
  let body = <Home />;
  if (view === 'me') body = <Profile />;
  else if (nick) body = <Profile key={nick} nick={nick} />;
  else if (id) body = <PostDetail key={id} id={id} />;
  return <main className="cm-page">{body}</main>;
}
