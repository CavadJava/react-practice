// Deterministic mock auction lots (Copart / IAAI style).
const MAKES = {
  Toyota: ['Camry', 'Corolla', 'RAV4', 'Highlander', 'Prius'], Honda: ['Civic', 'Accord', 'CR-V'],
  BMW: ['X5', '330i', 'M4', 'X3'], 'Mercedes-Benz': ['C300', 'E350', 'GLE 350'], Tesla: ['Model 3', 'Model Y', 'Model S'],
  Ford: ['F-150', 'Mustang', 'Explorer'], Lexus: ['RX 350', 'ES 350'], Hyundai: ['Elantra', 'Sonata', 'Tucson'],
  Chevrolet: ['Malibu', 'Camaro', 'Tahoe'], Audi: ['A4', 'Q5', 'Q7'],
};
const DAMAGE = ['Front end', 'Rear end', 'Side', 'Hail', 'Water/Flood', 'Minor dents', 'Mechanical', 'Normal wear', 'All over'];
const TITLES = ['Salvage', 'Clean', 'Rebuilt', 'Salvage', 'Certificate of Destruction'];
const LOCS = ['CA - Los Angeles', 'TX - Houston', 'FL - Miami', 'NJ - Trenton', 'GA - Atlanta', 'IL - Chicago', 'NY - Long Island', 'AZ - Phoenix'];
const COLORS = ['#e5e7eb', '#111827', '#9ca3af', '#1d4ed8', '#b91c1c', '#f8fafc', '#065f46', '#78350f'];

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

export const lots = (() => {
  const r = rng(42); const now = Date.now(); const out = [];
  for (let i = 0; i < 72; i++) {
    const make = pick(r, Object.keys(MAKES)); const model = pick(r, MAKES[make]);
    const year = 2012 + Math.floor(r() * 13);
    const bid = Math.round((800 + r() * 28000) / 25) * 25;
    out.push({
      id: String(40000000 + Math.floor(r() * 9999999)), make, model, year,
      title: `${year} ${make} ${model}`,
      auction: r() > 0.5 ? 'Copart' : 'IAAI',
      odometer: Math.floor(r() * 180000), damage: pick(r, DAMAGE), secondary: pick(r, DAMAGE),
      doc: pick(r, TITLES), location: pick(r, LOCS), color: pick(r, COLORS),
      engine: pick(r, ['2.0L 4', '2.5L 4', '3.5L 6', '5.0L 8', 'Electric']),
      fuel: pick(r, ['Gasoline', 'Gasoline', 'Hybrid', 'Electric', 'Diesel']),
      drive: pick(r, ['FWD', 'RWD', 'AWD']), keys: r() > 0.2, runs: r() > 0.35,
      bid, buyNow: r() > 0.7 ? Math.round(bid * 1.6 / 100) * 100 : null,
      endsAt: now + Math.floor(r() * 3 * 86400e3) + 120e3,
      vin: Array.from({ length: 17 }, () => pick(r, 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789'.split(''))).join(''),
      bids: Math.floor(r() * 40),
    });
  }
  return out;
})();

// Vehicle type derived from index so the seeded RNG sequence stays unchanged.
const TYPES = ['Automobile', 'Automobile', 'Automobile', 'Automobile', 'Automobile', 'Motorcycle', 'Automobile', 'Truck'];
lots.forEach((l, i) => { l.type = l.make === 'Ford' && l.model === 'F-150' ? 'Truck' : TYPES[i % TYPES.length]; });
export const types = ['Automobile', 'Motorcycle', 'Truck'];
export const modelsOf = (make) => MAKES[make] || [];
export const makes = Object.keys(MAKES);
export const damages = DAMAGE;
export const getLot = (id) => lots.find((l) => l.id === id);
export const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

// Rough total-cost estimate: auction fee + delivery to port + ocean shipping.
export function estimate(bid) {
  const fee = bid < 1000 ? 250 : bid < 5000 ? 450 : bid < 15000 ? 750 : 1100;
  return { fee, inland: 450, ocean: 1350, total: bid + fee + 450 + 1350 };
}

export const similarLots = (lot, n = 4) => lots
  .filter((l) => l.id !== lot.id && (l.make === lot.make || l.model === lot.model))
  .sort((a, b) => Math.abs(a.year - lot.year) - Math.abs(b.year - lot.year)).slice(0, n);

// Destination-aware shipping estimate (rough, demo values).
export const DESTS = { 'Poti, Georgia': 1350, 'Baku, Azerbaijan': 2150, 'Klaipeda, Lithuania': 1250, 'Bremerhaven, Germany': 1300, 'Dubai, UAE': 1600 };
export const INLAND = { 'CA': 550, 'TX': 400, 'FL': 350, 'NJ': 300, 'GA': 350, 'IL': 450, 'NY': 300, 'AZ': 600 };
export function fullEstimate({ bid, state = 'NJ', dest = 'Poti, Georgia', insurance = false }) {
  const { fee } = estimate(bid);
  const inland = INLAND[state] ?? 450, ocean = DESTS[dest] ?? 1350;
  const ins = insurance ? Math.round(bid * 0.015) : 0;
  return { fee, inland, ocean, ins, total: bid + fee + inland + ocean + ins };
}
