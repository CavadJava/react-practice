# Custom 3D Map — V2 Fix & Enrich Design Spec

**Date:** 2026-10-18  
**Layihə:** `/Users/frontend/workspace/me-github/teslahubs.mapbox/own/`

---

## Cari Vəziyyət (nə var)

| Fayl | Vəziyyət |
|------|----------|
| `MapCanvas.tsx` | İşləyir — Canvas, işıq, kamera, GPS |
| `BuildingLayer.tsx` | İşləyir — ExtrudeGeometry, hündürlüyə görə rəng |
| `RoadLayer.tsx` | **Problem** — mesh havada uçur (normal vektoru) |
| `CameraController.tsx` | **Problem** — GPS bbox-dan kənara düşəndə boş yer göstərir |
| `UserMarker.tsx` | İşləyir — mavi pin |
| `GroundPlane.tsx` | İşləyir |
| `MapControls.tsx` | İşləyir — OrbitControls |
| `useGeoJSON.ts` | İşləyir |
| `useUserLocation.ts` | İşləyir — GPS hook |

---

## Həll Ediləcək Problemlər

### Problem 1 — RoadLayer havada uçur

**Səbəb:** `buildRoadMesh` funksiyasında quad yaradılarkən `y=0.3` sabit dəyər verilir, amma mesh zəminə düzgün oturmur — normal vektoru tərs hesablanır.

**Həll:** `side: THREE.DoubleSide` material parametri əlavə et ki, hər iki tərəfdən görünsün. Həm də `y=0.2` saxla.

```ts
new THREE.MeshLambertMaterial({ color: ROAD_COLOR[type], side: THREE.DoubleSide })
```

---

### Problem 2 — Kamera GPS bbox-dan kənara çıxır

**Səbəb:** GPS koordinatı (`lon: 49.838, lat: 40.424`) düzgün proyeksiya edilir (`x: -1160, z: -1479`), lakin `CameraController` hər `target` dəyişəndə kameranı yenidən qoyur — `OrbitControls`-la konflikt yaradır.

**Həll:**
- `CameraController` yalnız **bir dəfə** GPS gəldikdə kameranı hərəkət etdirsin (`useRef` ilə izlə)
- GPS gəlməyibsə kamera `[0,0,0]`-da qalsın (xəritənin həndəsi mərkəzi)
- GPS gəldikdə yalnız bir dəfə smooth `lerp` ilə ora getsin

```ts
const gpsMoved = useRef(false)
useEffect(() => {
  if (target[0] === 0 && target[2] === 0) return  // GPS yoxdur, hərəkət etmə
  if (gpsMoved.current) return                      // Artıq getmişik
  gpsMoved.current = true
  // kameranı GPS-ə yönəlt
}, [target[0], target[2]])
```

---

### Problem 3 — Chrome "Aw, Snap" crash (RAM)

**Səbəb:** Bütün Bakı bbox GeoJSON (~15MB) eyni anda parse + render edilir. `BuildingLayer` hər bina üçün ayrıca `ExtrudeGeometry` yaradır — minlərlə draw call.

**Həll:** İki addım:
1. **`BuildingLayer`-də merge** — bütün binaları tək `BufferGeometry`-yə birləşdir (`BufferGeometryUtils.mergeGeometries`)
2. **`RoadLayer`-də artıq merge var** — `primitive` ilə düzgün işləyir

```ts
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const merged = mergeGeometries(geometries)  // tək draw call
```

---

## Yeni Funksiyalar

### F1 — Fog (duman efekti)

Uzaqda olan binalar bulanıq görünsün — dərinlik hissi yaranır, kənar binalar kəskin kəsilmir.

```tsx
// Canvas içində
<fogExp2 attach="fog" color="#87CEEB" density={0.00008} />
```

---

### F2 — Compass (kompas)

Sağ aşağıda HTML overlay — daim şimala işarə edən ox. Kamera döndükcə kompas da dönür.

```tsx
// useFrame ilə kamera rotation-dan azimut hesabla
// CSS transform: rotate() ilə ox döndür
```

---

### F3 — Zoom düymələri

`+` / `-` düymələri — OrbitControls-u proqram vasitəsilə zoom etsin.

```tsx
// MapControls-da ref al
// button onClick → controls.dollyIn(1.2) / controls.dollyOut(1.2)
```

---

## Arxitektura Dəyişiklikləri

### `BuildingLayer.tsx`
- `mergeGeometries` əlavə et — RAM azalır, FPS artır
- Hündürlük rəngini `vertexColors` ilə hər geometriyə ayrıca tətbiq et

### `CameraController.tsx`  
- `gpsMoved` ref — yalnız bir dəfə hərəkət
- GPS yoxdursa `[0,0,0]` sabit qalsın

### `RoadLayer.tsx`
- `DoubleSide` material — uçan mesh problemi həll olur

### `components/Compass.tsx` *(yeni)*
- HTML overlay, `useFrame` + kamera azimutdan dönür

### `components/ZoomControls.tsx` *(yeni)*
- `+` / `-` düymələri, `MapControls`-a ref

---

## Mərhələlər

| # | İş | Fayl |
|---|-----|------|
| 1 | RoadLayer DoubleSide fix | `RoadLayer.tsx` |
| 2 | CameraController GPS-once fix | `CameraController.tsx` |
| 3 | BuildingLayer merge geometries | `BuildingLayer.tsx` |
| 4 | Fog efekti | `MapCanvas.tsx` |
| 5 | Compass komponenti | `components/Compass.tsx` |
| 6 | ZoomControls komponenti | `components/ZoomControls.tsx` |

---

## Texniki Stack (dəyişmir)

- Next.js 16 + React 19 + TypeScript
- `@react-three/fiber` v9, `@react-three/drei` v10
- `three` + `three/addons/utils/BufferGeometryUtils`
