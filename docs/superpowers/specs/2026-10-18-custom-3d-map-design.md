# Custom 3D Map Engine — Design Spec

**Date:** 2026-10-18  
**Author:** cavadjava

---

## Overview

Sıfırdan React + Three.js ilə 3D/2D xəritə mühərriki. Xarici xəritə API-larına (Google Maps, Mapbox) asılılıq yoxdur. OSM Azərbaycan datası lokal GeoJSON faylı kimi saxlanılır, react-three-fiber vasitəsilə render edilir.

---

## Arxitektura

```
public/data/
  baku.geojson          ← Bakı bbox GeoJSON (binalar + küçələr)

src/
  components/
    MapCanvas.tsx        ← r3f Canvas wrapper
    BuildingLayer.tsx    ← bina ekstruziyaları
    RoadLayer.tsx        ← küçə meshləri
    GroundPlane.tsx      ← zəmin
    MapControls.tsx      ← orbit/pan/zoom kamera
    ToggleButton.tsx     ← 2D/3D keçid düyməsi
  hooks/
    useGeoJSON.ts        ← GeoJSON yükləmə + parse
    useMapProjection.ts  ← coğrafi koordinat → Three.js koordinat
  utils/
    projection.ts        ← lon/lat → x/z çevirmə (Mercator)
    geoParser.ts         ← GeoJSON feature-ları mesh dataya çevirmə
  App.tsx
```

---

## Data Axışı

1. `useGeoJSON` hook `public/data/baku.geojson` faylını fetch edir
2. `geoParser` GeoJSON feature-larını ayrı-ayrı növlərə ayırır: `building`, `highway`
3. `useMapProjection` lon/lat koordinatlarını Three.js x/z-ə çevirir (Mercator proyeksiya)
4. `BuildingLayer` hər binaya `ExtrudeGeometry` tətbiq edir — `building:levels` × 3m = hündürlük
5. `RoadLayer` küçələri `TubeGeometry` ilə render edir
6. `MapControls` kamera hərəkətini idarə edir (OrbitControls)

---

## GeoJSON Data Hazırlığı

OSM data birbaşa proyektə daxil edilmir — bir dəfə çevrilir:

```bash
# Azərbaycan pbf yüklə
wget https://download.geofabrik.de/asia/azerbaijan-latest.osm.pbf

# Bakı bbox kəs + GeoJSON çevir (osmtogeojson CLI)
osmium extract --bbox=49.7,40.3,50.1,40.5 azerbaijan-latest.osm.pbf -o baku.osm.pbf
osmtogeojson baku.osm.pbf > public/data/baku.geojson
```

Bu skript layihənin `scripts/prepare-data.sh` faylında saxlanılır. Fayl ölçüsü təxminən 5–15 MB.

---

## Koordinat Proyeksiyası

Three.js dünya mərkəzi (0,0,0) Bakı mərkəzinə (lon: 49.85, lat: 40.41) uyğunlaşdırılır.

```ts
// lon/lat → x/z (sadələşdirilmiş Mercator)
const SCALE = 100000
const CENTER = { lon: 49.85, lat: 40.41 }

export function project(lon: number, lat: number) {
  return {
    x: (lon - CENTER.lon) * SCALE,
    z: -(lat - CENTER.lat) * SCALE,
  }
}
```

---

## 3D / 2D Keçid

Ayrıca render modu yoxdur — kamera mövqeyi dəyişir:

- **3D:** `PerspectiveCamera`, bucaq 45°, OrbitControls aktiv
- **2D:** `OrthographicCamera` yuxarıdan baxış, rotation kilidlənir

`ToggleButton` state-i dəyişir, `MapCanvas` kamera növünü dəyişir.

---

## Bina Render

```ts
// building:levels varsa hündürlük hesabla, yoxsa default 3m
const height = (feature.properties['building:levels'] ?? 1) * 3

const shape = new THREE.Shape(coords.map(([x, z]) => new THREE.Vector2(x, z)))
const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
```

Rəng: binalar açıq boz (`#d0cfc9`), küçələr tünd boz (`#888`), zəmin yaşılımtıl (`#a8c090`).

---

## Küçə Render

Küçələr `LineSegments` ilə render edilir (TubeGeometry performans baxımından ağır olduğu üçün ilk mərhələdə Line). Highway növünə görə qalınlıq fərqləndirilir: `motorway` > `primary` > `residential`.

---

## Performans

- Bakı mərkəzi bbox-u (~2km²) ilk mərhələ
- Bütün binalar tək `InstancedMesh` ilə render (draw call azaldılır)
- GeoJSON parse bir dəfə edilir, memo-lanır

---

## Mərhələlər

| Mərhələ | Məzmun |
|---------|--------|
| 1 | GeoJSON yüklə, zəmin + küçələr render et |
| 2 | Bina ekstruziyaları əlavə et |
| 3 | 2D/3D kamera keçidi |
| 4 | Bina rəng/stil təkmilləşdirmə |

---

## Layihə Yeri

`/Users/frontend/workspace/me-github/teslahubs.mapbox/own/` — qonşu `mapbox/` və `2gis/` layihələri ilə eyni repo daxilində. Next.js app kimi qurulur, eyni stack izlənir.

---

## Texniki Stack

- Next.js 16 + React 19 + TypeScript (qonşu layihələrlə eyni)
- Tailwind CSS 4
- `@react-three/fiber` — Three.js React wrapper
- `@react-three/drei` — OrbitControls, kamera köməkçiləri
- `three` — Three.js
- `osmtogeojson` — data hazırlıq skripti (dev dependency)
