#!/usr/bin/env node
// Naviqasiya başlıqlarının tərcümə əhatəsini yoxlayır.
//   node scripts/i18n-coverage.mjs              → bütün bölmələr
//   node scripts/i18n-coverage.mjs go          → yalnız bir bölmə (və ya ad hissəsi)
//   node scripts/i18n-coverage.mjs --missing kafka > kafka-missing.json   → tərcümə olunmayan başlıqlar (JSON)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tree = JSON.parse(fs.readFileSync(path.join(root, 'src/data/tree.json'), 'utf8'));
const { maps } = await import(pathToFileURL(path.join(root, 'src/data/titleI18n.js')).href);

const args = process.argv.slice(2);
const missingMode = args[0] === '--missing';
const filter = (missingMode ? args[1] : args[0]) || '';

function titlesOf(node, out = []) {
  out.push(node.title);
  for (const c of node.children || []) titlesOf(c, out);
  return out;
}

const sections = tree.filter((s) => !filter || s.name.toLowerCase().includes(filter.toLowerCase()));

if (missingMode) {
  // Yalnız tərcümə olunmayan başlıqları JSON kimi verir (həm en, həm ru üçün)
  const set = new Set();
  for (const s of sections) for (const t of titlesOf(s)) if (!(t in maps.en) || !(t in maps.ru)) set.add(t);
  console.log(JSON.stringify([...set], null, 2));
  process.exit(0);
}

let total = 0;
for (const s of sections) {
  const list = [...new Set(titlesOf(s))];
  const enOk = list.filter((t) => t in maps.en).length;
  const ruOk = list.filter((t) => t in maps.ru).length;
  total += list.length;
  const pct = (n) => ((100 * n) / list.length).toFixed(0).padStart(3) + '%';
  console.log(`${s.name.padEnd(36)} başlıq:${String(list.length).padStart(4)}  en:${pct(enOk)}  ru:${pct(ruOk)}`);
}
console.log(`cəmi başlıq: ${total}`);
