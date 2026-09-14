# MyTeslaHubs Mobile Admin — Dizayn Spesifikasiyası

**Tarix:** 2026-09-14
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

`myteslahubs-web` reposunun daxilində yeni bir `mobile-admin/` alt-layihəsi olaraq, sadə bir React Native (bare CLI) **admin** tətbiqi qurmaq — müştərilərin MyTeslaHubs saytı üzərindən göndərdiyi sifariş/müraciətləri (mövcud `backend/` Go API-nin `main_story` cədvəlindəki `order-*` kateqoriyalı sətirlər) mobil cihazdan görmək üçün.

Bu, **yalnız admin** tətbiqidir — müştərilər üçün ayrıca mobil app deyil (müştərilər hələ də web saytı istifadə edir).

## Scope

1. **Backend:** mövcud `backend/` (Go) tərəfinə yeni, açıq (digər endpoint-lər kimi autentifikasiyasız) `GET /api/orders` endpoint-i əlavə olunur.
2. **Mobile Admin App:** `mobile-admin/` qovluğunda yeni bare React Native CLI layihəsi — PIN ilə qorunan giriş + sifarişlər siyahısı (kateqoriya filtri ilə).

## Backend Dəyişikliyi: `GET /api/orders`

Mövcud `backend/handlers.go`/`store.go`/`main.go`-ya əlavələr (yeni fayl deyil, mövcud strukturun genişlənməsi):

- `Store.ListOrders(ctx) ([]OrderRecord, error)` — `category LIKE 'order-%'` olan bütün sətirləri `created_at DESC` sırası ilə qaytarır
- `OrderRecord` struct: `ID int`, `Category string`, `Name string`, `Contact string`, `Message string`, `ProductName string`, `CreatedAt time.Time`
- `GET /api/orders` handler-i, `main.go`-da mövcud mux-a əlavə olunur: `mux.HandleFunc("/api/orders", ...)` artıq mövcuddur (POST üçün) — bu, eyni route-a GET metodunu da əlavə edir (metoda görə branch edir, POST → mövcud `create`, GET → yeni `list`)

Cavab formatı:
```json
[
  {
    "id": 5,
    "category": "order-magaza",
    "name": "Ad Soyad",
    "contact": "email@nümunə.az",
    "message": "Mesaj mətni",
    "productName": "Gemini Advanced",
    "createdAt": "2026-09-14T14:48:35Z"
  }
]
```

Açıq/autentifikasiyasız — heç bir header/token tələb olunmur (mövcud `POST /api/orders` və `GET /api/stations` ilə eyni təhlükəsizlik modeli). Qorunma tam mobil tətbiqin öz PIN ekranında baş verir.

## Mobile Admin App

### Qurulum
- Bare React Native CLI: `npx react-native init MyTeslaHubsAdmin` (qovluq adı `mobile-admin/`, layihə adı `MyTeslaHubsAdmin`)
- `@react-native-async-storage/async-storage` — PIN saxlamaq üçün
- Naviqasiya kitabxanasına ehtiyac yoxdur — cəmi 2 ekran (PIN, Siyahı), sadə `useState`-based şərti render kifayətdir

### PIN Axını
1. App açılanda AsyncStorage-də PIN varmı yoxlanılır
2. **Yoxdursa** (ilk açılış): "PIN təyin et" ekranı — istifadəçi 4 rəqəmli PIN daxil edir, təsdiq üçün təkrar daxil edir, AsyncStorage-ə yazılır
3. **Varsa**: "PIN daxil et" ekranı — düzgün PIN daxil edilənə qədər sifarişlər göstərilmir
4. PIN düzgün olduqdan sonra sessiya davamında (app bağlanana qədər) yenidən soruşulmur

### Sifarişlər Ekranı
- Açılanda `https://myteslahubs.com/api/orders`-dan `fetch` edilir
- Üstdə kateqoriya filtr çipləri: Hamısı, Mağaza (`order-magaza`), Xidmət (`order-xidmet`), IT Həllər (`order-it-heller`), Şarj (`order-sarj`), Əlaqə (`order-elaqe`)
- Hər sifariş bir kart: ad, əlaqə (email/telefon), mesaj, kateqoriya etiketi (rəngli badge), məhsul adı (varsa göstərilir, yoxdursa gizlədilir), tarix (formatlanmış, məs. "14 Sen 2026, 14:48")
- Pull-to-refresh (`RefreshControl`) siyahını yenidən yükləmək üçün
- Boş siyahı halı: "Hələ sifariş yoxdur" mesajı
- Şəbəkə xətası halı: "Yüklənə bilmədi, yenidən cəhd edin" + təkrar cəhd düyməsi

## Uğur Meyarları

- `GET /api/orders` lokal və canlıda düzgün işləyir, `POST /api/orders` funksionallığı pozulmur
- Mobil app iOS simulator/Android emulator-da işə düşür
- İlk açılışda PIN təyin etmə, sonrakı açılışlarda PIN yoxlama düzgün işləyir
- Sifarişlər siyahısı canlı backend-dən real data göstərir, kateqoriya filtri işləyir
- Pull-to-refresh yeni sifarişləri göstərir

## Əhatə Xaricində

- Müştərilər üçün mobil app (yalnız admin)
- Backend səviyyəsində autentifikasiya (yalnız app-daxili PIN)
- Push bildirişlər (yeni sifariş gələndə)
- Sifarişi silmək/statusunu dəyişmək funksionallığı (yalnız oxuma)
