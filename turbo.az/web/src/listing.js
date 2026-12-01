import { useEffect, useState } from 'react';
import { api } from './api.js';

// turbo.az shows specs as text ("1.4 L / 162 a.g. / Benzin", "193 400 km");
// norm() turns a listing into comparable fields.
const RATES = { azn: 1, usd: 1.7, eur: 1.85 };
const num = (s) => { const n = parseInt(String(s ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };

export function norm(d) {
  const p = d.props ?? {};
  const [eng = '', pow = '', fuel = ''] = (p['Mühərrik'] ?? '').split('/').map((x) => x.trim());
  const engineL = parseFloat(eng.replace(',', '.'));
  return {
    ...d,
    make: p['Marka'], model: p['Model'], city: p['Şəhər'],
    year: num(p['Buraxılış ili']),
    km: num(p['Yürüş']),
    engineL: Number.isFinite(engineL) ? engineL : null,
    hp: num(pow),
    fuel: fuel || null,
    gearbox: p['Sürətlər qutusu'], drive: p['Ötürücü'], body: p['Ban növü'], color: p['Rəng'],
    condition: p['Vəziyyəti'], market: p['Hansı bazar üçün yığılıb'], seats: num(p['Yerlərin sayı']),
    isNew: p['Yeni'], priceAZN: d.price ? Math.round(d.price * (RATES[d.currency] ?? 1)) : null,
  };
}

// Shared cache so the compare page and listing page don't refetch.
const cache = new Map();
export function loadListing(id) {
  if (!cache.has(id)) {
    const p = api.listing(id).then(norm);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return cache.get(id);
}

export function useListings(ids) {
  const [items, setItems] = useState({});
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    ids.forEach((id) => {
      loadListing(id)
        .then((l) => alive && setItems((s) => ({ ...s, [id]: l })))
        .catch((error) => alive && setItems((s) => ({ ...s, [id]: { error } })));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return items;
}
