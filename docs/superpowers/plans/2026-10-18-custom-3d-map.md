# Custom 3D Map Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `teslahubs.mapbox/own/` qovluğunda Next.js + Three.js ilə sıfırdan 3D/2D Bakı xəritəsi qur — OSM lokal GeoJSON, xarici xəritə API-sı yoxdur.

**Architecture:** `public/data/baku.geojson` lokal fayldan fetch edilir, `geoParser` binalar/küçələri ayırır, `useMapProjection` lon/lat → Three.js x/z çevirir, react-three-fiber `Canvas` içində `BuildingLayer` + `RoadLayer` + `GroundPlane` render edir. 2D/3D keçidi kamera növü dəyişməklə həyata keçirilir (PerspectiveCamera ↔ OrthographicCamera).

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, `@react-three/fiber`, `@react-three/drei`, `three`

## Global Constraints

- Next.js 16, React 19, TypeScript — qonşu `mapbox/` layihəsi ilə eyni versiyalar
- Tailwind CSS 4 (`@tailwindcss/turbopack` loader ilə)
- Three.js r3f `Canvas` yalnız client-side render edilir (`'use client'`)
- Bakı mərkəzi bbox: lon 49.7–50.1, lat 40.3–40.5
- Proyeksiya mərkəzi: `{ lon: 49.85, lat: 40.41 }`, scale: `100000`
- Bina rəngi: `#d0cfc9`, küçə rəngi: `#888888`, zəmin rəngi: `#a8c090`
- `building:levels` varsa: hündürlük = levels × 3; yoxdursa: default 3m
- GeoJSON faylı: `public/data/baku.geojson`
- Data hazırlıq skripti: `scripts/prepare-data.sh`

---

## File Map

```
teslahubs.mapbox/own/
├── package.json
├── next.config.ts
├── tsconfig.json
├── tailwind.config.ts          (yeni)
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── components/
│   ├── MapCanvas.tsx           ← r3f Canvas + kamera seçimi
│   ├── BuildingLayer.tsx       ← bina ekstruziyaları
│   ├── RoadLayer.tsx           ← küçə LineSegments
│   ├── GroundPlane.tsx         ← zəmin plane
│   ├── MapControls.tsx         ← OrbitControls wrapper
│   └── ToggleButton.tsx        ← 2D/3D keçid düyməsi
├── hooks/
│   └── useGeoJSON.ts           ← GeoJSON fetch + parse
├── utils/
│   ├── projection.ts           ← lon/lat → x/z
│   └── geoParser.ts            ← GeoJSON → {buildings, roads}
├── public/
│   └── data/
│       └── baku.geojson        ← (skript ilə hazırlanır)
└── scripts/
    └── prepare-data.sh         ← OSM → GeoJSON çevirmə
```

---

### Task 1: Next.js layihəsi qurmaq + asılılıqlar

**Files:**
- Create: `teslahubs.mapbox/own/package.json`
- Create: `teslahubs.mapbox/own/next.config.ts`
- Create: `teslahubs.mapbox/own/tsconfig.json`
- Create: `teslahubs.mapbox/own/app/layout.tsx`
- Create: `teslahubs.mapbox/own/app/globals.css`
- Create: `teslahubs.mapbox/own/app/page.tsx`

**Interfaces:**
- Produces: işləyən Next.js dev server `localhost:3002`-də

- [ ] **Step 1: Layihə qovluğuna keç**

```bash
cd /Users/frontend/workspace/me-github/teslahubs.mapbox/own
```

- [ ] **Step 2: `package.json` yaz**

```json
{
  "name": "teslahubs.mapbox-own",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3002",
    "build": "next build",
    "start": "next start -p 3002",
    "lint": "eslint"
  },
  "dependencies": {
    "@react-three/drei": "^9.122.0",
    "@react-three/fiber": "^8.17.10",
    "next": "16.4.2",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "three": "^0.170.0"
  },
  "devDependencies": {
    "@tailwindcss/turbopack": "^4",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "@types/three": "^0.170.0",
    "typescript": "^5"
  }
}
```

- [ ] **Step 3: `next.config.ts` yaz**

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

- [ ] **Step 4: `tsconfig.json` yaz**

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*", "./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 5: `app/globals.css` yaz**

```css
@import "tailwindcss";

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
```

- [ ] **Step 6: `app/layout.tsx` yaz**

```tsx
import "./globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="az" className="h-full">
      <body className="h-full">{children}</body>
    </html>
  );
}
```

- [ ] **Step 7: `app/page.tsx` yaz (placeholder)**

```tsx
export default function Home() {
  return (
    <main className="h-full w-full bg-black flex items-center justify-center text-white">
      <p>Xəritə yüklənir...</p>
    </main>
  );
}
```

- [ ] **Step 8: Asılılıqları yüklə**

```bash
npm install
```

- [ ] **Step 9: Dev server işlədib yoxla**

```bash
npm run dev
```

Gözlənilən: `localhost:3002`-də "Xəritə yüklənir..." mətni görünür.

- [ ] **Step 10: Commit**

```bash
git add package.json next.config.ts tsconfig.json app/
git commit -m "feat(own): scaffold Next.js project with r3f dependencies"
```

---

### Task 2: Proyeksiya utils + GeoJSON parser

**Files:**
- Create: `teslahubs.mapbox/own/utils/projection.ts`
- Create: `teslahubs.mapbox/own/utils/geoParser.ts`

**Interfaces:**
- Produces:
  - `project(lon, lat): { x: number, z: number }` — `utils/projection.ts`
  - `ParsedMapData` type, `parseGeoJSON(geojson): ParsedMapData` — `utils/geoParser.ts`
  - `BuildingFeature`: `{ coords: [number,number][], height: number }`
  - `RoadFeature`: `{ coords: [number,number][], type: 'motorway'|'primary'|'residential'|'other' }`

- [ ] **Step 1: `utils/projection.ts` yaz**

```ts
const SCALE = 100000
const CENTER = { lon: 49.85, lat: 40.41 }

export function project(lon: number, lat: number): { x: number; z: number } {
  return {
    x: (lon - CENTER.lon) * SCALE,
    z: -(lat - CENTER.lat) * SCALE,
  }
}
```

- [ ] **Step 2: `utils/geoParser.ts` yaz**

```ts
import { project } from './projection'

export interface BuildingFeature {
  coords: [number, number][]
  height: number
}

export interface RoadFeature {
  coords: [number, number][]
  type: 'motorway' | 'primary' | 'residential' | 'other'
}

export interface ParsedMapData {
  buildings: BuildingFeature[]
  roads: RoadFeature[]
}

function classifyRoad(highway: string): RoadFeature['type'] {
  if (highway === 'motorway' || highway === 'trunk') return 'motorway'
  if (highway === 'primary' || highway === 'secondary') return 'primary'
  if (highway === 'residential' || highway === 'living_street') return 'residential'
  return 'other'
}

export function parseGeoJSON(geojson: GeoJSON.FeatureCollection): ParsedMapData {
  const buildings: BuildingFeature[] = []
  const roads: RoadFeature[] = []

  for (const feature of geojson.features) {
    if (!feature.geometry) continue
    const props = feature.properties ?? {}

    if (
      feature.geometry.type === 'Polygon' &&
      (props['building'] || props['building:part'])
    ) {
      const ring = feature.geometry.coordinates[0]
      const coords = ring.map(([lon, lat]) => {
        const p = project(lon, lat)
        return [p.x, p.z] as [number, number]
      })
      const levels = Number(props['building:levels']) || 1
      buildings.push({ coords, height: levels * 3 })
    }

    if (
      feature.geometry.type === 'LineString' &&
      props['highway']
    ) {
      const coords = feature.geometry.coordinates.map(([lon, lat]) => {
        const p = project(lon, lat)
        return [p.x, p.z] as [number, number]
      })
      roads.push({ coords, type: classifyRoad(props['highway']) })
    }
  }

  return { buildings, roads }
}
```

- [ ] **Step 3: `@types/geojson` yüklə**

```bash
npm install -D @types/geojson
```

- [ ] **Step 4: TypeScript yoxla**

```bash
npx tsc --noEmit
```

Gözlənilən: xəta yoxdur.

- [ ] **Step 5: Commit**

```bash
git add utils/ package.json package-lock.json
git commit -m "feat(own): add projection utils and GeoJSON parser"
```

---

### Task 3: GeoJSON data hazırlığı + `useGeoJSON` hook

**Files:**
- Create: `teslahubs.mapbox/own/scripts/prepare-data.sh`
- Create: `teslahubs.mapbox/own/public/data/.gitkeep`
- Create: `teslahubs.mapbox/own/hooks/useGeoJSON.ts`

**Interfaces:**
- Consumes: `parseGeoJSON(geojson): ParsedMapData` — `utils/geoParser.ts`
- Produces: `useGeoJSON(): { data: ParsedMapData | null, loading: boolean, error: string | null }`

- [ ] **Step 1: Data qovluğu yarat**

```bash
mkdir -p public/data
touch public/data/.gitkeep
```

- [ ] **Step 2: `scripts/prepare-data.sh` yaz**

```bash
#!/bin/bash
# OSM Azərbaycan datasından Bakı GeoJSON hazırlayır.
# Tələblər: osmium (brew install osmium-tool), osmtogeojson (npm i -g osmtogeojson)

set -e

BBOX="49.7,40.3,50.1,40.5"
PBF_URL="https://download.geofabrik.de/asia/azerbaijan-latest.osm.pbf"
RAW_PBF="/tmp/azerbaijan-latest.osm.pbf"
BAKU_PBF="/tmp/baku.osm.pbf"
OUT="public/data/baku.geojson"

echo "Azərbaycan PBF yüklənir..."
wget -O "$RAW_PBF" "$PBF_URL"

echo "Bakı bbox kəsilir..."
osmium extract --bbox="$BBOX" "$RAW_PBF" -o "$BAKU_PBF" --overwrite

echo "GeoJSON çevrilir..."
osmtogeojson "$BAKU_PBF" > "$OUT"

echo "Hazırdır: $OUT ($(du -sh $OUT | cut -f1))"
```

- [ ] **Step 3: Skripti icra edilə bilən et**

```bash
chmod +x scripts/prepare-data.sh
```

- [ ] **Step 4: `baku.geojson` hazırla (əl ilə)**

Skripti işlət:
```bash
./scripts/prepare-data.sh
```

Əgər `osmium` yoxdursa: `brew install osmium-tool`
Əgər `osmtogeojson` yoxdursa: `npm install -g osmtogeojson`

Nəticə: `public/data/baku.geojson` yaranır (~5–15 MB).

- [ ] **Step 5: `hooks/useGeoJSON.ts` yaz**

```ts
'use client'

import { useEffect, useState } from 'react'
import { parseGeoJSON } from '@/utils/geoParser'
import type { ParsedMapData } from '@/utils/geoParser'

export function useGeoJSON() {
  const [data, setData] = useState<ParsedMapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/data/baku.geojson')
      .then((r) => {
        if (!r.ok) throw new Error(`GeoJSON yüklənmədi: ${r.status}`)
        return r.json()
      })
      .then((geojson) => {
        setData(parseGeoJSON(geojson))
        setLoading(false)
      })
      .catch((e: Error) => {
        setError(e.message)
        setLoading(false)
      })
  }, [])

  return { data, loading, error }
}
```

- [ ] **Step 6: TypeScript yoxla**

```bash
npx tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add scripts/ public/data/.gitkeep hooks/
git commit -m "feat(own): add data prep script and useGeoJSON hook"
```

---

### Task 4: GroundPlane + RoadLayer komponentləri

**Files:**
- Create: `teslahubs.mapbox/own/components/GroundPlane.tsx`
- Create: `teslahubs.mapbox/own/components/RoadLayer.tsx`

**Interfaces:**
- Consumes: `RoadFeature[]` — `utils/geoParser.ts`
- Produces:
  - `<GroundPlane />` — r3f mesh, props yoxdur
  - `<RoadLayer roads={RoadFeature[]} />` — r3f LineSegments

- [ ] **Step 1: `components/GroundPlane.tsx` yaz**

```tsx
'use client'

export default function GroundPlane() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[10000, 10000]} />
      <meshLambertMaterial color="#a8c090" />
    </mesh>
  )
}
```

- [ ] **Step 2: `components/RoadLayer.tsx` yaz**

```tsx
'use client'

import { useMemo } from 'react'
import * as THREE from 'three'
import type { RoadFeature } from '@/utils/geoParser'

interface Props {
  roads: RoadFeature[]
}

const ROAD_COLORS: Record<RoadFeature['type'], string> = {
  motorway: '#cccccc',
  primary: '#aaaaaa',
  residential: '#888888',
  other: '#777777',
}

export default function RoadLayer({ roads }: Props) {
  const linesByType = useMemo(() => {
    const map: Record<RoadFeature['type'], THREE.BufferGeometry> = {
      motorway: new THREE.BufferGeometry(),
      primary: new THREE.BufferGeometry(),
      residential: new THREE.BufferGeometry(),
      other: new THREE.BufferGeometry(),
    }

    const points: Record<RoadFeature['type'], number[]> = {
      motorway: [],
      primary: [],
      residential: [],
      other: [],
    }

    for (const road of roads) {
      const type = road.type
      for (let i = 0; i < road.coords.length - 1; i++) {
        const [x1, z1] = road.coords[i]
        const [x2, z2] = road.coords[i + 1]
        points[type].push(x1, 0.1, z1, x2, 0.1, z2)
      }
    }

    for (const type of Object.keys(map) as RoadFeature['type'][]) {
      map[type].setAttribute(
        'position',
        new THREE.Float32BufferAttribute(points[type], 3)
      )
    }

    return map
  }, [roads])

  return (
    <group>
      {(Object.keys(linesByType) as RoadFeature['type'][]).map((type) => (
        <lineSegments key={type} geometry={linesByType[type]}>
          <lineBasicMaterial color={ROAD_COLORS[type]} />
        </lineSegments>
      ))}
    </group>
  )
}
```

- [ ] **Step 3: TypeScript yoxla**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add components/GroundPlane.tsx components/RoadLayer.tsx
git commit -m "feat(own): add GroundPlane and RoadLayer components"
```

---

### Task 5: BuildingLayer komponenti

**Files:**
- Create: `teslahubs.mapbox/own/components/BuildingLayer.tsx`

**Interfaces:**
- Consumes: `BuildingFeature[]` — `utils/geoParser.ts`
- Produces: `<BuildingLayer buildings={BuildingFeature[]} />`

- [ ] **Step 1: `components/BuildingLayer.tsx` yaz**

```tsx
'use client'

import { useMemo } from 'react'
import * as THREE from 'three'
import type { BuildingFeature } from '@/utils/geoParser'

interface Props {
  buildings: BuildingFeature[]
}

export default function BuildingLayer({ buildings }: Props) {
  const meshes = useMemo(() => {
    return buildings.map((building, i) => {
      if (building.coords.length < 3) return null

      const shape = new THREE.Shape(
        building.coords.map(([x, z]) => new THREE.Vector2(x, z))
      )
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: building.height,
        bevelEnabled: false,
      })
      // ExtrudeGeometry Y-oxunda çəkir; XZ planına çevir
      geometry.rotateX(-Math.PI / 2)

      return { geometry, key: i }
    }).filter(Boolean) as { geometry: THREE.ExtrudeGeometry; key: number }[]
  }, [buildings])

  return (
    <group>
      {meshes.map(({ geometry, key }) => (
        <mesh key={key} geometry={geometry}>
          <meshLambertMaterial color="#d0cfc9" />
        </mesh>
      ))}
    </group>
  )
}
```

- [ ] **Step 2: TypeScript yoxla**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add components/BuildingLayer.tsx
git commit -m "feat(own): add BuildingLayer with ExtrudeGeometry"
```

---

### Task 6: MapControls + ToggleButton

**Files:**
- Create: `teslahubs.mapbox/own/components/MapControls.tsx`
- Create: `teslahubs.mapbox/own/components/ToggleButton.tsx`

**Interfaces:**
- Produces:
  - `<MapControls />` — `@react-three/drei` `OrbitControls` wrapper
  - `<ToggleButton is3D={boolean} onToggle={() => void} />`

- [ ] **Step 1: `components/MapControls.tsx` yaz**

```tsx
'use client'

import { OrbitControls } from '@react-three/drei'

interface Props {
  is3D: boolean
}

export default function MapControls({ is3D }: Props) {
  return (
    <OrbitControls
      enableRotate={is3D}
      enablePan
      enableZoom
      minDistance={50}
      maxDistance={5000}
      maxPolarAngle={is3D ? Math.PI / 2.2 : 0}
    />
  )
}
```

- [ ] **Step 2: `components/ToggleButton.tsx` yaz**

```tsx
'use client'

interface Props {
  is3D: boolean
  onToggle: () => void
}

export default function ToggleButton({ is3D, onToggle }: Props) {
  return (
    <button
      onClick={onToggle}
      className="absolute top-4 right-4 z-10 bg-white text-black px-4 py-2 rounded shadow font-medium hover:bg-gray-100 transition"
    >
      {is3D ? '2D Görünüş' : '3D Görünüş'}
    </button>
  )
}
```

- [ ] **Step 3: TypeScript yoxla**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add components/MapControls.tsx components/ToggleButton.tsx
git commit -m "feat(own): add MapControls and ToggleButton components"
```

---

### Task 7: MapCanvas — hər şeyi birləşdir

**Files:**
- Create: `teslahubs.mapbox/own/components/MapCanvas.tsx`
- Modify: `teslahubs.mapbox/own/app/page.tsx`

**Interfaces:**
- Consumes:
  - `useGeoJSON(): { data, loading, error }` — `hooks/useGeoJSON.ts`
  - `<BuildingLayer buildings={BuildingFeature[]} />`
  - `<RoadLayer roads={RoadFeature[]} />`
  - `<GroundPlane />`
  - `<MapControls is3D={boolean} />`
  - `<ToggleButton is3D={boolean} onToggle={() => void} />`
- Produces: `<MapCanvas />` — tam xəritə komponenti

- [ ] **Step 1: `components/MapCanvas.tsx` yaz**

```tsx
'use client'

import { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import BuildingLayer from './BuildingLayer'
import RoadLayer from './RoadLayer'
import GroundPlane from './GroundPlane'
import MapControls from './MapControls'
import ToggleButton from './ToggleButton'
import { useGeoJSON } from '@/hooks/useGeoJSON'

export default function MapCanvas() {
  const [is3D, setIs3D] = useState(true)
  const { data, loading, error } = useGeoJSON()

  if (loading) {
    return (
      <div className="h-full w-full bg-black flex items-center justify-center text-white">
        GeoJSON yüklənir...
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="h-full w-full bg-black flex items-center justify-center text-red-400">
        Xəta: {error ?? 'data yoxdur'}
      </div>
    )
  }

  const cameraProps = is3D
    ? { position: [0, 800, 800] as [number, number, number], fov: 45 }
    : { position: [0, 2000, 0] as [number, number, number], fov: 60 }

  return (
    <div className="relative h-full w-full">
      <ToggleButton is3D={is3D} onToggle={() => setIs3D((v) => !v)} />
      <Canvas camera={cameraProps} shadows>
        <ambientLight intensity={0.6} />
        <directionalLight position={[500, 1000, 500]} intensity={0.8} castShadow />
        <GroundPlane />
        <RoadLayer roads={data.roads} />
        <BuildingLayer buildings={data.buildings} />
        <MapControls is3D={is3D} />
      </Canvas>
    </div>
  )
}
```

- [ ] **Step 2: `app/page.tsx` yenilə**

```tsx
import MapCanvas from '@/components/MapCanvas'

export default function Home() {
  return (
    <main className="h-full w-full">
      <MapCanvas />
    </main>
  )
}
```

- [ ] **Step 3: Dev server işlət**

```bash
npm run dev
```

`localhost:3002`-ni açıb yoxla:
- Xəritə görünür (yaşıl zəmin, boz binalar, küçələr)
- 3D rejim: kamera döndürmə işləyir
- "2D Görünüş" düyməsinə basanda kamera düzləşir
- "3D Görünüş" düyməsinə basanda geri qayıdır

- [ ] **Step 4: TypeScript yoxla**

```bash
npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add components/MapCanvas.tsx app/page.tsx
git commit -m "feat(own): wire up MapCanvas — working 3D/2D map"
```

---

## Self-Review Notes

**Spec coverage check:**
- ✅ GeoJSON lokal fayl: Task 3
- ✅ Projeksiyon: Task 2 (`projection.ts`)
- ✅ GeoJSON parser (binalar + küçələr): Task 2 (`geoParser.ts`)
- ✅ `useGeoJSON` hook: Task 3
- ✅ `GroundPlane`: Task 4
- ✅ `RoadLayer` (LineSegments): Task 4
- ✅ `BuildingLayer` (ExtrudeGeometry + levels): Task 5
- ✅ `MapControls` (OrbitControls): Task 6
- ✅ `ToggleButton`: Task 6
- ✅ `MapCanvas` birləşdirici: Task 7
- ✅ 2D/3D keçid (kamera): Task 7
- ✅ Data hazırlıq skripti: Task 3
- ✅ Rənglər spec-ə uyğun: Task 4, 5
