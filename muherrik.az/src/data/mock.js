// Mock data — shapes mirror db/schema.sql (listings JOIN brands/models/cities)
export const cities = ['Bakı', 'Sumqayıt', 'Gəncə', 'Mingəçevir', 'Lənkəran', 'Şəki', 'Xırdalan'];

export const brands = {
  'Mercedes-Benz': ['E 220', 'C 200', 'S 500', 'GLE 350', 'G 63 AMG'],
  BMW: ['320i', '530d', 'X5', 'X7', 'M5'],
  Toyota: ['Camry', 'Corolla', 'Land Cruiser 300', 'RAV4', 'Prius'],
  Hyundai: ['Elantra', 'Sonata', 'Tucson', 'Santa Fe'],
  Kia: ['Sportage', 'K5', 'Sorento', 'Rio'],
  Lexus: ['RX 350', 'LX 600', 'ES 250', 'NX 300h'],
  'LADA (VAZ)': ['Niva', 'Vesta', '2107', 'Priora'],
  Tesla: ['Model 3', 'Model Y', 'Model S'],
  BYD: ['Song Plus', 'Han', 'Seal'],
  Chevrolet: ['Malibu', 'Cruze', 'Tahoe'],
};

export const bodies = { sedan: 'Sedan', hatchback: 'Hetçbek', suv: 'Offroader / SUV', crossover: 'Krossover', coupe: 'Kupe', universal: 'Universal', minivan: 'Miniven', pickup: 'Pikap' };
export const fuels = { petrol: 'Benzin', diesel: 'Dizel', hybrid: 'Hibrid', plugin_hybrid: 'Plug-in hibrid', electric: 'Elektro', gas: 'Qaz' };
export const gearboxes = { manual: 'Mexaniki', automatic: 'Avtomat', robot: 'Robot', variator: 'Variator' };
export const featureList = ['ABS', 'Lyuk', 'Dəri salon', 'Kondisioner', 'Arxa görüntü kamerası', 'Park radarı', 'Ksenon / LED', 'Oturacaqların isidilməsi', 'Yağış sensoru', 'Mərkəzi qapanma'];

const palette = ['#e5e7eb', '#111827', '#9ca3af', '#1e40af', '#b91c1c', '#f8fafc', '#0f766e', '#78716c'];
const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const r = rand(42);
const pick = (arr) => arr[Math.floor(r() * arr.length)];

const brandNames = Object.keys(brands);
const bodyKeys = Object.keys(bodies);

export const listings = Array.from({ length: 48 }, (_, i) => {
  const brand = pick(brandNames);
  const model = pick(brands[brand]);
  const isEV = brand === 'Tesla' || brand === 'BYD';
  const year = 2008 + Math.floor(r() * 18);
  const isNew = year >= 2025 && r() > 0.4;
  const currency = r() > 0.55 ? 'USD' : 'AZN';
  const base = (brand === 'LADA (VAZ)' ? 9000 : brand.match(/Mercedes|BMW|Lexus|Tesla/) ? 45000 : 22000) * (1 + (year - 2008) / 10);
  const price = Math.round((base * (0.7 + r() * 0.6)) / (currency === 'USD' ? 1.7 : 1) / 100) * 100;
  return {
    id: 1000 + i,
    brand, model, year,
    city: pick(cities),
    mileage_km: isNew ? 0 : Math.round((2025 - year) * (8000 + r() * 14000) / 100) * 100,
    engine_l: isEV ? null : pick([1.4, 1.6, 2.0, 2.5, 3.0, 3.5, 4.0]),
    power_hp: 100 + Math.floor(r() * 400),
    body: pick(bodyKeys),
    fuel: isEV ? 'electric' : pick(['petrol', 'petrol', 'diesel', 'hybrid', 'gas']),
    gearbox: brand === 'LADA (VAZ)' ? 'manual' : pick(['automatic', 'automatic', 'robot', 'variator']),
    drive: pick(['front', 'rear', 'awd']),
    color: pick(palette),
    is_new: isNew,
    credit: r() > 0.6,
    barter: r() > 0.75,
    has_damage: r() > 0.85,
    price, currency,
    price_azn: currency === 'USD' ? Math.round(price * 1.7) : price,
    is_vip: r() > 0.8,
    is_premium: r() > 0.88,
    views: Math.floor(r() * 9000),
    features: featureList.filter(() => r() > 0.45),
    seller: { name: pick(['Elvin', 'Rəşad', 'Nigar', 'Avto Lux Salon', 'Kamran', 'Prestige Motors']), phone: '+994 50 ' + (100 + i) + ' ' + (10 + (i % 90)) + ' ' + (20 + (i % 70)) },
    description: 'Avtomobil əla vəziyyətdədir. Bütün servis xidmətləri vaxtında edilib. Real alıcıya endirim olunacaq.',
    created_at: new Date(Date.now() - Math.floor(r() * 14 * 864e5)).toISOString(),
  };
});
