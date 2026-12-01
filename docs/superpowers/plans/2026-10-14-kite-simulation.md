# Kite Simulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone physics-based interactive kite simulation with decorative animated visuals using React + TypeScript + HTML5 Canvas.

**Architecture:** Single-page Vite + React + TypeScript app. One full-viewport `<canvas>` runs a `requestAnimationFrame` physics loop. Input hooks feed into a physics hook; a renderer module draws each frame.

**Tech Stack:** Vite 5, React 18, TypeScript 5, HTML5 Canvas API, Vitest for unit tests.

## Global Constraints

- New standalone repo — not inside react-practice
- No physics libraries, no Three.js, no p5.js — pure Canvas API only
- TypeScript strict mode enabled
- All canvas drawing in `src/renderer/` files — no drawing logic in hooks or components
- All physics math in `src/simulation/` files — no physics in renderer
- Kite string min length: 80px, max length: canvas diagonal
- Drag damping coefficient: 0.92–0.97 range
- Wind strength: 0–1 normalized

---

### Task 1: Project Scaffold

**Files:**
- Create: `kite-sim/` (new repo root, all paths below relative to it)
- Create: `package.json`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `index.html`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Create: `src/types.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/types.ts
  export type Vec2 = { x: number; y: number };
  export type KiteState = {
    pos: Vec2;
    vel: Vec2;
    angle: number;
    stringLength: number;
  };
  export type WindState = {
    direction: number;
    strength: number;
    turbulence: boolean;
  };
  export type AnchorState = {
    x: number;
  };
  export type CloudState = {
    x: number;
    y: number;
    rx: number;
    ry: number;
    speed: number;
  };
  ```

- [ ] **Step 1: Create repo directory and init**

```bash
mkdir kite-sim && cd kite-sim
git init
npm create vite@5 . -- --template react-ts
npm install
npm install -D vitest @vitest/ui jsdom @testing-library/react @testing-library/jest-dom
```

- [ ] **Step 2: Configure vitest in vite.config.ts**

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
});
```

- [ ] **Step 3: Create test setup file**

```ts
// src/test-setup.ts
import '@testing-library/jest-dom';
```

- [ ] **Step 4: Write shared types**

```ts
// src/types.ts
export type Vec2 = { x: number; y: number };

export type KiteState = {
  pos: Vec2;
  vel: Vec2;
  angle: number;
  stringLength: number;
};

export type WindState = {
  direction: number;  // radians
  strength: number;   // 0–1 normalized
  turbulence: boolean;
};

export type AnchorState = {
  x: number;
};

export type CloudState = {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
};
```

- [ ] **Step 5: Write App.tsx — full-viewport canvas mount**

```tsx
// src/App.tsx
import './App.css';
import KiteCanvas from './components/KiteCanvas';

export default function App() {
  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: '#1a2a4a' }}>
      <KiteCanvas />
    </div>
  );
}
```

- [ ] **Step 6: Create empty KiteCanvas placeholder so app compiles**

```tsx
// src/components/KiteCanvas.tsx
export default function KiteCanvas() {
  return <canvas style={{ display: 'block', width: '100%', height: '100%' }} />;
}
```

- [ ] **Step 7: Strip default Vite CSS, update index.html**

```css
/* src/App.css */
* { margin: 0; padding: 0; box-sizing: border-box; }
body { overflow: hidden; }
```

```html
<!-- index.html — update title -->
<title>Kite Simulation</title>
```

- [ ] **Step 8: Verify app starts**

```bash
npm run dev
```
Expected: browser opens, black/dark screen, no errors in console.

- [ ] **Step 9: Commit**

```bash
git add .
git commit -m "feat: scaffold kite-sim Vite+React+TS project"
```

---

### Task 2: Noise & Physics Math

**Files:**
- Create: `src/simulation/noise.ts`
- Create: `src/simulation/physics.ts`
- Create: `src/simulation/__tests__/noise.test.ts`
- Create: `src/simulation/__tests__/physics.test.ts`

**Interfaces:**
- Consumes: `Vec2, KiteState, WindState, AnchorState` from `src/types.ts`
- Produces:
  ```ts
  // src/simulation/noise.ts
  export function valueNoise(t: number): number; // returns -1..1

  // src/simulation/physics.ts
  export function tickPhysics(
    kite: KiteState,
    wind: WindState,
    anchor: AnchorState,
    canvasW: number,
    canvasH: number,
    noiseT: number
  ): KiteState;
  ```

- [ ] **Step 1: Write failing noise test**

```ts
// src/simulation/__tests__/noise.test.ts
import { valueNoise } from '../noise';

test('valueNoise returns value in [-1, 1]', () => {
  for (let t = 0; t < 100; t += 0.1) {
    const v = valueNoise(t);
    expect(v).toBeGreaterThanOrEqual(-1);
    expect(v).toBeLessThanOrEqual(1);
  }
});

test('valueNoise is deterministic', () => {
  expect(valueNoise(1.5)).toBe(valueNoise(1.5));
});
```

- [ ] **Step 2: Run to confirm fail**

```bash
npx vitest run src/simulation/__tests__/noise.test.ts
```
Expected: FAIL — cannot find module

- [ ] **Step 3: Implement valueNoise**

```ts
// src/simulation/noise.ts
// Simple value noise: hash-based smooth interpolation
const P: number[] = [];
for (let i = 0; i < 256; i++) P[i] = i;
for (let i = 255; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [P[i], P[j]] = [P[j], P[i]];
}
const perm = [...P, ...P];

function fade(t: number): number { return t * t * t * (t * (t * 6 - 15) + 10); }
function lerp(a: number, b: number, t: number): number { return a + t * (b - a); }

export function valueNoise(t: number): number {
  const i = Math.floor(t) & 255;
  const f = t - Math.floor(t);
  const a = (perm[i] / 128) - 1;
  const b = (perm[i + 1] / 128) - 1;
  return lerp(a, b, fade(f));
}
```

- [ ] **Step 4: Run to confirm pass**

```bash
npx vitest run src/simulation/__tests__/noise.test.ts
```
Expected: PASS

- [ ] **Step 5: Write failing physics tests**

```ts
// src/simulation/__tests__/physics.test.ts
import { tickPhysics } from '../physics';
import type { KiteState, WindState, AnchorState } from '../../types';

const defaultKite: KiteState = {
  pos: { x: 400, y: 200 },
  vel: { x: 0, y: 0 },
  angle: 0,
  stringLength: 300,
};
const defaultWind: WindState = { direction: -Math.PI / 4, strength: 0.5, turbulence: false };
const defaultAnchor: AnchorState = { x: 400 };

test('tickPhysics returns a KiteState', () => {
  const result = tickPhysics(defaultKite, defaultWind, defaultAnchor, 800, 600, 0);
  expect(result).toHaveProperty('pos');
  expect(result).toHaveProperty('vel');
  expect(result).toHaveProperty('angle');
  expect(result).toHaveProperty('stringLength');
});

test('tickPhysics clamps position to canvas bounds', () => {
  const offscreen: KiteState = { ...defaultKite, pos: { x: -100, y: -100 } };
  const result = tickPhysics(offscreen, defaultWind, defaultAnchor, 800, 600, 0);
  expect(result.pos.x).toBeGreaterThanOrEqual(0);
  expect(result.pos.y).toBeGreaterThanOrEqual(0);
});

test('tickPhysics enforces string length constraint', () => {
  const farKite: KiteState = { ...defaultKite, pos: { x: 3000, y: 3000 }, stringLength: 300 };
  const result = tickPhysics(farKite, defaultWind, defaultAnchor, 800, 600, 0);
  const anchorY = 600 * 0.9;
  const dx = result.pos.x - defaultAnchor.x;
  const dy = result.pos.y - anchorY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  // After tension, distance should be pulled toward stringLength
  expect(dist).toBeLessThan(3000);
});

test('tickPhysics does not produce NaN', () => {
  const result = tickPhysics(defaultKite, defaultWind, defaultAnchor, 800, 600, 0);
  expect(isNaN(result.pos.x)).toBe(false);
  expect(isNaN(result.pos.y)).toBe(false);
  expect(isNaN(result.vel.x)).toBe(false);
  expect(isNaN(result.vel.y)).toBe(false);
});
```

- [ ] **Step 6: Run to confirm fail**

```bash
npx vitest run src/simulation/__tests__/physics.test.ts
```
Expected: FAIL — cannot find module

- [ ] **Step 7: Implement tickPhysics**

```ts
// src/simulation/physics.ts
import type { KiteState, WindState, AnchorState } from '../types';
import { valueNoise } from './noise';

const WIND_FORCE = 2.5;
const LIFT_FORCE = 1.8;
const DAMPING = 0.94;
const TENSION_STIFFNESS = 0.3;
const TURBULENCE_SCALE = 0.4;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function safeNum(v: number, fallback = 0): number {
  return isNaN(v) || !isFinite(v) ? fallback : v;
}

export function tickPhysics(
  kite: KiteState,
  wind: WindState,
  anchor: AnchorState,
  canvasW: number,
  canvasH: number,
  noiseT: number
): KiteState {
  const anchorY = canvasH * 0.9;

  // Wind direction with optional turbulence
  const turbOffset = wind.turbulence ? valueNoise(noiseT) * TURBULENCE_SCALE : 0;
  const wDir = wind.direction + turbOffset;
  const wStr = wind.strength;

  // Wind force
  const windFx = Math.cos(wDir) * wStr * WIND_FORCE;
  const windFy = Math.sin(wDir) * wStr * WIND_FORCE;

  // Lift (perpendicular to wind, upward component)
  const liftFx = -Math.sin(wDir) * wStr * LIFT_FORCE * 0.3;
  const liftFy = -Math.abs(Math.cos(wDir)) * wStr * LIFT_FORCE;

  // Apply forces to velocity
  let vx = kite.vel.x + windFx + liftFx;
  let vy = kite.vel.y + windFy + liftFy;

  // Damping
  vx *= DAMPING;
  vy *= DAMPING;

  // Update position
  let px = kite.pos.x + vx;
  let py = kite.pos.y + vy;

  // String tension
  const dx = px - anchor.x;
  const dy = py - anchorY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist > kite.stringLength) {
    const overshoot = dist - kite.stringLength;
    const nx = dx / dist;
    const ny = dy / dist;
    const tensionForce = overshoot * TENSION_STIFFNESS;
    px -= nx * tensionForce;
    py -= ny * tensionForce;
    vx -= nx * tensionForce * 0.5;
    vy -= ny * tensionForce * 0.5;
  }

  // Clamp to canvas bounds
  px = clamp(px, 0, canvasW);
  py = clamp(py, 0, canvasH);
  vx = clamp(vx, -20, 20);
  vy = clamp(vy, -20, 20);

  // NaN guard
  px = safeNum(px, canvasW / 2);
  py = safeNum(py, canvasH / 4);
  vx = safeNum(vx);
  vy = safeNum(vy);

  // Angle: face velocity direction
  const speed = Math.sqrt(vx * vx + vy * vy);
  const angle = speed > 0.1 ? Math.atan2(vy, vx) : kite.angle;

  return {
    pos: { x: px, y: py },
    vel: { x: vx, y: vy },
    angle: safeNum(angle, kite.angle),
    stringLength: kite.stringLength,
  };
}
```

- [ ] **Step 8: Run to confirm pass**

```bash
npx vitest run src/simulation/__tests__/physics.test.ts
```
Expected: all 4 tests PASS

- [ ] **Step 9: Commit**

```bash
git add src/simulation/
git commit -m "feat: add noise and physics simulation modules"
```

---

### Task 3: Renderer Modules

**Files:**
- Create: `src/renderer/drawBackground.ts`
- Create: `src/renderer/drawString.ts`
- Create: `src/renderer/drawKite.ts`
- Create: `src/renderer/drawTail.ts`
- Create: `src/renderer/drawHUD.ts`

**Interfaces:**
- Consumes: `Vec2, KiteState, WindState, AnchorState, CloudState` from `src/types.ts`
- Produces:
  ```ts
  // drawBackground.ts
  export function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, clouds: CloudState[]): void;

  // drawString.ts
  export function drawString(ctx: CanvasRenderingContext2D, anchor: { x: number; y: number }, kitePos: Vec2, stringLength: number): void;

  // drawKite.ts
  export function drawKite(ctx: CanvasRenderingContext2D, pos: Vec2, angle: number): void;

  // drawTail.ts
  export function drawTail(ctx: CanvasRenderingContext2D, segments: Vec2[]): void;

  // drawHUD.ts
  export function drawHUD(ctx: CanvasRenderingContext2D, wind: WindState, kite: KiteState, anchor: { x: number; y: number }, w: number): void;
  ```

- [ ] **Step 1: Implement drawBackground**

```ts
// src/renderer/drawBackground.ts
import type { CloudState } from '../types';

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clouds: CloudState[]
): void {
  // Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#1a2a4a');
  grad.addColorStop(1, '#87ceeb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Clouds
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  for (const cloud of clouds) {
    ctx.beginPath();
    ctx.ellipse(cloud.x, cloud.y, cloud.rx, cloud.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cloud.x + cloud.rx * 0.6, cloud.y - cloud.ry * 0.3, cloud.rx * 0.7, cloud.ry * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cloud.x - cloud.rx * 0.5, cloud.y - cloud.ry * 0.2, cloud.rx * 0.6, cloud.ry * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
```

- [ ] **Step 2: Implement drawString**

```ts
// src/renderer/drawString.ts
import type { Vec2 } from '../types';

export function drawString(
  ctx: CanvasRenderingContext2D,
  anchor: { x: number; y: number },
  kitePos: Vec2,
  stringLength: number
): void {
  const sag = stringLength * 0.1;
  const midX = (anchor.x + kitePos.x) / 2;
  const midY = (anchor.y + kitePos.y) / 2 + sag;

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(anchor.x, anchor.y);
  ctx.quadraticCurveTo(midX, midY, kitePos.x, kitePos.y);
  ctx.stroke();
  ctx.restore();
}
```

- [ ] **Step 3: Implement drawKite**

```ts
// src/renderer/drawKite.ts
import type { Vec2 } from '../types';

const KITE_W = 36;
const KITE_H = 50;
const COLOR_A = '#e63946';
const COLOR_B = '#f4d35e';

export function drawKite(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  angle: number
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(angle + Math.PI / 2); // nose points in velocity direction

  // Diamond points (relative to center)
  const top    = { x: 0,         y: -KITE_H / 2 };
  const right  = { x: KITE_W / 2, y: 0 };
  const bottom = { x: 0,         y: KITE_H / 2 };
  const left   = { x: -KITE_W / 2, y: 0 };

  // Top-right quadrant
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = COLOR_A;
  ctx.fill();

  // Bottom-right quadrant
  ctx.beginPath();
  ctx.moveTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = COLOR_B;
  ctx.fill();

  // Bottom-left quadrant
  ctx.beginPath();
  ctx.moveTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = COLOR_A;
  ctx.fill();

  // Top-left quadrant
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(top.x, top.y);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = COLOR_B;
  ctx.fill();

  // Outline
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Cross braces
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y); ctx.lineTo(bottom.x, bottom.y);
  ctx.moveTo(left.x, left.y); ctx.lineTo(right.x, right.y);
  ctx.stroke();

  ctx.restore();
}
```

- [ ] **Step 4: Implement drawTail**

```ts
// src/renderer/drawTail.ts
import type { Vec2 } from '../types';

const SEGMENT_COUNT = 12;

export function drawTail(
  ctx: CanvasRenderingContext2D,
  segments: Vec2[]
): void {
  if (segments.length < 2) return;

  ctx.save();
  for (let i = 0; i < segments.length - 1; i++) {
    const t = i / (segments.length - 1); // 0 at kite, 1 at tip
    const width = 8 * (1 - t) + 1 * t;
    const alpha = 0.9 - t * 0.5;

    const a = segments[i];
    const b = segments[i + 1];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

    ctx.strokeStyle = `rgba(255, 180, 50, ${alpha})`;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mid.x, mid.y, b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}
```

- [ ] **Step 5: Implement drawHUD**

```ts
// src/renderer/drawHUD.ts
import type { WindState, KiteState } from '../types';

export function drawHUD(
  ctx: CanvasRenderingContext2D,
  wind: WindState,
  kite: KiteState,
  anchor: { x: number; y: number },
  w: number
): void {
  ctx.save();
  ctx.font = '13px monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'right';

  const dx = kite.pos.x - anchor.x;
  const dy = kite.pos.y - anchor.y;
  const altitude = Math.round(Math.sqrt(dx * dx + dy * dy));

  ctx.fillText(`Wind: ${Math.round(wind.strength * 100)}%`, w - 16, 24);
  ctx.fillText(`String: ${Math.round(kite.stringLength)}px`, w - 16, 42);
  ctx.fillText(`Altitude: ${altitude}px`, w - 16, 60);
  ctx.fillText(`Turbulence: ${wind.turbulence ? 'ON' : 'OFF'}`, w - 16, 78);

  // Wind direction arrow
  const arrowX = w - 16;
  const arrowY = 110;
  const arrowLen = 20;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(arrowX, arrowY);
  ctx.lineTo(
    arrowX + Math.cos(wind.direction) * arrowLen,
    arrowY + Math.sin(wind.direction) * arrowLen
  );
  ctx.stroke();

  // Arrowhead
  const headAngle = wind.direction;
  const hx = arrowX + Math.cos(headAngle) * arrowLen;
  const hy = arrowY + Math.sin(headAngle) * arrowLen;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - Math.cos(headAngle - 0.4) * 7, hy - Math.sin(headAngle - 0.4) * 7);
  ctx.lineTo(hx - Math.cos(headAngle + 0.4) * 7, hy - Math.sin(headAngle + 0.4) * 7);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();

  // Wind strength bar
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(w - 90, 96, 70, 8);
  ctx.fillStyle = 'rgba(100,200,255,0.9)';
  ctx.fillRect(w - 90, 96, 70 * wind.strength, 8);

  ctx.restore();
}
```

- [ ] **Step 6: Commit**

```bash
git add src/renderer/
git commit -m "feat: add all renderer modules (background, string, kite, tail, HUD)"
```

---

### Task 4: Physics Hook & Tail Segments

**Files:**
- Create: `src/hooks/useKitePhysics.ts`

**Interfaces:**
- Consumes:
  - `tickPhysics(kite, wind, anchor, canvasW, canvasH, noiseT): KiteState` from `src/simulation/physics.ts`
  - `valueNoise(t): number` from `src/simulation/noise.ts`
  - `KiteState, WindState, AnchorState, CloudState, Vec2` from `src/types.ts`
- Produces:
  ```ts
  export function useKitePhysics(canvasW: number, canvasH: number): {
    kite: KiteState;
    wind: WindState;
    anchor: AnchorState;
    tailSegments: Vec2[];
    clouds: CloudState[];
    setAnchorX: (x: number) => void;
    adjustStringLength: (delta: number) => void;
    adjustWindDirection: (delta: number) => void;
    adjustWindStrength: (delta: number) => void;
    toggleTurbulence: () => void;
  };
  ```

- [ ] **Step 1: Implement useKitePhysics**

```ts
// src/hooks/useKitePhysics.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KiteState, WindState, AnchorState, CloudState, Vec2 } from '../types';
import { tickPhysics } from '../simulation/physics';
import { valueNoise } from '../simulation/noise';

const TAIL_SEGMENTS = 12;
const TAIL_SPRING = 0.25;

function initClouds(w: number, h: number): CloudState[] {
  return Array.from({ length: 7 }, (_, i) => ({
    x: (w / 7) * i + Math.random() * 80,
    y: h * 0.05 + Math.random() * h * 0.2,
    rx: 60 + Math.random() * 60,
    ry: 25 + Math.random() * 20,
    speed: 0.1 + Math.random() * 0.2,
  }));
}

export function useKitePhysics(canvasW: number, canvasH: number) {
  const [kite, setKite] = useState<KiteState>({
    pos: { x: canvasW / 2, y: canvasH * 0.3 },
    vel: { x: 0, y: 0 },
    angle: 0,
    stringLength: 280,
  });
  const [wind, setWind] = useState<WindState>({
    direction: -Math.PI / 4,
    strength: 0.5,
    turbulence: false,
  });
  const [anchor, setAnchor] = useState<AnchorState>({ x: canvasW / 2 });
  const [tailSegments, setTailSegments] = useState<Vec2[]>(() =>
    Array.from({ length: TAIL_SEGMENTS }, () => ({ x: canvasW / 2, y: canvasH * 0.3 }))
  );
  const [clouds, setClouds] = useState<CloudState[]>(() => initClouds(canvasW, canvasH));

  const noiseT = useRef(0);
  const kiteRef = useRef(kite);
  const windRef = useRef(wind);
  const anchorRef = useRef(anchor);
  const tailRef = useRef(tailSegments);

  kiteRef.current = kite;
  windRef.current = wind;
  anchorRef.current = anchor;
  tailRef.current = tailSegments;

  useEffect(() => {
    let rafId: number;
    const tick = () => {
      noiseT.current += 0.005;
      const nextKite = tickPhysics(
        kiteRef.current,
        windRef.current,
        anchorRef.current,
        canvasW,
        canvasH,
        noiseT.current
      );
      setKite(nextKite);

      // Update tail segments (spring chain)
      const prev = tailRef.current;
      const next: Vec2[] = [{ x: nextKite.pos.x, y: nextKite.pos.y }];
      for (let i = 1; i < TAIL_SEGMENTS; i++) {
        next.push({
          x: prev[i].x + (next[i - 1].x - prev[i].x) * TAIL_SPRING,
          y: prev[i].y + (next[i - 1].y - prev[i].y) * TAIL_SPRING,
        });
      }
      setTailSegments(next);

      // Drift clouds
      setClouds(cs =>
        cs.map(c => ({
          ...c,
          x: c.x - c.speed,
          ...(c.x + c.rx < 0 ? { x: canvasW + c.rx } : {}),
        }))
      );

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [canvasW, canvasH]);

  const setAnchorX = useCallback((x: number) => {
    setAnchor({ x: Math.max(0, Math.min(canvasW, x)) });
  }, [canvasW]);

  const adjustStringLength = useCallback((delta: number) => {
    const diagonal = Math.sqrt(canvasW * canvasW + canvasH * canvasH);
    setKite(k => ({
      ...k,
      stringLength: Math.max(80, Math.min(diagonal, k.stringLength + delta)),
    }));
  }, [canvasW, canvasH]);

  const adjustWindDirection = useCallback((delta: number) => {
    setWind(w => ({ ...w, direction: w.direction + delta }));
  }, []);

  const adjustWindStrength = useCallback((delta: number) => {
    setWind(w => ({ ...w, strength: Math.max(0, Math.min(1, w.strength + delta)) }));
  }, []);

  const toggleTurbulence = useCallback(() => {
    setWind(w => ({ ...w, turbulence: !w.turbulence }));
  }, []);

  return { kite, wind, anchor, tailSegments, clouds, setAnchorX, adjustStringLength, adjustWindDirection, adjustWindStrength, toggleTurbulence };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/useKitePhysics.ts
git commit -m "feat: add useKitePhysics hook with RAF loop and tail spring chain"
```

---

### Task 5: Controls Hook

**Files:**
- Create: `src/hooks/useControls.ts`

**Interfaces:**
- Consumes:
  ```ts
  // callbacks passed in from KiteCanvas
  setAnchorX: (x: number) => void;
  adjustStringLength: (delta: number) => void;
  adjustWindDirection: (delta: number) => void;
  adjustWindStrength: (delta: number) => void;
  toggleTurbulence: () => void;
  ```
- Produces:
  ```ts
  export function useControls(
    canvasRef: React.RefObject<HTMLCanvasElement | null>,
    callbacks: {
      setAnchorX: (x: number) => void;
      adjustStringLength: (delta: number) => void;
      adjustWindDirection: (delta: number) => void;
      adjustWindStrength: (delta: number) => void;
      toggleTurbulence: () => void;
    }
  ): void;
  ```

- [ ] **Step 1: Implement useControls**

```ts
// src/hooks/useControls.ts
import { useEffect, useRef } from 'react';

interface Callbacks {
  setAnchorX: (x: number) => void;
  adjustStringLength: (delta: number) => void;
  adjustWindDirection: (delta: number) => void;
  adjustWindStrength: (delta: number) => void;
  toggleTurbulence: () => void;
}

export function useControls(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  callbacks: Callbacks
): void {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const dragging = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onMouseDown = (e: MouseEvent) => { dragging.current = true; cbRef.current.setAnchorX(e.clientX); };
    const onMouseMove = (e: MouseEvent) => { if (dragging.current) cbRef.current.setAnchorX(e.clientX); };
    const onMouseUp = () => { dragging.current = false; };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cbRef.current.adjustStringLength(e.deltaY > 0 ? 10 : -10);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowLeft':  cbRef.current.adjustWindDirection(-0.05); break;
        case 'ArrowRight': cbRef.current.adjustWindDirection(0.05);  break;
        case 'ArrowUp':    cbRef.current.adjustWindStrength(0.05);   break;
        case 'ArrowDown':  cbRef.current.adjustWindStrength(-0.05);  break;
        case ' ':          e.preventDefault(); cbRef.current.toggleTurbulence(); break;
      }
    };

    // Touch support
    const onTouchStart = (e: TouchEvent) => { dragging.current = true; cbRef.current.setAnchorX(e.touches[0].clientX); };
    const onTouchMove  = (e: TouchEvent) => { if (dragging.current) cbRef.current.setAnchorX(e.touches[0].clientX); };
    const onTouchEnd   = () => { dragging.current = false; };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('touchstart', onTouchStart);
    canvas.addEventListener('touchmove', onTouchMove);
    canvas.addEventListener('touchend', onTouchEnd);

    return () => {
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
    };
  }, [canvasRef]);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/useControls.ts
git commit -m "feat: add useControls hook (mouse, keyboard, touch)"
```

---

### Task 6: KiteCanvas Component — Wire Everything Together

**Files:**
- Modify: `src/components/KiteCanvas.tsx`

**Interfaces:**
- Consumes:
  - `useKitePhysics(canvasW, canvasH)` from `src/hooks/useKitePhysics.ts`
  - `useControls(canvasRef, callbacks)` from `src/hooks/useControls.ts`
  - `drawBackground(ctx, w, h, clouds)` from `src/renderer/drawBackground.ts`
  - `drawString(ctx, anchor, kitePos, stringLength)` from `src/renderer/drawString.ts`
  - `drawKite(ctx, pos, angle)` from `src/renderer/drawKite.ts`
  - `drawTail(ctx, segments)` from `src/renderer/drawTail.ts`
  - `drawHUD(ctx, wind, kite, anchor, w)` from `src/renderer/drawHUD.ts`

- [ ] **Step 1: Replace KiteCanvas placeholder with full implementation**

```tsx
// src/components/KiteCanvas.tsx
import { useEffect, useRef, useState } from 'react';
import { useKitePhysics } from '../hooks/useKitePhysics';
import { useControls } from '../hooks/useControls';
import { drawBackground } from '../renderer/drawBackground';
import { drawString } from '../renderer/drawString';
import { drawKite } from '../renderer/drawKite';
import { drawTail } from '../renderer/drawTail';
import { drawHUD } from '../renderer/drawHUD';

export default function KiteCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  // ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      setSize({ w: Math.floor(width), h: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const physics = useKitePhysics(size.w, size.h);

  useControls(canvasRef, {
    setAnchorX: physics.setAnchorX,
    adjustStringLength: physics.adjustStringLength,
    adjustWindDirection: physics.adjustWindDirection,
    adjustWindStrength: physics.adjustWindStrength,
    toggleTurbulence: physics.toggleTurbulence,
  });

  // Render frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = size.w;
    canvas.height = size.h;

    const anchorPos = { x: physics.anchor.x, y: size.h * 0.9 };

    drawBackground(ctx, size.w, size.h, physics.clouds);
    drawString(ctx, anchorPos, physics.kite.pos, physics.kite.stringLength);
    drawTail(ctx, physics.tailSegments);
    drawKite(ctx, physics.kite.pos, physics.kite.angle);
    drawHUD(ctx, physics.wind, physics.kite, anchorPos, size.w);

    // Anchor icon (simple person silhouette)
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(anchorPos.x, anchorPos.y - 12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(anchorPos.x - 6, anchorPos.y - 5, 12, 16);
    ctx.restore();
  }, [physics.kite, physics.wind, physics.anchor, physics.tailSegments, physics.clouds, size]);

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%' }}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', cursor: 'grab' }}
      />
    </div>
  );
}
```

- [ ] **Step 2: Start dev server and verify simulation runs**

```bash
npm run dev
```

Expected: browser shows sky gradient, kite flying, tail trailing, string from anchor to kite, HUD in top-right. Mouse drag moves anchor, arrow keys change wind, scroll reels string, space toggles turbulence.

- [ ] **Step 3: Commit**

```bash
git add src/components/KiteCanvas.tsx
git commit -m "feat: wire KiteCanvas with physics, controls, and all renderers"
```

---

### Task 7: Final Polish & README

**Files:**
- Modify: `src/App.css`
- Create: `README.md`

- [ ] **Step 1: Add keyboard shortcut hint overlay on canvas**

Add to `drawHUD` in `src/renderer/drawHUD.ts` — append below the existing HUD:

```ts
// Add at the bottom of drawHUD, before ctx.restore()
ctx.font = '11px monospace';
ctx.fillStyle = 'rgba(255,255,255,0.4)';
ctx.textAlign = 'left';
ctx.fillText('← → Wind dir  ↑ ↓ Wind str  Scroll: string  Space: turbulence', 16, h - 16);
```

Note: `drawHUD` signature needs `h: number` added as last param:
```ts
export function drawHUD(
  ctx: CanvasRenderingContext2D,
  wind: WindState,
  kite: KiteState,
  anchor: { x: number; y: number },
  w: number,
  h: number   // add this
): void
```
Update the call in `KiteCanvas.tsx`:
```ts
drawHUD(ctx, physics.wind, physics.kite, anchorPos, size.w, size.h);
```

- [ ] **Step 2: Write README**

```md
# Kite Simulation

Physics-based interactive kite simulation built with React + TypeScript + HTML5 Canvas.

## Controls

| Input | Action |
|-------|--------|
| Mouse drag | Move anchor left/right |
| Scroll | Reel string in/out |
| ← → | Wind direction |
| ↑ ↓ | Wind strength |
| Space | Toggle turbulence |
| Touch drag | Move anchor (mobile) |

## Run

\`\`\`bash
npm install
npm run dev
\`\`\`

## Test

\`\`\`bash
npx vitest run
\`\`\`
```

- [ ] **Step 3: Run all tests**

```bash
npx vitest run
```
Expected: all tests pass (noise × 2, physics × 4).

- [ ] **Step 4: Final commit**

```bash
git add .
git commit -m "feat: add controls hint HUD and README"
```
