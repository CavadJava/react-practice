const KEY = 'tedris-theme';
export const THEMES = ['light', 'warm', 'dark'];
export const THEME_LABELS = { light: 'Gündüz', warm: 'Səhər', dark: 'Gecə' };

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function currentTheme() {
  return document.documentElement.dataset.theme;
}

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable */
  }
}

export function initTheme() {
  const saved = read();
  if (THEMES.includes(saved)) {
    document.documentElement.dataset.theme = saved;
    return;
  }
  const hour = new Date().getHours();
  const night = hour >= 20 || hour < 7;
  document.documentElement.dataset.theme = night ? 'dark' : 'light';
}

export function nextTheme() {
  const i = THEMES.indexOf(currentTheme());
  return THEMES[(i + 1) % THEMES.length];
}

export function toggleTheme() {
  apply(nextTheme());
}
