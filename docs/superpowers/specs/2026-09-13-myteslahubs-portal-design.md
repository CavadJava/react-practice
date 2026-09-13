# MyTeslaHubs.com Portal Sayt — Dizayn Spesifikasiyası

**Tarix:** 2026-09-13
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

`myteslahubs.com` apex domenində (hazırda serverdə statik `index.html` + `privacy.html` kimi minimal saxlanılır) tam portal sayt qurmaq: MyTeslaHubs qrupunun xidmət təklifini tək bir mərkəzdən — korporativ/biznes üslubunda — təqdim edən React tətbiqi.

**Home** və **Privacy** səhifələri məzmunca dəyişmir (Google OAuth verifikasiyası bunlara bağlıdır — bax `myteslahubs-apex-domain-fix` memory), yalnız Home səhifəsinə yeni naviqasiya menyusu və bölmə bloku əlavə olunur.

## Scope

Aşağıdakı 4 yeni bölmə (route) əlavə olunur, "Mağazam" və "Proyektlər" bölmələri **bu mərhələdə göstərilmir** (nav-da və Home kartlarında yoxdur — gələcəkdə ehtiyac olsa ayrıca əlavə edilə bilər):

1. **Xidmətlər** (`/xidmetler`) — ümumi texniki dəstək/konsultasiya səhifəsi, həm də aşağıdakı üçünün valideyn (dropdown) girişi
2. **Avtomobil Xidmətləri** (`/xidmetler/avtomobil`)
3. **Elektrik Stansiyaları** (`/xidmetler/elektrik-stansiyalari`)
4. **Mobil və Web Tətbiq Hazırlanması** (`/xidmetler/mobil-web`)

Naviqasiyada "Xidmətlər" bir dropdown menyu kimi göstərilir, altında bu 3 alt-bölmə (Avtomobil, Elektrik, Mobil/Web) sadalanır.

## Tech Stack

- React app, mövcud `react-practice` reposunda `projects/teslahubs.com/` qovluğundakı statik HTML prototipin dizayn dilini əsas götürərək, React komponentlərinə keçirilir
- React Router (repo artıq `react-router-dom@7` istifadə edir) — hər bölmə üçün ayrı route
- Bootstrap 5 + Font Awesome (mövcud prototiplə uyğun), Inter fontu
- Build olunub serverdə `/var/www/myteslahubs`-a deploy edilir (mövcud statik fayllar əvəz olunur)

## Vizual Üslub (brainstorming zamanı təsdiqləndi)

Korporativ/minimal üslub, Tesla-nın qara/qırmızı aksenti saxlanılır amma fon əsasən ağ:

- **Rənglər:** `--ink:#0f1115` (mətn/tünd fon), `--red:#cc0000` (aksent), `--muted:#5b6270`, `--line:#e7e8ec`, `--bg-soft:#f7f8fa`
- **Font:** Inter (300–700 çəkilər)
- **Naviqasiya:** ağ fon, aşağı border, sağda tünd "Bizimlə Əlaqə" CTA düyməsi; "Xidmətlər" hover-dropdown
- **Hero:** eyebrow etiket + böyük başlıq + alt mətn + iki düymə (primary qırmızı, outline)
- **Statistika zolağı:** Home-da hero altında 4 sütunlu statistika (məs. "7+ Aktiv Layihə", "1000+ Məmnun Müştəri", "24/7 Dəstək", "5+ il Təcrübə")
- **Bölmə kartları:** ikon + başlıq + qısa təsvir + "→" link, hover-də yüngül kölgə/yuxarı sürüşmə
- **CTA bandı:** tünd fon (`--ink`), mərkəzləşdirilmiş başlıq/mətn/düymə — həm Home sonunda, həm detal səhifələrinin sonunda
- **Detal səhifə strukturu** (Avtomobil/Elektrik/Mobil-Web üçün eyni şablon): breadcrumb → page hero (başlıq+mətn+CTA düyməsi) → xidmət növləri kart grid-i → "Niyə Biz?" bölməsi (şəkil + tick-siyahı) → CTA bandı

## Səhifə Tərkibləri

### Home (mövcud, genişlənir)
- Mövcud minimal məzmun qalır
- Üstünə: yeni naviqasiya menyusu (Ana Səhifə, Xidmətlər-dropdown, Bizimlə Əlaqə CTA)
- Hero bölməsi + statistika zolağı
- 4 bölmə kartı: Mobil/Web Tətbiq, Xidmətlər, Avtomobil Xidmətləri, Elektrik Stansiyaları
- Sonda CTA bandı ("Layihənizi Birlikdə Quraq")

### Privacy
Dəyişmir.

### Xidmətlər (ümumi)
- Page hero: "Texniki Dəstək və Konsultasiya Xidmətləri"
- Xidmət növləri kartları (ümumi konsultasiya, inteqrasiya və s.)
- CTA bandı

### Avtomobil Xidmətləri
- Page hero: "Tesla Üzrə İxtisaslaşmış Servis və Diaqnostika"
- Xidmət kartları: Diaqnostika, Təmir və Baxım, Ehtiyat Hissələri, Batareya Xidməti
- "Niyə Biz?" bölməsi: sertifikatlı heyət, orijinal hissə zəmanəti, şəffaf qiymət, 24 saat cavab
- CTA: "Servis Sifariş Et" / "İndi Sifariş Ver"
- Mövcud `projects/teslahubs.com/service.html` və `tesla-services.html`-dəki məzmun bu səhifəyə uyğunlaşdırılaraq köçürülür

### Elektrik Stansiyaları
- Page hero: "Şarj İnfrastrukturu və Enerji Həlləri"
- Xidmət kartları: Ev Şarj Stansiyası, Kommersiya Həlləri, Sürətli Şarj (DC), Enerji İnteqrasiyası (günəş paneli/batareya)
- "Niyə Biz?" bölməsi: sertifikatlı mühəndislər, standartlara uyğunluq, texniki dəstək, şəffaf qiymət
- CTA: "Layihə Sifariş Et" / "İndi Sifariş Ver"

### Mobil və Web Tətbiq Hazırlanması
- Page hero: "Biznesiniz üçün Fərdi Proqram Təminatı Həlləri"
- Xidmət kartları: Mobil Tətbiq (iOS/Android), Veb Platforma, İnteqrasiya və API, Dəstək və İnkişaf
- "Necə İşləyir?" 4 addımlı proses bloku: Müzakirə → Təklif → İcra → Dəstək
- Əlaqə formu: Ad Soyad, Email/Telefon, Layihə Təsviri (textarea), Göndər düyməsi

## Əlaqə Formu

Bütün "sifariş ver" / "əlaqə" CTA-ları (Avtomobil, Elektrik, Mobil-Web) eyni sadə əlaqə formuna yönləndirilir və ya hər səhifədə eyni forma daxil edilir:
- Sahələr: Ad Soyad, Email/Telefon, Mesaj/Layihə təsviri
- Backend/DB **yoxdur** — form submit email-ə (və ya mövcud kanala, məs. Telegram) göndərilir; dəqiq çatdırma metodu implementasiya mərhələsində müəyyənləşdirilir
- Mövcud `projects/teslahubs.com/contact.html`-dəki forma sahələri (Adınız Soyadınız, E-poçt, mesaj) əsas götürülür

## Uğur Meyarları

- Home səhifəsi yeni nav + bölmə kartları ilə canlıda görünür, mövcud Home/Privacy məzmunu pozulmur
- 4 yeni route (`/xidmetler`, `/xidmetler/avtomobil`, `/xidmetler/elektrik-stansiyalari`, `/xidmetler/mobil-web`) işləyir, hər biri təsdiqlənmiş şablonu izləyir
- Naviqasiya dropdown-u həm desktop-da işləyir (mobil/responsive detalları implementasiya mərhələsində)
- Əlaqə formları göndəriləndə istifadəçiyə təsdiq mesajı göstərilir

## Əhatə Xaricində (bu spec üçün)

- Mağazam və Proyektlər bölmələri (gələcək iş)
- Real backend/DB-li sifariş sistemi (yalnız statik forma + göndərmə)
- Mobil responsive dizaynın detallı mockup-ı (implementasiya zamanı standart Bootstrap responsive davranışı tətbiq olunacaq)
