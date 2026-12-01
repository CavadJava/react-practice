import { useEffect, useMemo, useState } from 'react';
import { trTitle } from '../data/titleI18n.js';
import { trNav } from '../data/navI18n.js';
import { useI18n } from '../i18n.js';
import { tr } from '../data/roadmapI18n.js';
import { Link, useSearchParams } from 'react-router-dom';
import { routeUrl } from '../data/content.js';
import { authedFetch, isVisibleNode } from '../auth.js';
import { ROADMAPS } from '../data/roadmaps.js';

// Kursun kök səhifəsi: sol tərəfdə alt mövzular, sağ tərəfdə seçilmiş alt mövzunun
// dərsləri kart şəklində (grid). Dərslərin qısa təsviri search-index-dən götürülür.
let excerptPromise = null;
function loadExcerpts() {
  if (!excerptPromise) {
    excerptPromise = authedFetch('/search-index.json')
      .then((r) => r.json())
      .then((items) => new Map(items.map((it) => [it.path, it])))
      .catch(() => new Map());
  }
  return excerptPromise;
}

function useExcerpts() {
  const [map, setMap] = useState(null);
  useEffect(() => {
    let alive = true;
    loadExcerpts().then((m) => alive && setMap(m));
    return () => {
      alive = false;
    };
  }, []);
  return map;
}

function countLessons(node) {
  if (node.type === 'file') return 1;
  return (node.children || []).reduce((n, c) => n + countLessons(c), 0);
}

export default function CourseGrid({ course }) {
  const roadmap = ROADMAPS[course.path];
  return roadmap ? <RoadmapView course={course} roadmap={roadmap} /> : <GroupView course={course} />;
}

function GroupView({ course }) {
  const { t, lang } = useI18n();
  // Alt-qovluqları olmayan (düz) kurslar üçün bütün dərslər tək qrupda
  const groups = useMemo(() => {
    const visible = (course.children || []).filter(isVisibleNode);
    const files = visible.filter((c) => c.type === 'file');
    const folders = visible.filter((c) => c.type === 'folder');
    // Kökdəki düz dərslər tək "Dərslər" qrupunda; qovluqlar öz qrupları olaraq qalır
    const fileGroup = files.length
      ? [{ type: 'folder', name: '__lessons', path: course.path + '/__lessons', title: t('lessons'), index: null, count: files.length, children: files }]
      : [];
    return [...fileGroup, ...folders];
  }, [course]);
  const [selectedPath, setSelectedPath] = useState(null);
  const excerpts = useExcerpts();

  const selected = groups.find((g) => g.path === selectedPath) || groups[0];
  const items = (selected?.children || []).filter(isVisibleNode);

  return (
    <div className="course-layout">
      <aside className="course-groups">
        <h2 className="course-title">
          <Link to={routeUrl(course.path)}>{trNav(course.title, lang)}</Link>
        </h2>
        <ul>
          {groups.map((g) => (
            <li key={g.path}>
              <button
                type="button"
                className={`course-group-btn${selected?.path === g.path ? ' active' : ''}`}
                onClick={() => setSelectedPath(g.path)}
              >
                <span>{g.title}</span>
                <span className="course-count">{countLessons(g)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="course-detail">
        {selected && (
          <>
            <h1>{selected.title}</h1>
            <p className="course-detail-meta">{t('topics', items.length)} · {t('lessonsCount', countLessons(selected))}</p>
            <div className="course-grid">
              {items.map((item, i) => {
                const indexPath = item.type === 'folder' ? item.index : item.path;
                const ex = excerpts?.get(indexPath)?.excerpt || '';
                return (
                  <Link key={item.path} to={routeUrl(item.path)} className="course-card">
                    <div className="course-card-num">{i + 1}</div>
                    <div className="course-card-title">{trTitle(item.title, lang)}</div>
                    {item.type === 'folder' && (
                      <div className="course-card-count">{t('files', countLessons(item))}</div>
                    )}
                    {ex && <p className="course-card-excerpt">{ex}</p>}
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function RoadmapView({ course, roadmap }) {
  const { t, lang } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('level');
  const levelId = roadmap.levels.some((l) => l.id === requested) ? requested : roadmap.levels[0].id;
  const setLevelId = (id) => setSearchParams({ level: id }, { replace: true });
  const level = roadmap.levels.find((l) => l.id === levelId) || roadmap.levels[0];
  const idx = roadmap.levels.indexOf(level);

  return (
    <div className="course-layout">
      <aside className="course-groups">
        <h2 className="course-title">
          <Link to={routeUrl(course.path)}>{trNav(course.title, lang)}</Link>
        </h2>
        <ul>
          {roadmap.levels.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className={`course-group-btn${l.id === level.id ? ' active' : ''}`}
                onClick={() => setLevelId(l.id)}
              >
                <span>{l.icon} {tr(l.title, lang)}</span>
                <span className="course-count">{l.skills.length}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="course-detail">
        <h1>{level.icon} {tr(level.title, lang)}</h1>
        <p className="course-detail-meta">{t('selectLevel')}</p>

        <h2 className="course-section-title">{t('knowsThis')}</h2>
        <ol className="course-skills">
          {level.skills.map((s) => (
            <li key={s}>{tr(s, lang)}</li>
          ))}
        </ol>

        {level.stage ? (
          <>
            <h2 className="course-section-title">{tr(level.stageTitle, lang)}</h2>
            <div className="course-grid">
              {level.stage.map((f, i) => (
                <Link key={f.path} to={routeUrl(f.path)} className="course-card">
                  <div className="course-card-num">{i + 1}</div>
                  <div className="course-card-title">{tr(f.title, lang)}</div>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <p className="course-detail-meta">{tr(level.stageTitle, lang)}</p>
        )}

        {level.lab && (
          <p className="course-lab">
            <Link to={routeUrl(level.lab.path)}>🧪 {tr(level.lab.title, lang)} →</Link>
          </p>
        )}

        <div className="course-level-nav">
          {idx > 0 && (
            <button type="button" onClick={() => setLevelId(roadmap.levels[idx - 1].id)}>
              ← {tr(roadmap.levels[idx - 1].title, lang)}
            </button>
          )}
          {idx < roadmap.levels.length - 1 && (
            <button type="button" onClick={() => setLevelId(roadmap.levels[idx + 1].id)}>
              {tr(roadmap.levels[idx + 1].title, lang)} →
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
