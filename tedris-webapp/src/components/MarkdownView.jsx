import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { contentUrl, routeUrl } from '../data/content.js';
import Mermaid from './Mermaid.jsx';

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

export default function MarkdownView({ filePath, onHeadings }) {
  const [state, setState] = useState({ status: 'loading', text: '' });
  const ref = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(contentUrl(filePath))
      .then((r) => {
        if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) {
          throw new Error(r.status);
        }
        return r.text();
      })
      .then((text) => !cancelled && setState({ status: 'ok', text }))
      .catch(() => !cancelled && setState({ status: 'error', text: '' }));
    return () => {
      cancelled = true;
    };
  }, [filePath]);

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

  return (
    <article className="markdown" ref={ref}>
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
        {state.text}
      </ReactMarkdown>
    </article>
  );
}
