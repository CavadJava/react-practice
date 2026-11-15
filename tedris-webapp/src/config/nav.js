const GROUPS = [
  { label: 'Backend', sections: ['frontend-dev-course', 'design-pattern_springboot', 'kafka', 'go'] },
  { label: 'SQL', sections: ['oracle-sql-course'] },
  { label: 'İnfrastruktur', sections: ['devops', 'kubernetes', 'linux'] },
  { label: 'Arxitektura', sections: ['arxitektura', 'algorithms', 'java-algorithms'] },
  { label: 'İnterview', sections: ['interview-hazirliq'] },
  { label: 'Dillər', match: (s) => /^(english|ingilis|rus-)/.test(s) },
  { label: 'Docs', sections: ['docs'] },
];

export function buildNav(sections) {
  const used = new Set();
  const groups = GROUPS.map((g) => {
    const items = sections.filter((s) =>
      g.match ? g.match(s.name) : g.sections.includes(s.name),
    );
    items.forEach((s) => used.add(s.name));
    return { label: g.label, items };
  });
  const rest = sections.filter((s) => !used.has(s.name));
  if (rest.length) groups.push({ label: 'Digər', items: rest });
  return groups.filter((g) => g.items.length);
}
