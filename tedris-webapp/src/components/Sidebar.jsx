import { useEffect, useState } from 'react';
import { trTitle } from '../data/titleI18n.js';
import { trNav } from '../data/navI18n.js';
import { useI18n } from '../i18n.js';
import { Link, useNavigate } from 'react-router-dom';
import { routeUrl } from '../data/content.js';
import { isVisibleNode } from '../auth.js';
import { useDone, toggleDone } from '../progress.js';

function DoneRow({ node, activePath, depth }) {
  const { t, lang } = useI18n();
  const done = useDone(node.path);
  return (
    <li className="side-file">
      <Link
        to={routeUrl(node.path)}
        className={`side-row${activePath === node.path ? ' active' : ''}`}
        style={{ paddingLeft: 12 + depth * 14 }}
      >
        {trTitle(node.title, lang)}
      </Link>
      <button
        type="button"
        className={`done-toggle${done ? ' on' : ''}`}
        aria-pressed={done}
        title={done ? t('doneTitle') : t('markTitle')}
        onClick={() => toggleDone(node.path)}
      >
        {done ? '✓' : ''}
      </button>
    </li>
  );
}

function ancestorsIn(node, target, acc = []) {
  if (node.path === target) return acc;
  if (node.type !== 'folder') return null;
  for (const child of node.children) {
    const found = ancestorsIn(child, target, child.type === 'folder' ? [...acc, child.path] : acc);
    if (found) return found;
  }
  return null;
}

function FolderRow({ node, activePath, openSet, toggle, depth }) {
  const { lang } = useI18n();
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
        <span>{trTitle(node.title, lang)}</span>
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
      {nodes.filter(isVisibleNode).map((n) =>
        n.type === 'folder' && n.children.length ? (
          <FolderRow key={n.path} node={n} activePath={activePath} openSet={openSet} toggle={toggle} depth={depth} />
        ) : (
          <DoneRow key={n.path} node={n} activePath={activePath} depth={depth} />
        ),
      )}
    </ul>
  );
}

export default function Sidebar({ section, activePath, open }) {
  const { lang } = useI18n();
  const [openSet, setOpenSet] = useState(() => new Set(ancestorsIn(section, activePath) || []));

  useEffect(() => {
    setOpenSet((prev) => {
      const next = new Set(prev);
      (ancestorsIn(section, activePath) || []).forEach((p) => next.add(p));
      return next;
    });
  }, [section, activePath]);

  const toggle = (p) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  return (
    <aside className={`sidebar${open ? ' open' : ''}`}>
      {isVisibleNode(section) && (
        <Link
          to={routeUrl(section.path)}
          className={`side-row side-section${activePath === section.path ? ' active' : ''}`}
        >
          {trNav(section.title, lang)}
        </Link>
      )}
      <Tree nodes={section.children} activePath={activePath} openSet={openSet} toggle={toggle} depth={0} />
    </aside>
  );
}
