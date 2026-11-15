import { Link } from 'react-router-dom';
import { nodesByPath, routeUrl } from '../data/content.js';

export default function Breadcrumb({ path }) {
  const parts = path.split('/');
  const crumbs = parts.map((_, i) => {
    const p = parts.slice(0, i + 1).join('/');
    return { path: p, title: nodesByPath.get(p)?.title || parts[i] };
  });
  return (
    <nav className="breadcrumb">
      <Link to="/" className="crumb-home" aria-label="Ana səhifə">⌂</Link>
      {crumbs.map((c) => (
        <span key={c.path} className="crumb">
          <span className="crumb-sep">›</span>
          <Link to={routeUrl(c.path)} className="crumb-pill">{c.title}</Link>
        </span>
      ))}
    </nav>
  );
}
