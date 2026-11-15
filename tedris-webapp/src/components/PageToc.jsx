import { useEffect, useState } from 'react';

export default function PageToc({ headings }) {
  const [active, setActive] = useState(null);

  useEffect(() => {
    if (!headings.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length) setActive(visible[0].target.id);
      },
      { rootMargin: '-70px 0px -70% 0px' },
    );
    headings.forEach((h) => {
      const el = document.getElementById(h.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [headings]);

  if (!headings.length) return <aside className="toc" />;

  return (
    <aside className="toc">
      <div className="toc-title">Bu səhifədə</div>
      <ul>
        {headings.map((h) => (
          <li key={h.id} className={h.level === 3 ? 'sub' : ''}>
            <a
              href={`#${h.id}`}
              className={active === h.id ? 'active' : ''}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(h.id)?.scrollIntoView({ behavior: 'smooth' });
                setActive(h.id);
              }}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
