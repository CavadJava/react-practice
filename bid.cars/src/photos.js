import { useEffect, useState } from 'react';

// Car photos are loaded live from Wikipedia's media-list API (Wikimedia Commons images) by URL.
// Nothing is stored: no JSON, no localStorage — only an in-memory map so one page view doesn't refetch the same model.
const ARTICLE = {
  'BMW 330i': 'BMW_3_Series', 'Mercedes-Benz C300': 'Mercedes-Benz_C-Class', 'Mercedes-Benz E350': 'Mercedes-Benz_E-Class',
  'Mercedes-Benz GLE 350': 'Mercedes-Benz_GLE', 'Lexus RX 350': 'Lexus_RX', 'Lexus ES 350': 'Lexus_ES',
};
const SKIP = /\.(svg|png|gif)$|sketch|logo|map|chart|diagram|graph|plant|factory|unveil|badge|emblem|sales|crash|portrait/i;
const mem = new Map(); // key -> Promise<string[]>

export function modelPhotos(make, model) {
  const key = `${make} ${model}`;
  if (!mem.has(key)) {
    const article = ARTICLE[key] || key.replace(/ /g, '_');
    mem.set(key, fetch(`https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(article)}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => (d.items || [])
        .filter((i) => i.type === 'image' && i.srcset?.length && !SKIP.test(i.title || ''))
        .map((i) => 'https:' + i.srcset[0].src.split('?')[0])
        .filter((u, n, a) => a.indexOf(u) === n).slice(0, 12))
      .catch(() => { mem.delete(key); return []; }));
  }
  return mem.get(key);
}

// Photos for one lot, rotated by lot id so lots of the same model start on different shots.
export function useLotPhotos(lot) {
  const [ph, setPh] = useState([]);
  useEffect(() => {
    if (!lot) return; let live = true; setPh([]);
    modelPhotos(lot.make, lot.model).then((list) => {
      if (!live) return; const k = list.length ? +lot.id % list.length : 0;
      setPh([...list.slice(k), ...list.slice(0, k)]);
    });
    return () => { live = false; };
  }, [lot?.id]);
  return ph;
}

// full-size variant of a Wikimedia thumb (500px -> 1280px)
export const fullUrl = (u) => u.replace(/\/(\d+)px-/, '/1280px-');
