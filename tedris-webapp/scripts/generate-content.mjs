import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.env.TEDRIS_SRC || '/Volumes/EVO/DEVELOPMENT/workspace/ios-project-practices';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_CONTENT = path.join(ROOT, 'public', 'content');
const OUT_TREE = path.join(ROOT, 'src', 'data', 'tree.json');
const OUT_SEARCH = path.join(ROOT, 'public', 'search-index.json');
const SKIP_DIRS = new Set(['node_modules', 'ShopLoginApp']);
const INDEX_NAMES = ['README.md', 'readme.md'];
const GROUPS = {
  'java-algorithms': [
    { title: 'Kurs', match: (n) => /^0\d/.test(n) || n === 'problem-hell-metodu.md' },
    { title: 'Müsahibə', names: ['intervyu', 'leetcode-sualları', 'ogrenme-suallari'] },
    { title: 'Məşq', names: ['asan-calismalar', 'praktika-kolleksiyalar', 'murekkeb-meseleler', 'real-layiheler', 'tekrar.md'] },
    { title: 'Materiallar', names: ['meqaleler', 'QALAN-ISLER.md'] },
  ],
  // design-pattern_springboot: 17 bölmə düz siyahı kimi çox uzun görünürdü —
  // mövzuya görə alt qruplara bölünüb (sıra README-dəki öyrənmə yolu ilə eynidir).
  'design-pattern_springboot': [
    { title: 'Başlanğıc', names: ['00-oyrenme-yolu.md', '01-esas-anlayislar.md', '02-giris-ve-tarixce.md', '03-spring-boot-arxitekturasi.md'] },
    { title: 'GoF pattern-ləri', names: ['04-creational-patterns', '05-structural-patterns', '06-behavioral-patterns'] },
    { title: 'Spring və arxitektura', names: ['07-spring-core-patterns', '09-arxitektura-patternleri', '11-kafka-elaqesi.md'] },
    { title: 'Tranzaksiya və concurrency', names: ['08-transaction-patterns', '14-concurrency-stream-thread', '17-tranzaksiya-koordinasiyasi'] },
    { title: 'Test və real problemlər', names: ['10-testing', '15-meqaleler', '16-kod-review-tapsiriqlari'] },
    { title: 'Müsahibə və praktika', names: ['12-interview', '13-praktika'] },
  ],
  // arxitektura: əsas kurs, sonra Middle və Senior ayrı qruplarda (qarışmasın)
  'arxitektura': [
    { title: 'Əsas kurs', match: (n) => n !== 'middle' && n !== 'senior' },
    { title: '🟡 Middle', names: ['middle'], flatten: true },
    { title: '🔴 Senior', names: ['senior'], flatten: true },
  ],
  // Business-Analitika: sol menyu öyrənmə sırası ilə (README-dəki yolla eyni).
  'Business-Analitika': [
    { title: 'Yol xəritəsi', names: ['01-roadmap.md', '02-sifirdan-senior-yol-xeritesi.md'] },
    { title: 'BA əsasları', names: ['03-business-analitik.md', '04-it-business-analitik.md'] },
    { title: 'Tələblər', names: ['05-telebler-ve-sened.md', '06-task-yazma-standartlari.md'] },
    { title: 'BPM', names: ['07-bpm-ve-prosesler.md', '08-bpm-dersleri.md'] },
    { title: 'UML', names: ['09-uml-diaqramlari.md', '10-uml-dersleri.md', '11-ekspert-dersler-ba-flow-uml.md'] },
    { title: 'Səviyyələr', names: ['12-seviyye-xeritesi.md', 'seviyyeler'] },
    { title: 'Hazırlıq', names: ['13-muselire-suallar-ve-cavablar.md', '14-praktika-tapsiriqlari.md', '15-praktika-laboratoriya.md', '16-interview-hazirliq.md', '17-middle-senior-deqiqlesdirme.md', '18-oyrenmeli-movzular.md', '19-genis-movzu-xeritesi.md'] },
    { title: 'Real layihələr', names: ['layiheler'] },  ],
};

function groupChildren(section) {
  const plan = GROUPS[section.name];
  if (!plan) return section;
  const used = new Set();
  const children = plan.map((g) => {
    const items = section.children.filter((c) => {
      const hit = g.match ? g.match(c.name) : g.names.includes(c.name);
      if (hit) used.add(c);
      return hit;
    });
    // names verilibsə, sıra həmin siyahıya görə (əlifba yox, öyrənmə sırası)
    if (g.names) items.sort((a, b) => g.names.indexOf(a.name) - g.names.indexOf(b.name));
    // flatten: seçilmiş qovluqların içindəki dərsləri birbaşa qrupa qoyur (Middle > Middle təkrarını aradan qaldırır)
    const kids = g.flatten ? items.flatMap((c) => (c.type === 'folder' ? c.children : [c])) : items;
    return { type: 'folder', name: g.title, path: `${section.name}/__${g.title}`, title: g.title, index: null, count: items.reduce((n, c) => n + (c.count ?? 1), 0), children: kids };
  });
  const rest = section.children.filter((c) => !used.has(c));
  return { ...section, children: [...children, ...rest] };
}

const searchIndex = [];

const collator = new Intl.Collator('az', { numeric: true, sensitivity: 'base' });

function prettify(name) {
  const s = name.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function extractTitle(text) {
  let inFence = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^#\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) return m[1].replace(/[*_`]/g, '').trim();
  }
  return null;
}

function extractExcerpt(text) {
  return text
    .replace(/(```|~~~)[\s\S]*?\1/g, ' ')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/[*_`>|#~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

async function readMd(absPath, relPath) {
  const text = await fs.readFile(absPath, 'utf8');
  const dest = path.join(OUT_CONTENT, relPath);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, text);
  return text;
}

async function walk(absDir, relDir) {
  let entries;
  try {
    entries = await fs.readdir(absDir, { withFileTypes: true });
  } catch (err) {
    console.warn(`skip ${absDir}: ${err.message}`);
    return null;
  }

  const children = [];
  let index = null;
  let indexTitle = null;
  let count = 0;

  entries.sort((a, b) => collator.compare(a.name, b.name));

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const abs = path.join(absDir, entry.name);
    const rel = path.join(relDir, entry.name);

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const node = await walk(abs, rel);
      if (node) {
        children.push(node);
        count += node.count;
      }
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
      let text;
      try {
        text = await readMd(abs, rel);
      } catch (err) {
        console.warn(`skip ${abs}: ${err.message}`);
        continue;
      }
      const routePath = rel.replace(/\.md$/i, '').split(path.sep).join('/');
      const title = extractTitle(text) || prettify(entry.name);
      searchIndex.push({ path: routePath, title, excerpt: extractExcerpt(text) });
      count += 1;
      if (INDEX_NAMES.includes(entry.name)) {
        index = routePath;
        indexTitle = title;
      } else {
        children.push({ type: 'file', name: entry.name, path: routePath, title });
      }
    }
  }

  if (count === 0) return null;
  const name = path.basename(absDir);
  return {
    type: 'folder',
    name,
    path: relDir.split(path.sep).join('/'),
    title: indexTitle || prettify(name),
    index,
    count,
    children,
  };
}

// Oracle kursunun interview faylları (interview-content/oracle-sql-course) kursun
// içində "Interview" qovluğu kimi əlavə olunur. Hər modul üçün ayrıca səhifə.
const ORACLE_SECTION = 'oracle-sql-course';
const INTERVIEW_SRC = path.join(ROOT, 'interview-content', ORACLE_SECTION);

async function findInterviewFiles(dir, rel = '') {
  let out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(await findInterviewFiles(abs, path.join(rel, e.name)));
    else if (e.isFile() && e.name === 'INTERVIEW.md') out.push({ abs, rel });
  }
  return out;
}

function moduleNumber(rel) {
  const m = /(\d+)\./.exec(rel.split(path.sep).pop() || '') || /\/(\d+)\./.exec(rel);
  return m ? Number(m[1]) : 9999;
}

// INTERVIEW.md mətnini interaktiv rejim üçün strukturlaşdırır:
// { title, questions: [{ id, title, blocks: [ {type:'md'|'notes'|'reveal', ...} ] }] }
// Dəstəklənən iki forma: "## Sual N — başlıq" bölməsi və "**Sual N — başlıq.** mətn" (qısa, <details> cavablı).
function buildQuiz(text, n) {
  const title = (/^#\s+(.+)$/m.exec(text) || [])[1] || `Modul ${n} — Interview`;
  const lines = text.split('\n');
  const units = [];
  let cur = null;
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h2 = !fence && /^##\s+Sual\s+(\d+)\s*[—–-]\s*(.+?)\s*$/.exec(line);
    const bold = !fence && /^\*\*Sual\s+(\d+)\s*[—–-]\s*(.+?)\*\*\s*(.*)$/.exec(line);
    const stop = !fence && (/^###\s+Tez təkrar/.test(line) || /^##\s+Əlavə suallar/.test(line));
    if (h2) {
      cur = { no: Number(h2[1]), title: h2[2], lines: [] };
      units.push(cur);
    } else if (bold) {
      cur = { no: Number(bold[1]), title: bold[2].replace(/\.$/, ''), lines: [bold[3]] };
      units.push(cur);
    } else if (stop) {
      cur = null;
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  const questions = units.map((u) => {
    let body = u.lines.join('\n').replace(/\n-{3,}\s*$/m, '').trim();
    // "✍️ Öz cavabın" başlığı + kod bloku → yazma sahəsi
    const parts = [];
    const re = /<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g;
    let last = 0;
    let m;
    const pushMd = (s) => {
      const notesRe = /###\s*✍️[^\n]*\n+```[\s\S]*?```/;
      const nm = notesRe.exec(s);
      if (nm) {
        const before = s.slice(0, nm.index).trim();
        const after = s.slice(nm.index + nm[0].length).trim();
        if (before) parts.push({ type: 'md', text: before });
        parts.push({ type: 'notes' });
        if (after) parts.push({ type: 'md', text: after });
      } else if (s.trim()) {
        parts.push({ type: 'md', text: s.trim() });
      }
    };
    while ((m = re.exec(body))) {
      pushMd(body.slice(last, m.index));
      parts.push({ type: 'reveal', label: m[1].trim(), text: m[2].trim() });
      last = m.index + m[0].length;
    }
    pushMd(body.slice(last));
    return { id: `q${u.no}`, no: u.no, title: u.title.replace(/\s*\(test\)\s*$/i, '').replace(/`/g, ''), blocks: parts };
  });
  return { n, title, questions };
}

async function addOracleInterview(sections) {
  const section = sections.find((s) => s.name === ORACLE_SECTION);
  if (!section) return;
  const files = await findInterviewFiles(INTERVIEW_SRC);
  if (files.length === 0) return;
  files.sort((a, b) => moduleNumber(a.rel) - moduleNumber(b.rel));
  const children = [];
  const quizModules = [];
  for (const f of files) {
    let text = await fs.readFile(f.abs, 'utf8');
    // Əlavə suallar bölməsi üçün ayrıca detallı fayl (INTERVIEW-detal.md) varsa, qısa bölməni onunla əvəz edirik
    const detailPath = path.join(path.dirname(f.abs), 'INTERVIEW-detal.md');
    try {
      const detail = await fs.readFile(detailPath, 'utf8');
      const start = text.indexOf('## Əlavə suallar');
      const end = text.indexOf('### Tez təkrar');
      if (start !== -1 && end > start) text = text.slice(0, start) + detail.trim() + '\n\n' + text.slice(end);
      else text = text + '\n\n' + detail.trim() + '\n';
    } catch {
      /* detallı fayl yoxdur, qısa versiya qalır */
    }
    const n = moduleNumber(f.rel);
    quizModules.push(buildQuiz(text, n));
    const slug = `modul-${String(n).padStart(2, '0')}`;
    const routePath = `${ORACLE_SECTION}/interview/${slug}`;
    const dest = path.join(OUT_CONTENT, ORACLE_SECTION, 'interview', `${slug}.md`);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, text);
    const title = extractTitle(text) || `Modul ${n} — Interview`;
    searchIndex.push({ path: routePath, title, excerpt: extractExcerpt(text) });
    children.push({ type: 'file', name: `${slug}.md`, path: routePath, title });
  }
  await fs.writeFile(
    path.join(OUT_CONTENT, ORACLE_SECTION, 'interview', 'quiz.json'),
    JSON.stringify({ modules: quizModules }),
  );
  section.children.push({
    type: 'folder',
    name: 'interview',
    path: `${ORACLE_SECTION}/interview`,
    title: 'Interview hazırlığı',
    index: null,
    count: children.length,
    children,
  });
  section.count += children.length;
}

async function main() {
  // public/content/en — əl ilə tərcümə olunmuş İngilis versiyası; generator onu silmir
  const entries = await fs.readdir(OUT_CONTENT, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (e.name === 'en') continue;
    await fs.rm(path.join(OUT_CONTENT, e.name), { recursive: true, force: true });
  }
  await fs.mkdir(OUT_CONTENT, { recursive: true });
  await fs.mkdir(path.dirname(OUT_TREE), { recursive: true });

  const top = await fs.readdir(SRC, { withFileTypes: true });
  top.sort((a, b) => collator.compare(a.name, b.name));
  const sections = [];
  for (const entry of top) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    const node = await walk(path.join(SRC, entry.name), entry.name);
    if (node) sections.push(node);
  }

  await addOracleInterview(sections);
  await fs.writeFile(OUT_TREE, JSON.stringify(sections.map(groupChildren)));
  await fs.writeFile(OUT_SEARCH, JSON.stringify(searchIndex));
  console.log(`${sections.length} sections, ${searchIndex.length} files`);
}

main();
