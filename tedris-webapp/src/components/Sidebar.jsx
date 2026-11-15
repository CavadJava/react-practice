import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { routeUrl } from '../data/content.js';

function ancestors(path) {
  const parts = path.split('/');
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

function FolderRow({ node, activePath, openSet, toggle, depth }) {
  const navigate = useNavigate();
  const isOpen = openSet.has(node.path);
  const onClick = () => {
    toggle(node.path);
    if (node.index && !isOpen) navigate(routeUrl(node.path));
  };
  return (
    <li>
      <button
        type="button"
        className={`side-row folder${activePath === node.path ? ' active' : ''}`}
        style={{ paddingLeft: 12 + depth * 14 }}
        onClick={onClick}
      >
        <span>{node.title}</span>
        <span className={`chev${isOpen ? ' open' : ''}`}>›</span>
      </button>
      {isOpen && (
        <Tree nodes={node.children} activePath={activePath} openSet={openSet} toggle={toggle} depth={depth + 1} />
      )}
    </li>
  );
}

function Tree({ nodes, activePath, openSet, toggle, depth }) {
  return (
    <ul className="side-tree">
      {nodes.map((n) =>
        n.type === 'folder' && n.children.length ? (
          <FolderRow key={n.path} node={n} activePath={activePath} openSet={openSet} toggle={toggle} depth={depth} />
        ) : (
          <li key={n.path}>
            <Link
              to={routeUrl(n.path)}
              className={`side-row${activePath === n.path ? ' active' : ''}`}
              style={{ paddingLeft: 12 + depth * 14 }}
            >
              {n.title}
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}

export default function Sidebar({ section, activePath, open }) {
  const [openSet, setOpenSet] = useState(() => new Set(ancestors(activePath)));

  useEffect(() => {
    setOpenSet((prev) => {
      const next = new Set(prev);
      ancestors(activePath).forEach((p) => next.add(p));
      return next;
    });
  }, [activePath]);

  const toggle = (p) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  return (
    <aside className={`sidebar${open ? ' open' : ''}`}>
      <Link
        to={routeUrl(section.path)}
        className={`side-row side-section${activePath === section.path ? ' active' : ''}`}
      >
        {section.title}
      </Link>
      <Tree nodes={section.children} activePath={activePath} openSet={openSet} toggle={toggle} depth={0} />
    </aside>
  );
}
