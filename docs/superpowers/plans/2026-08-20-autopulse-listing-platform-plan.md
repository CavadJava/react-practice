# AutoPulse Listing Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete frontend for AutoPulse, a car listing platform with Electric Dark UI, mock API layer, and multi-tier pricing (subscription + VIP listing tiers).

**Architecture:** React component hierarchy with routing (react-router-dom), centralized mock API service layer (`src/api/`) for easy backend migration, CSS Modules for scoped styling, TypeScript for type safety. Pages: Home, Listings (with filters), Listing Detail, Pricing, Checkout, Business Dashboard.

**Tech Stack:** React 18+, Vite, TypeScript, React Router 7.x (already in dependencies), CSS Modules, lokal mock data (no server).

## Global Constraints

- Visual language: Electric Dark (`#0B0F19` bg, `#151A2B` cards, `#232A3D` borders, `#6EE7F9` cyan accent)
- Component style: soft corners (8–10px radius), minimal shadows, "app-like" tech feel
- Fonts: system sans-serif (prefer Inter in real fonts); bold, high-contrast headings
- All data is mock/local; API layer design must enable easy real backend swap
- No real authentication, payments, or external APIs this phase
- Listing tiers: Standart (free), VIP (cyan badge), Premium VIP (gold/bright badge, featured spots)
- Subscription: Free (limited listings/month) + Business (unlimited, mock)
- Checkout: Apple Pay / Google Pay / Visa-Mastercard UI only (no real processing)

---

## File Structure

```
src/
├── api/
│   ├── listings.ts          # getListings(filters), getListingById(id)
│   ├── pricing.ts           # getPricingPlans(), submitCheckout(payload)
│   └── mockData/
│       ├── listings.ts      # Mock listing array
│       ├── users.ts         # Mock user/subscription data
│       └── pricing.ts       # Plan definitions
├── components/
│   ├── Header.tsx
│   ├── SearchHero.tsx
│   ├── StatsBar.tsx
│   ├── HowItWorks.tsx
│   ├── ListingCard.tsx
│   ├── ListingGrid.tsx
│   ├── FilterPanel.tsx
│   ├── ListingDetail.tsx
│   ├── PricingCard.tsx
│   ├── CheckoutFlow.tsx
│   ├── BusinessDashboard.tsx
│   └── Navigation.tsx
├── pages/
│   ├── Home.tsx
│   ├── Listings.tsx
│   ├── ListingDetail.tsx
│   ├── Pricing.tsx
│   ├── CheckoutPage.tsx
│   └── BusinessDashboard.tsx
├── styles/
│   ├── globals.css          # Color tokens, typography, resets
│   └── [component].module.css
├── types/
│   └── index.ts             # Listing, User, Plan, Checkout types
├── App.tsx                  # Router config
└── main.tsx

public/
└── mock-map.png             # Static mock map image for detail page
```

---

## Task 1: Project Setup & Type Definitions

**Files:**
- Create: `src/types/index.ts`
- Create: `src/styles/globals.css`
- Modify: `src/App.tsx` (add router structure skeleton)
- Modify: `src/main.tsx` (ensure Router wraps App)

**Interfaces:**
- Produces: TypeScript types (`Listing`, `User`, `Plan`, `Checkout`, `VIPTier`, `SubscriptionPlan`) used by all later tasks

- [ ] **Step 1: Create type definitions**

```typescript
// src/types/index.ts
export type VIPTier = 'standart' | 'vip' | 'premium_vip';
export type SubscriptionPlan = 'free' | 'business';

export interface Listing {
  id: string;
  marka: string;
  model: string;
  il: number;
  qiymət: number;
  şəhər: string;
  yürüş: number;
  yanacaq: 'Benzin' | 'Dizel' | 'Hibrid' | 'Elektrik';
  ban: string;
  ötürücü: string;
  mühərrik: string;
  rəng: string;
  vəziyyət: 'Yeni' | 'İşlənmiş';
  kredit: boolean;
  barter: boolean;
  təsvir: string;
  şəkillər: string[];
  satıcıAd: string;
  satıcıZəng: string;
  tarix: string;
  vipTier: VIPTier;
}

export interface User {
  id: string;
  ad: string;
  zəng: string;
  subscriptionPlan: SubscriptionPlan;
  elanlarSayı: number;
  məhdudiyyət: number;
}

export interface Plan {
  id: string;
  ad: string;
  təsvir: string;
  qiymət: number;
  xüsusiyyətlər: string[];
  tip: 'subscription' | 'vip_tier';
}

export interface CheckoutPayload {
  planId: string;
  paymentMethod: 'apple_pay' | 'google_pay' | 'card';
  cardDetails?: {
    nömrə: string;
    tarix: string;
    cvv: string;
    ad: string;
  };
}
```

- [ ] **Step 2: Create global CSS with design tokens**

```css
/* src/styles/globals.css */
:root {
  --bg-primary: #0B0F19;
  --bg-secondary: #151A2B;
  --border: #232A3D;
  --accent: #6EE7F9;
  --gold: #FFD700;
  --text-primary: #FFFFFF;
  --text-secondary: #9CA3AF;
  --error: #FF6B6B;
  --success: #51CF66;

  --radius: 8px;
  --radius-lg: 10px;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  background-color: var(--bg-primary);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', sans-serif;
  line-height: 1.6;
}

button {
  cursor: pointer;
  border: none;
  background: var(--accent);
  color: var(--bg-primary);
  font-weight: 700;
  padding: 10px 16px;
  border-radius: var(--radius);
  transition: opacity 0.2s;
}

button:hover {
  opacity: 0.9;
}

input {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  color: var(--text-primary);
  padding: 8px 12px;
  border-radius: var(--radius);
}

a {
  color: var(--accent);
  text-decoration: none;
}
```

- [ ] **Step 3: Set up Router skeleton in App.tsx**

```typescript
// src/App.tsx
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Listings from './pages/Listings';
import ListingDetail from './pages/ListingDetail';
import Pricing from './pages/Pricing';
import CheckoutPage from './pages/CheckoutPage';
import BusinessDashboard from './pages/BusinessDashboard';
import Header from './components/Header';

export default function App() {
  return (
    <Router>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/elanlar" element={<Listings />} />
        <Route path="/elan/:id" element={<ListingDetail />} />
        <Route path="/qiymetler" element={<Pricing />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/business" element={<BusinessDashboard />} />
      </Routes>
    </Router>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts src/styles/globals.css src/App.tsx
git commit -m "feat: add type definitions, global styles, router skeleton"
```

---

## Task 2: Mock Data & API Layer

**Files:**
- Create: `src/api/mockData/listings.ts`
- Create: `src/api/mockData/users.ts`
- Create: `src/api/mockData/pricing.ts`
- Create: `src/api/listings.ts`
- Create: `src/api/pricing.ts`

**Interfaces:**
- Produces: `getListings(filters?: object): Promise<Listing[]>`, `getListingById(id: string): Promise<Listing>`, `getPricingPlans(): Promise<Plan[]>`, `submitCheckout(payload: CheckoutPayload): Promise<{ success: true }>`

- [ ] **Step 1: Create mock listings data (20 sample cars)**

```typescript
// src/api/mockData/listings.ts
import { Listing } from '../../types';

export const mockListings: Listing[] = [
  {
    id: '1',
    marka: 'BMW',
    model: '5 Series',
    il: 2021,
    qiymət: 42500,
    şəhər: 'Bakı',
    yürüş: 45000,
    yanacaq: 'Benzin',
    ban: 'Sedan',
    ötürücü: 'Avtomatik',
    mühərrik: '2.0L',
    rəng: 'Qara',
    vəziyyət: 'İşlənmiş',
    kredit: true,
    barter: false,
    təsvir: 'Yaxşı vəziyyətdə, tam xidmətli BMW 5 Series.',
    şəkillər: ['https://via.placeholder.com/400x300?text=BMW+1'],
    satıcıAd: 'Əli Hüseynov',
    satıcıZəng: '+994501234567',
    tarix: '2026-08-15T10:00:00Z',
    vipTier: 'premium_vip',
  },
  {
    id: '2',
    marka: 'Mercedes',
    model: 'E200',
    il: 2020,
    qiymət: 51000,
    şəhər: 'Gəncə',
    yürüş: 60000,
    yanacaq: 'Dizel',
    ban: 'Sedan',
    ötürücü: 'Avtomatik',
    mühərrik: '2.0L',
    rəng: 'Ağ',
    vəziyyət: 'İşlənmiş',
    kredit: true,
    barter: true,
    təsvir: 'Şəxsi istifadə edilib, sənədləri tam.',
    şəkillər: ['https://via.placeholder.com/400x300?text=Mercedes+1'],
    satıcıAd: 'Fatima Qasımova',
    satıcıZəng: '+994551234567',
    tarix: '2026-08-14T14:30:00Z',
    vipTier: 'vip',
  },
  // ... add 18 more sample listings with variety in tier, city, price, etc.
];
```

- [ ] **Step 2: Create mock users and pricing data**

```typescript
// src/api/mockData/users.ts
import { User } from '../../types';

export const mockUser: User = {
  id: 'user1',
  ad: 'Demo User',
  zəng: '+994501234567',
  subscriptionPlan: 'free',
  elanlarSayı: 1,
  məhdudiyyət: 2,
};
```

```typescript
// src/api/mockData/pricing.ts
import { Plan } from '../../types';

export const mockPlans: Plan[] = [
  {
    id: 'free',
    ad: 'Fərdi (Pulsuz)',
    təsvir: 'Ayda 2 elan yerləşdirmə',
    qiymət: 0,
    xüsusiyyətlər: ['Ayda 2 elan', 'Əsas statistika'],
    tip: 'subscription',
  },
  {
    id: 'business',
    ad: 'Biznes (Aylıq)',
    təsvir: 'Limitsiz elan yerləşdirmə',
    qiymət: 49.99,
    xüsusiyyətlər: ['Limitsiz elan', 'Biznes profil badge', 'Statistika paneli'],
    tip: 'subscription',
  },
  {
    id: 'vip',
    ad: 'VIP Elan',
    təsvir: 'Elan siyahında yuxarıda görünüm',
    qiymət: 9.99,
    xüsusiyyətlər: ['Siyahıda yuxarı mövqe', 'Cyan badge', 'Vurğulanmış kart'],
    tip: 'vip_tier',
  },
  {
    id: 'premium_vip',
    ad: 'Premium VIP Elan',
    təsvir: 'Ana səhifədə xüsusi görünüm',
    qiymət: 24.99,
    xüsusiyyətlər: ['Siyahının başında', 'Qızılı badge', 'Böyük kart', 'Ana səhifədə feature'],
    tip: 'vip_tier',
  },
];
```

- [ ] **Step 3: Create listings API service**

```typescript
// src/api/listings.ts
import { Listing } from '../types';
import { mockListings } from './mockData/listings';

export async function getListings(filters?: {
  marka?: string;
  şəhər?: string;
  qiymətMin?: number;
  qiymətMax?: number;
  yanacaq?: string;
  vipTier?: string;
}): Promise<Listing[]> {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 300));

  let results = [...mockListings];

  if (filters?.marka) {
    results = results.filter((l) => l.marka.toLowerCase().includes(filters.marka!.toLowerCase()));
  }
  if (filters?.şəhər) {
    results = results.filter((l) => l.şəhər === filters.şəhər);
  }
  if (filters?.qiymətMin) {
    results = results.filter((l) => l.qiymət >= filters.qiymətMin!);
  }
  if (filters?.qiymətMax) {
    results = results.filter((l) => l.qiymət <= filters.qiymətMax!);
  }
  if (filters?.yanacaq) {
    results = results.filter((l) => l.yanacaq === filters.yanacaq);
  }

  // Sort: Premium VIP first, then VIP, then Standart by date
  results.sort((a, b) => {
    const tierOrder = { premium_vip: 0, vip: 1, standart: 2 };
    const tierDiff = tierOrder[a.vipTier as keyof typeof tierOrder] - tierOrder[b.vipTier as keyof typeof tierOrder];
    if (tierDiff !== 0) return tierDiff;
    return new Date(b.tarix).getTime() - new Date(a.tarix).getTime();
  });

  return results;
}

export async function getListingById(id: string): Promise<Listing | null> {
  await new Promise((resolve) => setTimeout(resolve, 200));
  return mockListings.find((l) => l.id === id) || null;
}
```

- [ ] **Step 4: Create pricing API service**

```typescript
// src/api/pricing.ts
import { Plan, CheckoutPayload } from '../types';
import { mockPlans } from './mockData/pricing';

export async function getPricingPlans(): Promise<Plan[]> {
  await new Promise((resolve) => setTimeout(resolve, 200));
  return mockPlans;
}

export async function submitCheckout(payload: CheckoutPayload): Promise<{ success: true }> {
  // Simulate payment processing delay
  await new Promise((resolve) => setTimeout(resolve, 1500));
  
  // In real scenario, send to actual payment gateway
  // For now, just return success
  console.log('Mock checkout submitted:', payload);
  return { success: true };
}
```

- [ ] **Step 5: Commit**

```bash
git add src/api/
git commit -m "feat: add mock data and API service layer"
```

---

## Task 3: Header & Navigation Component

**Files:**
- Create: `src/components/Header.tsx`
- Create: `src/components/Header.module.css`

**Interfaces:**
- Consumes: React Router Link
- Produces: `<Header />` component

- [ ] **Step 1: Create Header component**

```typescript
// src/components/Header.tsx
import { Link } from 'react-router-dom';
import styles from './Header.module.css';

export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <Link to="/" className={styles.logo}>
          <span className={styles.logoText}>AUTO</span>PULSE
        </Link>
        <nav className={styles.nav}>
          <Link to="/elanlar">Elanlar</Link>
          <Link to="/qiymetler">Qiymətlər</Link>
          <button className={styles.cta}>Elan Ver</button>
          <button className={styles.secondary}>Giriş</button>
        </nav>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Create Header styles**

```css
/* src/components/Header.module.css */
.header {
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  padding: 16px 0;
  position: sticky;
  top: 0;
  z-index: 100;
}

.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.logo {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.5px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.logoText {
  color: var(--accent);
}

.nav {
  display: flex;
  gap: 24px;
  align-items: center;
}

.nav a {
  font-size: 14px;
  transition: color 0.2s;
}

.nav a:hover {
  color: var(--accent);
}

.cta {
  background: var(--accent);
  color: var(--bg-primary);
  font-weight: 700;
  padding: 10px 20px;
  border-radius: var(--radius);
  font-size: 14px;
}

.secondary {
  background: transparent;
  color: var(--accent);
  border: 1px solid var(--accent);
  padding: 10px 20px;
  font-size: 14px;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/Header.tsx src/components/Header.module.css
git commit -m "feat: add Header component with navigation"
```

---

## Task 4: Home Page (Hero, Stats, How It Works)

**Files:**
- Create: `src/components/SearchHero.tsx`
- Create: `src/components/SearchHero.module.css`
- Create: `src/components/StatsBar.tsx`
- Create: `src/components/StatsBar.module.css`
- Create: `src/components/HowItWorks.tsx`
- Create: `src/components/HowItWorks.module.css`
- Create: `src/pages/Home.tsx`
- Create: `src/pages/Home.module.css`

**Interfaces:**
- Consumes: `getListings()` API
- Produces: Home page with SearchHero, recent listings grid, StatsBar, HowItWorks

- [ ] **Step 1: Create SearchHero component**

```typescript
// src/components/SearchHero.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './SearchHero.module.css';

export default function SearchHero() {
  const [marka, setMarka] = useState('');
  const [model, setModel] = useState('');
  const [şəhər, setŞəhər] = useState('');
  const navigate = useNavigate();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (marka) params.append('marka', marka);
    if (model) params.append('model', model);
    if (şəhər) params.append('şəhər', şəhər);
    navigate(`/elanlar?${params.toString()}`);
  };

  return (
    <div className={styles.hero}>
      <div className={styles.container}>
        <h1 className={styles.title}>
          Sürətli tap.<br />
          <span className={styles.accent}>Ağıllı seç.</span>
        </h1>
        <form onSubmit={handleSearch} className={styles.form}>
          <input
            type="text"
            placeholder="Marka (məs. BMW)"
            value={marka}
            onChange={(e) => setMarka(e.target.value)}
          />
          <input
            type="text"
            placeholder="Model (məs. 5 Series)"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
          <input
            type="text"
            placeholder="Şəhər"
            value={şəhər}
            onChange={(e) => setŞəhər(e.target.value)}
          />
          <button type="submit">Axtar</button>
        </form>
      </div>
    </div>
  );
}
```

```css
/* src/components/SearchHero.module.css */
.hero {
  background: linear-gradient(135deg, var(--bg-secondary), var(--bg-primary));
  padding: 60px 20px;
  text-align: center;
}

.container {
  max-width: 600px;
  margin: 0 auto;
}

.title {
  font-size: 48px;
  font-weight: 800;
  margin-bottom: 32px;
  line-height: 1.2;
}

.accent {
  color: var(--accent);
}

.form {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr auto;
  gap: 12px;
}

.form input {
  padding: 12px 16px;
}

.form button {
  background: var(--accent);
  color: var(--bg-primary);
  font-weight: 700;
}

@media (max-width: 768px) {
  .title {
    font-size: 32px;
  }
  .form {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 2: Create StatsBar component**

```typescript
// src/components/StatsBar.tsx
import styles from './StatsBar.module.css';

export default function StatsBar() {
  return (
    <div className={styles.stats}>
      <div className={styles.stat}>
        <div className={styles.number}>15,420+</div>
        <div className={styles.label}>Aktiv Elan</div>
      </div>
      <div className={styles.stat}>
        <div className={styles.number}>8,950+</div>
        <div className={styles.label}>Səmərəli Satış</div>
      </div>
      <div className={styles.stat}>
        <div className={styles.number}>12,500+</div>
        <div className={styles.label}>Xoşbəxt İstifadəçi</div>
      </div>
    </div>
  );
}
```

```css
/* src/components/StatsBar.module.css */
.stats {
  background: var(--bg-secondary);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  padding: 40px 20px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 40px;
  text-align: center;
}

.stat {
  display: flex;
  flex-direction: column;
}

.number {
  font-size: 32px;
  font-weight: 800;
  color: var(--accent);
}

.label {
  font-size: 14px;
  color: var(--text-secondary);
  margin-top: 8px;
}

@media (max-width: 768px) {
  .stats {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 3: Create HowItWorks component**

```typescript
// src/components/HowItWorks.tsx
import styles from './HowItWorks.module.css';

export default function HowItWorks() {
  const steps = [
    { num: '01', title: 'Axtar', desc: 'Markanı, modeli və şəhəri seç' },
    { num: '02', title: 'Müqayisə Et', desc: 'Qiymət, yürüş və özəllikləri müqayisə et' },
    { num: '03', title: 'Satın Al', desc: 'Satıcı ilə əlaqə kur və sazlaş' },
  ];

  return (
    <section className={styles.section}>
      <h2>Necə İşləyir?</h2>
      <div className={styles.steps}>
        {steps.map((step) => (
          <div key={step.num} className={styles.step}>
            <div className={styles.stepNum}>{step.num}</div>
            <h3>{step.title}</h3>
            <p>{step.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
```

```css
/* src/components/HowItWorks.module.css */
.section {
  max-width: 1200px;
  margin: 0 auto;
  padding: 60px 20px;
  text-align: center;
}

.section h2 {
  font-size: 36px;
  font-weight: 800;
  margin-bottom: 48px;
}

.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 40px;
}

.step {
  padding: 24px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

.stepNum {
  font-size: 32px;
  font-weight: 800;
  color: var(--accent);
  margin-bottom: 12px;
}

.step h3 {
  font-size: 20px;
  margin-bottom: 8px;
}

.step p {
  font-size: 14px;
  color: var(--text-secondary);
}

@media (max-width: 768px) {
  .steps {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 4: Create Home page**

```typescript
// src/pages/Home.tsx
import { useEffect, useState } from 'react';
import SearchHero from '../components/SearchHero';
import StatsBar from '../components/StatsBar';
import HowItWorks from '../components/HowItWorks';
import ListingGrid from '../components/ListingGrid';
import { getListings } from '../api/listings';
import { Listing } from '../types';
import styles from './Home.module.css';

export default function Home() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await getListings();
        // Show only 6 most recent Premium/VIP listings
        const featured = data.slice(0, 6);
        setListings(featured);
      } catch (error) {
        console.error('Failed to fetch listings:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <main>
      <SearchHero />
      <StatsBar />
      <section className={styles.featured}>
        <div className={styles.container}>
          <h2>Seçilmiş Elanlar</h2>
          {loading ? <p>Yüklənir...</p> : <ListingGrid listings={listings} />}
        </div>
      </section>
      <HowItWorks />
    </main>
  );
}
```

```css
/* src/pages/Home.module.css */
.featured {
  padding: 60px 20px;
  background: var(--bg-primary);
}

.container {
  max-width: 1200px;
  margin: 0 auto;
}

.container h2 {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 32px;
}
```

- [ ] **Step 5: Commit**

```bash
git add src/components/SearchHero.tsx src/components/SearchHero.module.css \
    src/components/StatsBar.tsx src/components/StatsBar.module.css \
    src/components/HowItWorks.tsx src/components/HowItWorks.module.css \
    src/pages/Home.tsx src/pages/Home.module.css
git commit -m "feat: add Home page with SearchHero, StatsBar, HowItWorks"
```

---

## Task 5: ListingCard & ListingGrid Components

**Files:**
- Create: `src/components/ListingCard.tsx`
- Create: `src/components/ListingCard.module.css`
- Create: `src/components/ListingGrid.tsx`
- Create: `src/components/ListingGrid.module.css`

**Interfaces:**
- Consumes: `Listing` type, React Router Link
- Produces: `<ListingCard listing={Listing} />`, `<ListingGrid listings={Listing[]} />`

- [ ] **Step 1: Create ListingCard component with VIP badges**

```typescript
// src/components/ListingCard.tsx
import { Link } from 'react-router-dom';
import { Listing } from '../types';
import styles from './ListingCard.module.css';

export default function ListingCard({ listing }: { listing: Listing }) {
  const badgeClass = {
    vip: styles.badgeVip,
    premium_vip: styles.badgePremiumVip,
    standart: styles.badgeStandart,
  }[listing.vipTier];

  return (
    <Link to={`/elan/${listing.id}`} className={styles.card}>
      <div className={styles.imageContainer}>
        <img src={listing.şəkillər[0]} alt={`${listing.marka} ${listing.model}`} />
        {listing.vipTier !== 'standart' && (
          <div className={`${styles.badge} ${badgeClass}`}>
            {listing.vipTier === 'vip' ? 'VIP' : 'PREMIUM VIP'}
          </div>
        )}
      </div>
      <div className={styles.content}>
        <h3>
          {listing.marka} {listing.model}
        </h3>
        <p className={styles.meta}>
          {listing.il} · {listing.şəhər} · {listing.yürüş.toLocaleString()} km
        </p>
        <div className={styles.specs}>
          <span>{listing.yanacaq}</span>
          <span>{listing.vəziyyət}</span>
          <span>{listing.ban}</span>
        </div>
        <div className={styles.footer}>
          <div className={styles.price}>{listing.qiymət.toLocaleString()} ₼</div>
          {listing.kredit && <span className={styles.feature}>Kredit</span>}
          {listing.barter && <span className={styles.feature}>Barter</span>}
        </div>
      </div>
    </Link>
  );
}
```

```css
/* src/components/ListingCard.module.css */
.card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  transition: all 0.3s;
  display: flex;
  flex-direction: column;
  height: 100%;
}

.card:hover {
  border-color: var(--accent);
  transform: translateY(-4px);
}

.imageContainer {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  overflow: hidden;
}

.imageContainer img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.badge {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 800;
}

.badgeVip {
  background: var(--accent);
  color: var(--bg-primary);
}

.badgePremiumVip {
  background: var(--gold);
  color: var(--bg-primary);
}

.badgeStandart {
  background: transparent;
  border: 1px solid var(--accent);
  color: var(--accent);
}

.content {
  padding: 16px;
  display: flex;
  flex-direction: column;
  flex: 1;
}

.content h3 {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 6px;
}

.meta {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.specs {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.specs span {
  font-size: 11px;
  background: var(--bg-primary);
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border);
}

.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
}

.price {
  font-size: 18px;
  font-weight: 800;
  color: var(--accent);
}

.feature {
  font-size: 10px;
  background: var(--accent);
  color: var(--bg-primary);
  padding: 4px 8px;
  border-radius: 4px;
  font-weight: 700;
}
```

- [ ] **Step 2: Create ListingGrid component**

```typescript
// src/components/ListingGrid.tsx
import { Listing } from '../types';
import ListingCard from './ListingCard';
import styles from './ListingGrid.module.css';

export default function ListingGrid({ listings }: { listings: Listing[] }) {
  if (listings.length === 0) {
    return <p className={styles.empty}>Elan tapılmadı.</p>;
  }

  return (
    <div className={styles.grid}>
      {listings.map((listing) => (
        <ListingCard key={listing.id} listing={listing} />
      ))}
    </div>
  );
}
```

```css
/* src/components/ListingGrid.module.css */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
}

.empty {
  text-align: center;
  color: var(--text-secondary);
  padding: 60px 20px;
}

@media (max-width: 768px) {
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/ListingCard.tsx src/components/ListingCard.module.css \
    src/components/ListingGrid.tsx src/components/ListingGrid.module.css
git commit -m "feat: add ListingCard and ListingGrid components with VIP badges"
```

---

## Task 6: Listings/Search Page with FilterPanel

**Files:**
- Create: `src/components/FilterPanel.tsx`
- Create: `src/components/FilterPanel.module.css`
- Create: `src/pages/Listings.tsx`
- Create: `src/pages/Listings.module.css`

**Interfaces:**
- Consumes: `getListings(filters)` API, `ListingGrid`
- Produces: `<FilterPanel onFilterChange={callback} />`, Listings page with side-by-side layout

- [ ] **Step 1: Create FilterPanel component**

```typescript
// src/components/FilterPanel.tsx
import { useState } from 'react';
import styles from './FilterPanel.module.css';

export interface Filters {
  marka?: string;
  şəhər?: string;
  qiymətMin?: number;
  qiymətMax?: number;
  il?: number;
  yürüş?: number;
  yanacaq?: string;
  ban?: string;
  ötürücü?: string;
  mühərrik?: string;
  rəng?: string;
  vəziyyət?: string;
  kredit?: boolean;
  barter?: boolean;
}

interface FilterPanelProps {
  onFilterChange: (filters: Filters) => void;
}

export default function FilterPanel({ onFilterChange }: FilterPanelProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    marka: true,
    qiymət: true,
    şəhər: false,
    il: false,
    yürüş: false,
    yanacaq: false,
    ban: false,
    ötürücü: false,
    mühərrik: false,
    rəng: false,
    vəziyyət: false,
    digər: false,
  });

  const [filters, setFilters] = useState<Filters>({});

  const handleFilterChange = (key: keyof Filters, value: any) => {
    const newFilters = { ...filters, [key]: value };
    setFilters(newFilters);
    onFilterChange(newFilters);
  };

  const toggleSection = (section: string) => {
    setExpanded((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const markaList = ['BMW', 'Mercedes', 'Toyota', 'Hyundai', 'Volkswagen', 'Audi', 'Diğər'];
  const şəhərList = ['Bakı', 'Gəncə', 'Sumqayıt', 'Lənkəran', 'Diğər'];
  const yanacaqList = ['Benzin', 'Dizel', 'Hibrid', 'Elektrik'];
  const banList = ['Sedan', 'SUV', 'Kupe', 'Minivan', 'Pikap'];
  const ötürücüList = ['Avtomatik', 'Mexaniki'];
  const rəngList = ['Qara', 'Ağ', 'Gümüş', 'Qırmızı', 'Mavi'];
  const vəziyyətList = ['Yeni', 'İşlənmiş'];

  return (
    <aside className={styles.panel}>
      <h3 className={styles.title}>Filtrlər</h3>

      {/* Marka */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('marka')}
        >
          Marka {expanded.marka ? '−' : '+'}
        </button>
        {expanded.marka && (
          <div className={styles.options}>
            {markaList.map((m) => (
              <label key={m}>
                <input
                  type="checkbox"
                  checked={filters.marka === m}
                  onChange={(e) => handleFilterChange('marka', e.target.checked ? m : undefined)}
                />
                {m}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Qiymət */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('qiymət')}
        >
          Qiymət {expanded.qiymət ? '−' : '+'}
        </button>
        {expanded.qiymət && (
          <div className={styles.rangeInputs}>
            <input
              type="number"
              placeholder="Min"
              value={filters.qiymətMin || ''}
              onChange={(e) =>
                handleFilterChange('qiymətMin', e.target.value ? parseInt(e.target.value) : undefined)
              }
            />
            <input
              type="number"
              placeholder="Max"
              value={filters.qiymətMax || ''}
              onChange={(e) =>
                handleFilterChange('qiymətMax', e.target.value ? parseInt(e.target.value) : undefined)
              }
            />
          </div>
        )}
      </div>

      {/* Şəhər */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('şəhər')}
        >
          Şəhər {expanded.şəhər ? '−' : '+'}
        </button>
        {expanded.şəhər && (
          <div className={styles.options}>
            {şəhərList.map((ş) => (
              <label key={ş}>
                <input
                  type="checkbox"
                  checked={filters.şəhər === ş}
                  onChange={(e) => handleFilterChange('şəhər', e.target.checked ? ş : undefined)}
                />
                {ş}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Yanacaq */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('yanacaq')}
        >
          Yanacaq {expanded.yanacaq ? '−' : '+'}
        </button>
        {expanded.yanacaq && (
          <div className={styles.options}>
            {yanacaqList.map((y) => (
              <label key={y}>
                <input
                  type="checkbox"
                  checked={filters.yanacaq === y}
                  onChange={(e) => handleFilterChange('yanacaq', e.target.checked ? y : undefined)}
                />
                {y}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Ban */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('ban')}
        >
          Ban Növü {expanded.ban ? '−' : '+'}
        </button>
        {expanded.ban && (
          <div className={styles.options}>
            {banList.map((b) => (
              <label key={b}>
                <input
                  type="checkbox"
                  checked={filters.ban === b}
                  onChange={(e) => handleFilterChange('ban', e.target.checked ? b : undefined)}
                />
                {b}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Ötürücü */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('ötürücü')}
        >
          Ötürücü {expanded.ötürücü ? '−' : '+'}
        </button>
        {expanded.ötürücü && (
          <div className={styles.options}>
            {ötürücüList.map((ö) => (
              <label key={ö}>
                <input
                  type="checkbox"
                  checked={filters.ötürücü === ö}
                  onChange={(e) => handleFilterChange('ötürücü', e.target.checked ? ö : undefined)}
                />
                {ö}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Rəng */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('rəng')}
        >
          Rəng {expanded.rəng ? '−' : '+'}
        </button>
        {expanded.rəng && (
          <div className={styles.options}>
            {rəngList.map((r) => (
              <label key={r}>
                <input
                  type="checkbox"
                  checked={filters.rəng === r}
                  onChange={(e) => handleFilterChange('rəng', e.target.checked ? r : undefined)}
                />
                {r}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Vəziyyət */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('vəziyyət')}
        >
          Vəziyyət {expanded.vəziyyət ? '−' : '+'}
        </button>
        {expanded.vəziyyət && (
          <div className={styles.options}>
            {vəziyyətList.map((v) => (
              <label key={v}>
                <input
                  type="checkbox"
                  checked={filters.vəziyyət === v}
                  onChange={(e) => handleFilterChange('vəziyyət', e.target.checked ? v : undefined)}
                />
                {v}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Digər */}
      <div className={styles.section}>
        <button
          className={styles.sectionHeader}
          onClick={() => toggleSection('digər')}
        >
          Digər {expanded.digər ? '−' : '+'}
        </button>
        {expanded.digər && (
          <div className={styles.checkboxes}>
            <label>
              <input
                type="checkbox"
                checked={filters.kredit || false}
                onChange={(e) => handleFilterChange('kredit', e.target.checked)}
              />
              Kredit Mövcuddur
            </label>
            <label>
              <input
                type="checkbox"
                checked={filters.barter || false}
                onChange={(e) => handleFilterChange('barter', e.target.checked)}
              />
              Barter Qəbul Edir
            </label>
          </div>
        )}
      </div>
    </aside>
  );
}
```

```css
/* src/components/FilterPanel.module.css */
.panel {
  width: 240px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
  height: fit-content;
  position: sticky;
  top: 100px;
}

.title {
  font-size: 18px;
  font-weight: 800;
  margin-bottom: 20px;
}

.section {
  border-bottom: 1px solid var(--border);
  padding-bottom: 16px;
  margin-bottom: 16px;
}

.section:last-child {
  border-bottom: none;
}

.sectionHeader {
  width: 100%;
  background: transparent;
  color: var(--text-primary);
  border: none;
  padding: 0;
  text-align: left;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  transition: color 0.2s;
}

.sectionHeader:hover {
  color: var(--accent);
}

.options,
.checkboxes {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.options label,
.checkboxes label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}

.options input[type="checkbox"],
.checkboxes input[type="checkbox"] {
  width: 16px;
  height: 16px;
  cursor: pointer;
  accent-color: var(--accent);
}

.rangeInputs {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.rangeInputs input {
  flex: 1;
  padding: 8px;
  font-size: 13px;
}

@media (max-width: 1024px) {
  .panel {
    width: 100%;
    position: static;
    margin-bottom: 20px;
  }
}
```

- [ ] **Step 2: Create Listings page**

```typescript
// src/pages/Listings.tsx
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import FilterPanel, { Filters } from '../components/FilterPanel';
import ListingGrid from '../components/ListingGrid';
import { getListings } from '../api/listings';
import { Listing } from '../types';
import styles from './Listings.module.css';

export default function Listings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>({});

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await getListings(filters);
        setListings(data);
      } catch (error) {
        console.error('Failed to fetch listings:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, [filters]);

  const handleFilterChange = (newFilters: Filters) => {
    setFilters(newFilters);
  };

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <FilterPanel onFilterChange={handleFilterChange} />
        <div className={styles.content}>
          <div className={styles.header}>
            <h1>Avtomobil Elanları</h1>
            <p className={styles.count}>
              {loading ? 'Axtarılır...' : `${listings.length} elan tapıldı`}
            </p>
          </div>
          {loading ? (
            <p className={styles.loading}>Yüklənir...</p>
          ) : (
            <ListingGrid listings={listings} />
          )}
        </div>
      </div>
    </div>
  );
}
```

```css
/* src/pages/Listings.module.css */
.page {
  background: var(--bg-primary);
  padding: 40px 20px;
  min-height: 80vh;
}

.container {
  max-width: 1400px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 30px;
}

.content {
  display: flex;
  flex-direction: column;
}

.header {
  margin-bottom: 32px;
}

.header h1 {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 8px;
}

.count {
  color: var(--text-secondary);
  font-size: 14px;
}

.loading {
  text-align: center;
  color: var(--text-secondary);
  padding: 60px 20px;
}

@media (max-width: 1024px) {
  .container {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/FilterPanel.tsx src/components/FilterPanel.module.css \
    src/pages/Listings.tsx src/pages/Listings.module.css
git commit -m "feat: add Listings page with FilterPanel"
```

---

## Task 7: Listing Detail Page

**Files:**
- Create: `src/components/ListingDetail.tsx`
- Create: `src/pages/ListingDetail.tsx`
- Create: `src/pages/ListingDetail.module.css`

**Interfaces:**
- Consumes: `getListingById(id)` API, React Router params, `ListingGrid`
- Produces: Full listing detail page with gallery, specs table, contact block, similar listings

- [ ] **Step 1: Create detail page component**

```typescript
// src/pages/ListingDetail.tsx
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getListingById, getListings } from '../api/listings';
import { Listing } from '../types';
import ListingGrid from '../components/ListingGrid';
import styles from './ListingDetail.module.css';

export default function ListingDetail() {
  const { id } = useParams<{ id: string }>();
  const [listing, setListing] = useState<Listing | null>(null);
  const [similar, setSimilar] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        if (id) {
          const detail = await getListingById(id);
          setListing(detail);

          if (detail) {
            const allListings = await getListings();
            const similarListings = allListings
              .filter(
                (l) =>
                  l.id !== id &&
                  (l.marka === detail.marka || l.qiymət < detail.qiymət + 10000)
              )
              .slice(0, 4);
            setSimilar(similarListings);
          }
        }
      } catch (error) {
        console.error('Failed to fetch listing:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) return <div className={styles.loading}>Yüklənir...</div>;
  if (!listing) return <div className={styles.error}>Elan tapılmadı.</div>;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        {/* Gallery */}
        <div className={styles.gallery}>
          <div className={styles.mainImage}>
            <img src={listing.şəkillər[selectedImage]} alt="Main" />
          </div>
          <div className={styles.thumbnails}>
            {listing.şəkillər.map((img, idx) => (
              <img
                key={idx}
                src={img}
                alt="Thumbnail"
                className={selectedImage === idx ? styles.active : ''}
                onClick={() => setSelectedImage(idx)}
              />
            ))}
          </div>
        </div>

        {/* Main Content */}
        <div className={styles.content}>
          <h1 className={styles.title}>
            {listing.marka} {listing.model}
          </h1>
          <p className={styles.meta}>
            {listing.il} · {listing.şəhər} · {listing.yürüş.toLocaleString()} km
          </p>

          <div className={styles.priceBlock}>
            <div className={styles.price}>{listing.qiymət.toLocaleString()} ₼</div>
            {listing.kredit && <span className={styles.feature}>Kredit Mövcuddur</span>}
            {listing.barter && <span className={styles.feature}>Barter Qəbul Edir</span>}
          </div>

          {/* Specs Table */}
          <section className={styles.section}>
            <h2>Texniki Xarakteristikalar</h2>
            <table className={styles.specsTable}>
              <tbody>
                <tr>
                  <td>Mühərrik Həcmi</td>
                  <td>{listing.mühərrik}</td>
                </tr>
                <tr>
                  <td>Yanacaq</td>
                  <td>{listing.yanacaq}</td>
                </tr>
                <tr>
                  <td>Ban Növü</td>
                  <td>{listing.ban}</td>
                </tr>
                <tr>
                  <td>Ötürücü Qutusu</td>
                  <td>{listing.ötürücü}</td>
                </tr>
                <tr>
                  <td>Rəng</td>
                  <td>{listing.rəng}</td>
                </tr>
                <tr>
                  <td>Vəziyyət</td>
                  <td>{listing.vəziyyət}</td>
                </tr>
                <tr>
                  <td>Yürüş</td>
                  <td>{listing.yürüş.toLocaleString()} km</td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Description */}
          <section className={styles.section}>
            <h2>Təsvir</h2>
            <p>{listing.təsvir}</p>
          </section>

          {/* Contact Block */}
          <section className={styles.contactBlock}>
            <h2>Satıcı ilə Əlaqə Kur</h2>
            <p className={styles.sellerName}>{listing.satıcıAd}</p>
            <div className={styles.actions}>
              <button className={styles.btnCall}>📞 Zəng Et</button>
              <button className={styles.btnMessage}>💬 Mesaj Gönder</button>
            </div>
            <p className={styles.phone}>{listing.satıcıZəng}</p>
          </section>

          {/* Map Placeholder */}
          <section className={styles.section}>
            <h2>Yerləşmə</h2>
            <div className={styles.mapPlaceholder}>
              <img
                src="/mock-map.png"
                alt="Map"
                style={{ width: '100%', height: '300px', background: 'var(--bg-secondary)' }}
              />
              <p>{listing.şəhər}</p>
            </div>
          </section>
        </div>
      </div>

      {/* Similar Listings */}
      {similar.length > 0 && (
        <section className={styles.similarSection}>
          <div className={styles.similarContainer}>
            <h2>Oxşar Elanlar</h2>
            <ListingGrid listings={similar} />
          </div>
        </section>
      )}
    </div>
  );
}
```

```css
/* src/pages/ListingDetail.module.css */
.page {
  background: var(--bg-primary);
  padding: 40px 20px;
  min-height: 100vh;
}

.container {
  max-width: 1200px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px;
  margin-bottom: 60px;
}

.gallery {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mainImage {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: var(--radius-lg);
  overflow: hidden;
  border: 1px solid var(--border);
}

.mainImage img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumbnails {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.thumbnails img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--radius);
  border: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
}

.thumbnails img.active {
  border-color: var(--accent);
}

.thumbnails img:hover {
  border-color: var(--accent);
}

.content {
  display: flex;
  flex-direction: column;
}

.title {
  font-size: 36px;
  font-weight: 800;
  margin-bottom: 8px;
}

.meta {
  color: var(--text-secondary);
  font-size: 14px;
  margin-bottom: 20px;
}

.priceBlock {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
  margin-bottom: 30px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.price {
  font-size: 32px;
  font-weight: 800;
  color: var(--accent);
}

.feature {
  background: var(--accent);
  color: var(--bg-primary);
  padding: 8px 12px;
  border-radius: var(--radius);
  font-size: 12px;
  font-weight: 700;
}

.section {
  margin-bottom: 30px;
  padding-bottom: 30px;
  border-bottom: 1px solid var(--border);
}

.section h2 {
  font-size: 20px;
  font-weight: 800;
  margin-bottom: 16px;
}

.specsTable {
  width: 100%;
  border-collapse: collapse;
}

.specsTable tr {
  border-bottom: 1px solid var(--border);
}

.specsTable td {
  padding: 12px 0;
  font-size: 14px;
}

.specsTable td:first-child {
  color: var(--text-secondary);
  font-weight: 700;
  width: 50%;
}

.contactBlock {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 24px;
  margin-bottom: 30px;
}

.contactBlock h2 {
  font-size: 18px;
  font-weight: 800;
  margin-bottom: 12px;
}

.sellerName {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 16px;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 16px;
}

.btnCall,
.btnMessage {
  background: var(--accent);
  color: var(--bg-primary);
  padding: 12px;
  border-radius: var(--radius);
  font-weight: 700;
  border: none;
  cursor: pointer;
  transition: opacity 0.2s;
}

.btnCall:hover,
.btnMessage:hover {
  opacity: 0.9;
}

.phone {
  font-size: 14px;
  color: var(--text-secondary);
}

.mapPlaceholder {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--bg-secondary);
}

.mapPlaceholder p {
  padding: 12px;
  text-align: center;
  font-size: 14px;
  color: var(--text-secondary);
}

.similarSection {
  background: var(--bg-secondary);
  border-top: 1px solid var(--border);
  padding: 60px 20px;
}

.similarContainer {
  max-width: 1200px;
  margin: 0 auto;
}

.similarContainer h2 {
  font-size: 28px;
  font-weight: 800;
  margin-bottom: 32px;
}

.loading,
.error {
  text-align: center;
  padding: 60px 20px;
  color: var(--text-secondary);
}

@media (max-width: 768px) {
  .container {
    grid-template-columns: 1fr;
  }

  .title {
    font-size: 24px;
  }

  .price {
    font-size: 24px;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/ListingDetail.tsx src/pages/ListingDetail.module.css
git commit -m "feat: add Listing Detail page with gallery, specs, contact, similar listings"
```

---

## Task 8: Pricing Page (Subscription & VIP Plans)

**Files:**
- Create: `src/components/PricingCard.tsx`
- Create: `src/components/PricingCard.module.css`
- Create: `src/pages/Pricing.tsx`
- Create: `src/pages/Pricing.module.css`

**Interfaces:**
- Consumes: `getPricingPlans()` API, React Router navigate
- Produces: `<PricingCard plan={Plan} />`, Pricing page with subscription + VIP sections

- [ ] **Step 1: Create PricingCard component**

```typescript
// src/components/PricingCard.tsx
import { useNavigate } from 'react-router-dom';
import { Plan } from '../types';
import styles from './PricingCard.module.css';

export default function PricingCard({ plan }: { plan: Plan }) {
  const navigate = useNavigate();

  const handlePurchase = () => {
    navigate(`/checkout?planId=${plan.id}`);
  };

  const isPopular = plan.id === 'business' || plan.id === 'premium_vip';

  return (
    <div className={`${styles.card} ${isPopular ? styles.popular : ''}`}>
      {isPopular && <div className={styles.badge}>Populyar</div>}
      <h3>{plan.ad}</h3>
      <p className={styles.desc}>{plan.təsvir}</p>
      <div className={styles.price}>
        <span className={styles.amount}>{plan.qiymət === 0 ? 'Pulsuz' : `$${plan.qiymət}`}</span>
        {plan.qiymət > 0 && <span className={styles.period}>/ay</span>}
      </div>
      <ul className={styles.features}>
        {plan.xüsusiyyətlər.map((feature, idx) => (
          <li key={idx}>✓ {feature}</li>
        ))}
      </ul>
      <button
        onClick={handlePurchase}
        className={`${styles.cta} ${isPopular ? styles.ctaPrimary : ''}`}
      >
        {plan.qiymət === 0 ? 'Başla' : 'Satın Al'}
      </button>
    </div>
  );
}
```

```css
/* src/components/PricingCard.module.css */
.card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 32px 24px;
  display: flex;
  flex-direction: column;
  transition: all 0.3s;
  position: relative;
}

.card:hover {
  border-color: var(--accent);
  transform: translateY(-4px);
}

.card.popular {
  border-color: var(--accent);
  box-shadow: 0 0 20px rgba(110, 231, 249, 0.2);
}

.badge {
  position: absolute;
  top: -12px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--accent);
  color: var(--bg-primary);
  padding: 4px 12px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
}

.card h3 {
  font-size: 20px;
  font-weight: 800;
  margin-bottom: 8px;
}

.desc {
  color: var(--text-secondary);
  font-size: 14px;
  margin-bottom: 20px;
}

.price {
  margin-bottom: 24px;
}

.amount {
  font-size: 36px;
  font-weight: 800;
  color: var(--accent);
}

.period {
  color: var(--text-secondary);
  font-size: 14px;
  margin-left: 4px;
}

.features {
  list-style: none;
  padding: 0;
  margin-bottom: 24px;
  flex: 1;
}

.features li {
  padding: 8px 0;
  font-size: 14px;
  color: var(--text-secondary);
}

.cta {
  background: var(--border);
  color: var(--text-primary);
  border: none;
  padding: 12px 20px;
  border-radius: var(--radius);
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.cta:hover {
  background: var(--border);
  opacity: 0.8;
}

.cta.ctaPrimary {
  background: var(--accent);
  color: var(--bg-primary);
}

.cta.ctaPrimary:hover {
  opacity: 0.9;
}
```

- [ ] **Step 2: Create Pricing page**

```typescript
// src/pages/Pricing.tsx
import { useEffect, useState } from 'react';
import { getPricingPlans } from '../api/pricing';
import { Plan } from '../types';
import PricingCard from '../components/PricingCard';
import styles from './Pricing.module.css';

export default function Pricing() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await getPricingPlans();
        setPlans(data);
      } catch (error) {
        console.error('Failed to fetch pricing plans:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const subscriptionPlans = plans.filter((p) => p.tip === 'subscription');
  const vipPlans = plans.filter((p) => p.tip === 'vip_tier');

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1>Qiymətləndirmə Planları</h1>
        <p>Sizin üçün uyğun plani seçin</p>
      </div>

      {loading ? (
        <p className={styles.loading}>Yüklənir...</p>
      ) : (
        <>
          {/* Subscription Plans */}
          <section className={styles.section}>
            <div className={styles.container}>
              <h2>Hesab Planları</h2>
              <p className={styles.subtitle}>Aylıq abunə planları — limitsiz elan yerləşdirmə və digər xüsusiyyətlər</p>
              <div className={styles.grid}>
                {subscriptionPlans.map((plan) => (
                  <PricingCard key={plan.id} plan={plan} />
                ))}
              </div>
            </div>
          </section>

          {/* VIP Listing Tiers */}
          <section className={styles.section}>
            <div className={styles.container}>
              <h2>Elan Yeniltmə Seçənəkləri</h2>
              <p className={styles.subtitle}>
                Hər elana ayrıca VIP/Premium VIP yeniltməsi tətbiq edin — siyahıda yuxarıda görünün
              </p>
              <div className={styles.grid}>
                {vipPlans.map((plan) => (
                  <PricingCard key={plan.id} plan={plan} />
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      <section className={styles.faqSection}>
        <div className={styles.container}>
          <h2>Tez-tez soruşulan suallar</h2>
          <div className={styles.faqGrid}>
            <div className={styles.faqItem}>
              <h3>Hər iki planı birlikdə istifadə edə biləm?</h3>
              <p>Bəli! Biznes abunəsi + VIP elan seçimlərini birlikdə istifadə edə bilərsiniz.</p>
            </div>
            <div className={styles.faqItem}>
              <h3>Hər zaman ləğv edə biləm?</h3>
              <p>Bəli, istənilən zaman ləğv edə bilərsiniz. Qalan müddətdən geri verərik.</p>
            </div>
            <div className={styles.faqItem}>
              <h3>Kart məlumatlarım təhlükəsiz?</h3>
              <p>Bütün ödənişlər SSL şifrələmə ilə qorunur.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
```

```css
/* src/pages/Pricing.module.css */
.page {
  background: var(--bg-primary);
  min-height: 100vh;
}

.hero {
  background: linear-gradient(135deg, var(--bg-secondary), var(--bg-primary));
  padding: 80px 20px;
  text-align: center;
  border-bottom: 1px solid var(--border);
}

.hero h1 {
  font-size: 48px;
  font-weight: 800;
  margin-bottom: 12px;
}

.hero p {
  font-size: 18px;
  color: var(--text-secondary);
}

.section {
  padding: 60px 20px;
  border-bottom: 1px solid var(--border);
}

.container {
  max-width: 1200px;
  margin: 0 auto;
}

.section h2 {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 12px;
}

.subtitle {
  color: var(--text-secondary);
  font-size: 16px;
  margin-bottom: 32px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 24px;
}

.loading {
  text-align: center;
  padding: 60px 20px;
  color: var(--text-secondary);
}

.faqSection {
  padding: 60px 20px;
  background: var(--bg-secondary);
}

.faqGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 32px;
  margin-top: 32px;
}

.faqItem h3 {
  font-size: 16px;
  font-weight: 800;
  margin-bottom: 12px;
  color: var(--accent);
}

.faqItem p {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
}

@media (max-width: 768px) {
  .hero h1 {
    font-size: 32px;
  }

  .section h2 {
    font-size: 24px;
  }

  .grid {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/PricingCard.tsx src/components/PricingCard.module.css \
    src/pages/Pricing.tsx src/pages/Pricing.module.css
git commit -m "feat: add Pricing page with subscription and VIP listing plans"
```

---

## Task 9: Checkout Flow (Payment Methods Mock)

**Files:**
- Create: `src/components/CheckoutFlow.tsx`
- Create: `src/components/CheckoutFlow.module.css`
- Create: `src/pages/CheckoutPage.tsx`
- Create: `src/pages/CheckoutPage.module.css`

**Interfaces:**
- Consumes: `submitCheckout(payload)` API, React Router useSearchParams
- Produces: Checkout page with payment method selection, card form mock, success confirmation

- [ ] **Step 1: Create CheckoutFlow component**

```typescript
// src/components/CheckoutFlow.tsx
import { useState } from 'react';
import { submitCheckout } from '../api/pricing';
import { CheckoutPayload } from '../types';
import styles from './CheckoutFlow.module.css';

interface CheckoutFlowProps {
  planId: string;
  planName: string;
  price: number;
}

export default function CheckoutFlow({ planId, planName, price }: CheckoutFlowProps) {
  const [step, setStep] = useState<'method' | 'form' | 'success'>('method');
  const [paymentMethod, setPaymentMethod] = useState<'apple_pay' | 'google_pay' | 'card' | null>(null);
  const [loading, setLoading] = useState(false);
  const [cardData, setCardData] = useState({
    nömrə: '',
    tarix: '',
    cvv: '',
    ad: '',
  });

  const handleMethodSelect = (method: 'apple_pay' | 'google_pay' | 'card') => {
    setPaymentMethod(method);
    if (method === 'apple_pay' || method === 'google_pay') {
      handleSubmit(method);
    } else {
      setStep('form');
    }
  };

  const handleCardChange = (field: string, value: string) => {
    setCardData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (method: 'apple_pay' | 'google_pay' | 'card') => {
    setLoading(true);
    try {
      const payload: CheckoutPayload = {
        planId,
        paymentMethod: method,
        ...(method === 'card' && { cardDetails: cardData }),
      };

      await submitCheckout(payload);
      setStep('success');
    } catch (error) {
      console.error('Checkout failed:', error);
      alert('Ödəniş əməliyyatı uğursuz oldu.');
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardData.nömrə || !cardData.tarix || !cardData.cvv || !cardData.ad) {
      alert('Lütfən bütün məlumatları doldurun.');
      return;
    }
    handleSubmit('card');
  };

  return (
    <div className={styles.checkout}>
      {/* Order Summary */}
      <div className={styles.summary}>
        <h3>Sifariş Xülasəsi</h3>
        <div className={styles.summaryRow}>
          <span>{planName}</span>
          <span className={styles.price}>${price}</span>
        </div>
        <div className={styles.total}>
          <span>Cəmi</span>
          <span className={styles.price}>${price}</span>
        </div>
      </div>

      {step === 'method' && (
        <div className={styles.methods}>
          <h3>Ödəniş Metodunu Seçin</h3>
          <button
            className={styles.methodBtn}
            onClick={() => handleMethodSelect('apple_pay')}
            disabled={loading}
          >
            🍎 Apple Pay
          </button>
          <button
            className={styles.methodBtn}
            onClick={() => handleMethodSelect('google_pay')}
            disabled={loading}
          >
            🔵 Google Pay
          </button>
          <button
            className={styles.methodBtn}
            onClick={() => handleMethodSelect('card')}
            disabled={loading}
          >
            💳 Visa / Mastercard
          </button>
        </div>
      )}

      {step === 'form' && (
        <form onSubmit={handleFormSubmit} className={styles.form}>
          <h3>Kart Məlumatları</h3>
          <input
            type="text"
            placeholder="Kart nömrəsi (16 rəqəm)"
            maxLength={16}
            value={cardData.nömrə}
            onChange={(e) => handleCardChange('nömrə', e.target.value.replace(/\D/g, ''))}
            required
          />
          <div className={styles.row}>
            <input
              type="text"
              placeholder="MM/YY"
              maxLength={5}
              value={cardData.tarix}
              onChange={(e) => {
                let val = e.target.value.replace(/\D/g, '');
                if (val.length > 2) val = val.slice(0, 2) + '/' + val.slice(2, 4);
                handleCardChange('tarix', val);
              }}
              required
            />
            <input
              type="text"
              placeholder="CVV"
              maxLength={3}
              value={cardData.cvv}
              onChange={(e) => handleCardChange('cvv', e.target.value.replace(/\D/g, ''))}
              required
            />
          </div>
          <input
            type="text"
            placeholder="Kart sahibinin adı"
            value={cardData.ad}
            onChange={(e) => handleCardChange('ad', e.target.value)}
            required
          />
          <button type="submit" disabled={loading} className={styles.submitBtn}>
            {loading ? 'Emal edilir...' : `${price}$ Ödə`}
          </button>
        </form>
      )}

      {step === 'success' && (
        <div className={styles.success}>
          <div className={styles.checkmark}>✓</div>
          <h2>Ödəniş Uğurlu!</h2>
          <p>Sizin {planName} planı aktivləşdirildi.</p>
          <p className={styles.details}>Hesab menecerində planı idarə edə bilərsiniz.</p>
          <button className={styles.backBtn} onClick={() => window.location.href = '/'}>
            Ana Səhifəyə Qayıt
          </button>
        </div>
      )}
    </div>
  );
}
```

```css
/* src/components/CheckoutFlow.module.css */
.checkout {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 32px;
  max-width: 500px;
}

.summary {
  background: var(--bg-primary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  margin-bottom: 24px;
}

.summary h3 {
  font-size: 14px;
  font-weight: 800;
  margin-bottom: 12px;
  text-transform: uppercase;
  color: var(--text-secondary);
}

.summaryRow {
  display: flex;
  justify-content: space-between;
  font-size: 14px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}

.total {
  display: flex;
  justify-content: space-between;
  font-weight: 800;
  padding: 12px 0;
  margin-top: 8px;
}

.price {
  color: var(--accent);
}

.methods {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.methods h3 {
  font-size: 16px;
  font-weight: 800;
  margin-bottom: 12px;
}

.methodBtn {
  background: var(--bg-primary);
  border: 1px solid var(--border);
  color: var(--text-primary);
  padding: 16px;
  border-radius: var(--radius);
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.methodBtn:hover:not(:disabled) {
  border-color: var(--accent);
  background: rgba(110, 231, 249, 0.05);
}

.methodBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form h3 {
  font-size: 16px;
  font-weight: 800;
}

.form input {
  padding: 12px;
  background: var(--bg-primary);
  border: 1px solid var(--border);
  color: var(--text-primary);
  border-radius: var(--radius);
  font-size: 14px;
}

.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.submitBtn {
  background: var(--accent);
  color: var(--bg-primary);
  padding: 14px;
  border-radius: var(--radius);
  font-weight: 800;
  border: none;
  cursor: pointer;
  transition: opacity 0.2s;
}

.submitBtn:hover:not(:disabled) {
  opacity: 0.9;
}

.submitBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.success {
  text-align: center;
  padding: 32px 0;
}

.checkmark {
  font-size: 60px;
  color: var(--accent);
  margin-bottom: 16px;
}

.success h2 {
  font-size: 28px;
  font-weight: 800;
  margin-bottom: 12px;
}

.success p {
  color: var(--text-secondary);
  font-size: 14px;
  margin-bottom: 8px;
}

.details {
  margin-bottom: 24px;
}

.backBtn {
  background: var(--accent);
  color: var(--bg-primary);
  padding: 12px 24px;
  border-radius: var(--radius);
  border: none;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.2s;
}

.backBtn:hover {
  opacity: 0.9;
}
```

- [ ] **Step 2: Create CheckoutPage**

```typescript
// src/pages/CheckoutPage.tsx
import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getPricingPlans } from '../api/pricing';
import { Plan } from '../types';
import CheckoutFlow from '../components/CheckoutFlow';
import styles from './CheckoutPage.module.css';

export default function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const planId = searchParams.get('planId');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        if (planId) {
          const plans = await getPricingPlans();
          const found = plans.find((p) => p.id === planId);
          setPlan(found || null);
        }
      } catch (error) {
        console.error('Failed to fetch plan:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, [planId]);

  if (loading) return <div className={styles.loading}>Yüklənir...</div>;
  if (!plan) return <div className={styles.error}>Plan tapılmadı.</div>;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <h1>Ödəniş</h1>
        <CheckoutFlow planId={plan.id} planName={plan.ad} price={plan.qiymət} />
      </div>
    </div>
  );
}
```

```css
/* src/pages/CheckoutPage.module.css */
.page {
  background: var(--bg-primary);
  padding: 60px 20px;
  min-height: 80vh;
}

.container {
  max-width: 600px;
  margin: 0 auto;
}

.container h1 {
  font-size: 36px;
  font-weight: 800;
  margin-bottom: 32px;
}

.loading,
.error {
  text-align: center;
  padding: 60px 20px;
  color: var(--text-secondary);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/CheckoutFlow.tsx src/components/CheckoutFlow.module.css \
    src/pages/CheckoutPage.tsx src/pages/CheckoutPage.module.css
git commit -m "feat: add Checkout flow with payment method selection and card form mock"
```

---

## Task 10: Business Dashboard (Mock)

**Files:**
- Create: `src/components/BusinessDashboard.tsx`
- Create: `src/components/BusinessDashboard.module.css`
- Create: `src/pages/BusinessDashboard.tsx`

**Interfaces:**
- Produces: Simple mock dashboard with listing stats, usage meter

- [ ] **Step 1: Create BusinessDashboard component**

```typescript
// src/components/BusinessDashboard.tsx
import styles from './BusinessDashboard.module.css';

export default function Dashboard() {
  const stats = {
    totalListings: 15,
    activeListings: 12,
    limit: 9999,
    impressions: 4250,
    clicks: 340,
  };

  const usagePercent = (stats.activeListings / stats.limit) * 100;

  return (
    <div className={styles.dashboard}>
      <h1>Biznes Paneli</h1>
      <p className={styles.subtitle}>Elanlarınız və statistikanız idarə edin</p>

      <div className={styles.statsGrid}>
        <div className={styles.card}>
          <div className={styles.label}>Cəmi Elanlar</div>
          <div className={styles.value}>{stats.totalListings}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Aktiv Elanlar</div>
          <div className={styles.value}>{stats.activeListings}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Təsəvvürlər</div>
          <div className={styles.value}>{stats.impressions.toLocaleString()}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.label}>Kliklər</div>
          <div className={styles.value}>{stats.clicks.toLocaleString()}</div>
        </div>
      </div>

      <div className={styles.usageCard}>
        <div className={styles.usageHeader}>
          <h3>Elan Limiti</h3>
          <span className={styles.usageText}>
            {stats.activeListings} / {stats.limit}
          </span>
        </div>
        <div className={styles.progressBar}>
          <div
            className={styles.progress}
            style={{ width: `${Math.min(usagePercent, 100)}%` }}
          />
        </div>
        <p className={styles.usageNote}>Biznes planı: limitsiz elan</p>
      </div>

      <div className={styles.actions}>
        <button className={styles.primaryBtn}>+ Yeni Elan</button>
        <button className={styles.secondaryBtn}>Elanlarımı Gör</button>
      </div>
    </div>
  );
}
```

```css
/* src/components/BusinessDashboard.module.css */
.dashboard {
  background: var(--bg-primary);
  padding: 40px;
  max-width: 900px;
  margin: 0 auto;
}

.dashboard h1 {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 8px;
}

.subtitle {
  color: var(--text-secondary);
  font-size: 16px;
  margin-bottom: 32px;
}

.statsGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
  margin-bottom: 32px;
}

.card {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
}

.label {
  font-size: 12px;
  color: var(--text-secondary);
  text-transform: uppercase;
  font-weight: 700;
  margin-bottom: 8px;
}

.value {
  font-size: 28px;
  font-weight: 800;
  color: var(--accent);
}

.usageCard {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 24px;
  margin-bottom: 32px;
}

.usageHeader {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.usageHeader h3 {
  font-size: 16px;
  font-weight: 800;
}

.usageText {
  font-size: 14px;
  color: var(--accent);
  font-weight: 700;
}

.progressBar {
  width: 100%;
  height: 8px;
  background: var(--border);
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 12px;
}

.progress {
  height: 100%;
  background: var(--accent);
  transition: width 0.3s;
}

.usageNote {
  font-size: 12px;
  color: var(--text-secondary);
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.primaryBtn,
.secondaryBtn {
  padding: 14px 20px;
  border-radius: var(--radius);
  font-weight: 700;
  border: none;
  cursor: pointer;
  transition: all 0.2s;
}

.primaryBtn {
  background: var(--accent);
  color: var(--bg-primary);
}

.primaryBtn:hover {
  opacity: 0.9;
}

.secondaryBtn {
  background: transparent;
  border: 1px solid var(--accent);
  color: var(--accent);
}

.secondaryBtn:hover {
  background: rgba(110, 231, 249, 0.1);
}

@media (max-width: 768px) {
  .dashboard {
    padding: 20px;
  }

  .actions {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 2: Create BusinessDashboard page wrapper**

```typescript
// src/pages/BusinessDashboard.tsx
import Dashboard from '../components/BusinessDashboard';

export default function BusinessDashboardPage() {
  return <Dashboard />;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/BusinessDashboard.tsx src/components/BusinessDashboard.module.css \
    src/pages/BusinessDashboard.tsx
git commit -m "feat: add Business Dashboard with mock stats and usage meter"
```

---

## Task 11: Final Integration & Testing

**Files:**
- Verify: All routes in App.tsx
- Test: All pages accessible
- Test: Filter interactions
- Test: Checkout flow mock

**Interfaces:**
- Verifies all components work end-to-end

- [ ] **Step 1: Verify all routes load**

```bash
# Start dev server
npm run dev
```

Visit each route in browser:
- `http://localhost:5173/` — Home
- `http://localhost:5173/elanlar` — Listings
- `http://localhost:5173/elan/1` — Listing Detail
- `http://localhost:5173/qiymetler` — Pricing
- `http://localhost:5173/checkout?planId=business` — Checkout
- `http://localhost:5173/business` — Business Dashboard

Verify all pages load without errors.

- [ ] **Step 2: Test filter interactions**

On `/elanlar` page:
- Click filter sections to expand/collapse
- Select a marka filter → grid should update
- Select qiymət min/max → grid should update
- Verify VIP/Premium badges appear correctly

- [ ] **Step 3: Test Checkout flow**

On `/qiymetler`:
- Click "Satın Al" on Biznes plan → redirects to `/checkout?planId=business`
- Select Apple Pay → shows success screen
- Go back, select Visa → shows card form
- Fill form fields → submit → success screen

- [ ] **Step 4: Build for production**

```bash
npm run build
```

Verify no errors, check `dist/` folder contains HTML/CSS/JS.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: complete AutoPulse frontend with all pages and integrations"
```

---

## Next Steps (Out of Scope)

- Real backend API integration (replace mock `src/api/` functions)
- Real payment gateway integration (Stripe, LiqPay, etc.)
- Authentication system (login/register)
- Image upload for listings
- Real map integration (Mapbox, Google Maps)
- Admin dashboard for moderation
