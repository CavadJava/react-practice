## Əlavə suallar (5–20)

**Sual 5 — `PARTITION BY` olmadan analitik funksiya necə işləyir?**

**Vəziyyət:**
```sql
SELECT last_name, salary, ROW_NUMBER() OVER (ORDER BY salary DESC) AS rn
FROM employees;
```

**Tapşırıq:**
1. Nömrələmə hansı qrup daxilində aparılır?
2. Bu sorğuya hansı halda `PARTITION BY` əlavə etmək lazımdır?

<details><summary>✅ Cavab</summary>

`ROW_NUMBER() OVER (ORDER BY salary)` bütün cədvəli bir pəncərə kimi qəbul edir və sıra cədvəl üzrə verilir. Bu, qlobal sıralama lazım olduqda düzgündür.

`PARTITION BY` əlavə edəndə hər qrup öz sıra nömrəsini alır. Qruplaşdırma GROUP BY kimi sətirləri birləşdirmir, sətirlər qalır.
</details>

**Sual 6 — `NTILE(4)` nə edir və nə üçün istifadə olunur?**

**Vəziyyət:** İşçiləri maaşa görə 4 bərabər qrupa (kvartilə) bölmək lazımdır.

**Tapşırıq:**
1. `NTILE(4) OVER (ORDER BY salary)` ilə sorğunu yaz.
2. Sətir sayı 4-ə bölünməyəndə qruplar necə paylanır?

<details><summary>✅ Cavab</summary>

`NTILE(4) OVER (ORDER BY salary)` sətirləri 4 təxminən bərabər qrupa bölür və hər sətrə qrup nömrəsi (1–4) verir. Bu, kvartillər və ya səviyyələr üzrə bölgü üçün istifadə olunur.

Sətir sayı 4-ə bölünmürsə, qruplar bir sətir fərqlə ola bilər. Bu, sadə bölgü üçündür, statistik kvartil deyil.
</details>

**Sual 7 — `PERCENT_RANK` nəyi hesablayır?**

**Vəziyyət:** Hər işçinin şirkətdə maaşa görə nisbi yerini (0 ilə 1 arasında) göstərmək lazımdır.

**Tapşırıq:**
1. `PERCENT_RANK`-ın düsturu nədir?
2. Ən aşağı və ən yuxarı sətir hansı dəyərləri alır?

<details><summary>✅ Cavab</summary>

Düsturu: `(rank - 1) / (sətir sayı - 1)`. Ən aşağı sətir 0, ən yuxarı 1 alır. Bu, sətirin sıralamadakı nisbi yerini göstərir.

Qeyd: tək sətir olduqda bölmə sıfıra gedir, Oracle bu halda 0 verir.
</details>

**Sual 8 — Hər işçinin sətrində öz şöbəsinin ən yüksək maaşını `FIRST_VALUE` ilə necə göstərirsən?**

**Vəziyyət:** Hesabatda hər işçinin yanında öz şöbəsinin ən yüksək maaşı olmalıdır, sətirlər itməməlidir.

**Tapşırıq:** `FIRST_VALUE` ilə sorğunu yaz və `GROUP BY` ilə fərqini izah et.

<details><summary>✅ Cavab</summary>

`FIRST_VALUE(salary) OVER (PARTITION BY department_id ORDER BY salary DESC)` hər işçi sətrinə öz şöbəsinin ən yüksək maaşını yazır. Sətirlər itmir, hər sətirdə məlumat görünür.

Bu, GROUP BY-dan fərqlidir: GROUP BY sətirləri birləşdirir, analitik isə hər sətri saxlayır.
</details>

**Sual 9 — `LAST_VALUE` niyə qrupun sonuncu dəyərini yox, cari sətrin dəyərini qaytarır?**

**Vəziyyət:**
```sql
SELECT last_name, salary,
       LAST_VALUE(salary) OVER (PARTITION BY department_id ORDER BY salary) AS max_sal
FROM employees;
```
`max_sal` hər sətirdə işçinin öz maaşına bərabər çıxır.

**Tapşırıq:**
1. Səbəb nədir?
2. Sorğunu düzəlt.

<details><summary>✅ Cavab</summary>

Default çərçivə `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`-dur. Buna görə `LAST_VALUE` cari sətirin dəyərini verir, qrupun son dəyərini yox.

Düzəliş: `LAST_VALUE(salary) OVER (PARTITION BY department_id ORDER BY salary DESC ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)`.
</details>

**Sual 10 — `COUNT(*) OVER (PARTITION BY ...)` nə qaytarır və `GROUP BY`-dan nə ilə fərqlənir?**

**Vəziyyət:** Hər işçinin yanında öz şöbəsindəki işçi sayını göstərmək lazımdır.

**Tapşırıq:**
1. Analitik `COUNT` ilə sorğunu yaz.
2. Eyni nəticəni `GROUP BY` ilə niyə birbaşa ala bilmirsən?

<details><summary>✅ Cavab</summary>

`COUNT(*) OVER (PARTITION BY department_id)` hər sətirdə öz şöbəsinin sətir sayını verir. GROUP BY-dan fərqli olaraq sətirlər itmir.

Bu, hər sətirdə "ümumi" məlumatı göstərmək və ya nisbət hesablamaq üçün faydalıdır.
</details>

**Sual 11 — Hərəkətli ortalamanı (moving average) necə hesablayırsan?**

**Vəziyyət:** İşə qəbul sırası ilə hər işçi üçün özü və əvvəlki iki işçinin maaş ortalamasını göstərmək lazımdır.

**Tapşırıq:** Windowing clause ilə sorğunu yaz.

<details><summary>✅ Cavab</summary>

`AVG(salary) OVER (ORDER BY hire_date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)` son üç sətrin (cari daxil) ortasını verir. Sıra `hire_date`-ə görədir.

`ROWS` fiziki sətir sayı ilə işləyir. Tarixə görə eyni gündə çox sətir varsa, `RANGE` fərqli nəticə verə bilər.
</details>

**Sual 12 — Analitik funksiyanın nəticəsini niyə birbaşa `WHERE`-də süzmək olmur?**

**Vəziyyət:** Hər şöbədə yalnız birinci sıradakı işçini görmək istəyirsən və `WHERE ROW_NUMBER() OVER (...) = 1` yazırsan.

**Tapşırıq:**
1. Bu niyə xəta verir?
2. Düzgün sorğunu yaz.

<details><summary>✅ Cavab</summary>

Analitik funksiyalar SELECT mərhələsində hesablanır, `WHERE` isə ondan əvvəl icra olunur. Ona görə analitik nəticəyə görə filtr üçün iç-içə sorğu (inline view) lazımdır.

Nümunə: əvvəl `ROW_NUMBER` ilə sıralayan inline view, sonra xaricdə `WHERE rn = 1`.
</details>

**Sual 13 — `LISTAGG` nə edir?**

**Vəziyyət:** Hər şöbə üçün işçilərin adlarını əlifba sırası ilə vergüllə bir sətirdə göstərmək lazımdır.

**Tapşırıq:**
1. `LISTAGG` ilə sorğunu yaz.
2. Nəticə çox uzun olanda hansı problem çıxır?

<details><summary>✅ Cavab</summary>

`LISTAGG(first_name, ', ') WITHIN GROUP (ORDER BY first_name)` qrupdakı adları vergüllə birləşdirir. GROUP BY ilə birlikdə işləyir.

Uzun nəticə 4000 bayt limitini keçərsə xəta verir. Oracle 12.2+ üçün `ON OVERFLOW TRUNCATE` ilə bu idarə oluna bilər.
</details>

**Sual 14 — `RATIO_TO_REPORT` nə qaytarır?**

**Vəziyyət:** Hər işçinin maaşının öz şöbəsinin ümumi maaş fondundakı payını göstərmək lazımdır.

**Tapşırıq:**
1. `RATIO_TO_REPORT` ilə sorğunu yaz.
2. Bir şöbə daxilində payların cəmi nəyə bərabərdir?

<details><summary>✅ Cavab</summary>

`RATIO_TO_REPORT(salary) OVER (PARTITION BY department_id)` hər işçinin öz şöbə maaş fondundakı payını verir (0–1 arası). Cəmi hər şöbə üçün 1-dir.

Faiz üçün nəticəni 100-ə vurmaq kifayətdir. Bu, paya görə bölgü hesabatında istifadə olunur.
</details>

**Sual 15 — `CUME_DIST` nəyi hesablayır və `PERCENT_RANK`-dan nə ilə fərqlənir?**

**Vəziyyət:** Hər işçi üçün "şirkətdə neçə faiz işçi ondan az və ya onun qədər qazanır" sualına cavab lazımdır.

**Tapşırıq:**
1. Bu sual üçün hansı funksiya uyğundur?
2. Onun `PERCENT_RANK`-dan fərqini izah et.

<details><summary>✅ Cavab</summary>

`CUME_DIST` cari sətirdən aşağı və ona bərabər sətirlərin nisbətini verir. Məsələn, maaşı şöbənin medianından yuxarı olanların payını anlamaq üçün faydalıdır.

`PERCENT_RANK`-dan fərqi: birincisi "bu sətirdən aşağı" nisbətidir, ikincisi isə rank-ə əsaslanır.
</details>

**Sual 16 — Analitik funksiyanın `ORDER BY` hissəsində NULL-lar harada yerləşir?**

**Vəziyyət:** İşçiləri komissiyaya görə azalan sıra ilə nömrələyirsən və komissiyası NULL olanlar birinci yerlərə düşür.

**Tapşırıq:**
1. Bu niyə baş verir?
2. NULL-ları sona necə keçirirsən?

<details><summary>✅ Cavab</summary>

Oracle default olaraq ASC sıralamada NULL-ları sonda qoyur, DESC-də isə başda. Bu, `ROW_NUMBER` və ya `RANK` nəticəsini dəyişir.

Dəqiq nəzarət üçün `NULLS FIRST` və ya `NULLS LAST` yazılmalıdır.
</details>

**Sual 17 — Eyni maaşlı işçilərə `RANK` və `DENSE_RANK` hansı nömrələri verir?**

**Vəziyyət:** Üç işçinin maaşı eynidir və ən yüksəkdir, dördüncü işçinin maaşı daha azdır.

**Tapşırıq:**
1. `RANK` bu dörd işçiyə hansı nömrələri verir?
2. `DENSE_RANK` hansı nömrələri verir?
3. Hansını nə vaxt seçirsən?

<details><summary>✅ Cavab</summary>

Üç işçi eyni maaşda olduqda `RANK` onlara 1, 1, 1 verir, növbəti sətir isə 4 alır (boşluq). `DENSE_RANK` isə 1, 1, 1, 2 verir.

Hansının lazım olduğu biznes sualına görədir: "neçənci yerdədir" (RANK) və ya "neçənci fərqli dəyərdədir" (DENSE_RANK).
</details>

**Sual 18 — Eyni pəncərəni bir neçə funksiyada təkrar yazmamaq üçün nə edirsən?**

**Vəziyyət:** Sorğuda dörd analitik funksiya eyni `OVER (PARTITION BY department_id ORDER BY salary)` istifadə edir.

**Tapşırıq:** `WINDOW` bəndi ilə sorğunu sadələşdir.

<details><summary>✅ Cavab</summary>

Eyni pəncərəni bir neçə funksiyada təkrar yazmaq əvəzinə `WINDOW w AS (PARTITION BY department_id ORDER BY salary)` ilə adlandırmaq olar, sonra `OVER w` yazılır. Sorğu qısalır və səhv riski azalır.

Bu xüsusiyyət Oracle-da mövcuddur və oxunaqlılığı artırır.
</details>

**Sual 19 — Analitik funksiyalar correlated subquery-lərdən niyə adətən daha sürətlidir?**

**Vəziyyət:** Hər işçi üçün şöbə ortalaması, şöbə maksimumu və şöbə sayı correlated subquery-lərlə hesablanır.

**Tapşırıq:**
1. Bu yanaşma niyə yavaşdır?
2. Analitik funksiyalarla yazanda nə dəyişir?

<details><summary>✅ Cavab</summary>

Analitik funksiya cədvəli bir dəfə oxuyub bir sorğuda bir neçə hesablama aparır. Eyni nəticəni correlated subquery-lərlə yazmaq cədvəli dəfələrlə oxuyardı.

Bu səbəbdən analitik funksiyalar çox vaxt daha sürətli olur, xüsusilə sıralama və kumulyativ hesablamalarda.
</details>

**Sual 20 — `LAG`-ın üçüncü arqumenti nə üçündür?**

**Vəziyyət:**
```sql
SELECT last_name, salary, LAG(salary, 1, 0) OVER (ORDER BY hire_date) AS prev
FROM employees;
```

**Tapşırıq:**
1. Birinci sətirdə `prev` nə olur?
2. Üçüncü arqument yazılmasa nə olardı?

<details><summary>✅ Cavab</summary>

`LAG(salary, 1, 0)` ilk sətir üçün 0 verir, çünki üçüncü arqument əvvəlki sətir olmadıqda istifadə olunan default dəyərdir. Default verilməsə NULL olur.

Default dəyər hesablamada NULL-un yayılmasının qarşısını almaq üçün faydalıdır, lakin 0-ın mənalı olub-olmadığını yoxlamaq lazımdır.
</details>
