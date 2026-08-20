# AutoPulse — Avtomobil Elanları Platforması (Frontend, Mock Data)

**Tarix:** 2026-08-20
**Status:** Təsdiqlənib, implementasiya planına keçilir
**Repo:** Ayrı yeni GitHub repo (bu spec react-practice-də saxlanılır, kod başqa repoda yazılacaq)

## Məqsəd

Turbo.az-ın **UX strukturundan** (hansı filtrlər var, səhifə axını, elan detalının tərkibi) ilhamlanan, lakin **tamamilə orijinal vizual dizaynla** qurulan bir avtomobil elanları platformasının frontend bazası. Real backend yoxdur — bütün data mockdur. Məqsəd real məhsul üçün başlanğıc təməl qoymaqdır.

**Aydın sərhəd:** Turbo.az-ın rəngləri, loqosu, brendi, konkret vizual komponentləri **kopyalanmır**. Yalnız funksional skelet (filtr növləri, səhifə bölmələri, elan detalının tərkib hissələri) referans kimi götürülür.

## Vizual İstiqamət — "Electric Dark"

- Fon: `#0B0F19` (tünd göy-qara)
- Kart/panel fon: `#151A2B`
- Sərhədlər: `#232A3D`
- Əsas aksent: elektrik-cyan `#6EE7F9`
- Tipoqrafiya: qalın, kontrastlı sərlövhələr, sistem sans-serif (Inter tövsiyə olunur)
- Komponent üslubu: yumşaq künclər (8–10px radius), incə sərhədlər, minimal kölgə, "app-vari" texnoloji hiss

## Tex Stack

React + Vite + TypeScript + CSS Modules. Routing: `react-router-dom`. Bütün data lokal mock JSON/TS fayllarından gəlir.

## Səhifələr

### 1. Ana Səhifə (`/`)
- Hero axtarış blok (marka/model/şəhər sürətli axtarışı)
- Son elanlar grid-i
- Populyar markalar bloku
- Statistika zolağı (say-sayılı elan/istifadəçi — mock rəqəmlər)
- "Necə işləyir" 3 addımlı izah bloku

### 2. Siyahı/Axtarış (`/elanlar`)
**Layout:** Yan filter paneli (collapsible bölmələr) + sağda grid kartlar.

**Filtrlər (geniş dəst):**
Marka/Model, Şəhər, Qiymət aralığı, İl aralığı, Yürüş, Yanacaq növü, Ban növü, Ötürücü qutusu, Mühərrik həcmi, Rəng, Vəziyyət (yeni/işlənmiş), Kredit/Barter seçimi.

**Sıralama:** Premium VIP elanlar əvvəl, sonra VIP, sonra Standart (tarixə görə).

### 3. Elan Detalı (`/elan/:id`)
- Şəkil qalereyası
- Qiymət/xülasə blok
- Texniki xarakteristika cədvəli
- Təsvir
- Satıcı əlaqə bloku (zəng/mesaj — mock, real funksionallıq yoxdur)
- Oxşar elanlar bloku
- Yerləşmə xəritəsi (statik mock xəritə görüntüsü, real xəritə API-si yoxdur)

### 4. Qiymətlər (`/qiymetler`)
İki müstəqil ödəniş oxunu təqdim edir:

**A) Hesab planı (subscription, aylıq):**
| Plan | Təsvir |
|---|---|
| Fərdi (pulsuz) | Ayda məhdud sayda elan (məs. 2) |
| Biznes (aylıq abunə) | Limitsiz elan yerləşdirmə, biznes profil badge, statistika paneli girişi (mock) |

**B) Elan-başına görünürlük yeniltməsi (VIP qatları):**
| Səviyyə | Xüsusiyyətlər |
|---|---|
| Standart (pulsuz) | Adi sıra, tarixə görə düzülür, badge yoxdur |
| VIP | Adi elanlardan yuxarıda, cyan badge, vurğulanmış kart sərhədi |
| Premium VIP | Siyahının başında, qızılı/parlaq badge, böyük kart (çox şəkil önizləməsi), ana səhifədə "seçilmiş elanlar" bloqunda görünür |

Hər iki oxda "Satın al" düymələri var — checkout axınına yönləndirir (bax aşağıda). Bu iki ox müstəqildir: istifadəçi Biznes plan + VIP elanı eyni anda seçə bilər.

### 5. Mock Checkout Axını
Qiymətlər səhifəsindən "Satın al" basıldıqda açılan ödəniş ekranı:
- Ödəniş metodu seçimi: **Apple Pay**, **Google Pay**, **Visa/Mastercard**
- Kart seçilərsə: nömrə/tarix/CVV inputları (yalnız vizual/format validasiyası, real ödəniş API-si yoxdur)
- "Ödə" düyməsi → qısa loading simulyasiyası → "Ödəniş uğurla tamamlandı" təsdiq ekranı
- Heç bir real ödəniş provayderi inteqrasiya olunmur — tam mock/demo məqsədlidir

### 6. Biznes Dashboard (mock, sadə)
Biznes planı olan istifadəçi üçün əsas statistika (yerləşdirilmiş elan sayı, limit göstəricisi) — sadə mock görünüş, dərin funksionallıq bu mərhələdə yoxdur.

## Komponent Strukturu (əsas vahidlər)

- `Header` — loqo, axtarış, "Elan ver" / "Giriş" düymələri
- `SearchHero`, `StatsBar`, `HowItWorks`
- `ListingCard` — VIP/Premium/Standart badge dəstəyi ilə
- `ListingGrid`
- `FilterPanel` — bölmə-bölmə collapsible filtrlər
- `ListingDetail` — qalereya, spec cədvəli, contact block, similar listings, map
- `PricingPage` — subscription kartları + VIP yeniltmə kartları
- `CheckoutFlow` — ödəniş metodu seçimi + mock kart forması + təsdiq ekranı
- `BusinessDashboard` — sadə mock statistika paneli

## Mock API Qatı

Əsas fokus UI/dizayndır, amma data giriş nöqtəsi real backend-ə keçidi asanlaşdıracaq şəkildə strukturlaşdırılır:

- `src/api/` altında servis funksiyaları (`getListings(filters)`, `getListingById(id)`, `getPricingPlans()`, `submitCheckout(payload)` və s.) — hər biri `Promise` qaytarır və süni gecikmə (`setTimeout`) ilə real şəbəkə çağırışını simulyasiya edir.
- Komponentlər bu funksiyaları çağırır və `loading` / `error` / `data` vəziyyətlərini idarə edir (real fetch axını kimi) — birbaşa statik importla mock data istifadə etmir.
- Daxildə data lokal TS/JSON fayllarından gəlir; server yoxdur. Sonradan real backend qoşulanda yalnız `src/api/` daxili implementasiya dəyişəcək, komponentlər toxunulmaz qalacaq.

## Data Modeli (mock)

`Listing`: id, marka, model, il, qiymət, şəhər, yürüş, yanacaq, ban növü, ötürücü qutusu, mühərrik həcmi, rəng, vəziyyət, şəkillər[], təsvir, satıcı əlaqə, VIP səviyyəsi (`standard | vip | premium_vip`), tarix.

`User`: id, ad, hesab planı (`free | business`), elanları[].

## Əhatə Xaricində (bu mərhələdə yoxdur)

- Real backend/API
- Real ödəniş inteqrasiyası
- Qeydiyyat/giriş sistemi (auth) — bu mərhələdə yalnız UI-da düymə mövcuddur, funksional deyil
- Real xəritə/geolokasiya API-si
- Elan yerləşdirmə formu backend inteqrasiyası
