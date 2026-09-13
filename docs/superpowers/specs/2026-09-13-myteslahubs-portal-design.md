# MyTeslaHubs.com Portal Sayt — Dizayn Spesifikasiyası

**Tarix:** 2026-09-13 (son yenilənmə 2026-09-14)
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

`myteslahubs.com` apex domenində (hazırda serverdə statik `index.html` + `privacy.html` kimi minimal saxlanılır) tam portal sayt qurmaq: MyTeslaHubs qrupunun xidmət təklifini tək bir mərkəzdən — korporativ/biznes üslubunda — təqdim edən Next.js tətbiqi.

**Home** və **Privacy** səhifələri məzmunca dəyişmir (Google OAuth verifikasiyası bunlara bağlıdır — bax `myteslahubs-apex-domain-fix` memory), yalnız Home səhifəsinə yeni naviqasiya menyusu və xidmət bloku əlavə olunur.

## Tech Stack

- **Yeni ayrıca layihə**: `/Users/frontend/workspace/me-github/myteslahubs-web` — Next.js (App Router), müstəqil git repo
- Mövcud `react-practice/projects/teslahubs.com/` statik HTML prototipi və brainstorming zamanı hazırlanan mockup-lar (`.superpowers/brainstorm/23314-1789332080/content/` — home.html, magaza.html, xidmet.html, it-heller.html, sarj-menteqeleri.html, xarita.html, elaqe.html, layiheler.html) dizayn referansı kimi istifadə olunur, komponentlərə çevrilir
- Bootstrap 5 + Font Awesome, Google Fonts Inter (300–700)
- Leaflet (Şarj Məntəqələri xəritəsi üçün)
- Build olunub serverdə deploy edilir (hazırkı `/var/www/myteslahubs` statik faylların yerinə)

## Naviqasiya və Route Strukturu

Naviqasiya **flat**-dır, dropdown yoxdur: **Ana Səhifə | Mağaza | Xidmət | IT Həllər | Şarj Məntəqələri | Əlaqə** (sonuncu CTA düymə kimi, tünd fonda)

| Route | Səhifə |
|---|---|
| `/` | Home |
| `/privacy` | Privacy (dəyişmir) |
| `/magaza` | Mağaza — Tesla-shopping-grid tərzi rəqəmsal kataloq |
| `/xidmet` | Xidmət — Avtomobil və Tesla xidmətləri (servis, diaqnostika) |
| `/it-heller` | IT Həllər — Mobil və Web Tətbiq Hazırlanması |
| `/sarj-menteqeleri` | Şarj Məntəqələri — şarj stansiyası quraşdırılması, kirayə xidmətləri |
| `/sarj-menteqeleri/xerite` | Şarj Stansiyaları Xəritəsi (ayrıca səhifə) |
| `/elaqe` | Əlaqə — əlaqə formu |
| `/layiheler` | Layihələrim — canlı tətbiqlərə keçid (nav-da YOXDUR, yalnız Home-dakı xidmət kartından və birbaşa keçidlə əlçatandır) |

**Qeyd — əvvəlki iterasiyalardan fərqlər:**
- Əvvəlki "Xidmətlər" dropdown-u (Avtomobil/Elektrik/Mobil-Web/Rəqəmsal-Mağaza alt-səhifələri) ləğv edildi — hər biri indi öz top-level route-udur, adları sadələşdi (`xidmet`, `it-heller`, `sarj-menteqeleri`, `magaza`)
- Əvvəlki ayrıca "Xidmətlər (ümumi)" hub-səhifəsi artıq yoxdur — onun rolunu indi `Xidmet` səhifəsinin özü oynayır
- "Rəqəmsal Mağaza" adı sadəcə **"Mağaza"**-ya qısaldıldı, məzmun eynidir (bax aşağı)
- "Layihələrim" nav-dan çıxarıldı, Home-dakı bir xidmət kartı olaraq qaldı

## Vizual Üslub

Korporativ/minimal üslub, Tesla-nın qara/qırmızı aksenti saxlanılır, fon əsasən ağ:

- **Rənglər:** `--ink:#0f1115`, `--red:#cc0000`, `--muted:#5b6270`, `--line:#e7e8ec`, `--bg-soft:#f7f8fa`
- **Font:** Inter
- **Naviqasiya:** ağ fon, aşağı border, sağda tünd "Əlaqə" CTA düyməsi, digər linklər sadə flat (dropdown yoxdur), aktiv səhifə qırmızı rənglə fərqlənir
- **Hero:** eyebrow etiket + böyük başlıq + alt mətn + iki düymə (primary qırmızı, outline), altında xidmət kartları siyahısı (aşağı bax)
- **Statistika zolağı:** hero-dan sonra 4 sütunlu statistika ("7+ Aktiv Layihə", "1000+ Məmnun Müştəri", "24/7 Dəstək", "5+ il Təcrübə")
- **CTA bandı:** tünd fon (`--ink`), mərkəzləşdirilmiş başlıq/mətn/düymə — Home sonunda və hər detal səhifəsinin sonunda
- **Detal səhifə şablonu** (Xidmət/Şarj Məntəqələri/IT Həllər üçün ortaq): breadcrumb → page hero (başlıq+mətn+CTA düyməsi) → xidmət növləri kart grid-i → "Niyə Biz?" bölməsi (şəkil + tick-siyahı) → CTA bandı

## Home Səhifəsi — Detallı Struktur

Hero bölməsinin daxilində (başlıq/mətn/düymələrdən sonra), **max-width:90%** konteynerdə, vertikal siyahı şəklində 5 xidmət kartı göstərilir. Hər kart 2 sütuna bölünür: solda tam-hündürlüklü şəkil (üstündə ikon, kart üzərinə çıxan dairə kimi), sağda mərkəzləşdirilmiş məzmun (başlıq+CTA, təsvir, xüsusiyyət etiketləri). Kart hündürlüyü 360px.

**Scroll animasiyası:** hər kart və fact-strip səhifəyə ilk dəfə scroll-la girdikdə fade+slide-up effekti ilə görünür (`opacity:0 → 1`, `translateY(28px) → 0`, IntersectionObserver ilə, `threshold:0.15`, bir dəfə işə düşür və unobserve olunur — Next.js-də bu React `useEffect` + `IntersectionObserver` ilə edilir, ya da hazır bir kitabxana, məs. `framer-motion`, istifadə oluna bilər).

Kartların sırası və hər birindən sonra gələn qısa "fact-strip" (fakt/rəqəm zolağı):

1. **Mağaza** — AI Abunəlikləri, Tesla Rəqəmsal Yeniləmə, CAN Bus Texnika → fakt: "15+ rəqəmsal məhsul və xidmət" → keçid: `/magaza`
2. **Xidmət** — Diaqnostika, Ehtiyat Hissələri, Batareya Xidməti → fakt: "15 dəqiqədə tam diaqnostika nəticəsi" → keçid: `/xidmet`
3. **IT Həllər** — iOS/Android, Veb Platforma, API İnteqrasiyası → fakt: "50+ tamamlanmış mobil/veb layihə" → keçid: `/it-heller`
4. **Şarj Məntəqələri** — Ev Şarjı, Sürətli Şarj (DC), CCS2 Kirayə, Charger Kirayə → fakt: "30 dəqiqəyə tam şarj (DC sürətli stansiya ilə)" → keçid: `/sarj-menteqeleri`
5. **Layihələrim** — eSound, Nav, TV, Digər Layihələr → fakt: "7+ aktiv canlı layihə" → keçid: `/layiheler`

Statistika zolağından sonra iki əlavə korporativ bölmə (opsional, hazır mockup-larda göstərilib amma son iterasiyada home.html-dən müvəqqəti çıxarılıb — implementasiya zamanı geri əlavə edilə bilər):

- **"Necə İşləyir?"** — 4 addımlı proses: Müraciət → Konsultasiya → İcra → Dəstək (nömrələnmiş dairə ikonlar)
- **"Müştərilərimiz Nə Deyir?"** — açıq boz fonlu bölmə, 3 testimonial kartı (ulduz reytinqi, rəy mətni, avatar-hərflər+ad+rol)

Sonda CTA bandı: "Layihənizi Birlikdə Quraq".

### Mobil Naviqasiya

≤900px-də nav sarılır (wrap), bütün linklər flat qalır (dropdown olmadığı üçün toggle JS-ə ehtiyac yoxdur). ≤720px-də hero xidmət kartları tək sütuna (şəkil üstdə, mətn altda) düşür.

## Digər Səhifələrin Tərkibi

### Xidmət — `/xidmet`
- Page hero: "Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika" + "Servis Sifariş Et" CTA
- Xidmət kartları: Diaqnostika, Təmir və Baxım, Ehtiyat Hissələri, Batareya Xidməti
- "Niyə Biz?": sertifikatlı heyət, orijinal hissə zəmanəti, şəffaf qiymət, 24 saat cavab
- CTA bandı: "İndi Sifariş Ver" → `/elaqe`
- Mövcud `projects/teslahubs.com/service.html` / `tesla-services.html` məzmunu bu səhifəyə uyğunlaşdırılaraq köçürülür

### Şarj Məntəqələri — `/sarj-menteqeleri`
- Page hero: "Şarj İnfrastrukturu və Enerji Həlləri" + "Layihə Sifariş Et" CTA
- Xidmət kartları: Ev Şarj Stansiyası, Kommersiya Həlləri, Sürətli Şarj (DC), Enerji İnteqrasiyası, **CCS2 Adapter Kirayəsi**, **Portativ Charger Kirayəsi**
- "Niyə Biz?": sertifikatlı mühəndislər, standartlara uyğunluq, texniki dəstək, şəffaf qiymət
- "Şarj Stansiyaları Xəritəsi" bölməsi → **"Xəritəyə Bax"** düyməsi ilə `/sarj-menteqeleri/xerite`-ə keçid
- CTA bandı: "İndi Sifariş Ver" → `/elaqe`

### Şarj Stansiyaları Xəritəsi — `/sarj-menteqeleri/xerite`
- Page hero: "Azərbaycanda Şarj Stansiyaları Xəritəsi" / "Bakı və digər şəhərlərdəki elektrik avtomobil şarj stansiyalarının yerləşdiyi nöqtələr. (Hazırda az sayda stansiya var.)" — **gələcəkdə** bu mətn "Quraşdırdığımız və planlaşdırdığımız şarj stansiyalarının yerləşdiyi nöqtələr."-ə dəyişəcək (öz stansiyalarımız artanda)
- İki-sütunlu layout: solda stansiya siyahısı (klik olunan), sağda interaktiv xəritə
- Xəritə: Leaflet + CartoDB "light_all" tile provider (real implementasiyada production tile provider seçiləcək, məs. MapTiler/Mapbox)
- Real stansiya nöqtələri (nümunə data, backend/DB yoxdur — statik siyahı):
  - Park Hill Residence - 2 (sakinlər üçün, 60 kW) — 40.38147, 49.89005
  - Mida 1 Hövsan — 40.3802, 50.07285
  - AC - Tofiq Bəhramov — 40.39643, 49.85116
  - M2 - MİDA Yasamal — 40.3729325, 49.7991204
- Siyahıdan bir stansiyaya klikləndikdə xəritə həmin nöqtəyə fokuslanır və marker popup açılır

### IT Həllər — `/it-heller`
- Page hero: "Biznesiniz üçün Fərdi Proqram Təminatı Həlləri" + "Layihəni Müzakirə Et" CTA
- Xidmət kartları: Mobil Tətbiq (iOS/Android), Veb Platforma, İnteqrasiya və API, Dəstək və İnkişaf
- "Necə İşləyir?" 4 addımlı proses bloku: Müzakirə → Təklif → İcra → Dəstək
- Əlaqə formu: Ad Soyad, Email/Telefon, Layihə Təsviri (textarea), Göndər düyməsi (və ya `/elaqe`-ə keçid)

### Mağaza — `/magaza`
Statik nümunə kataloq, **Tesla.com-un məhsul seçim ekranına bənzər "shopping grid" dizaynda** — böyük rəngli/qradiyentli tile-lar (loqo-rəng qradiyenti və ya Tesla-qırmızı/tünd, hər tile üzərində ikon + status badge), altında ad/müddət/qiymət/"Sifariş Ver" düyməsi. Real ödəniş/e-commerce backend-i bu mərhələdə yoxdur — "Sifariş Ver" düyməsi `/elaqe`-ə yönləndirir.

- Page hero: "Rəqəmsal Abunəliklər və Tesla Yeniləmələri"
- Filter çipləri: Hamısı, AI Alətləri, Əyləncə, Məhsuldarlıq, Tesla Rəqəmsal Yeniləmə, Unikal Həll, CAN Bus Texnika
- Nümunə məhsullar:
  - **AI/Əyləncə/Məhsuldarlıq abunəlikləri:** Gemini Advanced (18 aylıq, 9 AZN/ay, "Ən çox satılan" badge), Claude Pro (15 AZN/ay), Netflix Premium (12 AZN/ay), ChatGPT Plus (14 AZN/ay), Spotify Premium (6 AZN/ay), Microsoft 365 (45 AZN/il)
  - **Tesla Rəqəmsal Yeniləmə:** Rəqəmsal Güc Yeniləməsi — 50 HP (450 AZN, birdəfəlik), Rəqəmsal Güc Yeniləməsi — 150 HP (1200 AZN, birdəfəlik), Tesla Diaqnostikası (60 AZN/xidmət), Akkumulyator Bərpası (800 AZN/xidmət), RCM Bloku (350 AZN/xidmət)
  - **Unikal Həll:** Xəta Kodlarının Silinməsi (40 AZN/xidmət)
  - **CAN Bus Texnika:** CAN Bus Adapteri (180 AZN/ədəd), CAN Bus Analizatoru (420 AZN/ədəd)
- Qiymətlər nümunə üçündür, implementasiya zamanı real qiymətlərlə təsdiqlənəcək
- Filter çiplərinin funksionallığı (kateqoriyaya görə süzgəc) implementasiya mərhələsində client-side state ilə edilir

### Layihələrim — `/layiheler`
Canlı tətbiqlərə keçid kartları: eSound (teslahubs.sound), Nav (teslahubs.nav), TV (teslahubs.tv) və digər canlı layihələr — hər biri ad, qısa təsvir, keçid linki. Nav-da yoxdur, yalnız Home-dakı "Layihələrim" kartından əlçatandır.

### Əlaqə — `/elaqe`
İki-sütunlu layout: solda əlaqə məlumatları (telefon, email, ünvan, Telegram — ikon+mətn siyahısı), sağda əlaqə formu (Ad Soyad, Email/Telefon, Mesaj). Bütün digər səhifələrdəki "Sifariş Ver"/"İndi Sifariş Ver" CTA-ları buraya yönləndirir.

## Əlaqə Formu

- Sahələr: Ad Soyad, Email/Telefon, Mesaj/Layihə təsviri
- Backend/DB **yoxdur** — form submit email-ə (və ya mövcud kanala, məs. Telegram) göndərilir; dəqiq çatdırma metodu implementasiya mərhələsində müəyyənləşdirilir
- Göndəriləndə istifadəçiyə təsdiq mesajı göstərilir

## Uğur Meyarları

- Yeni `myteslahubs-web` Next.js layihəsi `npm run dev` ilə lokal işə düşür
- Home səhifəsi yeni flat nav + 5 xidmət kartı + fact-strip-lər + scroll animasiyası ilə görünür, mövcud Home/Privacy məzmunu qorunur
- Bütün 8 route (Mağaza, Xidmət, IT Həllər, Şarj Məntəqələri, Xəritə, Əlaqə, Layihələrim) işləyir, hər biri təsdiqlənmiş mockup-a uyğundur
- Naviqasiya mobil ekranda düzgün sarılır (wrap), heç bir element ekrandan kənara çıxmır
- Şarj Stansiyaları Xəritəsi real koordinatlarla (4 nümunə stansiya) render olunur, siyahı-klik → xəritə fokuslanması işləyir
- Home-dakı hər xidmət kartı və fact-strip səhifəyə scroll edildikdə fade+slide-up animasiyası ilə görünür
- Əlaqə formu göndəriləndə istifadəçiyə təsdiq mesajı göstərilir

## Əhatə Xaricində (bu spec üçün)

- Real backend/DB-li sifariş və ödəniş sistemi (Mağaza daxil olmaqla — bütün "Sifariş Ver" düymələri `/elaqe`-ə yönləndirir)
- Real-vaxt/geniş şarj stansiyası data mənbəyi (yalnız 4 nümunə statik nöqtə)
- "Necə İşləyir?" və "Müştərilərimiz Nə Deyir?" bölmələrinin Home-a inteqrasiyası (mockup-da var, implementasiyada opsional/gələcək iş kimi qeyd olunur)
