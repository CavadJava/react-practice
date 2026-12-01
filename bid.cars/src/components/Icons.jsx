// Inline stroke icons — same set as AvtoAxtar (turbo.az/web).
const P = {
  year: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  km: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6" /></>,
  engine: <path d="M4 10h3l2-3h6v3h3v7h-3v2H9l-2-3H4z" />,
  fuel: <path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" />,
  drive: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M5 16l5-3M19 16l-5-3" /></>,
  city: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
};
export const Ico = ({ n }) => <svg className="dt-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{P[n]}</svg>;
