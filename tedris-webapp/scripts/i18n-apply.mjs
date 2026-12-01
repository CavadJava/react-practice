#!/usr/bin/env node
// Tərcümə JSON-unu src/data/titleI18n.js-ə toplu əlavə edir (mövcud girişləri yeniləyir).
//   node scripts/i18n-apply.mjs translations.json
// JSON formatı:  { "en": { "Azərbaycanca başlıq": "English title", ... },
//                  "ru": { "Azərbaycanca başlıq": "Русское название", ... } }
// Boş dəyərlər ("") atlanır. Mənbə ilə eyni olan dəyərlər (İngilis terminləri) da qeydə alınır — bu, əhatə hesabına daxildir.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'src/data/titleI18n.js');
const input = process.argv[2];
if (!input) {
  console.error('istifadə: node scripts/i18n-apply.mjs translations.json');
  process.exit(1);
}

const { maps } = await import(pathToFileURL(target).href);
const incoming = JSON.parse(fs.readFileSync(input, 'utf8'));

let added = 0, updated = 0, skipped = 0;
for (const lang of ['en', 'ru']) {
  for (const [src, val] of Object.entries(incoming[lang] || {})) {
    if (!val) { skipped++; continue; }
    if (maps[lang][src] === undefined) added++; else if (maps[lang][src] !== val) updated++;
    maps[lang][src] = val;
  }
}

const block = (name) =>
  `const ${name} = {\n` +
  Object.entries(maps[name]).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('') +
  '};\n';

const out =
  `// Dərs və qovluq başlıqlarının tərcüməsi (sidebar və kurs kartları).\n` +
  `// Açar — mənbə (Azərbaycanca) başlıq. Tapılmayan başlıq olduğu kimi göstərilir.\n` +
  `// Bu fayl scripts/i18n-apply.mjs ilə yenilənir.\n\n` +
  block('en') + '\n' + block('ru') + '\n' +
  `const maps = { en, ru };\n\n` +
  `export { maps };\n\n` +
  `export function trTitle(text, lang) {\n` +
  `  if (lang === 'az' || !maps[lang]) return text;\n` +
  `  return maps[lang][text] ?? text;\n` +
  `}\n`;

fs.writeFileSync(target, out, 'utf8');
console.log(`əlavə: ${added}, yenilənib: ${updated}, atlanıb: ${skipped}`);
