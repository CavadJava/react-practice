import { useEffect, useState } from 'react';
import { trTitle } from '../data/titleI18n.js';
import { trNav } from '../data/navI18n.js';
import { useI18n } from '../i18n.js';
import { Link, useParams } from 'react-router-dom';
import { nodesByPath, routeUrl, flatFiles } from '../data/content.js';
import Sidebar from './Sidebar.jsx';
import Breadcrumb from './Breadcrumb.jsx';
import MarkdownView from './MarkdownView.jsx';
import PageToc from './PageToc.jsx';
import { canRead, isVisibleNode } from '../auth.js';
import CourseGrid from './CourseGrid.jsx';
import { LessonQuestions, InterviewQuestions, INTERVIEW_COURSES } from './CommunityPage.jsx';
import { useDone, toggleDone } from '../progress.js';
import { levelForPath } from '../data/roadmaps.js';


export default function DocPage() {
  const params = useParams();
  const { t, lang } = useI18n();
  const doneHere = useDone(params.section && params['*'] ? [params.section, params['*']].join('/').replace(/\/$/, '') : '');
  const path = [params.section, params['*']].filter(Boolean).join('/').replace(/\/$/, '');
  const node = nodesByPath.get(path);
  const sectionNode = nodesByPath.get(params.section);
  // A folder's README is shown only if the user may read it; otherwise the
  // folder falls back to a list of what they can see.
  const readableIndex = node?.index && canRead(node.index) ? node.index : null;
  const forbidden = node?.type === 'file' && !canRead(node.path);
  const filePath = node?.type === 'file' ? (forbidden ? null : node.path) : readableIndex;

  const [headings, setHeadings] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(false);

  // Səhifənin sonunda olub-olmadığını izləyirik (düymənin istiqaməti üçün)
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      setAtBottom(window.innerHeight + window.scrollY >= doc.scrollHeight - 80);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [path]);

  const scrollToggle = () => {
    if (atBottom) window.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  };

  useEffect(() => {
    setMenuOpen(false);
    setHeadings([]);
    window.scrollTo(0, 0);
  }, [path]);

  // Növbəti dərs: bölmənin sol menyu sırasına görə
  let nextFile = null;
  if (node?.type === 'file' && sectionNode) {
    const files = flatFiles(sectionNode);
    const i = files.findIndex((f) => f.path === node.path);
    nextFile = i >= 0 && i < files.length - 1 ? files[i + 1] : null;
  }

  // Hər kursun kök səhifəsi iki panelli (sol: bölmələr/səviyyələr, sağ: detal kartları) görünüşdə açılır
  if (node?.type === 'folder' && node.path === params.section) {
    return (
      <>
        {INTERVIEW_COURSES.includes(node.path) && (
          <div className="cm-course-iv">
            <InterviewQuestions topic={node.path} />
          </div>
        )}
        <CourseGrid course={node} />
      </>
    );
  }

  return (
    <div className="doc-layout">
      {sectionNode && (
        <Sidebar key={sectionNode.path} section={sectionNode} activePath={path} open={menuOpen} />
      )}
      <main className="doc-main">
        <button type="button" className="menu-btn" onClick={() => setMenuOpen((o) => !o)}>
          {t('menu')}
        </button>
        {sectionNode && path !== sectionNode.path && (
          <Link
            to={`${routeUrl(sectionNode.path)}${levelForPath(sectionNode.path, path) ? `?level=${levelForPath(sectionNode.path, path)}` : ''}`}
            className="back-to-course"
          >
            {t('backToCourse', trNav(sectionNode.title, lang))}
          </Link>
        )}
        <Breadcrumb path={path} />
        {node?.type === 'file' && !forbidden && (
          <button
            type="button"
            className={`done-page${doneHere ? ' on' : ''}`}
            aria-pressed={doneHere}
            onClick={() => toggleDone(path)}
          >
            {doneHere ? t('markedDone') : t('markDone')}
          </button>
        )}
        {!node && <p className="notice">{t('notFound')}</p>}
        {forbidden && <p className="notice">{t('forbidden')}</p>}
        {filePath && <MarkdownView key={filePath} filePath={filePath} onHeadings={setHeadings} />}
        {node?.type === 'folder' && !filePath && (
          <Link to={`/community?topic=${encodeURIComponent(path)}`} className="cm-doc-link">
            💬 Bu bölmə üzrə suallar və müzakirə
          </Link>
        )}
        {nextFile && (
          <div className="next-lesson-wrap">
            <Link to={routeUrl(nextFile.path)} className="next-lesson">
              <span className="next-lesson-label">{t('nextLesson')}</span>
              <span className="next-lesson-title">{nextFile.title} →</span>
            </Link>
          </div>
        )}
        {INTERVIEW_COURSES.includes(path.split('/')[0]) && !forbidden && <InterviewQuestions topic={path} />}
        {filePath && <LessonQuestions topic={path} />}
        {node?.type === 'folder' && !filePath && (
          <>
            <h1>{trTitle(node.title, lang)}</h1>
            <ul className="folder-list">
              {node.children.filter(isVisibleNode).map((c) => (
                <li key={c.path}>
                  <Link to={routeUrl(c.path)}>{trTitle(c.title, lang)}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
      <PageToc headings={headings} />
      <button
        type="button"
        className="scroll-toggle"
        onClick={scrollToggle}
        aria-label={atBottom ? t('up') : t('down')}
        title={atBottom ? t('up') : t('down')}
      >
        {atBottom ? '↑' : '↓'}
      </button>
    </div>
  );
}
