// Gündəlik fokus jurnalı. Brauzerdə (localStorage) saxlanılır, yalnız bu istifadəçi üçündür.
const KEY = 'tedris-focus-log';

function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readAll() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

function writeAll(o) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    /* yer yoxdur və ya yazma bloklanıb */
  }
  window.dispatchEvent(new Event('focus-log'));
}

function entry(o, k) {
  return o[k] || { focusSec: 0, pomodoros: 0 };
}

export function addFocusSeconds(sec) {
  if (!sec || sec <= 0) return;
  const o = readAll();
  const k = dayKey();
  const e = entry(o, k);
  o[k] = { ...e, focusSec: e.focusSec + sec };
  writeAll(o);
}

export function addPomodoro() {
  const o = readAll();
  const k = dayKey();
  const e = entry(o, k);
  o[k] = { ...e, pomodoros: e.pomodoros + 1 };
  writeAll(o);
}

// Bu günün göstəriciləri
export function readToday() {
  return entry(readAll(), dayKey());
}

// Son n gün (bu gün daxil), köhnədən yeniyə
export function readRecent(n = 7) {
  const o = readAll();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    out.push({ day: k, ...entry(o, k) });
  }
  return out;
}

// Ay üzrə hesabat: verilmiş ilin/ayın bütün günləri (ayın 1-dən son gününə qədər)
export function readMonth(year = new Date().getFullYear(), month = new Date().getMonth()) {
  const o = readAll();
  const last = new Date(year, month + 1, 0).getDate();
  const days = [];
  for (let d = 1; d <= last; d++) {
    const k = dayKey(new Date(year, month, d));
    days.push({ day: k, dom: d, ...entry(o, k) });
  }
  const active = days.filter((d) => d.focusSec > 0);
  const totalSec = days.reduce((s, d) => s + d.focusSec, 0);
  const totalPomo = days.reduce((s, d) => s + d.pomodoros, 0);
  const best = active.reduce((b, d) => (!b || d.focusSec > b.focusSec ? d : b), null);
  return {
    year,
    month,
    days,
    totalSec,
    totalPomo,
    activeDays: active.length,
    avgSec: active.length ? Math.round(totalSec / active.length) : 0,
    best,
  };
}

// Son 7 günün hesabatı (həftəlik) — eyni formatda
export function readWeek() {
  const days = readRecent(7);
  const active = days.filter((d) => d.focusSec > 0);
  const totalSec = days.reduce((s, d) => s + d.focusSec, 0);
  const totalPomo = days.reduce((s, d) => s + d.pomodoros, 0);
  const best = active.reduce((b, d) => (!b || d.focusSec > b.focusSec ? d : b), null);
  return {
    days,
    totalSec,
    totalPomo,
    activeDays: active.length,
    avgSec: active.length ? Math.round(totalSec / active.length) : 0,
    best,
  };
}
