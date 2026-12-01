## Əlavə suallar (5–20)

**Sual 5 — Data Guard-ın qoruma rejimləri arasında fərq nədir?**

**Vəziyyət:** Bank sistemi üçün sıfır məlumat itkisi, e-ticarət saytı üçün isə maksimum performans tələb olunur.

**Tapşırıq:**
1. Maximum Protection, Availability və Performance rejimlərini müqayisə et.
2. Hər sistem üçün hansını seçirsən?

<details><summary>✅ Cavab</summary>

- **Maximum Protection:** sıfır məlumat itkisi. Redo standby-a yazılmadan COMMIT tamamlanmır; standby əlçatmaz olsa primary dayanır.
- **Maximum Availability:** sinxron, lakin standby əlçatmaz olsa primary işləməyə davam edir (asinxron rejimə keçir).
- **Maximum Performance:** asinxron, ən sürətli, lakin itki mümkündür.

Seçim: maliyyə və bank üçün ən çox Maximum Availability və ya Protection, performans üçün Maximum Performance.
</details>

**Sual 6 — Active Data Guard nədir?**

**Vəziyyət:** Hesabat sorğuları primary bazanı yükləyir, standby isə boş dayanır.

**Tapşırıq:**
1. Active Data Guard bu problemi necə həll edir?
2. Adi standby-dan fərqi nədir?

<details><summary>✅ Cavab</summary>

Active Data Guard lisenziyası ilə standby database açıq (read-only) rejimdə işləyə bilir, eyni zamanda redo tətbiqi davam edir. Hesabat və oxu yükü standby-a yönləndirilir.

Əlavə lisenziya tələb edir, buna görə büdcədə nəzərə alınmalıdır.
</details>

**Sual 7 — Data Guard-da redo primary-dən standby-a necə ötürülür?**

**Vəziyyət:** Primary ilə standby arasında şəbəkə gecikməsi yüksəkdir.

**Tapşırıq:**
1. Redo ötürülməsi hansı proseslərlə həyata keçirilir?
2. Sinxron rejimdə gecikmə `COMMIT`-ə necə təsir edir?

<details><summary>✅ Cavab</summary>

Redo primary-dən standby-a LGWR (real-time) və ya ARCH (arxiv log-ları) prosesi ilə şəbəkə üzərindən göndərilir. Sinxron rejimdə COMMIT standby təsdiqini gözləyir, asinxronda gözləmir.

Şəbəkə gecikməsi sinxron rejimdə COMMIT vaxtını birbaşa artırır.
</details>

**Sual 8 — Archive gap nədir və necə həll olunur?**

**Vəziyyət:** Şəbəkə 2 saat kəsildikdən sonra standby redo tətbiq etmir.

**Tapşırıq:**
1. Archive gap niyə yaranır?
2. Necə aradan qaldırılır?

<details><summary>✅ Cavab</summary>

Standby-da bəzi arxiv log-ları yoxdursa, buna archive gap deyilir. Şəbəkə kəsilməsindən sonra yaranır. Əgər log-lar primary-də hələ mövcuddursa, Data Guard onları avtomatik göndərib boşluğu bağlayır.

Monitorinq: `V$ARCHIVE_GAP` və ya Data Guard broker statusu.
</details>

**Sual 9 — Fast-Start Failover nədir və necə işləyir?**

**Vəziyyət:** Gecə saat 3-də primary çökür və heç kim oyaq deyil.

**Tapşırıq:**
1. Fast-Start Failover bu halda nə edir?
2. Observer-in rolu nədir?

<details><summary>✅ Cavab</summary>

Fast-Start Failover observer adlı ayrı proses tərəfindən idarə olunur. Primary müəyyən müddət əlçatmaz olsa, observer standby-ı avtomatik primary edir, insan müdaxiləsi olmadan.

Bu, RTO-nu azaldır, lakin observer-in özünün etibarlılığı və şəbəkə ayrılması (split-brain) riskini nəzərə almaq lazımdır.
</details>

**Sual 10 — RAC-da interconnect nədir və niyə vacibdir?**

**Vəziyyət:** RAC klasterində interconnect şəbəkəsi yavaşdır və bütün node-larda performans düşür.

**Tapşırıq:**
1. Interconnect üzərindən hansı məlumatlar ötürülür?
2. Onun yavaşlığı niyə bütün klasterə təsir edir?

<details><summary>✅ Cavab</summary>

Interconnect RAC node-larını birləşdirən xüsusi yüksək sürətli şəbəkədir. Cache Fusion, kilid koordinasiyası və node-lar arasında mesajlaşma bu şəbəkədən keçir.

Gecikmə və ya dayanma interconnect-də bütün klasterin performansını təsir edir, ona görə ayrıca şəbəkə və redundantlıq tələb olunur.
</details>

**Sual 11 — Cache Fusion nədir?**

**Vəziyyət:** Node 1 bir bloku dəyişib, Node 2 eyni bloka ehtiyac duyur.

**Tapşırıq:**
1. Cache Fusion olmadan bu blok necə ötürülərdi?
2. Cache Fusion ilə necə ötürülür və üstünlüyü nədir?

<details><summary>✅ Cavab</summary>

Bir node-un dəyişdirdiyi bloka digər node ehtiyac duyanda, blok diskə yazılmadan interconnect üzərindən birbaşa ötürülür. Bu, disk I/O-nu azaldır və RAC-ın sürətini təmin edir.

Əvvəlki sistemlərdə (ping) blok diskə yazılıb oxunurdu, bu da yavaş idi.
</details>

**Sual 12 — RAC-da service nədir və nə üçün istifadə olunur?**

**Vəziyyət:** Satış tətbiqi node 1 və 2-də, hesabat tətbiqi isə node 3-də işləməlidir.

**Tapşırıq:** Service-lər bu bölgünü necə təmin edir?

<details><summary>✅ Cavab</summary>

Service tətbiqin qoşulduğu məntiqi addır (məsələn `sales_srv`). Oracle servisi müəyyən node-lara yönləndirir, yük balansı və failover üçün istifadə olunur.

Tətbiq fiziki node adını yox, servis adını bilir. Node dəyişəndə tətbiq kodu dəyişmir.
</details>

**Sual 13 — Client load balancing nə edir?**

**Vəziyyət:** Bütün tətbiq bağlantıları RAC-ın eyni node-una gedir.

**Tapşırıq:**
1. `LOAD_BALANCE=ON` nə dəyişir?
2. Bu, server tərəfli yük balansından nə ilə fərqlənir?

<details><summary>✅ Cavab</summary>

`LOAD_BALANCE=ON` ilə client bağlantıları node-lar arasında təsadüfi və ya yük əsasında paylayır. Bu, bir node-un həddindən artıq yüklənməsinin qarşısını alır.

Konfiqurasiya tnsnames.ora və ya SCAN ilə edilir.
</details>

**Sual 14 — SCAN listener nədir və hansı problemi həll edir?**

**Vəziyyət:** Klasterə yeni node əlavə olunanda bütün tətbiqlərin bağlantı konfiqurasiyasını dəyişmək lazım gəlir.

**Tapşırıq:** SCAN bu problemi necə həll edir?

<details><summary>✅ Cavab</summary>

SCAN (Single Client Access Name) RAC üçün bir ad təqdim edir. Node əlavə və ya çıxarıldıqda klientlər eyni adla qoşulur, konfiqurasiya dəyişmir.

SCAN listener bağlantıları uyğun node-a yönləndirir. Bu, miqyaslamanı asanlaşdırır.
</details>

**Sual 15 — Cloud-da backup strategiyası necə qurulur?**

**Vəziyyət:** Baza cloud-a köçürülür və backup strategiyası yenidən qurulmalıdır.

**Tapşırıq:**
1. 3-2-1 qaydası nədir?
2. Strategiyada başqa nələri nəzərə alırsan?

<details><summary>✅ Cavab</summary>

3-2-1 qaydası: üç nüsxə, iki müxtəlif saxlama növü, bir nüsxə kənarda (başqa region və ya provayder). Həm də müntəzəm restore testi və retention siyasəti (neçə gün saxlanılacaq) təyin olunur.

Yalnız backup-ın olması kifayət deyil, bərpa edilə bilməsi əsasdır.
</details>

**Sual 16 — Backup-ın həqiqətən işlədiyini necə yoxlayırsan?**

**Vəziyyət:** Backup-lar hər gecə "uğurlu" statusu ilə bitir, amma heç vaxt bərpa sınanmayıb.

**Tapşırıq:**
1. Bu niyə risklidir?
2. Backup-ı necə yoxlayırsan?

<details><summary>✅ Cavab</summary>

Backup-ın düzgünlüyünü yalnız ayrı mühitdə restore edib sınamaqla bilmək olar. `RESTORE VALIDATE` faylların oxunub-oxunmadığını yoxlayır, lakin tam bərpanı təmin etmir.

Müntəzəm test (məsələn, ayda bir) RTO-nun real olub-olmadığını göstərir.
</details>

**Sual 17 — RAC-da rolling upgrade nədir?**

**Vəziyyət:** Patch quraşdırmaq lazımdır, amma tətbiq dayanmamalıdır.

**Tapşırıq:** Rolling upgrade-in addımlarını izah et.

<details><summary>✅ Cavab</summary>

RAC-da patch və ya versiya yeniləməsi node-lar bir-bir edilir: bir node dayandırılır, yenilənir, qayıdır, sonra növbəti. Digər node-lar bu zaman işləməyə davam edir.

Downtime demək olar ki, sıfıra enir, lakin uyğunluq (compatibility) və test çox vacibdir.
</details>

**Sual 18 — Managed cloud xidmətində backup üçün kim məsuliyyət daşıyır?**

**Vəziyyət:** Managed baza xidmətindən istifadə edirsən və müdir "backup-ı provayder edir, biz heç nə etmirik" deyir.

**Tapşırıq:**
1. Provayder nəyə cavabdehdir?
2. Müştəri nəyə cavabdeh qalır?

<details><summary>✅ Cavab</summary>

Managed xidmətdə provayder əsas backup-ı və infrastrukturu idarə edir. Lakin müştəri retention müddətini, restore testini, şifrələmə açarlarını və backup-ın hansı məlumatı əhatə etdiyini yoxlamalıdır.

"Provayder var, backup var" fikri yanlışdır, məsuliyyət bölünür.
</details>

**Sual 19 — Oxu yükü artanda bazanı necə miqyaslandırırsan?**

**Vəziyyət:** Hesabat və axtarış sorğuları primary bazanı yükləyir, yazma yükü isə sabitdir.

**Tapşırıq:** Oxu yükünü paylamaq üçün hansı yollar var və tətbiqdə nəyi dəyişmək lazımdır?

<details><summary>✅ Cavab</summary>

Oxu yükü artanda iki yol var: Active Data Guard ilə read-only standby-a yönləndirmək, və ya RAC-da əlavə node əlavə etmək. Tətbiqdə oxu və yazma sorğuları ayrılmalıdır.

Yazma yükü üçün isə yalnız primary-də RAC node-ları və ya şaquli miqyaslama mümkündür.
</details>

**Sual 20 — Yüksək əlçatanlıq sistemində hansı göstəriciləri izləyirsən?**

**Vəziyyət:** Data Guard və RAC qurulub, monitorinq paneli hazırlanmalıdır.

**Tapşırıq:** Paneldə olmalı əsas göstəriciləri sırala və hər birinin nə üçün vacib olduğunu izah et.

<details><summary>✅ Cavab</summary>

Əsas göstəricilər: redo gap (standby-ın geridə qalması), standby tətbiq gecikməsi, node statusu, interconnect gecikməsi, backup uğuru və müddəti, disk dolması, kilid və wait event-lər.

Hər göstərici üçün xəbərdarlıq həddi təyin olunur ki, problem müştəriyə çatmadan görünsün.
</details>
