# Bakı Şəhər Xəritəsi — Mapbox GL Design Spec

**Date:** 2026-10-18  
**Layihə:** `teslahubs.mapbox/own/` — Next.js 16 + Mapbox GL JS

---

## Overview

Bakı şəhəri üçün Mapbox GL JS əsaslı interaktiv xəritə. 2D/3D keçid, GPS mövqeyi, məkan axtarışı, poi pinləri. Xarici API: Mapbox tiles + Nominatim geocoding (pulsuz).

---

## Cari Vəziyyət

`MapCanvas.tsx` — tək komponent, işləyən əsas:
- Mapbox GL xəritəsi (streets-v12 style)
- GPS marker (mavi)
- 2D/3D toggle (pitch 0 ↔ 60)
- 3D bina extrusion (`fill-extrusion` layer)

**Çatışmayan:**
- Token `.env.local`-dan düzgün oxunur ✅ (əlavə edildi)
- `mapbox-gl` `package.json`-da var, `npm install` lazımdır
- Digər komponentlər (BuildingLayer, RoadLayer, vs.) silinib — lazım deyil

---

## Arxitektura

```
own/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── components/
│   ├── MapCanvas.tsx        ← əsas xəritə (mövcud)
│   ├── SearchBar.tsx        ← məkan axtarışı (yeni)
│   ├── PoiMarker.tsx        ← klikləmə ilə pin (yeni)
│   └── MapStyleToggle.tsx   ← xəritə stili seçimi (yeni)
├── hooks/
│   └── useMapSearch.ts      ← Nominatim geocoding hook (yeni)
└── .env.local               ← NEXT_PUBLIC_MAPBOX_TOKEN ✅
```

---

## Komponentlər

### `MapCanvas.tsx` (mövcud — genişləndiriləcək)

**Cari problemlər:**
1. `add3DBuildings` funksiyası `style.load` event-ini hər dəfə yenidən bind edir — leak
2. `mapboxgl.accessToken` module scope-da set edilir — SSR problemləri yarada bilər

**Düzəlişlər:**
- `style.load` listener-i `map.once('style.load', ...)` ilə dəyiştir
- `accessToken`-i `useEffect` içinə apar

**Genişləndirmə:**
- `onMapReady(map)` callback prop — digər komponentlər xəritəyə çata bilsin
- `mapRef` → context vasitəsilə paylaş

### `SearchBar.tsx` (yeni)

Sağ yuxarıda axtarış input-u. İstifadəçi yer adı yazır → Nominatim API sorğusu → nəticələr dropdown-u → seçiləndə xəritə ora `flyTo`.

```
Input → debounce 400ms → Nominatim API
     → dropdown (maks 5 nəticə)
     → seçim → map.flyTo + marker
```

**API:** `https://nominatim.openstreetmap.org/search?q=<query>&countrycodes=az&format=json&limit=5`

### `useMapSearch.ts` (yeni)

```ts
useMapSearch(query: string): { results: NominatimResult[], loading: boolean }
```

- `query` dəyişəndə 400ms debounce
- `countrycodes=az` — yalnız Azərbaycan nəticələri
- Boş query-də `[]` qaytar

### `PoiMarker.tsx` (yeni)

Xəritəyə klik → o nöqtədə pin əlavə et. Pin-ə klikləndikdə popup: koordinatlar + "Sil" düyməsi.

```
map.on('click', (e) => addPin(e.lngLat))
Pin → mapboxgl.Marker + mapboxgl.Popup
```

State: `pins: LngLat[]` — `MapCanvas`-da saxlanılır, `PoiMarker`-ə ötürülür.

### `MapStyleToggle.tsx` (yeni)

Sol yuxarıda 3 düymə:
- **Küçə** — `mapbox://styles/mapbox/streets-v12`
- **Peyk** — `mapbox://styles/mapbox/satellite-streets-v12`  
- **Gecə** — `mapbox://styles/mapbox/dark-v11`

Style dəyişəndə 3D bina layer yenidən əlavə edilir.

---

## Data Axışı

```
MapCanvas (map instance)
    ├── SearchBar → useMapSearch → Nominatim API
    │       └── seçim → map.flyTo()
    ├── PoiMarker → map.on('click') → pins state
    │       └── Marker + Popup
    └── MapStyleToggle → map.setStyle() → add3DBuildings()
```

---

## GPS Davranışı

- GPS icazəsi varsa: marker + `flyTo` (zoom 15)
- GPS yoxdursa: Bakı mərkəzi `[49.8671, 40.4093]`, zoom 13
- GPS xətası: səssiz fail, Bakı mərkəzi qalır

---

## Mərhələlər

| # | İş | Fayl |
|---|-----|------|
| 1 | `MapCanvas.tsx` fix (leak + SSR) + `npm install` | `MapCanvas.tsx` |
| 2 | `useMapSearch` hook — Nominatim | `hooks/useMapSearch.ts` |
| 3 | `SearchBar` komponenti | `components/SearchBar.tsx` |
| 4 | `PoiMarker` — klik ilə pin | `components/PoiMarker.tsx` |
| 5 | `MapStyleToggle` — 3 stil | `components/MapStyleToggle.tsx` |

---

## Global Məhdudiyyətlər

- Mapbox token: `NEXT_PUBLIC_MAPBOX_TOKEN` — `.env.local`-da
- Nominatim rate limit: 1 sorğu/saniyə — debounce 400ms kifayət edir
- `mapbox-gl` yalnız client-side — `'use client'` bütün map komponentlərində
- Bakı bbox: lon 49.6–50.1, lat 40.2–40.6 — axtarış bu əraziyə məhdudlaşdırılır

---

## Texniki Stack

- Next.js 16 + React 19 + TypeScript
- `mapbox-gl` ^3.33.0
- Tailwind CSS 4
- Nominatim OSM API (pulsuz, açıq mənbə)
