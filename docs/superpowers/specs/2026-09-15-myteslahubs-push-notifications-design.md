# MyTeslaHubs Push Notifications — Dizayn Spesifikasiyası

**Tarix:** 2026-09-15
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

Yeni müştəri sifarişi/müraciəti DB-yə yazılan kimi, `mobile-admin` React Native tətbiqinin işlədiyi iPhone-a Firebase Cloud Messaging (FCM) vasitəsilə real-vaxt push bildirişi göndərmək.

## Scope

1. **Backend:** yeni `device_tokens` cədvəli + `POST /api/register-device` endpoint-i; `POST /api/orders` sifarişi yazdıqdan sonra saxlanılan bütün token-lərə FCM-ə push göndərir.
2. **Mobile Admin App:** `@react-native-firebase/messaging` inteqrasiyası — açılışda FCM token alınır, backend-ə qeydiyyata göndərilir, bildiriş icazəsi istənilir (iOS).

## Backend Dəyişiklikləri

### Yeni cədvəl: `device_tokens` (`main-story` sxemində)

| sütun | tip | izah |
|---|---|---|
| `id` | `serial PRIMARY KEY` | |
| `token` | `text UNIQUE NOT NULL` | FCM device token |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

### `POST /api/register-device`

Request: `{"token": "fcm-device-token-string"}`
Cavab: `204 No Content` (uğurlu qeydiyyat, mövcud token yenidən göndərilsə də xəta vermir — `ON CONFLICT (token) DO NOTHING`)

### `POST /api/orders` genişlənməsi

Sifariş uğurla yazıldıqdan sonra (cavab müştəriyə göndərilmədən əvvəl bloklamadan, arxa planda goroutine ilə):
1. `device_tokens` cədvəlindəki bütün token-lər oxunur
2. Hər token üçün FCM HTTP v1 API-ə (`https://fcm.googleapis.com/v1/projects/{project-id}/messages:send`) bir bildiriş göndərilir:
   - `title`: "Yeni Sifariş — {kateqoriya-etiketi}" (məs. "Yeni Sifariş — Mağaza")
   - `body`: "{ad} — {məhsul adı}" (məhsul adı boşdursa, sadəcə "{ad}")
3. Göndərmə xətaları loglanır, amma sifariş yaradılmasının uğurlu cavabına təsir etmir (bildiriş uğursuz olsa belə sifariş DB-də qalır)

FCM autentifikasiyası üçün Google Service Account JSON-u backend `.env`-də (`FCM_SERVICE_ACCOUNT_JSON` və ya fayl yolu) saxlanılır.

## Mobile Admin App Dəyişiklikləri

- `@react-native-firebase/app` + `@react-native-firebase/messaging` əlavə olunur
- App açılışında (`OrdersScreen` mount olanda və ya ayrıca bir `App.tsx` effektində):
  1. iOS bildiriş icazəsi istənilir (`messaging().requestPermission()`)
  2. FCM token alınır (`messaging().getToken()`)
  3. Token `POST https://myteslahubs.com/api/register-device`-ə göndərilir
- Bildirişə toxunulanda (`messaging().onNotificationOpenedApp` / ilkin bağlı vəziyyətdən açılış) app sadəcə önə gəlir — əlavə naviqasiya lazım deyil, çünki sifarişlər ekranı artıq app-in tək/default ekranıdır

## Manual Addımlar (İstifadəçi Tərəfindən)

Bunlar Firebase/Apple konsollarında kod xaricində ediləcək addımlardır, implementasiya planı bunları aydın şəkildə ayrıca qeyd edəcək:

1. Firebase konsolunda yeni layihə yaratmaq
2. Layihəyə iOS app əlavə etmək (bundle ID: `org.reactjs.native.example.MyTeslaHubsAdmin` və ya yeni seçilmiş bir bundle ID)
3. `GoogleService-Info.plist` yükləyib `mobile-admin/ios/`-a əlavə etmək
4. Apple Developer hesabından APNs Auth Key yaradıb Firebase-ə yükləmək (Firebase-in push göndərə bilməsi üçün tələb olunur)
5. Firebase Service Account JSON-unu (Project Settings → Service Accounts → Generate new private key) yaradıb backend-in `.env`-inə əlavə etmək üçün paylaşmaq

## Uğur Meyarları

- Mobil app açılanda FCM token alıb backend-ə qeydiyyatdan keçirir
- `POST /api/orders` çağırılanda qeydiyyatlı cihaza real push bildirişi gəlir (app arxa planda və ya bağlı olsa belə)
- Bildirişin başlığında kateqoriya, alt-mətnində ad+məhsul görünür
- Bildirişə toxunanda app açılır/önə gəlir

## Əhatə Xaricində

- Android push (yalnız iOS hədəflənir, çünki tələb "iPhone bildirişi"dir)
- Bildiriş tarixçəsi/oxunmamış sayğacı
- Çoxlu admin istifadəçi/rol idarəetməsi (indiki register-device sadəcə token siyahısına əlavə edir, kimin cihazı olduğunu izləmir)
