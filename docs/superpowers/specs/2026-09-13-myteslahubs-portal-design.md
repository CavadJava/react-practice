# MyTeslaHubs.com Portal Sayt — Dizayn Spesifikasiyası

**Tarix:** 2026-09-13 (yenilənib 2026-09-14)
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

`myteslahubs.com` apex domenində (hazırda serverdə statik `index.html` + `privacy.html` kimi minimal saxlanılır) tam portal sayt qurmaq: MyTeslaHubs qrupunun xidmət təklifini tək bir mərkəzdən — korporativ/biznes üslubunda — təqdim edən Next.js tətbiqi.

**Home** və **Privacy** səhifələri məzmunca dəyişmir (Google OAuth verifikasiyası bunlara bağlıdır — bax `myteslahubs-apex-domain-fix` memory), yalnız Home səhifəsinə yeni naviqasiya menyusu və xidmət bloku əlavə olunur.

## Tech Stack

- **Yeni ayrıca layihə**: `/Users/frontend/workspace/me-github/myteslahubs-web` — Next.js (App Router), müstəqil git repo
- Mövcud `react-practice/projects/teslahubs.com/` statik HTML prototipi və brainstorming zamanı hazırlanan mockup-lar dizayn referansı kimi istifadə olunur, komponentlərə çevrilir
- Bootstrap 5 + Font Awesome, Google Fonts Inter (300–700)
- Build olunub serverdə deploy edilir (hazırkı `/var/www/myteslahubs` statik faylların yerinə)

## Scope — Route Strukturu

Naviqasiya: **Ana Səhifə** → **Layihələrim** → **Xidmətlər** (dropdown) → **Bizimlə Əlaqə** (CTA düymə)

1. `/` — Home (genişlənir, aşağıya bax)
2. `/privacy` — dəyişmir
3. `/layiheler` — Layihələrim (canlı tətbiqlərə keçid kartları: eSound, Nav, TV, digərləri)
4. `/xidmetler` — Xidmətlər (ümumi), həm də dropdown-un valideyni
5. `/xidmetler/avtomobil` — Avtomobil Xidmətləri
6. `/xidmetler/elektrik-stansiyalari` — Elektrik Stansiyaları
7. `/xidmetler/elektrik-stansiyalari/xerite` — Şarj Stansiyaları Xəritəsi (ayrıca səhifə)
8. `/xidmetler/mobil-web` — Mobil və Web Tətbiq Hazırlanması
9. `/xidmetler/reqemsal-magaza` — Rəqəmsal Mağaza

"Mağazam" (fiziki mağaza layihələrinə keçid) və ümumi "Proyektlər" adı ilə əvvəlcə planlaşdırılan bölmə **Layihələrim** altında birləşdi; ayrıca "Mağazam" bölməsi bu mərhələdə yoxdur.

## Vizual Üslub

Korporativ/minimal üslub, Tesla-nın qara/qırmızı aksenti saxlanılır, fon əsasən ağ:

- **Rənglər:** `--ink:#0f1115`, `--red:#cc0000`, `--muted:#5b6270`, `--line:#e7e8ec`, `--bg-soft:#f7f8fa`
- **Font:** Inter
- **Naviqasiya:** ağ fon, aşağı border, sağda tünd "Bizimlə Əlaqə" CTA düyməsi; "Xidmətlər" desktop-da hover, mobil-də klik ilə açılan dropdown (aşağı bax — mobil nav)
- **Hero:** eyebrow etiket + böyük başlıq + alt mətn + iki düymə (primary qırmızı, outline), altında xidmət kartları siyahısı (aşağı bax)
- **Statistika zolağı:** hero-dan sonra 4 sütunlu statistika ("7+ Aktiv Layihə", "1000+ Məmnun Müştəri", "24/7 Dəstək", "5+ il Təcrübə")
- **CTA bandı:** tünd fon (`--ink`), mərkəzləşdirilmiş başlıq/mətn/düymə — Home sonunda və hər detal səhifəsinin sonunda
- **Detal səhifə şablonu** (Avtomobil/Elektrik/Mobil-Web/Xidmətlər üçün ortaq): breadcrumb → page hero (başlıq+mətn+CTA düyməsi) → xidmət növləri kart grid-i → "Niyə Biz?" bölməsi (şəkil + tick-siyahı) → CTA bandı

## Home Səhifəsi — Detallı Struktur

Hero bölməsinin daxilində (başlıq/mətn/düymələrdən sonra), **max-width:90%** konteynerdə, vertikal siyahı şəklində 6 xidmət kartı göstərilir. Hər kart 2 sütuna bölünür: solda tam-hündürlüklü şəkil (üstündə ikon, kart üzərinə çıxan dairə kimi), sağda mərkəzləşdirilmiş məzmun (başlıq+CTA, təsvir, xüsusiyyət etiketləri). Kart hündürlüyü 360px.

Kartların sırası və hər birindən sonra gələn qısa "fact-strip" (fakt/rəqəm zolağı):

1. **Mobil və Web Tətbiq Hazırlanması** — iOS/Android, Veb Platforma, API İnteqrasiyası → fakt: "50+ tamamlanmış mobil/veb layihə"
2. **Rəqəmsal Mağaza** — Kataloq və Səbət, Ödəniş İnteqrasiyası, Admin Panel → fakt: "4-6 həftədə hazır onlayn mağaza"
3. **Xidmətlər** — Konsultasiya, Texniki Dəstək, İnteqrasiya → fakt: "24 saat ərzində ilkin cavab"
4. **Avtomobil Xidmətləri** — Diaqnostika, Ehtiyat Hissələri, Batareya Xidməti → fakt: "15 dəqiqədə tam diaqnostika nəticəsi"
5. **Elektrik Stansiyaları** — Ev Şarjı, Sürətli Şarj (DC), CCS2 Kirayə, Charger Kirayə → fakt: "30 dəqiqəyə tam şarj (DC sürətli stansiya ilə)"
6. **Layihələrim** — eSound, Nav, TV, Digər Layihələr → fakt: "7+ aktiv canlı layihə"

Statistika zolağından sonra iki əlavə korporativ bölmə gəlir:

- **"Necə İşləyir?"** — 4 addımlı proses: Müraciət → Konsultasiya → İcra → Dəstək (nömrələnmiş dairə ikonlar)
- **"Müştərilərimiz Nə Deyir?"** — açıq boz fonlu bölmə, 3 testimonial kartı (ulduz reytinqi, rəy mətni, avatar-hərflər+ad+rol)

Sonda CTA bandı: "Layihənizi Birlikdə Quraq".

### Mobil Naviqasiya

≤900px-də nav sarılır (wrap), "Xidmətlər" dropdown-u statik/tam-en axına keçir və **klik ilə aç/bağla** olur (toxunma cihazlarında `:hover` işləmədiyi üçün JS toggle tələb olunur — React-də `useState` ilə). ≤720px-də hero xidmət kartları tək sütuna (şəkil üstdə, mətn altda) düşür.

## Digər Səhifələrin Tərkibi

### Xidmətlər (ümumi) — `/xidmetler`
Page hero "Texniki Dəstək və Konsultasiya Xidmətləri" + xidmət kartları + CTA bandı.

### Avtomobil Xidmətləri — `/xidmetler/avtomobil`
- Page hero: "Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika" + "Servis Sifariş Et" CTA
- Xidmət kartları: Diaqnostika, Təmir və Baxım, Ehtiyat Hissələri, Batareya Xidməti
- "Niyə Biz?": sertifikatlı heyət, orijinal hissə zəmanəti, şəffaf qiymət, 24 saat cavab
- CTA bandı: "İndi Sifariş Ver"
- Mövcud `projects/teslahubs.com/service.html` / `tesla-services.html` məzmunu bu səhifəyə uyğunlaşdırılaraq köçürülür

### Elektrik Stansiyaları — `/xidmetler/elektrik-stansiyalari`
- Page hero: "Şarj İnfrastrukturu və Enerji Həlləri" + "Layihə Sifariş Et" CTA
- Xidmət kartları: Ev Şarj Stansiyası, Kommersiya Həlləri, Sürətli Şarj (DC), Enerji İnteqrasiyası, **CCS2 Adapter Kirayəsi**, **Portativ Charger Kirayəsi**
- "Niyə Biz?": sertifikatlı mühəndislər, standartlara uyğunluq, texniki dəstək, şəffaf qiymət
- "Şarj Stansiyaları Xəritəsi" bölməsi → **"Xəritəyə Bax"** düyməsi ilə ayrıca xəritə səhifəsinə keçid (aşağı bax)
- CTA bandı: "İndi Sifariş Ver"

### Şarj Stansiyaları Xəritəsi — `/xidmetler/elektrik-stansiyalari/xerite`
- Page hero: "Azərbaycanda Şarj Stansiyaları Xəritəsi" / "Bakı və digər şəhərlərdəki elektrik avtomobil şarj stansiyalarının yerləşdiyi nöqtələr. (Hazırda az sayda stansiya var.)"
- İki-sütunlu layout: solda stansiya siyahısı (klik olunan), sağda interaktiv xəritə
- Xəritə: Leaflet + CartoDB "light_all" tile provider (real implementasiyada production tile provider seçiləcək, məs. MapTiler/Mapbox)
- Real stansiya nöqtələri (nümunə data, backend/DB yoxdur — statik siyahı):
  - Park Hill Residence - 2 (sakinlər üçün, 60 kW) — 40.38147, 49.89005
  - Mida 1 Hövsan — 40.3802, 50.07285
  - AC - Tofiq Bəhramov — 40.39643, 49.85116
  - M2 - MİDA Yasamal — 40.3729325, 49.7991204
- Siyahıdan bir stansiyaya klikləndikdə xəritə həmin nöqtəyə fokuslanır və marker popup açılır

### Mobil və Web Tətbiq Hazırlanması — `/xidmetler/mobil-web`
- Page hero: "Biznesiniz üçün Fərdi Proqram Təminatı Həlləri" + "Layihəni Müzakirə Et" CTA
- Xidmət kartları: Mobil Tətbiq (iOS/Android), Veb Platforma, İnteqrasiya və API, Dəstək və İnkişaf
- "Necə İşləyir?" 4 addımlı proses bloku: Müzakirə → Təklif → İcra → Dəstək
- Əlaqə formu: Ad Soyad, Email/Telefon, Layihə Təsviri (textarea), Göndər düyməsi

### Rəqəmsal Mağaza — `/xidmetler/reqemsal-magaza`
Statik nümunə kataloq (real ödəniş/e-commerce backend-i bu mərhələdə yoxdur — "Sifariş Ver" düyməsi əlaqə formuna/mesaja yönləndirir).

- Page hero: "AI və Rəqəmsal Abunəlik Xidmətləri"
- Filter çipləri: Hamısı, AI Alətləri, Əyləncə, Məhsuldarlıq, Tesla Rəqəmsal Yeniləmə, Unikal Həll, CAN Bus Texnika
- Məhsul kart grid-i (loqo-rəngli ikon, ad, müddət, qiymət, "Sifariş Ver" düyməsi), nümunə məhsullar:
  - **AI/Əyləncə/Məhsuldarlıq abunəlikləri:** Gemini Advanced (18 aylıq, 9 AZN/ay, "Ən çox satılan" badge), Claude Pro (15 AZN/ay), Netflix Premium (12 AZN/ay), ChatGPT Plus (14 AZN/ay), Spotify Premium (6 AZN/ay), Microsoft 365 (45 AZN/il)
  - **Tesla Rəqəmsal Yeniləmə:** Rəqəmsal Güc Yeniləməsi — 50 HP (450 AZN, birdəfəlik), Rəqəmsal Güc Yeniləməsi — 150 HP (1200 AZN, birdəfəlik), Tesla Diaqnostikası (60 AZN/xidmət), Akkumulyator Bərpası (800 AZN/xidmət), RCM Bloku (350 AZN/xidmət)
  - **Unikal Həll:** Xəta Kodlarının Silinməsi (40 AZN/xidmət)
  - **CAN Bus Texnika:** CAN Bus Adapteri (180 AZN/ədəd), CAN Bus Analizatoru (420 AZN/ədəd)
- Qiymətlər nümunə üçündür, implementasiya zamanı real qiymətlərlə təsdiqlənəcək
- Filter çiplərinin funksionallığı (kateqoriyaya görə süzgəc) implementasiya mərhələsində client-side state ilə edilir

### Layihələrim — `/layiheler`
Canlı tətbiqlərə keçid kartları: eSound (teslahubs.sound), Nav (teslahubs.nav), TV (teslahubs.tv) və digər canlı layihələr — hər biri ad, qısa təsvir, keçid linki.

## Əlaqə Formu

Bütün "sifariş ver" / "əlaqə" CTA-ları (Avtomobil, Elektrik, Mobil-Web, Rəqəmsal Mağaza) eyni sadə əlaqə formuna yönləndirilir və ya hər səhifədə eyni forma daxil edilir:
- Sahələr: Ad Soyad, Email/Telefon, Mesaj/Layihə təsviri
- Backend/DB **yoxdur** — form submit email-ə (və ya mövcud kanala, məs. Telegram) göndərilir; dəqiq çatdırma metodu implementasiya mərhələsində müəyyənləşdirilir
- Mövcud `projects/teslahubs.com/contact.html`-dəki forma sahələri əsas götürülür

## Uğur Meyarları

- Yeni `myteslahubs-web` Next.js layihəsi `npm run dev` ilə lokal işə düşür
- Home səhifəsi yeni nav + 6 xidmət kartı + fact-strip-lər + proses/testimonial bölmələri ilə görünür, mövcud Home/Privacy məzmunu qorunur
- Bütün 8 route (Layihələrim, Xidmətlər, Avtomobil, Elektrik, Xəritə, Mobil/Web, Rəqəmsal Mağaza) işləyir, hər biri təsdiqlənmiş şablonu izləyir
- Mobil naviqasiya dropdown-u klik ilə düzgün açılıb-bağlanır, ekrandan kənara çıxmır
- Şarj Stansiyaları Xəritəsi real koordinatlarla (4 nümunə stansiya) render olunur, siyahı-klik → xəritə fokuslanması işləyir
- Əlaqə formaları göndəriləndə istifadəçiyə təsdiq mesajı göstərilir

## Əhatə Xaricində (bu spec üçün)

- Real backend/DB-li sifariş və ödəniş sistemi (Rəqəmsal Mağaza daxil olmaqla — bütün "Sifariş Ver" düymələri statik əlaqə axınına yönləndirir)
- Real-vaxt/geniş şarj stansiyası data mənbəyi (yalnız 4 nümunə statik nöqtə)
- Ayrıca "Mağazam" (fiziki mağaza) bölməsi
