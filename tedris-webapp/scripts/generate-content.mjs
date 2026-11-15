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
    return { type: 'folder', name: g.title, path: `${section.name}/__${g.title}`, title: g.title, index: null, count: items.reduce((n, c) => n + (c.count ?? 1), 0), children: items };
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

async function main() {
  await fs.rm(OUT_CONTENT, { recursive: true, force: true });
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

  await fs.writeFile(OUT_TREE, JSON.stringify(sections.map(groupChildren)));
  await fs.writeFile(OUT_SEARCH, JSON.stringify(searchIndex));
  console.log(`${sections.length} sections, ${searchIndex.length} files`);
}

main();
