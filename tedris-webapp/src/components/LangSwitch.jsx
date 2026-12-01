import { LANGS, setLang, useI18n } from '../i18n.js';

// Dil düymələri (pill). Seçilmiş dil vurğulanır.
export default function LangSwitch() {
  const { lang } = useI18n();
  return (
    <div className="lang-switch" role="group" aria-label="Dil">
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          className={`lang-pill${lang === l.code ? ' on' : ''}`}
          aria-pressed={lang === l.code}
          onClick={() => setLang(l.code)}
        >
          <span aria-hidden="true">{l.flag}</span> {l.label}
        </button>
      ))}
    </div>
  );
}
