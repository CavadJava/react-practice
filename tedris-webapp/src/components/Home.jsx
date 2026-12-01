import { Link } from 'react-router-dom';
import { navGroups, routeUrl } from '../data/content.js';
import { isVisibleNode } from '../auth.js';

export default function Home() {
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter(isVisibleNode) }))
    .filter((g) => g.items.length);
  return (
    <main className="home">
      <h1>Tədris Webapp</h1>
      <p className="home-lead">Bütün öyrənmə qeydləri bir yerdə. Bölmə seçin və ya ⌘K ilə axtarın.</p>
      {groups.map((g) => (
        <section key={g.label} className="home-group">
          <h2>{g.label}</h2>
          <div className="home-cards">
            {g.items.map((s) => (
              <Link key={s.name} to={routeUrl(s.path)} className="home-card">
                <strong>{s.title}</strong>
                <span>{s.count} fayl</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
