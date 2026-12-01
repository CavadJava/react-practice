import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { contentUrl, routeUrl } from '../data/content.js';
import Mermaid from './Mermaid.jsx';
import { authedFetch } from '../auth.js';
import { useI18n } from '../i18n.js';

function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

function resolveDocLink(href, filePath) {
  if (!href || href.startsWith('#') || /^[a-z]+:/i.test(href)) return null;
  const [target] = href.split('#');
  if (!/\.md$/i.test(target) && !target.endsWith('/')) return null;
  const url = new URL(target, `http://x/${filePath}.md`);
  const p = decodeURIComponent(url.pathname).slice(1).replace(/\.md$/i, '').replace(/\/$/, '');
  return routeUrl(p.replace(/\/README$/i, ''));
}

// Lines that start with a 🇬🇧 or 🇷🇺 flag are English/Russian translations.
// They are wrapped in a span that is hidden by default; the page toolbar
// reveals them. Fenced code is left untouched.
function markLangLines(text) {
  let fence = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      const m = /^(\s*)(🇬🇧|🇷🇺)\s?(.*)$/.exec(line);
      if (!m) return line;
      const cls = m[2] === '🇬🇧' ? 'lang-en' : 'lang-ru';
      return `${m[1]}<span class="lang-alt ${cls}">${m[2]} ${m[3]}</span>`;
    })
    .join('\n');
}

export default function MarkdownView({ filePath, onHeadings }) {
  const [state, setState] = useState({ status: 'loading', text: '' });
  const [show, setShow] = useState({ en: false, ru: false });
  const ref = useRef(null);
  const hasLang = state.status === 'ok' && /🇬🇧|🇷🇺/.test(state.text);
  const body = useMemo(() => (state.status === 'ok' ? markLangLines(state.text) : ''), [state]);

  const { lang } = useI18n();

  // Dil "en"-dirsə əvvəl public/content/en/... versiyasına baxırıq; tapılmasa Azərbaycanca göstərilir
  const fetchText = (url) =>
    authedFetch(url).then((r) => {
      if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) throw new Error(r.status);
      return r.text();
    });

  useEffect(() => {
    let cancelled = false;
    const load = lang === 'en'
      ? fetchText(`/content/en/${contentUrl(filePath).replace(/^\/content\//, '')}`).catch(() => fetchText(contentUrl(filePath)))
      : fetchText(contentUrl(filePath));
    load
      .then((text) => !cancelled && setState({ status: 'ok', text }))
      .catch(() => !cancelled && setState({ status: 'error', text: '' }));
    return () => {
      cancelled = true;
    };
  }, [filePath, lang]);

  useEffect(() => {
    if (state.status !== 'ok' || !ref.current) return;
    const seen = new Map();
    const list = [];
    ref.current.querySelectorAll('h2, h3').forEach((el) => {
      const base = slugify(el.textContent) || 'bolme';
      const n = seen.get(base) || 0;
      seen.set(base, n + 1);
      el.id = n ? `${base}-${n}` : base;
      list.push({ id: el.id, text: el.textContent, level: el.tagName === 'H2' ? 2 : 3 });
    });
    onHeadings(list);
  }, [state, onHeadings]);

  if (state.status === 'loading') return <p className="notice">Yüklənir…</p>;
  if (state.status === 'error') return <p className="notice">Fayl tapılmadı.</p>;

  const toggle = (k) => setShow((s) => ({ ...s, [k]: !s[k] }));
  const articleClass = `markdown${show.en ? ' show-en' : ''}${show.ru ? ' show-ru' : ''}`;

  return (
    <>
      {hasLang && (
        <div className="lang-bar">
          <button
            type="button"
            className="lang-toggle"
            aria-pressed={show.en}
            onClick={() => toggle('en')}
          >
            🇬🇧 English
          </button>
          <button
            type="button"
            className="lang-toggle"
            aria-pressed={show.ru}
            onClick={() => toggle('ru')}
          >
            🇷🇺 Русский
          </button>
        </div>
      )}
    <article className={articleClass} ref={ref}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          a({ node, href, children, ...rest }) {
            const to = resolveDocLink(href, filePath);
            if (to) return <Link to={to}>{children}</Link>;
            const external = /^https?:/i.test(href || '');
            return (
              <a href={href} {...rest} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
                {children}
              </a>
            );
          },
          pre({ node, children, ...rest }) {
            const code = node?.children?.[0];
            const lang = code?.properties?.className?.[0];
            if (lang === 'language-mermaid') {
              return <Mermaid chart={String(code.children?.[0]?.value ?? '').trim()} />;
            }
            return <pre {...rest}>{children}</pre>;
          },
          h1({ node, children, ...rest }) {
            return (
              <>
                <h1 {...rest}>{children}</h1>
                <hr className="h1-divider" />
              </>
            );
          },
        }}
      >
        {body}
      </ReactMarkdown>
    </article>
    </>
  );
}
