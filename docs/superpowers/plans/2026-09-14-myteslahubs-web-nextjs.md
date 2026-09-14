# MyTeslaHubs.com Next.js Portal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new Next.js (App Router) site, `myteslahubs-web`, implementing the MyTeslaHubs.com portal per the design spec at `docs/superpowers/specs/2026-09-13-myteslahubs-portal-design.md` and the linked HTML mockups at `react-practice/.superpowers/brainstorm/23314-1789332080/content/` (home.html, magaza.html, xidmet.html, it-heller.html, sarj-menteqeleri.html, xarita.html, elaqe.html, layiheler.html).

**Architecture:** A single Next.js App Router project with one route folder per page (`/`, `/magaza`, `/xidmet`, `/it-heller`, `/sarj-menteqeleri`, `/sarj-menteqeleri/xerite`, `/elaqe`, `/layiheler`, `/privacy`). Shared chrome (navbar, footer) lives in the root layout. Each page is a Server Component that renders static content; the two pieces of client interactivity (the charging map and the reveal-on-scroll animation) are isolated into small `"use client"` components. Styling is plain CSS via CSS Modules, one module per component/page, with shared design tokens (colors, fonts) in a global stylesheet.

**Tech Stack:** Next.js 14+ (App Router), React 18, CSS Modules, Leaflet (+ react-leaflet) for the charging-station map, Font Awesome via CDN `<link>` in the root layout, Google Fonts Inter.

## Global Constraints

- Color tokens (exact values from spec): `--ink:#0f1115`, `--red:#cc0000`, `--muted:#5b6270`, `--line:#e7e8ec`, `--bg-soft:#f7f8fa`
- Font: Inter (weights 300–700) via Google Fonts
- Nav is flat, no dropdown: Ana Səhifə | Mağaza | Xidmət | IT Həllər | Şarj Məntəqələri | Əlaqə (CTA style, dark background)
- `/layiheler` is never linked from the navbar — only from the Home page's "Layihələrim" service card
- No backend/DB anywhere in this plan. The contact form only shows a client-side confirmation message on submit — no email/API call.
- No automated tests in this plan — each task is verified by running `npm run dev` and checking the page in a browser
- All body copy is Azerbaijani, copied verbatim from the mockups/spec — do not translate or rephrase
- Every "Sifariş Ver" / "İndi Sifariş Ver" CTA link points to `/elaqe`

---

### Task 1: Scaffold the Next.js project

**Files:**
- Create: `/Users/frontend/workspace/me-github/myteslahubs-web/` (new git repo, new Next.js app)

**Interfaces:**
- Produces: a runnable Next.js App Router project at `/Users/frontend/workspace/me-github/myteslahubs-web` with `npm run dev` working on `http://localhost:3000`

- [ ] **Step 1: Create the project directory and scaffold Next.js**

```bash
cd /Users/frontend/workspace/me-github
npx create-next-app@latest myteslahubs-web --js --eslint --no-tailwind --app --no-src-dir --import-alias "@/*"
```

When prompted, accept defaults except: do NOT enable Tailwind (already passed as a flag above).

- [ ] **Step 2: Verify the dev server runs**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev
```

Expected: server starts on port 3000 (or next available), visiting `http://localhost:3000` shows the default Next.js starter page.

Stop the server (Ctrl+C) once confirmed.

- [ ] **Step 3: Install Leaflet dependencies**

```bash
npm install leaflet react-leaflet
```

- [ ] **Step 4: Initialize git and make the first commit**

```bash
git init
git add -A
git commit -m "chore: scaffold Next.js app for MyTeslaHubs portal"
```

---

### Task 2: Global styles, fonts, and root layout with navbar/footer

**Files:**
- Create: `app/globals.css`
- Create: `app/layout.js`
- Create: `app/components/Navbar.jsx`
- Create: `app/components/Navbar.module.css`
- Create: `app/components/Footer.jsx`
- Create: `app/components/Footer.module.css`
- Modify: `app/page.js` (replace default starter content with a placeholder `<h1>Home</h1>` — Task 4 fills this in)
- Delete: `app/page.module.css` (default starter styles, no longer needed)

**Interfaces:**
- Produces: `Navbar` (no props, renders the flat nav) and `Footer` (props: `{ text: string }`) components, imported by `app/layout.js`
- Produces: CSS custom properties on `:root` in `globals.css`: `--ink`, `--red`, `--muted`, `--line`, `--bg-soft` — every later task's CSS Module references these via `var(--ink)` etc.
- Produces: shared utility classes in `globals.css`: `.eyebrow`, `.btn-primary`, `.btn-outline`, `.cta-band` — later page CSS Modules compose these via `composes: eyebrow from global` or reference them directly since they're global.

- [ ] **Step 1: Write `app/globals.css`**

```css
:root {
  --ink: #0f1115;
  --red: #cc0000;
  --muted: #5b6270;
  --line: #e7e8ec;
  --bg-soft: #f7f8fa;
}

* {
  box-sizing: border-box;
}

body {
  font-family: 'Inter', sans-serif;
  background: #fff;
  color: var(--ink);
  margin: 0;
}

a {
  color: inherit;
}

.eyebrow {
  color: var(--red);
  font-weight: 600;
  font-size: .8rem;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  margin-bottom: 12px;
}

.btn-primary {
  background: var(--red);
  color: #fff;
  padding: 13px 28px;
  font-weight: 600;
  border-radius: 6px;
  text-decoration: none;
  font-size: .92rem;
  display: inline-block;
  border: none;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: .92;
}

.btn-outline {
  border: 1px solid var(--ink);
  color: var(--ink);
  padding: 13px 28px;
  font-weight: 600;
  border-radius: 6px;
  text-decoration: none;
  font-size: .92rem;
  display: inline-block;
  background: transparent;
}

.cta-band {
  background: var(--ink);
  color: #fff;
  padding: 56px 32px;
  text-align: center;
}

.cta-band h2 {
  font-weight: 700;
  font-size: 1.6rem;
  margin-bottom: 12px;
}

.cta-band p {
  color: #c6c9d0;
  margin-bottom: 24px;
}
```

- [ ] **Step 2: Write `app/components/Navbar.module.css`**

```css
.navbar {
  background: #fff;
  border-bottom: 1px solid var(--line);
  padding: 0 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 68px;
  flex-wrap: wrap;
}

.brand {
  font-weight: 700;
  letter-spacing: 1.5px;
  color: var(--ink);
  font-size: 1.15rem;
  text-decoration: none;
}

.brand span {
  color: var(--red);
}

.links {
  display: flex;
  gap: 2px;
  align-items: center;
  flex-wrap: wrap;
}

.link {
  color: var(--ink);
  font-weight: 500;
  text-decoration: none;
  font-size: .9rem;
  padding: 10px 14px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 6px;
}

.link:hover {
  background: var(--bg-soft);
}

.linkActive {
  color: var(--red);
}

.cta {
  background: var(--ink);
  color: #fff;
  padding: 9px 20px;
  border-radius: 6px;
  font-size: .87rem;
  font-weight: 600;
  text-decoration: none;
}

@media (max-width: 900px) {
  .navbar {
    height: auto;
    padding: 12px 16px;
    row-gap: 8px;
  }
  .links {
    width: 100%;
  }
  .link {
    padding: 8px 10px;
    font-size: .85rem;
  }
  .cta {
    padding: 8px 14px;
  }
}
```

- [ ] **Step 3: Write `app/components/Navbar.jsx`**

```jsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Navbar.module.css";

const NAV_ITEMS = [
  { href: "/", label: "Ana Səhifə" },
  { href: "/magaza", label: "Mağaza" },
  { href: "/xidmet", label: "Xidmət" },
  { href: "/it-heller", label: "IT Həllər" },
  { href: "/sarj-menteqeleri", label: "Şarj Məntəqələri" },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <div className={styles.navbar}>
      <Link className={styles.brand} href="/">
        MYTESLA<span>HUBS</span>
      </Link>
      <div className={styles.links}>
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={
              pathname === item.href
                ? `${styles.link} ${styles.linkActive}`
                : styles.link
            }
          >
            {item.label}
          </Link>
        ))}
        <Link className={styles.cta} href="/elaqe">
          Əlaqə
        </Link>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Write `app/components/Footer.module.css`**

```css
.footer {
  background: #fff;
  border-top: 1px solid var(--line);
  color: var(--muted);
  text-align: center;
  padding: 24px;
  font-size: .82rem;
}
```

- [ ] **Step 5: Write `app/components/Footer.jsx`**

```jsx
import styles from "./Footer.module.css";

export default function Footer({ text = "© MyTeslaHubs" }) {
  return <footer className={styles.footer}>{text}</footer>;
}
```

- [ ] **Step 6: Write `app/layout.js`**

```jsx
import "./globals.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";

export const metadata = {
  title: "MyTeslaHubs",
  description: "MyTeslaHubs — Avtomobil, IT və Enerji Həlləri",
};

export default function RootLayout({ children }) {
  return (
    <html lang="az">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
          rel="stylesheet"
        />
      </head>
      <body>
        <Navbar />
        {children}
        <Footer />
      </body>
    </html>
  );
}
```

- [ ] **Step 7: Replace `app/page.js` with a placeholder and delete the unused starter CSS**

```jsx
export default function HomePage() {
  return <h1>Home</h1>;
}
```

```bash
rm -f app/page.module.css
```

- [ ] **Step 8: Run the dev server and verify the navbar/footer render on every route**

```bash
npm run dev
```

Visit `http://localhost:3000` — expect to see the navbar (Ana Səhifə / Mağaza / Xidmət / IT Həllər / Şarj Məntəqələri / Əlaqə) at the top, "Home" placeholder text, and the footer at the bottom. "Ana Səhifə" should be highlighted red (active link).

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat: add global styles, root layout, navbar, and footer"
```

---

### Task 3: Reveal-on-scroll hook and component

**Files:**
- Create: `app/components/Reveal.jsx`
- Create: `app/components/Reveal.module.css`

**Interfaces:**
- Produces: `Reveal` component — props: `{ children: ReactNode, as?: string }`. Wraps `children` in an element (default `div`, or the tag named by `as`) that fades and slides up into view the first time it scrolls into the viewport. Used by Task 4's service cards and fact-strips.

- [ ] **Step 1: Write `app/components/Reveal.module.css`**

```css
.reveal {
  opacity: 0;
  transform: translateY(28px);
  transition: opacity .6s ease, transform .6s ease;
}

.visible {
  opacity: 1;
  transform: translateY(0);
}
```

- [ ] **Step 2: Write `app/components/Reveal.jsx`**

```jsx
"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./Reveal.module.css";

export default function Reveal({ children, as = "div" }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  const Tag = as;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      className={visible ? `${styles.reveal} ${styles.visible}` : styles.reveal}
    >
      {children}
    </Tag>
  );
}
```

- [ ] **Step 3: Smoke-test the component in isolation**

Temporarily edit `app/page.js`:

```jsx
import Reveal from "./components/Reveal";

export default function HomePage() {
  return (
    <div style={{ height: "150vh" }}>
      <h1>Home</h1>
      <div style={{ marginTop: "120vh" }}>
        <Reveal>
          <p>This should fade and slide up when scrolled into view.</p>
        </Reveal>
      </div>
    </div>
  );
}
```

Run `npm run dev`, load the page, scroll down, and confirm the paragraph fades/slides into view once and stays visible on scrolling back up.

- [ ] **Step 4: Revert `app/page.js` back to the plain placeholder from Task 2 Step 7**

```jsx
export default function HomePage() {
  return <h1>Home</h1>;
}
```

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: add Reveal scroll-animation component"
```

---

### Task 4: Home page

**Files:**
- Modify: `app/page.js`
- Create: `app/page.module.css`

**Interfaces:**
- Consumes: `Reveal` from `app/components/Reveal.jsx` (Task 3)
- Produces: the `/` route fully matching `home.html` mockup content (hero, 5 service cards + fact-strips, stats bar, CTA band)

- [ ] **Step 1: Write `app/page.module.css`**

Reference: mirrors the `<style>` block in `.superpowers/brainstorm/23314-1789332080/content/home.html` (hero, hero-services, fact-strip, stats, cta-band sections), translated to CSS Module class names (no leading dot needed in Modules, and no `.reveal`/`.visible` — those live in `Reveal.module.css`).

```css
.hero {
  padding: 88px 32px 80px;
  text-align: center;
  background: var(--bg-soft);
  border-bottom: 1px solid var(--line);
}

.hero h1 {
  font-weight: 700;
  font-size: 2.5rem;
  margin-bottom: 16px;
  letter-spacing: -.5px;
}

.hero p {
  color: var(--muted);
  max-width: 560px;
  margin: 0 auto 30px;
  font-size: 1.05rem;
}

.heroActions {
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
  margin-bottom: 56px;
}

.heroServices {
  max-width: 90%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  text-align: left;
}

.serviceCard {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 16px;
  display: flex;
  align-items: stretch;
  height: 360px;
  position: relative;
  overflow: hidden;
  transition: .2s;
}

.serviceCard:hover {
  box-shadow: 0 18px 40px rgba(0,0,0,.09);
  transform: translateY(-2px);
  border-color: #d7d9de;
}

.media {
  flex: 0 0 40%;
  position: relative;
}

.media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.mediaIcon {
  position: absolute;
  top: 24px;
  left: 24px;
  width: 56px;
  height: 56px;
  border-radius: 14px;
  background: #fff;
  color: var(--red);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  box-shadow: 0 8px 20px rgba(0,0,0,.15);
}

.body {
  flex: 1;
  padding: 36px 40px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
}

.bodyTop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.body h3 {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0;
}

.body p {
  font-size: 1rem;
  color: var(--muted);
  margin-bottom: 0;
  line-height: 1.7;
}

.features {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 20px;
}

.features span {
  font-size: .78rem;
  font-weight: 600;
  color: var(--ink);
  background: var(--bg-soft);
  padding: 6px 14px;
  border-radius: 20px;
  border: 1px solid var(--line);
}

.cardLink {
  flex-shrink: 0;
  font-size: .85rem;
  font-weight: 700;
  color: #fff;
  background: var(--ink);
  text-decoration: none;
  white-space: nowrap;
  padding: 10px 20px;
  border-radius: 8px;
}

.cardLink:hover {
  background: var(--red);
}

.factStrip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 14px 20px;
  margin: 0 auto;
  max-width: 90%;
}

.factIcon {
  color: var(--red);
  font-size: 1.1rem;
}

.factText {
  font-size: .92rem;
  color: var(--ink);
}

.factText strong {
  font-weight: 700;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-bottom: 1px solid var(--line);
}

.stat {
  padding: 32px 12px;
  text-align: center;
  border-right: 1px solid var(--line);
}

.stat:last-child {
  border-right: none;
}

.statNum {
  font-size: 1.8rem;
  font-weight: 700;
  color: var(--ink);
}

.statLabel {
  font-size: .82rem;
  color: var(--muted);
  margin-top: 4px;
}

@media (max-width: 900px) {
  .hero {
    padding: 56px 16px 50px;
  }
  .hero h1 {
    font-size: 1.8rem;
  }
  .stats {
    grid-template-columns: repeat(2, 1fr);
  }
  .stat {
    border-bottom: 1px solid var(--line);
  }
}

@media (max-width: 720px) {
  .serviceCard {
    flex-direction: column;
    height: auto;
  }
  .media {
    flex: none;
    width: 100%;
    height: 200px;
  }
  .body {
    padding: 28px 24px;
  }
  .body h3 {
    font-size: 1.2rem;
  }
}
```

- [ ] **Step 2: Write `app/page.js`**

Copy in Azerbaijani text exactly as it appears in `home.html`. Each service card and fact-strip is individually wrapped in `<Reveal>`.

```jsx
import Link from "next/link";
import Reveal from "./components/Reveal";
import styles from "./page.module.css";

const SERVICES = [
  {
    href: "/magaza",
    image:
      "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=900",
    icon: "fa-store",
    title: "Mağaza",
    linkLabel: "Mağazaya bax →",
    description:
      "Rəqəmsal abunəliklər (Gemini, Claude, Netflix) və Tesla-ya özəl rəqəmsal yeniləmələr — bir kataloqda.",
    features: ["AI Abunəlikləri", "Tesla Rəqəmsal Yeniləmə", "CAN Bus Texnika"],
    fact: { icon: "fa-cart-shopping", strong: "15+", text: "rəqəmsal məhsul və xidmət" },
  },
  {
    href: "/xidmet",
    image:
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=900",
    icon: "fa-car",
    title: "Xidmət",
    linkLabel: "Servisə bax →",
    description:
      "Avtomobil və Tesla xidmətləri — servis, diaqnostika, orijinal ehtiyat hissələri, batareya xidməti.",
    features: ["Diaqnostika", "Ehtiyat Hissələri", "Batareya Xidməti"],
    fact: { icon: "fa-magnifying-glass", strong: "15 dəqiqədə", text: "tam diaqnostika nəticəsi" },
  },
  {
    href: "/it-heller",
    image:
      "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?q=80&w=900",
    icon: "fa-mobile-screen",
    title: "IT Həllər",
    linkLabel: "Sifariş ver →",
    description:
      "Mobil və Web Tətbiq Hazırlanması — biznesiniz üçün fərdi proqram təminatı həlləri.",
    features: ["iOS/Android", "Veb Platforma", "API İnteqrasiyası"],
    fact: { icon: "fa-rocket", strong: "50+", text: "tamamlanmış mobil/veb layihə" },
  },
  {
    href: "/sarj-menteqeleri",
    image:
      "https://images.unsplash.com/photo-1606664515524-ed2f786a0bd6?q=80&w=900",
    icon: "fa-charging-station",
    title: "Şarj Məntəqələri",
    linkLabel: "Ətraflı →",
    description:
      "Şarj stansiyası quraşdırılması, CCS2/Charger kirayəsi və digər enerji həlləri (gələcəkdə genişlənəcək).",
    features: ["Ev Şarjı", "Sürətli Şarj (DC)", "CCS2 Kirayə", "Charger Kirayə"],
    fact: { icon: "fa-bolt", strong: "30 dəqiqəyə", text: "tam şarj (DC sürətli stansiya ilə)" },
  },
  {
    href: "/layiheler",
    image:
      "https://images.unsplash.com/photo-1519389950473-47ba0277781c?q=80&w=900",
    icon: "fa-diagram-project",
    title: "Layihələrim",
    linkLabel: "Bütün proyektlər →",
    description:
      "eSound, Nav, TV və digər canlı tətbiqlərimizin tam siyahısı və təsviri.",
    features: ["eSound", "Nav", "TV", "Digər Layihələr"],
    fact: { icon: "fa-diagram-project", strong: "7+", text: "aktiv canlı layihə" },
  },
];

const STATS = [
  { num: "7+", label: "Aktiv Layihə" },
  { num: "1000+", label: "Məmnun Müştəri" },
  { num: "24/7", label: "Texniki Dəstək" },
  { num: "5+ il", label: "Sektor Təcrübəsi" },
];

export default function HomePage() {
  return (
    <>
      <div className={styles.hero}>
        <div className="eyebrow">MYTESLAHUBS QRUPU</div>
        <h1>Texnologiya, Avtomobil və Enerji Həllərində Etibarlı Tərəfdaşınız</h1>
        <p>
          Proqram təminatından tutmuş avtomobil servisinə və enerji infrastrukturuna
          qədər — bir ekosistem altında peşəkar həllər.
        </p>
        <div className={styles.heroActions}>
          <Link className="btn-primary" href="/xidmet">
            Xidmətlərimizə Bax
          </Link>
          <Link className="btn-outline" href="/elaqe">
            Bizimlə Əlaqə
          </Link>
        </div>

        <div className={styles.heroServices}>
          {SERVICES.map((service) => (
            <div key={service.href}>
              <Reveal>
                <div className={styles.serviceCard}>
                  <div className={styles.media}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={service.image} alt="" />
                    <div className={styles.mediaIcon}>
                      <i className={`fa-solid ${service.icon}`}></i>
                    </div>
                  </div>
                  <div className={styles.body}>
                    <div className={styles.bodyTop}>
                      <h3>{service.title}</h3>
                      <Link className={styles.cardLink} href={service.href}>
                        {service.linkLabel}
                      </Link>
                    </div>
                    <p>{service.description}</p>
                    <div className={styles.features}>
                      {service.features.map((feature) => (
                        <span key={feature}>{feature}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </Reveal>
              <Reveal>
                <div className={styles.factStrip}>
                  <i className={`fa-solid ${service.fact.icon} ${styles.factIcon}`}></i>
                  <span className={styles.factText}>
                    <strong>{service.fact.strong}</strong> {service.fact.text}
                  </span>
                </div>
              </Reveal>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.stats}>
        {STATS.map((stat) => (
          <div className={styles.stat} key={stat.label}>
            <div className={styles.statNum}>{stat.num}</div>
            <div className={styles.statLabel}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="cta-band">
        <h2>Layihənizi Birlikdə Quraq</h2>
        <p>
          Xidmətlərimiz və ya əməkdaşlıq imkanları haqqında danışmaq üçün bizimlə
          əlaqə saxlayın.
        </p>
        <Link className="btn-primary" href="/elaqe">
          Bizimlə Əlaqə
        </Link>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Run the dev server and verify against the mockup**

```bash
npm run dev
```

Visit `http://localhost:3000`. Confirm: hero renders, 5 service cards appear in order (Mağaza, Xidmət, IT Həllər, Şarj Məntəqələri, Layihələrim) each followed by its fact-strip, cards fade/slide in on scroll, stats bar shows 4 columns, CTA band at the bottom. Click each service card's link and confirm it 404s for now (routes come in later tasks) — that's expected at this point.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: implement Home page with service cards and scroll reveal"
```

---

### Task 5: Shared detail-page building blocks (breadcrumb, page hero, service grid, why-us, CTA)

**Files:**
- Create: `app/components/Breadcrumb.jsx`
- Create: `app/components/Breadcrumb.module.css`
- Create: `app/components/PageHero.jsx`
- Create: `app/components/PageHero.module.css`
- Create: `app/components/ServiceGrid.jsx`
- Create: `app/components/ServiceGrid.module.css`
- Create: `app/components/WhyUs.jsx`
- Create: `app/components/WhyUs.module.css`

**Interfaces:**
- Produces: `Breadcrumb` — props: `{ items: Array<{ href?: string, label: string }> }`. Last item with no `href` renders as the current (non-link) crumb.
- Produces: `PageHero` — props: `{ eyebrow: string, title: string, description: string, ctaLabel?: string, ctaHref?: string }`. Renders centered eyebrow/title/description and an optional CTA button.
- Produces: `ServiceGrid` — props: `{ items: Array<{ icon: string, title: string, description: string }> }`. Renders a responsive card grid (icon + title + description, no links).
- Produces: `WhyUs` — props: `{ image: string, title: string, points: string[] }`. Renders a two-column image + checklist section.
- Consumed by: Task 6 (`/xidmet`), Task 7 (`/sarj-menteqeleri`), Task 9 (`/it-heller`)

- [ ] **Step 1: Write `app/components/Breadcrumb.module.css`**

```css
.bar {
  padding: 14px 32px;
  font-size: .82rem;
  color: var(--muted);
  border-bottom: 1px solid var(--line);
}

.bar a {
  color: var(--muted);
  text-decoration: none;
}

.sep {
  margin: 0 6px;
}

.current {
  color: var(--ink);
  font-weight: 600;
}
```

- [ ] **Step 2: Write `app/components/Breadcrumb.jsx`**

```jsx
import Link from "next/link";
import styles from "./Breadcrumb.module.css";

export default function Breadcrumb({ items }) {
  return (
    <div className={styles.bar}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={item.label}>
            {item.href && !isLast ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span className={styles.current}>{item.label}</span>
            )}
            {!isLast && <span className={styles.sep}>/</span>}
          </span>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 3: Write `app/components/PageHero.module.css`**

```css
.hero {
  padding: 56px 32px;
  background: var(--bg-soft);
  border-bottom: 1px solid var(--line);
  text-align: center;
}

.heroInner {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 24px;
  text-align: left;
}

.textBlock {
  flex: 1;
  min-width: 260px;
}

.hero h1 {
  font-weight: 700;
  font-size: 2.1rem;
  letter-spacing: -.5px;
  margin-bottom: 10px;
}

.hero p {
  color: var(--muted);
  max-width: 480px;
  font-size: 1rem;
  margin: 0;
}
```

- [ ] **Step 4: Write `app/components/PageHero.jsx`**

```jsx
import Link from "next/link";
import styles from "./PageHero.module.css";

export default function PageHero({ eyebrow, title, description, ctaLabel, ctaHref }) {
  return (
    <div className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.textBlock}>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {ctaLabel && ctaHref && (
          <Link className="btn-primary" href={ctaHref}>
            {ctaLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Write `app/components/ServiceGrid.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 64px 32px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 20px;
  margin-bottom: 60px;
}

.card {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 24px;
  background: #fff;
}

.icon {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  background: var(--bg-soft);
  color: var(--red);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  margin-bottom: 14px;
}

.card h3 {
  font-size: 1rem;
  font-weight: 700;
  margin-bottom: 6px;
}

.card p {
  font-size: .86rem;
  color: var(--muted);
  line-height: 1.5;
  margin: 0;
}
```

- [ ] **Step 6: Write `app/components/ServiceGrid.jsx`**

```jsx
import styles from "./ServiceGrid.module.css";

export default function ServiceGrid({ items }) {
  return (
    <div className={styles.grid}>
      {items.map((item) => (
        <div className={styles.card} key={item.title}>
          <div className={styles.icon}>
            <i className={`fa-solid ${item.icon}`}></i>
          </div>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 7: Write `app/components/WhyUs.module.css`**

```css
.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px;
  align-items: center;
  margin-bottom: 60px;
}

.row img {
  width: 100%;
  border-radius: 12px;
  display: block;
}

.list {
  list-style: none;
  padding: 0;
  margin: 16px 0 0;
}

.list li {
  display: flex;
  gap: 12px;
  padding: 10px 0;
  font-size: .92rem;
  color: var(--ink);
}

.list li i {
  color: var(--red);
  margin-top: 3px;
}

.title {
  font-size: 1.4rem;
  font-weight: 700;
}

@media (max-width: 720px) {
  .row {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 8: Write `app/components/WhyUs.jsx`**

```jsx
import styles from "./WhyUs.module.css";

export default function WhyUs({ image, title, points }) {
  return (
    <div className={styles.row}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" />
      <div>
        <div className="eyebrow">NİYƏ BİZ?</div>
        <h2 className={styles.title}>{title}</h2>
        <ul className={styles.list}>
          {points.map((point) => (
            <li key={point}>
              <i className="fa-solid fa-check"></i> {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
```

- [ ] **Step 9: Verify the components compile (no page uses them yet)**

```bash
npm run build
```

Expected: build succeeds (these components are unused so far, but must not have syntax errors).

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat: add shared detail-page components (breadcrumb, page hero, service grid, why-us)"
```

---

### Task 6: Xidmət page (`/xidmet`)

**Files:**
- Create: `app/xidmet/page.js`
- Create: `app/xidmet/page.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero`, `ServiceGrid`, `WhyUs` from Task 5
- Produces: the `/xidmet` route matching `xidmet.html` mockup content

- [ ] **Step 1: Write `app/xidmet/page.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 64px 32px;
}
```

- [ ] **Step 2: Write `app/xidmet/page.js`**

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import ServiceGrid from "../components/ServiceGrid";
import WhyUs from "../components/WhyUs";
import styles from "./page.module.css";

const SERVICES = [
  {
    icon: "fa-magnifying-glass",
    title: "Diaqnostika",
    description: "Tam kompüter diaqnostikası ilə problemin dəqiq mənbəyini tapırıq.",
  },
  {
    icon: "fa-gears",
    title: "Təmir və Baxım",
    description: "Planlı baxım və nasazlıq təmiri — orijinal hissələrlə.",
  },
  {
    icon: "fa-puzzle-piece",
    title: "Ehtiyat Hissələri",
    description: "Orijinal Tesla ehtiyat hissələrinin təminatı və quraşdırılması.",
  },
  {
    icon: "fa-battery-full",
    title: "Batareya Xidməti",
    description: "Batareya sağlamlığının yoxlanılması və servis dəstəyi.",
  },
];

const WHY_US_POINTS = [
  "Sertifikatlı Tesla texniki heyəti",
  "Orijinal ehtiyat hissə zəmanəti",
  "Şəffaf qiymətləndirmə, gizli xərc yoxdur",
  "24 saat ərzində ilkin cavab",
];

export default function XidmetPage() {
  return (
    <>
      <Breadcrumb items={[{ href: "/", label: "Ana Səhifə" }, { label: "Xidmət" }]} />
      <PageHero
        eyebrow="XİDMƏT"
        title="Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika"
        description="Orijinal ehtiyat hissələri, peşəkar diaqnostika və tam texniki dəstək — bir dayanacaqda."
        ctaLabel="Servis Sifariş Et"
        ctaHref="/elaqe"
      />
      <div className={styles.content}>
        <ServiceGrid items={SERVICES} />
        <WhyUs
          image="https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=900"
          title="Etibarlı Komanda, Sürətli Xidmət"
          points={WHY_US_POINTS}
        />
        <div className="cta-band">
          <h2>Aracınız üçün servis vaxtı planlaşdırın</h2>
          <p>Komandamız sizinlə əlaqə saxlayıb ən uyğun vaxtı təyin edəcək.</p>
          <a className="btn-primary" href="/elaqe">
            İndi Sifariş Ver
          </a>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Run the dev server and verify against `xidmet.html`**

```bash
npm run dev
```

Visit `http://localhost:3000/xidmet`. Confirm breadcrumb (Ana Səhifə / Xidmət), page hero with "Servis Sifariş Et" button, 4 service cards, "Niyə Biz?" section with image and 4 checkmarked points, CTA band at the bottom linking to `/elaqe`. Confirm the navbar's "Xidmət" link is highlighted red.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: implement Xidmət page"
```

---

### Task 7: Şarj Məntəqələri page (`/sarj-menteqeleri`)

**Files:**
- Create: `app/sarj-menteqeleri/page.js`
- Create: `app/sarj-menteqeleri/page.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero`, `ServiceGrid`, `WhyUs` from Task 5
- Produces: the `/sarj-menteqeleri` route matching `sarj-menteqeleri.html` mockup content, including the "Xəritəyə Bax" link to `/sarj-menteqeleri/xerite`

- [ ] **Step 1: Write `app/sarj-menteqeleri/page.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 64px 32px;
}

.secHead {
  margin-bottom: 32px;
}

.secHead h2 {
  font-weight: 700;
  font-size: 1.5rem;
  letter-spacing: -.3px;
}

.secHead p {
  color: var(--muted);
  margin-top: 8px;
  max-width: 600px;
}

.mapCta {
  margin-bottom: 60px;
}
```

- [ ] **Step 2: Write `app/sarj-menteqeleri/page.js`**

```jsx
import Link from "next/link";
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import ServiceGrid from "../components/ServiceGrid";
import WhyUs from "../components/WhyUs";
import styles from "./page.module.css";

const SERVICES = [
  {
    icon: "fa-house-signal",
    title: "Ev Şarj Stansiyası",
    description: "Fərdi evlər üçün Wallbox tipli şarj məntəqəsinin quraşdırılması.",
  },
  {
    icon: "fa-building",
    title: "Kommersiya Həlləri",
    description: "Ofis, ticarət mərkəzi və avtoparklar üçün çoxstansiyalı sistemlər.",
  },
  {
    icon: "fa-bolt",
    title: "Sürətli Şarj (DC)",
    description: "Yüksək güclü DC sürətli şarj stansiyalarının quraşdırılması.",
  },
  {
    icon: "fa-solar-panel",
    title: "Enerji İnteqrasiyası",
    description: "Günəş paneli və batareya saxlama sistemləri ilə inteqrasiya.",
  },
  {
    icon: "fa-plug-circle-bolt",
    title: "CCS2 Adapter Kirayəsi",
    description: "CCS2 şarj adapterinin qısa və uzunmüddətli kirayə xidməti.",
  },
  {
    icon: "fa-charging-station",
    title: "Portativ Charger Kirayəsi",
    description:
      "Mobil/portativ şarj cihazlarının kirayə xidməti — səyahət və müvəqqəti ehtiyaclar üçün.",
  },
];

const WHY_US_POINTS = [
  "Sertifikatlı elektrik mühəndisləri",
  "Bütün standartlara uyğun avadanlıq",
  "Layihədən sonra texniki dəstək",
  "Şəffaf qiymətləndirmə",
];

export default function SarjMenteqeleriPage() {
  return (
    <>
      <Breadcrumb
        items={[{ href: "/", label: "Ana Səhifə" }, { label: "Şarj Məntəqələri" }]}
      />
      <PageHero
        eyebrow="ŞARJ MƏNTƏQƏLƏRİ"
        title="Şarj İnfrastrukturu və Enerji Həlləri"
        description="Ev, ofis və kommersiya obyektləri üçün şarj stansiyası layihələndirilməsi və quraşdırılması."
        ctaLabel="Layihə Sifariş Et"
        ctaHref="/elaqe"
      />
      <div className={styles.content}>
        <ServiceGrid items={SERVICES} />
        <WhyUs
          image="https://images.unsplash.com/photo-1593941707882-a5bba14938c7?q=80&w=900"
          title="Etibarlı Layihələndirmə, Sürətli Quraşdırma"
          points={WHY_US_POINTS}
        />

        <div className={styles.secHead}>
          <h2>Şarj Stansiyaları Xəritəsi</h2>
          <p>
            Quraşdırdığımız və xidmət göstərdiyimiz stansiyaların yerlərini ayrıca
            xəritə səhifəmizdə görün.
          </p>
        </div>
        <div className={styles.mapCta}>
          <Link className="btn-primary" href="/sarj-menteqeleri/xerite">
            <i className="fa-solid fa-map-location-dot" style={{ marginRight: 8 }}></i>
            Xəritəyə Bax
          </Link>
        </div>

        <div className="cta-band">
          <h2>Enerji layihənizi planlaşdırın</h2>
          <p>Komandamız obyektinizə uyğun ən optimal həlli təklif edəcək.</p>
          <a className="btn-primary" href="/elaqe">
            İndi Sifariş Ver
          </a>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Run the dev server and verify against `sarj-menteqeleri.html`**

```bash
npm run dev
```

Visit `http://localhost:3000/sarj-menteqeleri`. Confirm breadcrumb, page hero with "Layihə Sifariş Et", 6 service cards (including CCS2 and Portativ Charger kirayə), "Niyə Biz?" section, "Xəritəyə Bax" button (will 404 until Task 8), CTA band.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: implement Şarj Məntəqələri page"
```

---

### Task 8: Şarj Stansiyaları Xəritəsi page (`/sarj-menteqeleri/xerite`)

**Files:**
- Create: `app/sarj-menteqeleri/xerite/page.js`
- Create: `app/sarj-menteqeleri/xerite/page.module.css`
- Create: `app/sarj-menteqeleri/xerite/ChargingMap.jsx`
- Create: `app/sarj-menteqeleri/xerite/ChargingMap.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero` from Task 5; `leaflet`, `react-leaflet` from Task 1
- Produces: `ChargingMap` — a `"use client"` component, no props, renders the station-list + Leaflet map with click-to-focus behavior. Owns its own station data (see below) since no other component needs it.

- [ ] **Step 1: Write `app/sarj-menteqeleri/xerite/page.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 48px 32px;
}
```

- [ ] **Step 2: Write `app/sarj-menteqeleri/xerite/page.js`**

```jsx
import Breadcrumb from "../../components/Breadcrumb";
import PageHero from "../../components/PageHero";
import ChargingMap from "./ChargingMap";
import styles from "./page.module.css";

export default function XeritePage() {
  return (
    <>
      <Breadcrumb
        items={[
          { href: "/", label: "Ana Səhifə" },
          { href: "/sarj-menteqeleri", label: "Şarj Məntəqələri" },
          { label: "Xəritə" },
        ]}
      />
      <PageHero
        eyebrow="ŞARJ STANSİYALARI"
        title="Azərbaycanda Şarj Stansiyaları Xəritəsi"
        description="Bakı və digər şəhərlərdəki elektrik avtomobil şarj stansiyalarının yerləşdiyi nöqtələr. (Hazırda az sayda stansiya var.)"
      />
      <div className={styles.content}>
        <ChargingMap />
      </div>
    </>
  );
}
```

- [ ] **Step 3: Write `app/sarj-menteqeleri/xerite/ChargingMap.module.css`**

```css
.layout {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
}

.stationList {
  background: var(--bg-soft);
  border-right: 1px solid var(--line);
  max-height: 520px;
  overflow-y: auto;
}

.stationItem {
  padding: 16px 18px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}

.stationItem:hover {
  background: #fff;
}

.stationItemActive {
  background: #fff;
  border-left: 3px solid var(--red);
}

.stationItem h4 {
  font-size: .92rem;
  font-weight: 700;
  margin: 0 0 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.stationItem h4 i {
  color: var(--red);
}

.stationItem p {
  font-size: .8rem;
  color: var(--muted);
  margin: 0;
}

.badge {
  display: inline-block;
  margin-top: 6px;
  font-size: .7rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 10px;
  background: #e8f7ec;
  color: #1a7f3c;
}

.mapFrame {
  height: 520px;
}

@media (max-width: 720px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .stationList {
    max-height: 240px;
    border-right: none;
    border-bottom: 1px solid var(--line);
  }
}
```

- [ ] **Step 4: Write `app/sarj-menteqeleri/xerite/ChargingMap.jsx`**

```jsx
"use client";

import { useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./ChargingMap.module.css";

const STATIONS = [
  {
    id: "park-hill-2",
    name: "Park Hill Residence - 2",
    address: "Sakinlər üçün — 60 kW",
    lat: 40.38147,
    lng: 49.89005,
  },
  {
    id: "mida-hovsan",
    name: "Mida 1 Hövsan",
    address: "Bakı, Hövsan",
    lat: 40.3802,
    lng: 50.07285,
  },
  {
    id: "ac-tofiq-behramov",
    name: "AC - Tofiq Bəhramov",
    address: "Bakı",
    lat: 40.39643,
    lng: 49.85116,
  },
  {
    id: "m2-mida-yasamal",
    name: "M2 - MİDA Yasamal",
    address: "Bakı, Yasamal r.",
    lat: 40.3729325,
    lng: 49.7991204,
  },
];

const BAKU_CENTER = [40.3841, 49.8894];

function FocusOnStation({ station }) {
  const map = useMap();
  if (station) {
    map.setView([station.lat, station.lng], 15);
  }
  return null;
}

export default function ChargingMap() {
  const [activeId, setActiveId] = useState(STATIONS[0].id);
  const activeStation = STATIONS.find((s) => s.id === activeId);

  return (
    <div className={styles.layout}>
      <div className={styles.stationList}>
        {STATIONS.map((station) => (
          <div
            key={station.id}
            className={
              station.id === activeId
                ? `${styles.stationItem} ${styles.stationItemActive}`
                : styles.stationItem
            }
            onClick={() => setActiveId(station.id)}
          >
            <h4>
              <i className="fa-solid fa-charging-station"></i> {station.name}
            </h4>
            <p>{station.address}</p>
            <span className={styles.badge}>Aktiv</span>
          </div>
        ))}
      </div>
      <div className={styles.mapFrame}>
        <MapContainer
          center={BAKU_CENTER}
          zoom={12}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            attribution="&copy; OpenStreetMap &copy; CARTO"
            subdomains="abcd"
            maxZoom={19}
          />
          {STATIONS.map((station) => (
            <Marker key={station.id} position={[station.lat, station.lng]}>
              <Popup>{station.name}</Popup>
            </Marker>
          ))}
          <FocusOnStation station={activeStation} />
        </MapContainer>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run the dev server and verify the map**

```bash
npm run dev
```

Visit `http://localhost:3000/sarj-menteqeleri/xerite`. Confirm the breadcrumb (Ana Səhifə / Şarj Məntəqələri / Xəritə), page hero, and the two-column layout: station list on the left (4 stations, first one highlighted), Leaflet map on the right centered on Baku with 4 markers. Click a different station in the list and confirm the map re-centers on it. Click a marker on the map and confirm its popup shows the station name.

- [ ] **Step 6: Navigate back from `/sarj-menteqeleri`**

From `/sarj-menteqeleri`, click "Xəritəyə Bax" and confirm it now correctly navigates to the map page (no more 404).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: implement charging station map page with Leaflet"
```

---

### Task 9: IT Həllər page (`/it-heller`) with contact form

**Files:**
- Create: `app/it-heller/page.js`
- Create: `app/it-heller/page.module.css`
- Create: `app/components/ProcessSteps.jsx`
- Create: `app/components/ProcessSteps.module.css`
- Create: `app/components/ContactForm.jsx`
- Create: `app/components/ContactForm.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero`, `ServiceGrid` from Task 5
- Produces: `ProcessSteps` — props: `{ steps: Array<{ title: string, description: string }> }`. Renders a numbered 4-step row. Reused by Task 10 if the future "Necə İşləyir?" Home section is added (not in this plan's scope, but the component is written generically).
- Produces: `ContactForm` — props: `{ onSubmitLabel?: string }`. A `"use client"` component: controlled inputs for name/contact/message, on submit shows an inline "Mesajınız göndərildi" confirmation and clears the form. Also reused by Task 11 (`/elaqe`).
- Produces: the `/it-heller` route matching `it-heller.html` mockup content

- [ ] **Step 1: Write `app/components/ProcessSteps.module.css`**

```css
.row {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 60px;
}

.step {
  flex: 1;
  min-width: 180px;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 20px;
  text-align: center;
}

.num {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--red);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  margin: 0 auto 12px;
}

.step h4 {
  font-size: .92rem;
  font-weight: 700;
  margin-bottom: 6px;
}

.step p {
  font-size: .82rem;
  color: var(--muted);
  margin: 0;
}
```

- [ ] **Step 2: Write `app/components/ProcessSteps.jsx`**

```jsx
import styles from "./ProcessSteps.module.css";

export default function ProcessSteps({ steps }) {
  return (
    <div className={styles.row}>
      {steps.map((step, index) => (
        <div className={styles.step} key={step.title}>
          <div className={styles.num}>{index + 1}</div>
          <h4>{step.title}</h4>
          <p>{step.description}</p>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Write `app/components/ContactForm.module.css`**

```css
.form {
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 32px;
  background: var(--bg-soft);
  max-width: 640px;
}

.form label {
  font-size: .85rem;
  font-weight: 600;
  margin-bottom: 6px;
  display: block;
}

.form input,
.form textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 10px 12px;
  margin-bottom: 16px;
  font-family: inherit;
  font-size: .9rem;
}

.confirmation {
  background: #e8f7ec;
  color: #1a7f3c;
  padding: 14px 18px;
  border-radius: 8px;
  font-size: .9rem;
  font-weight: 600;
  margin-bottom: 16px;
}
```

- [ ] **Step 4: Write `app/components/ContactForm.jsx`**

```jsx
"use client";

import { useState } from "react";
import styles from "./ContactForm.module.css";

export default function ContactForm() {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event) {
    event.preventDefault();
    setSubmitted(true);
    setName("");
    setContact("");
    setMessage("");
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      {submitted && (
        <div className={styles.confirmation}>
          Mesajınız göndərildi. Komandamız ən qısa müddətdə sizinlə əlaqə saxlayacaq.
        </div>
      )}
      <label htmlFor="contact-name">Ad Soyad</label>
      <input
        id="contact-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Adınız"
      />
      <label htmlFor="contact-info">Email / Telefon</label>
      <input
        id="contact-info"
        value={contact}
        onChange={(event) => setContact(event.target.value)}
        placeholder="Əlaqə məlumatı"
      />
      <label htmlFor="contact-message">Mesajınız</label>
      <textarea
        id="contact-message"
        rows={4}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Qısa təsvir yazın..."
      />
      <button className="btn-primary" type="submit">
        Göndər
      </button>
    </form>
  );
}
```

- [ ] **Step 5: Write `app/it-heller/page.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 64px 32px;
}

.secHead {
  margin-bottom: 32px;
}

.secHead h2 {
  font-weight: 700;
  font-size: 1.5rem;
  letter-spacing: -.3px;
}

.secHead p {
  color: var(--muted);
  margin-top: 8px;
  max-width: 600px;
}
```

- [ ] **Step 6: Write `app/it-heller/page.js`**

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import ServiceGrid from "../components/ServiceGrid";
import ProcessSteps from "../components/ProcessSteps";
import ContactForm from "../components/ContactForm";
import styles from "./page.module.css";

const SERVICES = [
  {
    icon: "fa-mobile-screen-button",
    title: "Mobil Tətbiq (iOS/Android)",
    description: "Native və ya cross-platform mobil tətbiq hazırlanması.",
  },
  {
    icon: "fa-globe",
    title: "Veb Platforma",
    description: "Korporativ saytlar, admin panellər, daxili sistemlər.",
  },
  {
    icon: "fa-plug",
    title: "İnteqrasiya və API",
    description: "Ödəniş sistemləri, xarici servislərlə inteqrasiya.",
  },
  {
    icon: "fa-headset",
    title: "Dəstək və İnkişaf",
    description: "Buraxılışdan sonra davamlı texniki dəstək.",
  },
];

const STEPS = [
  { title: "Müzakirə", description: "İhtiyaclarınızı dinləyirik" },
  { title: "Təklif", description: "Əhatə və qiymət təqdim edirik" },
  { title: "İcra", description: "Mərhələli inkişaf və test" },
  { title: "Dəstək", description: "Buraxılış sonrası dəstək" },
];

export default function ItHellerPage() {
  return (
    <>
      <Breadcrumb items={[{ href: "/", label: "Ana Səhifə" }, { label: "IT Həllər" }]} />
      <PageHero
        eyebrow="IT HƏLLƏR"
        title="Biznesiniz üçün Fərdi Proqram Təminatı Həlləri"
        description="İdeyadan MVP-yə, sonra tam icraya qədər — mobil tətbiq, veb platforma və inteqrasiyalar."
        ctaLabel="Layihəni Müzakirə Et"
        ctaHref="/elaqe"
      />
      <div className={styles.content}>
        <div className={styles.secHead}>
          <h2>Xidmətlərimiz</h2>
          <p>Tələbinizə uyğun format seçin.</p>
        </div>
        <ServiceGrid items={SERVICES} />

        <div className={styles.secHead}>
          <h2>Necə İşləyir?</h2>
        </div>
        <ProcessSteps steps={STEPS} />

        <div className={styles.secHead}>
          <h2>Layihənizi Danışaq</h2>
          <p>Formu doldurun, komandamız sizinlə əlaqə saxlayacaq.</p>
        </div>
        <ContactForm />
      </div>
    </>
  );
}
```

- [ ] **Step 7: Run the dev server and verify against `it-heller.html`**

```bash
npm run dev
```

Visit `http://localhost:3000/it-heller`. Confirm breadcrumb, page hero with "Layihəni Müzakirə Et", 4 service cards, "Necə İşləyir?" 4-step process, and the contact form. Fill in the form and submit — confirm the green confirmation message appears and the fields clear.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: implement IT Həllər page with process steps and contact form"
```

---

### Task 10: Mağaza page (`/magaza`)

**Files:**
- Create: `app/magaza/page.js`
- Create: `app/magaza/page.module.css`
- Create: `app/magaza/FilterChips.jsx`
- Create: `app/magaza/FilterChips.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero` from Task 5
- Produces: `FilterChips` — a `"use client"` component. Props: `{ categories: string[], products: Array<{ category: string, ... }>, children: (visibleProducts) => ReactNode }` — manages the active-category state and calls `children` with the filtered product array (render-prop pattern keeps the product grid markup in the parent Server Component while only the filtering logic is client-side).
- Produces: the `/magaza` route matching `magaza.html` mockup content (shopping-grid tiles)

- [ ] **Step 1: Write `app/magaza/page.module.css`**

```css
.content {
  max-width: 1300px;
  margin: 0 auto;
  padding: 56px 32px;
}

.shopGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 24px;
}

.shopCard {
  border-radius: 16px;
  overflow: hidden;
  background: var(--bg-soft);
  position: relative;
  display: flex;
  flex-direction: column;
  transition: .25s;
}

.shopCard:hover {
  transform: translateY(-4px);
  box-shadow: 0 20px 44px rgba(0,0,0,.1);
}

.tile {
  height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 3rem;
  color: #fff;
  position: relative;
}

.tileBadge {
  position: absolute;
  top: 16px;
  left: 16px;
  font-size: .7rem;
  font-weight: 700;
  padding: 5px 12px;
  border-radius: 12px;
  background: #fff;
  color: var(--ink);
}

.info {
  padding: 22px 24px;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.info h3 {
  font-size: 1.15rem;
  font-weight: 700;
  margin: 0 0 4px;
}

.duration {
  font-size: .82rem;
  color: var(--muted);
  margin-bottom: 16px;
}

.priceRow {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: auto;
  margin-bottom: 16px;
}

.price {
  font-size: 1.6rem;
  font-weight: 700;
}

.priceUnit {
  font-size: .82rem;
  color: var(--muted);
}

.buyButton {
  background: var(--ink);
  color: #fff;
  text-align: center;
  padding: 12px;
  border-radius: 8px;
  font-weight: 600;
  font-size: .9rem;
  text-decoration: none;
}

.buyButton:hover {
  background: var(--red);
}
```

- [ ] **Step 2: Write `app/magaza/FilterChips.module.css`**

```css
.row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 36px;
  justify-content: center;
}

.chip {
  font-size: .85rem;
  font-weight: 600;
  padding: 9px 18px;
  border-radius: 20px;
  border: 1px solid var(--line);
  color: var(--ink);
  cursor: pointer;
  background: #fff;
}

.chipActive {
  background: var(--ink);
  color: #fff;
  border-color: var(--ink);
}
```

- [ ] **Step 3: Write `app/magaza/FilterChips.jsx`**

```jsx
"use client";

import { useState } from "react";
import styles from "./FilterChips.module.css";

const ALL = "Hamısı";

export default function FilterChips({ categories, products, children }) {
  const [active, setActive] = useState(ALL);

  const visibleProducts =
    active === ALL ? products : products.filter((product) => product.category === active);

  return (
    <>
      <div className={styles.row}>
        {[ALL, ...categories].map((category) => (
          <div
            key={category}
            className={
              category === active ? `${styles.chip} ${styles.chipActive}` : styles.chip
            }
            onClick={() => setActive(category)}
          >
            {category}
          </div>
        ))}
      </div>
      {children(visibleProducts)}
    </>
  );
}
```

- [ ] **Step 4: Write `app/magaza/page.js`**

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import FilterChips from "./FilterChips";
import styles from "./page.module.css";

const CATEGORIES = [
  "AI Alətləri",
  "Əyləncə",
  "Məhsuldarlıq",
  "Tesla Rəqəmsal Yeniləmə",
  "Unikal Həll",
  "CAN Bus Texnika",
];

const PRODUCTS = [
  {
    id: "gemini",
    category: "AI Alətləri",
    icon: "fa-sparkles",
    gradient: "linear-gradient(135deg,#4285f4,#8ab4f8)",
    badge: "Ən çox satılan",
    name: "Gemini Advanced",
    duration: "18 aylıq abunəlik",
    price: "9 AZN",
    unit: "/ ay",
  },
  {
    id: "claude",
    category: "AI Alətləri",
    icon: "fa-robot",
    gradient: "linear-gradient(135deg,#cc785c,#e0a48a)",
    name: "Claude Pro",
    duration: "Aylıq abunəlik",
    price: "15 AZN",
    unit: "/ ay",
  },
  {
    id: "netflix",
    category: "Əyləncə",
    icon: "fa-tv",
    gradient: "linear-gradient(135deg,#e50914,#8b060c)",
    name: "Netflix Premium",
    duration: "Aylıq abunəlik",
    price: "12 AZN",
    unit: "/ ay",
  },
  {
    id: "chatgpt",
    category: "AI Alətləri",
    icon: "fa-brain",
    gradient: "linear-gradient(135deg,#10a37f,#5fd6b8)",
    name: "ChatGPT Plus",
    duration: "Aylıq abunəlik",
    price: "14 AZN",
    unit: "/ ay",
  },
  {
    id: "spotify",
    category: "Əyləncə",
    icon: "fa-music",
    gradient: "linear-gradient(135deg,#1db954,#7fe8a8)",
    name: "Spotify Premium",
    duration: "Aylıq abunəlik",
    price: "6 AZN",
    unit: "/ ay",
  },
  {
    id: "ms365",
    category: "Məhsuldarlıq",
    icon: "fa-cloud",
    gradient: "linear-gradient(135deg,#0078d4,#66b1f0)",
    name: "Microsoft 365",
    duration: "İllik abunəlik",
    price: "45 AZN",
    unit: "/ il",
  },
  {
    id: "power-50",
    category: "Tesla Rəqəmsal Yeniləmə",
    icon: "fa-bolt-lightning",
    gradient: "linear-gradient(135deg,#cc0000,#7a0000)",
    badge: "Tesla Rəqəmsal Yeniləmə",
    name: "Rəqəmsal Güc Yeniləməsi — 50 HP",
    duration: "Bir dəfəlik, ömürlük aktivasiya",
    price: "450 AZN",
    unit: "/ birdəfəlik",
  },
  {
    id: "power-150",
    category: "Tesla Rəqəmsal Yeniləmə",
    icon: "fa-gauge-high",
    gradient: "linear-gradient(135deg,#cc0000,#7a0000)",
    badge: "Tesla Rəqəmsal Yeniləmə",
    name: "Rəqəmsal Güc Yeniləməsi — 150 HP",
    duration: "Bir dəfəlik, ömürlük aktivasiya",
    price: "1200 AZN",
    unit: "/ birdəfəlik",
  },
  {
    id: "diagnostics",
    category: "Tesla Rəqəmsal Yeniləmə",
    icon: "fa-magnifying-glass-chart",
    gradient: "linear-gradient(135deg,#cc0000,#7a0000)",
    badge: "Tesla Rəqəmsal Yeniləmə",
    name: "Tesla Diaqnostikası",
    duration: "Tam kompüter diaqnostikası",
    price: "60 AZN",
    unit: "/ xidmət",
  },
  {
    id: "battery",
    category: "Tesla Rəqəmsal Yeniləmə",
    icon: "fa-battery-half",
    gradient: "linear-gradient(135deg,#cc0000,#7a0000)",
    badge: "Tesla Rəqəmsal Yeniləmə",
    name: "Akkumulyator Bərpası",
    duration: "Batareya modulunun bərpası",
    price: "800 AZN",
    unit: "/ xidmət",
  },
  {
    id: "rcm",
    category: "Tesla Rəqəmsal Yeniləmə",
    icon: "fa-microchip",
    gradient: "linear-gradient(135deg,#cc0000,#7a0000)",
    badge: "Tesla Rəqəmsal Yeniləmə",
    name: "RCM Bloku",
    duration: "Restraint Control Module təmiri/dəyişdirilməsi",
    price: "350 AZN",
    unit: "/ xidmət",
  },
  {
    id: "fault-codes",
    category: "Unikal Həll",
    icon: "fa-car-burst",
    gradient: "linear-gradient(135deg,#5b6270,#0f1115)",
    badge: "Unikal Həll",
    name: "Xəta Kodlarının Silinməsi",
    duration: "Fault code diaqnostikası və təmizlənməsi",
    price: "40 AZN",
    unit: "/ xidmət",
  },
  {
    id: "can-adapter",
    category: "CAN Bus Texnika",
    icon: "fa-satellite-dish",
    gradient: "linear-gradient(135deg,#0f1115,#3a3f47)",
    badge: "CAN Bus Texnika",
    name: "CAN Bus Adapteri",
    duration: "Diaqnostika üçün CAN bus interfeys cihazı",
    price: "180 AZN",
    unit: "/ ədəd",
  },
  {
    id: "can-analyzer",
    category: "CAN Bus Texnika",
    icon: "fa-network-wired",
    gradient: "linear-gradient(135deg,#0f1115,#3a3f47)",
    badge: "CAN Bus Texnika",
    name: "CAN Bus Analizatoru",
    duration: "Peşəkar şəbəkə trafiki analiz cihazı",
    price: "420 AZN",
    unit: "/ ədəd",
  },
];

export default function MagazaPage() {
  return (
    <>
      <Breadcrumb items={[{ href: "/", label: "Ana Səhifə" }, { label: "Mağaza" }]} />
      <PageHero
        eyebrow="MAĞAZA"
        title="Rəqəmsal Abunəliklər və Tesla Yeniləmələri"
        description="Gemini, Claude, Netflix kimi rəqəmsal abunəliklər və Tesla-ya özəl rəqəmsal güc/diaqnostika xidmətləri."
      />
      <div className={styles.content}>
        <FilterChips categories={CATEGORIES} products={PRODUCTS}>
          {(visibleProducts) => (
            <div className={styles.shopGrid}>
              {visibleProducts.map((product) => (
                <div className={styles.shopCard} key={product.id}>
                  <div className={styles.tile} style={{ background: product.gradient }}>
                    <i className={`fa-solid ${product.icon}`}></i>
                    {product.badge && (
                      <span className={styles.tileBadge}>{product.badge}</span>
                    )}
                  </div>
                  <div className={styles.info}>
                    <h3>{product.name}</h3>
                    <div className={styles.duration}>{product.duration}</div>
                    <div className={styles.priceRow}>
                      <span className={styles.price}>{product.price}</span>
                      <span className={styles.priceUnit}>{product.unit}</span>
                    </div>
                    <a className={styles.buyButton} href="/elaqe">
                      Sifariş Ver
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </FilterChips>
      </div>
    </>
  );
}
```

- [ ] **Step 5: Run the dev server and verify against `magaza.html`**

```bash
npm run dev
```

Visit `http://localhost:3000/magaza`. Confirm breadcrumb, page hero, 6 filter chips + "Hamısı", and 14 shopping-grid tiles with gradients, icons, badges where applicable, price rows, and "Sifariş Ver" buttons. Click a filter chip (e.g. "CAN Bus Texnika") and confirm the grid narrows to only the 2 matching products; click "Hamısı" to restore all 14.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement Mağaza page with category filtering"
```

---

### Task 11: Əlaqə page (`/elaqe`)

**Files:**
- Create: `app/elaqe/page.js`
- Create: `app/elaqe/page.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero` from Task 5; `ContactForm` from Task 9
- Produces: the `/elaqe` route matching `elaqe.html` mockup content — this is the destination for every "Sifariş Ver" link across the site

- [ ] **Step 1: Write `app/elaqe/page.module.css`**

```css
.content {
  max-width: 1000px;
  margin: 0 auto;
  padding: 56px 32px;
  display: grid;
  grid-template-columns: 1fr 1.3fr;
  gap: 48px;
}

.infoItem {
  display: flex;
  gap: 14px;
  margin-bottom: 24px;
}

.infoIcon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--bg-soft);
  color: var(--red);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  flex-shrink: 0;
}

.infoItem h4 {
  font-size: .95rem;
  font-weight: 700;
  margin: 0 0 4px;
}

.infoItem p {
  font-size: .88rem;
  color: var(--muted);
  margin: 0;
}

@media (max-width: 720px) {
  .content {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 2: Write `app/elaqe/page.js`**

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import ContactForm from "../components/ContactForm";
import styles from "./page.module.css";

const INFO_ITEMS = [
  { icon: "fa-phone", title: "Telefon", value: "+994 XX XXX XX XX" },
  { icon: "fa-envelope", title: "Email", value: "info@myteslahubs.com" },
  { icon: "fa-location-dot", title: "Ünvan", value: "Bakı, Azərbaycan" },
  { icon: "fa-telegram", title: "Telegram", value: "@myteslahubs", brand: true },
];

export default function ElaqePage() {
  return (
    <>
      <Breadcrumb items={[{ href: "/", label: "Ana Səhifə" }, { label: "Əlaqə" }]} />
      <PageHero
        eyebrow="ƏLAQƏ"
        title="Bizimlə Əlaqə Saxlayın"
        description="Sualınız, sifarişiniz və ya əməkdaşlıq təklifiniz üçün formu doldurun — komandamız ən qısa müddətdə geri dönəcək."
      />
      <div className={styles.content}>
        <div>
          {INFO_ITEMS.map((item) => (
            <div className={styles.infoItem} key={item.title}>
              <div className={styles.infoIcon}>
                <i className={`${item.brand ? "fa-brands" : "fa-solid"} ${item.icon}`}></i>
              </div>
              <div>
                <h4>{item.title}</h4>
                <p>{item.value}</p>
              </div>
            </div>
          ))}
        </div>
        <ContactForm />
      </div>
    </>
  );
}
```

- [ ] **Step 3: Run the dev server and verify against `elaqe.html`**

```bash
npm run dev
```

Visit `http://localhost:3000/elaqe`. Confirm breadcrumb, page hero, left column with 4 info items (phone, email, address, Telegram), right column with the contact form. Submit the form and confirm the confirmation message appears.

- [ ] **Step 4: Click through every "Sifariş Ver" / "İndi Sifariş Ver" link site-wide**

Visit `/xidmet`, `/sarj-menteqeleri`, `/it-heller`, `/magaza` and click each CTA/buy button. Confirm every one lands on `/elaqe`.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: implement Əlaqə page"
```

---

### Task 12: Layihələrim page (`/layiheler`)

**Files:**
- Create: `app/layiheler/page.js`
- Create: `app/layiheler/page.module.css`

**Interfaces:**
- Consumes: `Breadcrumb`, `PageHero` from Task 5
- Produces: the `/layiheler` route matching `layiheler.html` mockup content. Not linked from the navbar — only reachable via the Home page's "Layihələrim" card.

- [ ] **Step 1: Write `app/layiheler/page.module.css`**

```css
.content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 56px 32px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 20px;
}

.card {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 24px;
  background: #fff;
  text-decoration: none;
  color: inherit;
  display: block;
  transition: .2s;
}

.card:hover {
  box-shadow: 0 10px 28px rgba(0,0,0,.07);
  border-color: #d7d9de;
  transform: translateY(-2px);
}

.icon {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  background: var(--bg-soft);
  color: var(--red);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  margin-bottom: 14px;
}

.card h3 {
  font-size: 1rem;
  font-weight: 700;
  margin-bottom: 6px;
}

.card p {
  font-size: .86rem;
  color: var(--muted);
  line-height: 1.5;
  margin: 0;
}
```

- [ ] **Step 2: Write `app/layiheler/page.js`**

```jsx
import Breadcrumb from "../components/Breadcrumb";
import PageHero from "../components/PageHero";
import styles from "./page.module.css";

const PROJECTS = [
  {
    icon: "fa-music",
    title: "eSound",
    description: "EV Sound FX-style driving simulator + musiqi platforması.",
  },
  {
    icon: "fa-map-location-dot",
    title: "Nav",
    description: "Tesla brauzeri üçün phone-free turn-by-turn naviqasiya.",
  },
  {
    icon: "fa-tv",
    title: "TV",
    description: "Tesla video streaming + müştəri hesabları platforması.",
  },
  {
    icon: "fa-ellipsis",
    title: "Digər Layihələr",
    description: "AutoPulse, AutoParts və digər canlı layihələr.",
  },
];

export default function LayihelerPage() {
  return (
    <>
      <Breadcrumb items={[{ href: "/", label: "Ana Səhifə" }, { label: "Layihələrim" }]} />
      <PageHero
        eyebrow="LAYİHƏLƏRİM"
        title="Canlı Layihələrimiz"
        description="MyTeslaHubs qrupunun aktiv tətbiq və platformalarına buradan keçid edin."
      />
      <div className={styles.content}>
        <div className={styles.grid}>
          {PROJECTS.map((project) => (
            <div className={styles.card} key={project.title}>
              <div className={styles.icon}>
                <i className={`fa-solid ${project.icon}`}></i>
              </div>
              <h3>{project.title}</h3>
              <p>{project.description}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Run the dev server and verify**

```bash
npm run dev
```

Visit `http://localhost:3000/layiheler` directly, and also confirm clicking "Bütün proyektlər →" on the Home page's Layihələrim card lands here. Confirm this page is NOT in the navbar.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: implement Layihələrim page"
```

---

### Task 13: Privacy page (`/privacy`)

**Files:**
- Create: `app/privacy/page.js`
- Create: `app/privacy/page.module.css`

**Interfaces:**
- Produces: the `/privacy` route, content unchanged from the server's existing `privacy.html` (per spec: "Privacy dəyişmir")

- [ ] **Step 1: Read the existing deployed privacy content for reference**

The existing content lives on the server at `/var/www/myteslahubs/privacy.html` (per the `myteslahubs-apex-domain-fix` memory — a minimal page created to satisfy Google OAuth verification). Since this plan's engineer won't have server access, use this minimal placeholder content that preserves the same intent (a real, reachable privacy policy page) until the actual server copy can be pasted in during deployment review:

- [ ] **Step 2: Write `app/privacy/page.module.css`**

```css
.content {
  max-width: 800px;
  margin: 0 auto;
  padding: 56px 32px;
  line-height: 1.7;
}

.content h1 {
  font-size: 1.8rem;
  font-weight: 700;
  margin-bottom: 24px;
}

.content h2 {
  font-size: 1.2rem;
  font-weight: 700;
  margin-top: 32px;
  margin-bottom: 12px;
}
```

- [ ] **Step 3: Write `app/privacy/page.js`**

```jsx
import styles from "./page.module.css";

export default function PrivacyPage() {
  return (
    <div className={styles.content}>
      <h1>Məxfilik Siyasəti</h1>
      <p>
        MyTeslaHubs olaraq istifadəçilərimizin məxfiliyinə önəm veririk. Bu səhifə
        saytımız üzərindən toplanan məlumatların necə istifadə olunduğunu izah edir.
      </p>
      <h2>Toplanan Məlumatlar</h2>
      <p>
        Əlaqə formu vasitəsilə göndərdiyiniz ad, email/telefon və mesaj məzmunu yalnız
        sizinlə əlaqə saxlamaq məqsədilə istifadə olunur.
      </p>
      <h2>Əlaqə</h2>
      <p>Suallarınız üçün: info@myteslahubs.com</p>
    </div>
  );
}
```

**Note for the engineer:** before deploying, replace this content with the exact text from the live `/var/www/myteslahubs/privacy.html` on the production server so the OAuth-verified privacy policy URL keeps serving identical content. Do not skip this — Google's app verification depends on the privacy policy URL staying live and unchanged (see the `myteslahubs-apex-domain-fix` memory for background).

- [ ] **Step 4: Run the dev server and verify**

```bash
npm run dev
```

Visit `http://localhost:3000/privacy`. Confirm it renders without the navbar breaking (it still uses the shared layout). Confirm it is NOT in the navbar links (per spec, Privacy has never been a nav item).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: add placeholder Privacy page (content to be replaced with live server copy before deploy)"
```

---

### Task 14: Full-site click-through verification

**Files:** none (verification-only task)

- [ ] **Step 1: Start the dev server**

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
npm run dev
```

- [ ] **Step 2: Verify every navbar link**

From `/`, click each of: Ana Səhifə, Mağaza, Xidmət, IT Həllər, Şarj Məntəqələri, Əlaqə. Confirm each loads its page and highlights itself red in the nav.

- [ ] **Step 3: Verify every Home service card link**

From `/`, click each of the 5 service card links/buttons (Mağazaya bax, Servisə bax, Sifariş ver, Ətraflı, Bütün proyektlər). Confirm they land on `/magaza`, `/xidmet`, `/it-heller`, `/sarj-menteqeleri`, `/layiheler` respectively.

- [ ] **Step 4: Verify the charging map sub-route**

From `/sarj-menteqeleri`, click "Xəritəyə Bax" → lands on `/sarj-menteqeleri/xerite`. Click the breadcrumb's "Şarj Məntəqələri" link → returns to `/sarj-menteqeleri`. Click "Ana Səhifə" in the breadcrumb → returns to `/`.

- [ ] **Step 5: Verify browser back/forward works throughout**

Navigate Home → Mağaza → Xidmət → Əlaqə, then use the browser's back button three times. Confirm it returns through Xidmət → Mağaza → Home correctly (this is native Next.js `<Link>` routing, so it should work without extra code — this step is a sanity check, not a fix).

- [ ] **Step 6: Verify responsive behavior**

Resize the browser window (or use dev tools device emulation) to below 900px width. Confirm the navbar wraps without any element overflowing the viewport on every page. Resize below 720px and confirm the Home service cards stack vertically (image on top, text below) and the charging map's station list moves above the map.

- [ ] **Step 7: Run a production build to catch any build-time errors**

```bash
npm run build
```

Expected: build completes with no errors. Fix any errors surfaced before considering this plan complete.

- [ ] **Step 8: Commit if the build step required any fixes**

```bash
git add -A
git commit -m "fix: resolve production build issues found during full-site verification"
```

(Skip this commit if `npm run build` passed cleanly with no code changes needed.)
