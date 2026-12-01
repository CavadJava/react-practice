// Öyrənmə yolu olan kurslar. Hər kurs kök səhifədə iki panelli görünüşlə açılır:
// sol — səviyyələr, sağ — seçilmiş səviyyənin bacarıqları və dərsləri.
import { roadmap as designPatternRoadmap } from './designPatternRoadmap.js';
import { roadmap as arxitekturaRoadmap } from './arxitekturaRoadmap.js';

export const ROADMAPS = {
  [designPatternRoadmap.course]: designPatternRoadmap,
  [arxitekturaRoadmap.course]: arxitekturaRoadmap,
};

// Dərsin hansı səviyyənin mərhələsinə aid olduğunu tapır (geri qayıdanda həmin səviyyə açılsın).
export function levelForPath(coursePath, path) {
  const rm = ROADMAPS[coursePath];
  if (!rm) return null;
  // Sıfır səviyyəsi Junior ilə eyni dərsləri göstərir; geri link Junior-a aparır
  for (const l of rm.levels.filter((x) => x.id !== 'sifir')) {
    const files = [...(l.stage || []), ...(l.lab ? [l.lab] : [])];
    if (files.some((f) => f.path === path)) return l.id;
  }
  return null;
}
