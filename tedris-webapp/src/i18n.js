// Interfeys dili (yalnız UI mətnləri). Dərs məzmunu və kurs data-sı Azərbaycan dilində qalır.
import { useSyncExternalStore } from 'react';

const KEY = 'tedris-lang';
export const LANGS = [
  { code: 'az', label: 'Azərbaycanca', flag: '🇦🇿' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
];

const dict = {
  az: {
    menu: '☰ Menyu',
    backToCourse: (title) => `← ${title} kursuna qayıt`,
    nextLesson: 'Növbəti dərs',
    markDone: '○ Tamamlandı kimi işarələ',
    markedDone: '✓ Tamamlandı',
    doneTitle: 'Tamamlandı — geri al',
    markTitle: 'Tamamlandı kimi işarələ',
    notFound: 'Fayl tapılmadı.',
    forbidden: 'Bu səhifəyə icazəniz yoxdur.',
    up: 'Yuxarı',
    down: 'Aşağı',
    lessons: 'Dərslər',
    topics: (n) => `${n} mövzu`,
    lessonsCount: (n) => `${n} dərs`,
    files: (n) => `${n} fayl`,
    knowsThis: 'Bunları bilirsənsə / edə bilirsənsə',
    selectLevel: 'Səviyyəni seç — sağda o səviyyənin bacarıqlarını və ona çatmaq üçün oxuyacağın dərsləri görürsən.',
    prev: '←',
    next: '→',
    logout: 'Çıxış',
    permissions: 'İcazələr',
    theme: 'Tema',
    login: 'Daxil ol',
    checking: 'Yoxlanılır…',
    loginLead: 'identity.myteslahubs.com hesabınızla daxil olun.',
  },
  en: {
    menu: '☰ Menu',
    backToCourse: (title) => `← Back to ${title}`,
    nextLesson: 'Next lesson',
    markDone: '○ Mark as done',
    markedDone: '✓ Done',
    doneTitle: 'Done — undo',
    markTitle: 'Mark as done',
    notFound: 'File not found.',
    forbidden: 'You do not have access to this page.',
    up: 'Top',
    down: 'Bottom',
    lessons: 'Lessons',
    topics: (n) => `${n} topics`,
    lessonsCount: (n) => `${n} lessons`,
    files: (n) => `${n} files`,
    knowsThis: 'If you can do these / know these',
    selectLevel: 'Choose a level — on the right you see the skills of that level and the lessons to read to reach it.',
    prev: '←',
    next: '→',
    logout: 'Log out',
    permissions: 'Permissions',
    theme: 'Theme',
    login: 'Sign in',
    checking: 'Checking…',
    loginLead: 'Sign in with your identity.myteslahubs.com account.',
  },
  ru: {
    menu: '☰ Меню',
    backToCourse: (title) => `← Назад к курсу «${title}»`,
    nextLesson: 'Следующий урок',
    markDone: '○ Отметить как пройденное',
    markedDone: '✓ Пройдено',
    doneTitle: 'Пройдено — отменить',
    markTitle: 'Отметить как пройденное',
    notFound: 'Файл не найден.',
    forbidden: 'У вас нет доступа к этой странице.',
    up: 'Наверх',
    down: 'Вниз',
    lessons: 'Уроки',
    topics: (n) => `Тем: ${n}`,
    lessonsCount: (n) => `Уроков: ${n}`,
    files: (n) => `Файлов: ${n}`,
    knowsThis: 'Если вы можете это сделать / знаете это',
    selectLevel: 'Выберите уровень — справа видны навыки этого уровня и уроки, которые нужно прочитать.',
    prev: '←',
    next: '→',
    logout: 'Выйти',
    permissions: 'Права',
    theme: 'Тема',
    login: 'Войти',
    checking: 'Проверка…',
    loginLead: 'Войдите с аккаунтом identity.myteslahubs.com.',
  },
};

function read() {
  try {
    const v = window.localStorage.getItem(KEY);
    return LANGS.some((l) => l.code === v) ? v : 'az';
  } catch {
    return 'az';
  }
}

let current = read();
const listeners = new Set();

export function currentLang() {
  return current;
}

export function setLang(code) {
  if (!LANGS.some((l) => l.code === code)) return;
  current = code;
  try {
    window.localStorage.setItem(KEY, code);
  } catch {
    /* yalnız sessiya ərzində */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Komponentdə: dil dəyişəndə yenidən render olur. t('key') və ya t('key', arg)
export function useI18n() {
  const lang = useSyncExternalStore(subscribe, currentLang);
  const t = (key, ...args) => {
    const val = dict[lang][key] ?? dict.az[key] ?? key;
    return typeof val === 'function' ? val(...args) : val;
  };
  return { lang, t };
}
