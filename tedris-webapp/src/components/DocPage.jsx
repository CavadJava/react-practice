import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { nodesByPath, routeUrl } from '../data/content.js';
import Sidebar from './Sidebar.jsx';
import Breadcrumb from './Breadcrumb.jsx';
import MarkdownView from './MarkdownView.jsx';
import PageToc from './PageToc.jsx';

export default function DocPage() {
  const params = useParams();
  const path = [params.section, params['*']].filter(Boolean).join('/').replace(/\/$/, '');
  const node = nodesByPath.get(path);
  const sectionNode = nodesByPath.get(params.section);
  const filePath = node?.type === 'file' ? node.path : node?.index;

  const [headings, setHeadings] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    setHeadings([]);
    window.scrollTo(0, 0);
  }, [path]);

  return (
    <div className="doc-layout">
      {sectionNode && (
        <Sidebar key={sectionNode.path} section={sectionNode} activePath={path} open={menuOpen} />
      )}
      <main className="doc-main">
        <button type="button" className="menu-btn" onClick={() => setMenuOpen((o) => !o)}>
          ☰ Menyu
        </button>
        <Breadcrumb path={path} />
        {!node && <p className="notice">Fayl tapılmadı.</p>}
        {filePath && <MarkdownView key={filePath} filePath={filePath} onHeadings={setHeadings} />}
        {node?.type === 'folder' && !filePath && (
          <>
            <h1>{node.title}</h1>
            <ul className="folder-list">
              {node.children.map((c) => (
                <li key={c.path}>
                  <Link to={routeUrl(c.path)}>{c.title}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
      <PageToc headings={headings} />
    </div>
  );
}
