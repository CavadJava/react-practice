## Əlavə suallar (5–20)

**Sual 5 — Unique index-li sütunda bir neçə NULL ola bilərmi?**

**Vəziyyət:** `email` sütununda UNIQUE index var və bəzi işçilərin e-poçtu yoxdur.

**Tapşırıq:**
1. İki işçinin `email`-i NULL ola bilərmi? Niyə?
2. Composite unique index-də vəziyyət necədir?

<details><summary>✅ Cavab</summary>

Oracle-da tək sütunlu UNIQUE indeks bir neçə NULL-a icazə verir, çünki NULL bərabər sayılmır. Yəni bir neçə sətirdə `email` NULL ola bilər.

Əgər sütunda yalnız bir NULL-a icazə verilməlidirsə, funksional trick ya da əlavə məntiq lazımdır. Tam NULL-suz istəyirsənsə, `NOT NULL` constraint əlavə olunur.
</details>

**Sual 6 — Composite index-də sütunların sırası niyə vacibdir?**

**Vəziyyət:** `(department_id, salary)` üzərində index var. Bu sorğu yavaş işləyir:
```sql
SELECT * FROM employees WHERE salary > 1000;
```

**Tapşırıq:**
1. Index niyə adətən istifadə olunmur?
2. Index-dən istifadə edəcək şərtə nümunə ver.

<details><summary>✅ Cavab</summary>

`(department_id, salary)` indeksi `WHERE salary > 1000` üçün adətən işləmir, çünki leading sütun (department_id) şərtdə yoxdur. Oracle bəzən full index scan edir, bu da cədvəl oxunmasından yaxşı deyil.

Qayda: indeksin ilk sütunu ən çox şərtdə istifadə olunandır. Bu, composite indeks dizaynının əsasıdır.
</details>

**Sual 7 — Index skip scan nədir və nə vaxt işləyir?**

**Vəziyyət:** `(gender, last_name)` index-i var və sorğuda yalnız `last_name` şərti yazılıb.

**Tapşırıq:**
1. Oracle bu index-dən necə istifadə edə bilər?
2. Skip scan hansı şərtlərdə səmərəlidir?

<details><summary>✅ Cavab</summary>

Skip scan leading sütun aşağı seçicilikli olduqda (az fərqli dəyər) və sorğuda yalnız ikinci sütun şərt olduqda işləyir. Oracle hər leading dəyər üçün ayrıca axtarış aparır.

Bu, leading sütunun dəyər sayı az olduqda faydalıdır, çox dəyər olanda isə full scan daha yaxşı ola bilər.
</details>

**Sual 8 — Bitmap index nədir və hansı sütunlar üçün uyğundur?**

**Vəziyyət:** Hesabat bazasında `status` (5 fərqli dəyər) və `region` (10 fərqli dəyər) sütunları tez-tez birlikdə süzülür.

**Tapşırıq:**
1. Burada bitmap index niyə uyğundur?
2. Çoxlu `UPDATE` olan OLTP sistemində niyə risklidir?

<details><summary>✅ Cavab</summary>

Bitmap index az fərqli dəyəri olan sütunlarda (məsələn cins, status) və data warehouse-da uyğundur. Bir neçə şərti AND/OR ilə birləşdirmək üçün çox sürətlidir.

OLTP-də isə yeniləmə zamanı bitmap indeks kilidi (lock) böyük problem yaradır, buna görə orada tövsiyə olunmur.
</details>

**Sual 9 — Index-i nə vaxt rebuild etmək lazımdır?**

**Vəziyyət:** Komanda hər həftə bütün index-ləri rebuild edir.

**Tapşırıq:**
1. Rebuild hansı halda həqiqətən faydalıdır?
2. Daimi rebuild niyə çox vaxt lazımsızdır?

<details><summary>✅ Cavab</summary>

İndeks çox parçalandıqda və ya çox silinmədən sonra rebuild edilir. Lakin əksər hallarda Oracle indeksi özü səmərəli saxlayır, ona görə rebuild avtomatik etməyin.

Əvvəl parçalanmanı ölçmək lazımdır (`INDEX_STATS` və ya `ANALYZE INDEX ... VALIDATE STRUCTURE`), sonra qərar vermək.
</details>

**Sual 10 — Invisible index nədir və nə üçün istifadə olunur?**

**Vəziyyət:** Bir index-in lazımsız olduğunu düşünürsən, amma silib sonra problem yaşamaqdan çəkinirsən.

**Tapşırıq:**
1. Invisible index bu vəziyyətdə necə kömək edir?
2. Lazım gələrsə index-i necə geri qaytarırsan?

<details><summary>✅ Cavab</summary>

`ALTER INDEX idx INVISIBLE` indeksi silmədən optimizatorun istifadəsini dayandırır. Əgər performans pisləşirsə, `VISIBLE` ilə dərhal geri qaytarmaq olar.

Bu, indeksin real təsirini silmədən test etmək üçün çox faydalıdır.
</details>

**Sual 11 — Sequence-də `CACHE` nə edir?**

**Vəziyyət:** Sequence `CACHE 20` ilə yaradılıb və server yenidən başladılandan sonra ID-lərdə boşluq yaranıb.

**Tapşırıq:**
1. `CACHE` performansı necə artırır?
2. Boşluqlar niyə yaranır?

<details><summary>✅ Cavab</summary>

`CACHE 20` sessiyaya 20 nömrəni əvvəlcədən yaddaşda saxlamağa imkan verir. Hər `NEXTVAL` çağırışında disk yazışı azalır, performans artır.

Lakin instans restart və ya çökəndə yaddaşdakı keşlənmiş nömrələr itir və ID-lərdə boşluq yaranır. Ardıcıl ID-lər vacib olduqda `NOCACHE` seçilir.
</details>

**Sual 12 — Sequence-də `ORDER` seçimi nə edir?**

**Vəziyyət:** RAC mühitində iki node sequence-dən nömrə alır və nömrələr zaman sırası ilə gəlmir.

**Tapşırıq:**
1. `ORDER` bu problemi necə həll edir?
2. Onun qiyməti nədir?

<details><summary>✅ Cavab</summary>

RAC mühitində `ORDER` seçimi nömrələrin çağırış sırası ilə verilməsini təmin edir. Əks halda hər node öz nömrələrini verə bilər və sıra pozula bilər.

Bu, performansa təsir edə bilər, çünki node-lar arasında koordinasiya lazımdır. Yalnız sıra vacib olduqda istifadə olunur.
</details>

**Sual 13 — Public synonym-un hansı riskləri var?**

**Vəziyyət:** Bazada yüzlərlə public synonym var və bir tətbiq səhv cədvələ müraciət edir.

**Tapşırıq:**
1. Public synonym hansı problemlərə səbəb ola bilər?
2. Synonym icazə verirmi?

<details><summary>✅ Cavab</summary>

Public synonym bütün istifadəçilər üçün görünür. Təhlükəsizlik baxımından icazə yenə əsas obyektdə yoxlanılır, lakin adların toqquşması və gözlənilməz yönləndirmə riski yaranır.

Qayda: mümkünsə private synonym, public yalnız ümumi və nəzarətli obyektlər üçün.
</details>

**Sual 14 — View-da `WITH CHECK OPTION` nə edir?**

**Vəziyyət:** `salary > 5000` şərtli view üzərindən bir işçinin maaşını 3000 etmək istəyirsən.

**Tapşırıq:**
1. `WITH CHECK OPTION` varsa nə baş verir?
2. Yoxdursa nə baş verir və bu niyə qəribə nəticədir?

<details><summary>✅ Cavab</summary>

View vasitəsilə `INSERT` və ya `UPDATE` edəndə, yeni sətir view-un `WHERE` şərtinə uyğun olmalıdır. Məsələn, `salary > 5000` view-u ilə maaşı 3000 olan sətir yazmaq olmaz.

Bu, view-un məntiqini məlumat bütövlüyünə çevirir.
</details>

**Sual 15 — Adi view ilə materialized view arasında fərq nədir?**

**Vəziyyət:** Ağır aqreqat hesabatı gün ərzində yüzlərlə dəfə açılır.

**Tapşırıq:**
1. Adi view hər açılanda nə edir?
2. Materialized view bu problemi necə həll edir və qiyməti nədir?

<details><summary>✅ Cavab</summary>

Adi view yalnız sorğunun təsviridir, hər istifadədə əsas cədvəlləri yenidən oxuyur. Materialized view isə nəticəni fiziki saxlayır və refresh tələb edir.

Materialized view ağır aqreqatlar və hesabatlar üçün sürətlidir, lakin məlumatın təzəliyi refresh-dən asılıdır.
</details>

**Sual 16 — Materialized view-da `ON DEMAND` və `ON COMMIT` fərqi nədir?**

**Vəziyyət:** Bir hesabat gündə bir dəfə yenilənə bilər, digəri isə həmişə aktual olmalıdır.

**Tapşırıq:**
1. Hər hesabat üçün hansı yenilənmə növünü seçirsən?
2. `ON COMMIT`-in yazma əməliyyatlarına təsiri nədir?

<details><summary>✅ Cavab</summary>

`ON DEMAND` yeniləməni əl ilə və ya planlı (job) ilə edir. `ON COMMIT` isə əsas cədvəl dəyişəndə tranzaksiya ilə avtomatik yeniləyir, lakin məhdudiyyətləri var (məsələn, bəzi join və aqreqatlar dəstəklənmir).

Seçim: təzəlik nə qədər vacibdirsə və yük nə qədərdirsə, ona görə.
</details>

**Sual 17 — Global temporary table-da `ON COMMIT DELETE ROWS` və `PRESERVE ROWS` fərqi nədir?**

**Vəziyyət:** Aralıq nəticələri temporary cədvələ yazıb `COMMIT` etdin və məlumat yox oldu.

**Tapşırıq:**
1. Səbəb nədir?
2. Məlumatı sessiya boyu saxlamaq üçün cədvəl necə yaradılmalıdır?

<details><summary>✅ Cavab</summary>

Global temporary table-da `ON COMMIT DELETE ROWS` (default) hər COMMIT-də məlumatı silir. `ON COMMIT PRESERVE ROWS` isə sessiya bitənə qədər saxlayır.

Hər sessiya öz məlumatını görür, başqa sessiyanın məlumatı görünmür. Ara hesablamalar üçün idealdır.
</details>

**Sual 18 — `CREATE DIRECTORY` obyekti nə üçün lazımdır?**

**Vəziyyət:** Serverdəki CSV faylını external table kimi oxumaq və ya Data Pump ilə export etmək lazımdır.

**Tapşırıq:**
1. Directory obyekti nəyi təyin edir?
2. İstifadəçiyə ona necə icazə verirsən?

<details><summary>✅ Cavab</summary>

`CREATE DIRECTORY` serverin fayl sistemində yol təyin edir ki, Oracle oradan fayl oxusun və ya yazsın (External Table, Data Pump). İstifadəçi yalnız icazə verilən directory-lərdə işləyə bilir.

Təhlükəsizlik üçün directory yolları məhdud və nəzarətli olmalıdır, çünki serverdə istənilən yol açılmamalıdır.
</details>

**Sual 19 — Cədvəl dəyişəndə ondan asılı obyektlər nə olur?**

**Vəziyyət:** `employees`-ə sütun əlavə etdin və bir neçə view və procedure `INVALID` statusuna düşdü.

**Tapşırıq:**
1. Niyə invalid oldular?
2. Onları necə yenidən aktivləşdirirsən?

<details><summary>✅ Cavab</summary>

Əsas cədvəl silinəndə və ya dəyişəndə view, procedure kimi asılı obyektlər invalid olur. Yenidən yaradılanda Oracle onları avtomatik recompile etməyə çalışır.

Dəyişiklik öncəsi asılılığı yoxlamaq üçün `DBA_DEPENDENCIES` görünüşü istifadə olunur.
</details>

**Sual 20 — `USER_TABLES`, `ALL_TABLES` və `DBA_TABLES` arasında fərq nədir?**

**Vəziyyət:** Başqa sxemin cədvəllərini görmək istəyirsən, amma `USER_TABLES` onları göstərmir.

**Tapşırıq:**
1. Hər görünüş nəyi göstərir?
2. Başqa sxemin cədvəllərini hansında axtarırsan?

<details><summary>✅ Cavab</summary>

`USER_TABLES` cari istifadəçinin cədvəlləri, `ALL_TABLES` bu istifadəçinin görə bildiyi bütün cədvəllər, `DBA_TABLES` isə bütün database cədvəlləri üçündür. Prefiks icazə səviyyəsini göstərir.

Bu görünüşlər metadata sorğusu üçün əsasdır və interview-də çox soruşulur.
</details>
