# Kite Simulation — Design Spec

**Date:** 2026-10-14  
**Author:** cavadjava

---

## Overview

A physics-based interactive kite simulation with decorative animated visuals. Built as a standalone new repository using React + TypeScript + HTML5 Canvas API. No heavy physics library or 3D engine — all simulation runs in a custom `requestAnimationFrame` loop.

---

## Architecture

Single-page React app scaffolded with Vite + TypeScript.

```
src/
  App.tsx                  # Root, mounts KiteCanvas full-viewport
  components/
    KiteCanvas.tsx         # Canvas element, wires physics + controls + renderer
  hooks/
    useKitePhysics.ts      # Simulation state + physics tick
    useControls.ts         # Mouse, keyboard, touch input
  simulation/
    physics.ts             # Force calculations (wind, lift, drag, tension)
    noise.ts               # Simple Perlin/value noise for wind turbulence
  renderer/
    drawKite.ts            # Kite diamond shape + rotation
    drawTail.ts            # Bezier ribbon tail segments
    drawString.ts          # Sagging string line
    drawBackground.ts      # Sky gradient + drifting clouds
    drawHUD.ts             # Wind indicator arrow + stats overlay
  types.ts                 # Shared types: Vec2, KiteState, WindState
```

One `<canvas>` fills the viewport. No DOM elements over the canvas except the HUD (drawn on canvas itself).

---

## Physics Model

### State

```ts
type KiteState = {
  pos: Vec2;        // world position
  vel: Vec2;        // velocity
  angle: number;    // facing direction (radians)
  stringLength: number; // current max string length (px)
}

type WindState = {
  direction: number;  // radians
  strength: number;   // 0–1 normalized
  turbulence: boolean;
}
```

### Forces (per frame)

Each `requestAnimationFrame` tick applies:

1. **Wind force** — `direction + noise offset` × `strength` pushes kite position
2. **Lift** — perpendicular to wind direction, proportional to wind strength, keeps kite airborne
3. **Drag** — velocity × damping coefficient (0.92–0.97) slows kite each frame
4. **String tension** — if distance(kite, anchor) > stringLength, apply restoring force toward anchor; strength proportional to overshoot

Wind direction shifts slowly each frame via Perlin noise when turbulence is on.

### Boundaries

Kite is clamped to canvas bounds. String has a minimum length of 80px and maximum of canvas diagonal.

---

## Visuals

### Sky Background
- Vertical linear gradient: deep blue `#1a2a4a` at top → light horizon `#87ceeb`
- 5–8 cloud patches drawn as overlapping white ellipses, drift left at a slow constant speed, wrap around

### Kite
- Diamond shape: 4 points relative to center, drawn with `ctx.beginPath` + lines
- Colored in 4 quadrants (two colors alternating)
- Rotates to face velocity direction each frame
- Tilts ±15° based on wind angle offset

### Tail
- 12 segments, each a small offset from the previous
- Drawn as a quadratic bezier ribbon
- Segment positions lag behind kite position with a spring (each segment chases the one ahead)
- Width tapers from 8px at kite end to 1px at tip

### String
- Single quadratic bezier from anchor to kite
- Control point sags downward by `stringLength * 0.1`
- Color: `rgba(255,255,255,0.6)`, lineWidth 1.5

### Anchor
- Small hand/person icon drawn at anchor position (bottom-center by default)
- Moves horizontally with mouse drag, clamped to bottom 10% of canvas

### HUD (drawn on canvas)
- Wind direction arrow — top-right corner, rotates with wind direction
- Wind strength bar — next to arrow
- String length (px) — text label
- Kite altitude — distance from anchor, in canvas units

---

## Controls

| Input | Action |
|-------|--------|
| Mouse drag (horizontal) | Move anchor left/right |
| Mouse scroll | Reel string in (scroll up) / out (scroll down) |
| Arrow Left / Right | Nudge wind direction |
| Arrow Up | Increase wind strength |
| Arrow Down | Decrease wind strength |
| Space | Toggle wind turbulence on/off |
| Touch drag | Same as mouse drag (mobile) |

---

## Error Handling

- Canvas resize: `ResizeObserver` on the container resets canvas width/height and re-centers anchor
- Physics NaN guard: clamp velocity and position each frame to prevent runaway values
- No network calls, no persistence — pure in-memory simulation

---

## Out of Scope

- Multiplayer / shared state
- Sound effects
- Saving/loading sessions
- Multiple kites
