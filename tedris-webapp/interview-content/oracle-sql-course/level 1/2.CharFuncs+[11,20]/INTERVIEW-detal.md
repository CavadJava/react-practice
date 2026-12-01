## Əlavə suallar (5–20)

**Sual 5 — `LENGTH('')` nə qaytarır: 0, yoxsa NULL?**

**Vəziyyət:** Boş sətirləri yoxlamaq üçün `WHERE LENGTH(col) = 0` yazmısan, amma heç bir sətir qayıtmır.

**Tapşırıq:**
1. `LENGTH('')` nə qaytarır və niyə?
2. Oracle bu baxımdan digər bazalardan necə fərqlənir?
3. Boş dəyərləri düzgün necə tapırsan?

<details><summary>✅ Cavab</summary>

Oracle-da boş sətir (`''`) NULL ilə eyni qəbul olunur. Buna görə `LENGTH('')` sayı yox, NULL qaytarır. Bu, digər DBMS-lərdən (məsələn PostgreSQL, MySQL) fərqlidir, orada 0 olur.

Nəticə: `WHERE LENGTH(col) = 0` heç vaxt işləmir. Boş sətir yoxlamaq üçün `WHERE col IS NULL` yazılır. Bu fərq köçürülən kodda ən çox səhv yaradan yerlərdən biridir.
</details>

**Sual 6 — `INITCAP` sözün sərhədini necə müəyyən edir?**

**Vəziyyət:** Soyadlar kiçik hərflə saxlanıb: `o'brien`, `smith-jones`.

**Tapşırıq:**
1. `INITCAP('o''brien')` və `INITCAP('smith-jones')` nə qaytarır?
2. `INITCAP` hansı simvolları söz sərhədi sayır?

<details><summary>✅ Cavab</summary>

`INITCAP` hər "söz"ün birinci hərfini böyüdür, qalan hərfləri kiçildir. Söz sərhədi boşluq və ya qeyri-alfasayısal simvoldur, ona görə `o'brien` → `O'Brien` olur, tire də sərhəd sayılır: `smith-jones` → `Smith-Jones`.

Ad-soyad üçün faydalıdır, amma `McDonald` kimi xüsusi formalar `Mcdonald` olur. Bunları düzəltmək üçün xüsusi cədvəl və ya `REPLACE` lazımdır.
</details>

**Sual 7 — Oracle-da `CONCAT` neçə arqument qəbul edir və üç mətni necə birləşdirirsən?**

**Vəziyyət:** Ad, boşluq və soyadı birləşdirmək lazımdır.

**Tapşırıq:**
1. `CONCAT(first_name, ' ', last_name)` niyə xəta verir?
2. `CONCAT` ilə düzgün yazılış hansıdır?
3. Daha oxunaqlı alternativ nədir?

<details><summary>✅ Cavab</summary>

Oracle-da `CONCAT` yalnız iki arqument qəbul edir. Üç hissəni birləşdirmək üçün iç-içə yazılır: `CONCAT(CONCAT(a, b), c)`. Daha oxunaqlı yol `a || b || c`-dir.

Diqqət: `CONCAT`-da NULL olan arqument də nəticəni NULL edə bilməz, Oracle onu boş kimi qəbul edir (bax: Sual 9 modul 1). Standart SQL-də `CONCAT` bəzən fərqli davranır, ona görə köçürmədə yoxlanılır.
</details>

**Sual 8 — `SUBSTR`-də mənfi başlanğıc mövqeyi necə işləyir?**

**Vəziyyət:** Kodun son iki simvolunu götürmək lazımdır.

**Tapşırıq:**
1. `SUBSTR('ABCDEF', -2, 2)` nə qaytarır?
2. Mənfi mövqe haradan sayılır?

<details><summary>✅ Cavab</summary>

`SUBSTR(str, -2, 2)` başlanğıcı sondan sayır: -1 son simvol, -2 sondan ikinci. `SUBSTR('ABCDEF', -2, 2)` nəticəsi `EF`-dir. Bu, sətirin sonundan hissə çıxarmaq üçün rahatdır (məsələn fayl uzantısı).

Başlanğıc 0 olarsa, Oracle onu 1 kimi qəbul edir. Uzunluq mənfi olarsa NULL qaytarır.
</details>

**Sual 9 — `INSTR`-in dördüncü arqumenti nə üçündür?**

**Vəziyyət:** Mətndə simvolun ikinci rast gəlindiyi mövqeyi tapmaq lazımdır.

**Tapşırıq:**
1. `INSTR('banana', 'a', 1, 2)` nə qaytarır?
2. Üçüncü və dördüncü arqument nə deməkdir?

<details><summary>✅ Cavab</summary>

`INSTR(str, sub, start, occurrence)` dördüncü arqumentlə neçənci təkrarın mövqeyini verir. `INSTR('banana', 'a', 1, 2)` ikinci `a`-nın mövqeyidir, yəni 4.

Başlanğıc mənfi ola bilər, bu halda sondan axtarılır. Tapılmırsa 0 qaytarır. Bu nəticəni `SUBSTR` ilə birləşdirib sətirdən hissə çıxarmaq olar.
</details>

**Sual 10 — `LPAD` çox simvollu doldurma mətni ilə necə işləyir?**

**Vəziyyət:**
```sql
SELECT LPAD('ab', 5, 'xy') FROM dual;
```

**Tapşırıq:**
1. Nəticə nə olacaq?
2. `LPAD`-in praktik istifadəsinə bir nümunə ver.

<details><summary>✅ Cavab</summary>

`LPAD('ab', 5, 'xy')` nəticəsi `xyxab`-dır. Doldurma simvolu (`xy`) təkrar olunur, lazım olan qədər götürülür, sonuncu hissə kəsilmir.

Tipik istifadə: ID-ləri sıfırla doldurmaq (`LPAD(employee_id, 5, '0')` → `00100`). Sətir artıq uzundursa, LPAD onu sağdan kəsir.
</details>

**Sual 11 — Mətn hədəf uzunluqdan uzun olanda `RPAD` nə edir?**

**Vəziyyət:**
```sql
SELECT RPAD('abcdef', 3, '*') FROM dual;
```

**Tapşırıq:**
1. Nəticə nə olacaq?
2. Bu davranış hansı halda faydalı, hansı halda təhlükəlidir?

<details><summary>✅ Cavab</summary>

`RPAD('abcdef', 3, '*')` nəticəsi `abc`-dir. Sətir hədəf uzunluqdan uzundursa, RPAD onu kəsir, doldurmur. Bu, sabit uzunluqlu hesabat sütunları üçün faydalıdır, amma məlumat itkisi riski var.

Qayda: format üçün istifadə etməzdən əvvəl sütunun maksimal uzunluğunu yoxla.
</details>

**Sual 12 — `TRIM`-də `LEADING`, `TRAILING` və `BOTH` arasında fərq nədir?**

**Vəziyyət:**
```sql
SELECT TRIM(LEADING 'x' FROM 'xxaxx') FROM dual;
```

**Tapşırıq:**
1. Nəticə nə olacaq?
2. `TRAILING` və `BOTH` yazsaq nəticə necə dəyişir?
3. `TRIM` default olaraq nəyi silir?

<details><summary>✅ Cavab</summary>

`TRIM(LEADING 'x' FROM 'xxaxx')` nəticəsi `axx`-dir. `TRIM` default olaraq boşluq silir, `LEADING` (baş), `TRAILING` (son), `BOTH` (hər iki tərəf) ilə simvol və istiqamət seçilir.

`LTRIM` və `RTRIM` də var və bunlar yalnız bir tərəfdən işləyir, ikinci arqument alır (`LTRIM(s, 'x')`). Standart `TRIM` yazılışı daha yeni və əhatəlidir.
</details>

**Sual 13 — `REPLACE` üçüncü arqumentsiz yazılanda nə edir?**

**Vəziyyət:**
```sql
SELECT REPLACE('abc', 'b') FROM dual;
```

**Tapşırıq:**
1. Nəticə nə olacaq?
2. Bu xüsusiyyət nə üçün faydalıdır?

<details><summary>✅ Cavab</summary>

`REPLACE('abc', 'b')` nəticəsi `ac`-dir. Üçüncü arqument verilməyəndə axtarılan hissə silinir. Bu, sətirdən simvol və ya söz təmizləmək üçün faydalıdır: `REPLACE(phone, '-')` tire-ləri silir.

`REPLACE` tam sətir əvəzlədir, hər simvolu ayrıca yox (bu fərq `TRANSLATE` ilə müqayisə olunur, bax: əsas Sual 4).
</details>

**Sual 14 — `WHERE UPPER(last_name) = 'KING'` niyə adi index-dən istifadə etmir?**

**Vəziyyət:** `last_name` üzərində index var, amma bu sorğu böyük cədvəldə yavaş işləyir:
```sql
SELECT * FROM employees WHERE UPPER(last_name) = 'KING';
```

**Tapşırıq:**
1. Index niyə istifadə olunmur?
2. Problemi həll etməyin iki yolunu göstər.

<details><summary>✅ Cavab</summary>

`WHERE UPPER(last_name) = 'KING'` sütun üzərində funksiya olduğu üçün adi indeks istifadə olunmur. Həll iki yolludur:

1. **Funksional indeks:** `CREATE INDEX emp_upper_ln ON employees (UPPER(last_name));`
2. **Registrdən asılı olmayan NLS parametrləri:** `NLS_SORT = BINARY_CI`, `NLS_COMP = LINGUISTIC`.

Funksional indeks daha etibarlıdır, çünki hansı sorğuların indeksdən istifadə etdiyi aydındır.
</details>

**Sual 15 — `LENGTH` ilə `LENGTHB` arasında fərq nədir?**

**Vəziyyət:** `VARCHAR2(10 BYTE)` sütununa `Şəkər` sözü sığmır, halbuki cəmi 5 hərfdir.

**Tapşırıq:**
1. `LENGTH('Şəkər')` və `LENGTHB('Şəkər')` niyə fərqli nəticə verə bilər?
2. Bu, sütun ölçüsünü seçəndə nəyə təsir edir?

<details><summary>✅ Cavab</summary>

`LENGTH` simvol sayını, `LENGTHB` bayt sayını verir. Latın hərfləri üçün (ASCII) hər simvol 1 bayt olduğu üçün fərq yoxdur. Azərbaycan hərfləri (ə, ş, ç, ğ) və ya kiril simvolları UTF-8-də 2 bayt tutur, ona görə `LENGTHB` daha böyük olur.

Sütun ölçüsü (`VARCHAR2(50 BYTE)` və ya `CHAR`) bayt ilə təyin oluna bilər, bu səbəbdən uzunluq yoxlamasında `LENGTHB` vacibdir.
</details>

**Sual 16 — `ASCII` və `CHR` funksiyaları nə edir?**

**Vəziyyət:**
```sql
SELECT ASCII('A'), CHR(65) FROM dual;
```

**Tapşırıq:**
1. Hər funksiya nə qaytarır?
2. İkisi arasında əlaqə nədir?
3. Unicode simvollar üçün hansı funksiyalar istifadə olunur?

<details><summary>✅ Cavab</summary>

`ASCII('A')` 65 verir, `CHR(65)` isə `A` verir. Bunlar əks funksiyalardır: biri simvoldan koda, digəri koddan simvola keçir.

Unicode simvollar üçün `ASCII` ilk simvolun kodpointini verir, amma `CHR` bütün Unicode diapazonu üçün işləmir (`UNISTR` daha uyğundur). Buna görə çoxdilli sistemlərdə `UNISTR` və ya `NCHR` nəzərdən keçirilir.
</details>

**Sual 17 — Soyad və adı `King, STEVEN` formatında necə çıxarırsan?**

**Vəziyyət:** Hesabatda soyad baş hərfi böyük, ad isə tam böyük hərflə, aralarında vergül olmalıdır.

**Tapşırıq:** `employees` cədvəlindən bu formatda sütun çıxaran sorğunu yaz.

<details><summary>✅ Cavab</summary>

`INITCAP(last_name) || ', ' || UPPER(first_name)` nəticəsi `King, STEVEN` kimi olur. Format iki ayrı qayda birləşdirir: soyad oxunaqlı (baş hərf böyük), ad isə adətən böyük hərflə göstərilir.

Hesabatlarda eyni format standartlaşdırılmalıdır. Qaydanı bir yerdə (view və ya funksiya) saxlamaq, hər sorğuda təkrar yazmaqdan yaxşıdır.
</details>

**Sual 18 — Telefon nömrəsindən boşluq, tire və mötərizələri necə silirsən?**

**Vəziyyət:** Nömrələr `(050) 123-45 67` formatındadır, yalnız rəqəmlər saxlanmalıdır.

**Tapşırıq:**
1. Yalnız boşluqları necə silirsən?
2. Bir neçə simvolu eyni anda silmək üçün `TRANSLATE`-dən necə istifadə edirsən?

<details><summary>✅ Cavab</summary>

Sadə hal üçün `REPLACE(phone, ' ', '')` kifayətdir. Bir neçə simvolu eyni anda silmək üçün `TRANSLATE(phone, ' -()', ' ')` yazılmış hissələri silir, ya da iç-içə `REPLACE` istifadə olunur.

Daha mürəkkəb naxış (yalnız rəqəmləri saxlamaq və s.) üçün `REGEXP_REPLACE(phone, '[^0-9]')` ən təmiz yoldur (modul 13).
</details>

**Sual 19 — `UPPER(NULL)` nə qaytarır və bu `WHERE` şərtinə necə təsir edir?**

**Vəziyyət:** `WHERE UPPER(middle_name) <> 'X'` yazmısan və ortanca adı olmayan işçilər nəticəyə düşmür.

**Tapşırıq:**
1. `UPPER(NULL)` nə qaytarır?
2. NULL dəyərli sətirlər niyə nəticədə yoxdur?

<details><summary>✅ Cavab</summary>

NULL. Standart simvol funksiyaları NULL girişdə NULL qaytarır. Bu, NULL-u gizlətməmək üçün faydalıdır, amma `UPPER(col) = 'X'` şərtində NULL sətirlər də atılır, ona görə NULL ayrıca yoxlanılmalıdır.
</details>

**Sual 20 — `WHERE SUBSTR(first_name, 1, 1) = 'S'` böyük cədvəldə niyə yavaşdır?**

**Vəziyyət:** Adı `S` ilə başlayan işçiləri axtarırsan, cədvəldə milyonlarla sətir var.

**Tapşırıq:**
1. Bu şərt niyə index-dən istifadə etmir?
2. Eyni nəticəni index işlədən şəkildə necə yazırsan?

<details><summary>✅ Cavab</summary>

`WHERE SUBSTR(first_name, 1, 1) = 'S'` sütunu funksiya ilə sarıyır, buna görə adi indeks işləmir və cədvəl tam oxunur. Böyük cədvəldə bu, ciddi yavaşlıq yaradır.

Həll variantları:
1. Funksional indeks: `CREATE INDEX ... ON employees (SUBSTR(first_name,1,1))`.
2. Sorğunu dəyişmək: `WHERE first_name LIKE 'S%'` — bu halda sütun funksiya ilə sarılmır və `LIKE` prefiksi indeksdən istifadə edə bilər.
</details>
