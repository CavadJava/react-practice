## Əlavə suallar (5–20)

**Sual 5 — Package dəyişənləri sessiyalar arasında paylaşılırmı?**

**Vəziyyət:** Package-də `g_counter` dəyişəni var. İstifadəçi A onu 10 edir, istifadəçi B isə öz sessiyasında oxuyur.

**Tapşırıq:**
1. B hansı dəyəri görür?
2. Package dəyişəni nə qədər müddət yaşayır?

<details><summary>✅ Cavab</summary>

Package-in dəyişənləri hər sessiya üçün ayrıca saxlanılır. Bir istifadəçinin dəyişdirdiyi dəyər digərində görünmür. Bu, sessiya vəziyyətini (state) package-də saxlamağa imkan verir.

Diqqət: bu dəyişənlər COMMIT ilə sıfırlanmır, sessiya bitəndə itir. Bütün istifadəçilər üçün paylaşılan məlumat package dəyişəni ilə saxlanmamalıdır.
</details>

**Sual 6 — Package-in initialization bloku nə vaxt icra olunur?**

**Vəziyyət:** Package body-nin sonunda `BEGIN ... END` bloku var və orada konfiqurasiya cədvəldən oxunur.

**Tapşırıq:**
1. Bu blok neçə dəfə və nə vaxt icra olunur?
2. Belə blok nə üçün faydalıdır?

<details><summary>✅ Cavab</summary>

Package body-də `BEGIN ... END` bloku (initialization) package ilk dəfə sessiyada çağırılanda bir dəfə icra olunur. Sonrakı çağırışlarda təkrar icra olunmur.

Bu, başlanğıc dəyərləri yükləmək və ya konfiqurasiya oxumaq üçün istifadə olunur.
</details>

**Sual 7 — Associative array ilə nested table arasında fərq nədir?**

**Vəziyyət:** Müştəri ID-sinə görə məlumatı yaddaşda saxlamaq və bəzi hallarda kolleksiyanı SQL cədvəlinin sütununda saxlamaq lazımdır.

**Tapşırıq:**
1. İki kolleksiya növünün əsas fərqlərini sırala.
2. Hər tapşırıq üçün hansını seçirsən?

<details><summary>✅ Cavab</summary>

Associative array (`INDEX BY`) yalnız PL/SQL-də işləyir, indeksi integer və ya string ola bilər və ölçüsü məhdud deyil. Nested table isə ardıcıl indeksə malikdir və SQL-də (tablo kimi) istifadə oluna bilər.

Seçim: yalnız PL/SQL emalı üçün associative array, SQL ilə birləşdirmək üçün nested table.
</details>

**Sual 8 — VARRAY nədir və nə vaxt istifadə olunur?**

**Vəziyyət:** Hər işçi üçün ən çox 3 telefon nömrəsi saxlanmalıdır və sıra vacibdir.

**Tapşırıq:**
1. VARRAY bu tələbə niyə uyğundur?
2. Maksimum ölçü aşılanda nə baş verir?

<details><summary>✅ Cavab</summary>

VARRAY-in maksimum ölçüsü əvvəlcədən təyin olunur və elementlərin sırası qorunur. Ölçü aşılanda xəta verir.

Sabit və kiçik siyahılar (məsələn, bir işçinin 3 telefon nömrəsi) üçün uyğundur.
</details>

**Sual 9 — Collection-ların əsas metodları nə edir?**

**Vəziyyət:** Bəzi elementləri silinmiş (seyrək) kolleksiyanı döngü ilə gəzmək lazımdır.

**Tapşırıq:**
1. `EXISTS`, `COUNT`, `FIRST`, `LAST`, `NEXT`, `DELETE` metodlarını izah et.
2. Seyrək kolleksiyanı təhlükəsiz gəzən döngü yaz.

<details><summary>✅ Cavab</summary>

`EXISTS(i)` elementin mövcudluğunu yoxlayır, `COUNT` elementlərin sayını verir, `FIRST` / `LAST` ilk və son indeksi verir, `NEXT` / `PRIOR` növbəti və əvvəlki indeksə keçir. Mövcud olmayan elementə müraciət `NO_DATA_FOUND` verir.

Döngədə `FIRST` ... `LAST` ilə gedəndə silinmiş indekslər olduqda `NEXT` istifadə olunur.
</details>

**Sual 10 — `FORALL ... SAVE EXCEPTIONS` nə edir?**

**Vəziyyət:** `FORALL` ilə 10 000 sətir əlavə olunur, 15 sətir constraint-i pozur və bütün əməliyyat dayanır.

**Tapşırıq:**
1. `SAVE EXCEPTIONS` bu vəziyyəti necə dəyişir?
2. Səhv sətirləri necə tapırsan?

<details><summary>✅ Cavab</summary>

Default olaraq `FORALL`-da bir sətir səhv olsa, bütün əməliyyat dayanır. `SAVE EXCEPTIONS` səhvləri toplayır, qalan sətirlər icra olunur və sonda `SQL%BULK_EXCEPTIONS` ilə səhvlər oxunur.

Bu, böyük partiyada bir neçə səhv sətiri təhlil etmək üçün faydalıdır.
</details>

**Sual 11 — `BULK COLLECT`-də `LIMIT` niyə istifadə olunur?**

**Vəziyyət:** 5 milyon sətiri `BULK COLLECT` ilə bir dəfəyə oxuyan proses yaddaş xətası ilə dayandı.

**Tapşırıq:**
1. Səbəb nədir?
2. `LIMIT` ilə düzgün döngünü yaz.

<details><summary>✅ Cavab</summary>

Böyük sorğunun bütün nəticəsi yaddaşa yüklənəndə PGA-nı doldura bilər. `LIMIT 1000` ilə nəticə hissə-hissə oxunur, hər hissə emal olunur və yaddaş azad olur.

Balans: çox kiçik limit çox kontekst keçidi, çox böyük limit çox yaddaş deməkdir. Adətən 100–1000 arası seçilir.
</details>

**Sual 12 — `EXECUTE IMMEDIATE ... USING` nə edir və niyə vacibdir?**

**Vəziyyət:** Dinamik sorğu istifadəçi daxil etdiyi dəyəri birbaşa SQL mətninə birləşdirir.

**Tapşırıq:**
1. Bu yanaşmanın riskləri nədir?
2. `USING` ilə təhlükəsiz variantı yaz.

<details><summary>✅ Cavab</summary>

`USING` dəyərləri bind variable kimi ötürür, yəni SQL mətninə birbaşa yazılmır. Bu, SQL injection riskini azaldır və SQL-in parse olunmuş planını təkrar istifadə etməyə imkan verir.

Məsələn: `EXECUTE IMMEDIATE 'SELECT ... WHERE id = :1' INTO v USING p_id;`.
</details>

**Sual 13 — `DBMS_SQL` nə vaxt `EXECUTE IMMEDIATE` əvəzinə lazımdır?**

**Vəziyyət:** İstifadəçi istənilən cədvəli seçir və sorğunun sütun sayı və tipləri əvvəlcədən məlum deyil.

**Tapşırıq:**
1. Niyə burada `EXECUTE IMMEDIATE` çətinlik yaradır?
2. `DBMS_SQL` nəyə imkan verir?

<details><summary>✅ Cavab</summary>

`DBMS_SQL` sütun sayı və tipi runtime-da məlum olmadıqda lazımdır, məsələn istifadəçinin seçdiyi ixtiyari cədvəlin sorğusu. Daha çox kod tələb edir.

Adi hallarda `EXECUTE IMMEDIATE` kifayətdir və daha sadədir.
</details>

**Sual 14 — Row-level və statement-level trigger arasında fərq nədir?**

**Vəziyyət:** Bir `UPDATE` 500 sətri dəyişir. Bir trigger hər sətrin köhnə dəyərini log etməli, digəri isə yalnız "cədvəl dəyişdi" qeydini yazmalıdır.

**Tapşırıq:**
1. Hər tapşırıq üçün hansı trigger növü lazımdır?
2. Hər biri neçə dəfə icra olunur?

<details><summary>✅ Cavab</summary>

Row-level trigger (`FOR EACH ROW`) hər dəyişən sətir üçün bir dəfə icra olunur, `:NEW` və `:OLD` dəyərlərinə müraciət edə bilir. Statement-level trigger əməliyyat üçün bir dəfə icra olunur, sətirlərə müraciət etmir.

Audit sətir dəyişikliyi üçün row-level, sayğac və ya ümumi qeyd üçün statement-level istifadə olunur.
</details>

**Sual 15 — Compound trigger nədir və hansı problemi həll edir?**

**Vəziyyət:** Row-level trigger-də öz cədvəlini oxuyanda mutating table xətası alırsan.

**Tapşırıq:**
1. Compound trigger-in bölmələri hansılardır?
2. Bu xətanı aradan qaldırmaq üçün necə istifadə olunur?

<details><summary>✅ Cavab</summary>

Compound trigger BEFORE STATEMENT, BEFORE EACH ROW, AFTER EACH ROW, AFTER STATEMENT bölmələrini bir yerdə birləşdirir. Sətir dəyişikliklərini yığıb statement sonunda emal etmək üçün idealdır.

Bu, mutating table problemini (bax: Sual 16) həll etməyin standart yoludur.
</details>

**Sual 16 — Mutating table (`ORA-04091`) xətası nə vaxt çıxır?**

**Vəziyyət:** `employees` üzərində row-level trigger şöbənin orta maaşını hesablamaq üçün eyni cədvəldən `SELECT` edir.

**Tapşırıq:**
1. Xəta niyə çıxır?
2. Həll yollarını sırala.

<details><summary>✅ Cavab</summary>

Row-level trigger öz cədvəlini dəyişdirən və ya oxuyan sorğu icra edəndə bu xəta yaranır: trigger hələ işləyən cədvəlin vəziyyətini oxumağa çalışır.

Həll: compound trigger, və ya sətir məlumatını paket dəyişənlərində saxlayıb statement sonunda işləmək, ya da trigger məntiqini tətbiqə çıxarmaq.
</details>

**Sual 17 — `PRAGMA AUTONOMOUS_TRANSACTION` nə edir?**

**Vəziyyət:** Xəta baş verəndə əsas tranzaksiya `ROLLBACK` olunur, amma xəta qeydi log cədvəlində qalmalıdır.

**Tapşırıq:**
1. Autonomous transaction bunu necə təmin edir?
2. Onu səhv istifadə etməyin riski nədir?

<details><summary>✅ Cavab</summary>

Bu pragma procedure-ə öz müstəqil tranzaksiyasını verir. Procedure COMMIT etdikdə, çağıran tranzaksiyanın ROLLBACK-indən asılı olmadan saxlanılır.

Ən çox audit log yazmaq üçündür: əsas əməliyyat geri alınsa belə, cəhd qeydi qalır.
</details>

**Sual 18 — `PRAGMA EXCEPTION_INIT` nə edir?**

**Vəziyyət:** FK pozuntusu (`ORA-02292`) üçün xüsusi mesaj göstərmək istəyirsən, amma bu xətanın hazır adı yoxdur.

**Tapşırıq:** Xətaya ad verib onu tutan kodu yaz.

<details><summary>✅ Cavab</summary>

Konkret ORA kodunu adlandırılmış exception-a bağlayır: `e_fk EXCEPTION; PRAGMA EXCEPTION_INIT(e_fk, -2292);`. Sonra `WHEN e_fk THEN` ilə tutmaq olur.

Bu, kodu oxunaqlı edir və ümumi `WHEN OTHERS` yazmağın qarşısını alır.
</details>

**Sual 19 — PL/SQL ilə SQL arasında kontekst keçidi nədir?**

**Vəziyyət:** 100 000 sətirlik döngüdə hər iterasiyada bir `INSERT` var və proses yavaşdır.

**Tapşırıq:**
1. Kontekst keçidi nədir və burada neçə dəfə baş verir?
2. Sayını necə azaldırsan?

<details><summary>✅ Cavab</summary>

Hər SQL çağırışı PL/SQL-dən SQL mühərrikinə keçid tələb edir. Döngədə bu, 100 000 sətir üçün 100 000 keçid deməkdir. Bu, əsasən CPU overhead-dir və sorğu özü sürətli olsa belə yavaşlıq yaradır.

Həll: `BULK COLLECT` və `FORALL` ilə keçidləri azaltmaq və ya tək SQL ilə işi bitirmək.
</details>

**Sual 20 — Böyük PL/SQL kodunu necə təşkil edirsən?**

**Vəziyyət:** Bütün biznes məntiqi bir neçə min sətirlik bir procedure-dədir.

**Tapşırıq:** Kodu təşkil etmək üçün hansı prinsiplərə əməl edirsən?

<details><summary>✅ Cavab</summary>

Böyük PL/SQL kodu package-lərə bölünür: məntiq ayrı package-lərdə, public interfeys spesifikasiyada, implementasiya body-də. Hər package üçün unit test (utPLSQL kimi), versiyalama (Git) və sənədləşdirmə olmalıdır.

Dəyişiklik zamanı spesifikasiyanı dəyişməmək, yalnız body-ni yeniləmək asılı obyektləri invalid etməmək üçün vacibdir.
</details>
