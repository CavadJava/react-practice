// Templates offered in the community editor. Built-in defaults can be
// edited, added to or reset by each user; their own set is kept in this
// browser's localStorage. {{mövzu}} is replaced with the current topic.
const KEY = 'tedris-cm-templates-v1';
// Built-in ids added after a user saved their own set are merged in once.
const SEEN = 'tedris-cm-templates-seen';

export const DEFAULT_TEMPLATES = {
  post: [
    {
      id: 'error',
      name: 'Xəta / problem',
      title: 'ORA-xxxxx: … xətası alıram',
      body: `**Nə etməyə çalışıram:**
{{mövzu}} dərsində …

**İcra etdiyim kod:**
\`\`\`sql

\`\`\`

**Aldığım xəta / nəticə:**
\`\`\`

\`\`\`

**Gözlədiyim nəticə:**


**Artıq yoxladıqlarım:**
- `,
    },
    {
      id: 'concept',
      name: 'Anlayış sualı',
      title: '… nədir və nə üçün istifadə olunur?',
      body: `**Başa düşmədiyim anlayış:**


**Dərsdə gördüyüm yer:**
{{mövzu}} — …

**Mənim indiki anlayışım:**


**Konkret sualım:**
`,
    },
    {
      id: 'diff',
      name: 'Fərq nədir?',
      title: '… ilə … arasında fərq nədir?',
      body: `**Müqayisə etmək istədiyim:**
1. \`…\`
2. \`…\`

**Nə vaxt hansını seçmək lazımdır?**


**Nümunə (varsa):**
\`\`\`sql

\`\`\``,
    },
    {
      id: 'review',
      name: 'Kodu yoxla',
      title: 'Bu sorğu düzgün yazılıb?',
      body: `**Tapşırıq:**


**Mənim həllim:**
\`\`\`sql

\`\`\`

**Şübhələndiyim yer:**
`,
    },
    {
      id: 'table',
      name: 'Müqayisə cədvəli',
      title: '… və … — fərqləri cədvəldə',
      body: `**Müqayisə etmək istədiyim:**

| Xüsusiyyət | Variant A | Variant B |
|---|---|---|
| Nə edir |  |  |
| Sintaksis | \`…\` | \`…\` |
| Nə vaxt istifadə olunur |  |  |

**Başa düşmədiyim yer:**
`,
    },
  ],
  reply: [
    {
      id: 'steps',
      name: 'Addım-addım həll',
      body: `**Səbəb:**


**Həll:**
1.
2.

\`\`\`sql

\`\`\`

**Yoxlamaq üçün:**
`,
    },
    {
      id: 'explain',
      name: 'İzah + nümunə',
      body: `**Qısa cavab:**


**Ətraflı izah:**


**Nümunə:**
\`\`\`sql

\`\`\``,
    },
    {
      id: 'table',
      name: 'Cədvəl ilə izah',
      body: `**Qısa cavab:**


| | Variant A | Variant B |
|---|---|---|
| Mənası |  |  |
| Nümunə | \`…\` | \`…\` |
| Üstünlüyü |  |  |

> 💡 **Məsləhət:** 

> ⚠️ **Diqqət:** `,
    },
    {
      id: 'clarify',
      name: 'Dəqiqləşdirmə sualı',
      body: `Kömək etmək üçün bir az daha məlumat lazımdır:
- Hansı Oracle versiyası?
- Tam xəta mesajı nədir?
- Hansı istifadəçi ilə qoşulmusunuz? (\`SELECT USER FROM dual;\`)`,
    },
  ],
};

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function getTemplates(kind) {
  const saved = readAll()[kind];
  if (!Array.isArray(saved)) return DEFAULT_TEMPLATES[kind];
  // New built-ins reach users who customised earlier, unless they deleted them.
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem(SEEN)) || {};
  } catch {
    /* ignore */
  }
  const known = new Set(seen[kind] || ['error', 'concept', 'diff', 'review', 'steps', 'explain', 'clarify']);
  const fresh = DEFAULT_TEMPLATES[kind].filter((t) => !known.has(t.id) && !saved.some((x) => x.id === t.id));
  seen[kind] = DEFAULT_TEMPLATES[kind].map((t) => t.id).concat([...known]);
  try {
    localStorage.setItem(SEEN, JSON.stringify(seen));
  } catch {
    /* ignore */
  }
  if (fresh.length) {
    const merged = [...saved, ...fresh];
    saveTemplates(kind, merged);
    return merged;
  }
  return saved;
}

export function saveTemplates(kind, list) {
  const all = readAll();
  all[kind] = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: changes last for this page only */
  }
}

export function resetTemplates(kind) {
  const all = readAll();
  delete all[kind];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return DEFAULT_TEMPLATES[kind];
}

export function fillTemplate(text, topicTitle) {
  return (text || '').replaceAll('{{mövzu}}', topicTitle || 'Bu');
}
