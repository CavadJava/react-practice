# Kite Simulation — Design Spec / Uçurtma Simulyasiyası — Dizayn Spesifikasiyası

**Date / Tarix:** 2026-10-14  
**Author / Müəllif:** cavadjava

---

## Overview / Ümumi Baxış

A physics-based interactive kite simulation with decorative animated visuals. Built as a standalone new repository using React + TypeScript + HTML5 Canvas API. No heavy physics library or 3D engine — all simulation runs in a custom `requestAnimationFrame` loop.

Fizika əsaslı interaktiv uçurtma simulyasiyası — dekorativ animasiya vizualları ilə. Müstəqil yeni repozitoriyada React + TypeScript + HTML5 Canvas API ilə qurulur. Ağır fizika kitabxanası və ya 3D mühərriki yoxdur — bütün simulyasiya xüsusi `requestAnimationFrame` dövrəsində işləyir.

---

## Architecture / Arxitektura

Single-page React app scaffolded with Vite + TypeScript.

Vite + TypeScript ilə qurulmuş tək-səhifəlik React tətbiqi.

```
src/
  App.tsx                  # Root, mounts KiteCanvas full-viewport / Kök, KiteCanvas-ı tam ekranda quraşdırır
  components/
    KiteCanvas.tsx         # Canvas element, wires physics + controls + renderer / Canvas elementi, fizika + idarəetmə + rendereri birləşdirir
  hooks/
    useKitePhysics.ts      # Simulation state + physics tick / Simulyasiya vəziyyəti + fizika addımı
    useControls.ts         # Mouse, keyboard, touch input / Siçan, klaviatura, toxunma girişi
  simulation/
    physics.ts             # Force calculations (wind, lift, drag, tension) / Qüvvə hesablamaları (külək, qaldırma, sürtünmə, ip gərginliyi)
    noise.ts               # Simple Perlin/value noise for wind turbulence / Külək turbulentliyi üçün sadə Perlin/dəyər küyü
  renderer/
    drawKite.ts            # Kite diamond shape + rotation / Uçurtma romb forması + fırlanma
    drawTail.ts            # Bezier ribbon tail segments / Bezier lent quyruq seqmentləri
    drawString.ts          # Sagging string line / Sarkma ip xətti
    drawBackground.ts      # Sky gradient + drifting clouds / Göy qradienti + sürüşən buludlar
    drawHUD.ts             # Wind indicator arrow + stats overlay / Külək göstəricisi oxu + statistika üst-üstə
  types.ts                 # Shared types: Vec2, KiteState, WindState / Ümumi tiplər: Vec2, KiteState, WindState
```

One `<canvas>` fills the viewport. No DOM elements over the canvas except the HUD (drawn on canvas itself).

Bir `<canvas>` tam görünüş sahəsini doldurur. Canvas üzərində HUD-dan başqa DOM elementi yoxdur (HUD canvas-ın özündə çəkilir).

---

## Fizika Modeli

### Vəziyyət

```ts
type KiteState = {
  pos: Vec2;        // dünya mövqeyi
  vel: Vec2;        // sürət
  angle: number;    // baxış istiqaməti (radianla)
  stringLength: number; // cari maksimum ip uzunluğu (px)
}

type WindState = {
  direction: number;  // radianla
  strength: number;   // 0–1 normallaşdırılmış
  turbulence: boolean;
}
```

### Qüvvələr (hər kadrda)

Hər `requestAnimationFrame` addımında tətbiq olunur:

1. **Külək qüvvəsi** — `istiqamət + küy ofset` × `güc` uçurtma mövqeyini itələyir
2. **Qaldırma** — külək istiqamətinə perpendikulyar, külək gücünə mütənasib, uçurtmanı havada saxlayır
3. **Sürtünmə** — sürət × sönümləmə əmsalı (0.92–0.97) uçurtmanı hər kadrda yavaşıdır
4. **İp gərginliyi** — əgər məsafə(uçurtma, lövbər) > ipUzunluğu olarsa, lövbərə doğru bərpa qüvvəsi tətbiq edir; güc artıqlığa mütənasibdir

Turbulentlik açıq olduqda külək istiqaməti Perlin küyü vasitəsilə hər kadrda yavaşca dəyişir.

### Sərhədlər

Uçurtma canvas sərhədləri daxilində saxlanılır. İpin minimum uzunluğu 80px, maksimum uzunluğu canvas diaqonalıdır.

---

## Vizuallar

### Göy Fonu
- Şaquli xətti qradient: yuxarıda tünd mavi `#1a2a4a` → üfüqdə açıq `#87ceeb`
- 5–8 bulud parçası üst-üstə düşən ağ ellipslərlə çəkilir, yavaş sabit sürətlə sola sürüşür, kənara çatanda geri dönür

### Uçurtma
- Romb forması: mərkəzə nisbətən 4 nöqtə, `ctx.beginPath` + xətlərlə çəkilir
- 4 kvadrantda rənglənir (iki rəng növbəli)
- Hər kadrda sürət istiqamətinə doğru fırlanır
- Külək bucağı ofsetinə görə ±15° əyilir

### Quyruq
- 12 seqment, hər biri əvvəlkindən kiçik bir ofsetdə
- Kvadratik bezier lent kimi çəkilir
- Seqment mövqeləri yay ilə uçurtma mövqeyinin arxasında qalır (hər seqment önündəkini izləyir)
- Eni uçurtma ucundan 8px-dən uc hissəyə 1px-ə qədər daralır

### İp
- Lövbərdən uçurtmaya tək kvadratik bezier
- İdarə nöqtəsi `ipUzunluğu * 0.1` qədər aşağı sarkar
- Rəng: `rgba(255,255,255,0.6)`, xətt eni 1.5

### Lövbər
- Lövbər mövqeyində kiçik əl/adam ikonu çəkilir (standart olaraq aşağı mərkəzdə)
- Siçan sürükləməsi ilə üfüqi hərəkət edir, canvas-ın alt 10%-inə sıxışdırılır

### HUD (canvas-da çəkilir)
- Külək istiqaməti oxu — yuxarı sağ künc, külək istiqaməti ilə fırlanır
- Külək gücü çubuğu — oxun yanında
- İp uzunluğu (px) — mətn etiketi
- Uçurtma hündürlüyü — lövbərdən məsafə, canvas vahidlərində

---

## İdarəetmə

| Giriş | Əməliyyat |
|-------|-----------|
| Siçan sürükləmə (üfüqi) | Lövbəri sola/sağa hərəkət etdir |
| Siçan sürüşdürməsi | İpi yığ (yuxarı sürüşdür) / burax (aşağı sürüşdür) |
| Sol / Sağ ox düymələri | Külək istiqamətini tənzimlə |
| Yuxarı ox düyməsi | Külək gücünü artır |
| Aşağı ox düyməsi | Külək gücünü azalt |
| Boşluq | Külək turbulentliyini aç/bağla |
| Toxunma sürükləməsi | Siçan sürükləməsi ilə eyni (mobil) |

---

## Xəta Emalı

- Canvas ölçü dəyişimi: konteynerdə `ResizeObserver` canvas en/hündürlüyünü sıfırlayır və lövbəri yenidən mərkəzləyir
- Fizika NaN qoruyucusu: idarəsiz dəyərlərin qarşısını almaq üçün hər kadrda sürət və mövqeyi sıxışdır
- Şəbəkə çağırışı yoxdur, saxlama yoxdur — tamamilə yaddaş daxili simulyasiya

---

## Əhatə Daxilindən Kənar

- Çoxistifadəçi / paylaşılan vəziyyət
- Səs effektləri
- Sessiyaları saxlama/yükləmə
- Çoxlu uçurtmalar
