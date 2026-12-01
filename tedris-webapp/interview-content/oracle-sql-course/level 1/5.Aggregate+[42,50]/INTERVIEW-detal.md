## Əlavə suallar (5–20)

**Sual 5 — `MAX(last_name)` nə qaytarır və mətn sütunlarında sıralama nədən asılıdır?**

**Vəziyyət:** `MIN` və `MAX` adətən rəqəmlərlə işlədilir, amma `employees.last_name` mətn sütunudur.

**Tapşırıq:**
1. Bu sorğu nə qaytarır?
```sql
SELECT MIN(last_name), MAX(last_name) FROM employees;
```
2. Azərbaycan hərfləri (`ə`, `ş`, `ç`) olan soyadlarda nəticə niyə gözləniləndən fərqli ola bilər?

<details><summary>✅ Cavab</summary>

`MAX(last_name)` əlifba sırasına görə ən son soyadı verir. Mətn üçün `MIN` və `MAX` işləyir, amma sıralama `NLS_SORT` parametrindən asılıdır: Azərbaycan əlifbasında `ə`, `ş`, `ç` hərflərinin yeri fərqli ola bilər.

Hesabatda tutarlı sıralama lazımdırsa, `NLS_SORT` sessiyada təyin edilir və ya sütun üzrə `NLSSORT` ilə müqayisə olunur.
</details>

**Sual 6 — Sütundakı bütün dəyərlər NULL-dursa `SUM` 0 qaytarır, yoxsa NULL?**

**Vəziyyət:** 90-cı şöbədə heç bir işçinin komissiyası yoxdur (`commission_pct` hamısında NULL-dur).

**Tapşırıq:**
1. Bu sorğu nə qaytarır?
```sql
SELECT SUM(commission_pct) FROM employees WHERE department_id = 90;
```
2. Hesabatda NULL əvəzinə `0` göstərmək üçün sorğunu necə dəyişirsən?
3. "Komissiya yoxdur" ilə "komissiya sıfırdır" arasında fərq niyə vacibdir?

<details><summary>✅ Cavab</summary>

NULL. Aqreqat funksiyalar NULL-ları nəzərə almır, ona görə heç bir qeyri-NULL dəyər olmadıqda nəticə NULL-dur, 0 deyil. Bu, "satış yoxdur" və "satış sıfırdır" hallarının fərqli olduğunu göstərir.

Hesabatda 0 göstərmək lazımdırsa `NVL(SUM(col), 0)` yazılır. Lakin bu fərqi itirdiyini unutmayın.
</details>

**Sual 7 — Boş cədvəldə `COUNT(*)` və `MAX` nə qaytarır, neçə sətir gəlir?**

**Vəziyyət:** `new_emp` cədvəli yenicə yaradılıb, içində heç bir sətir yoxdur.

**Tapşırıq:**
1. Bu sorğu neçə sətir və hansı dəyərləri qaytarır?
```sql
SELECT COUNT(*), MAX(salary) FROM new_emp;
```
2. Sorğuya `GROUP BY department_id` əlavə etsək nəticə necə dəyişir?

<details><summary>✅ Cavab</summary>

`COUNT(*)` 0 verir, `MAX(salary)` isə NULL verir. GROUP BY olmadan aqreqat sorğu həmişə bir sətir qaytarır, sətir olmasa belə. Bu, tətbiqdə "nəticə yoxdur" halını yoxlamaq üçün əsas məqamdır: NULL və 0 fərqli mənalar daşıyır.
</details>

**Sual 8 — `GROUP BY` NULL dəyərləri ayrı-ayrı qruplara bölür, yoxsa bir qrupda birləşdirir?**

**Vəziyyət:** HR-da bir çox işçinin `commission_pct` dəyəri NULL-dur.

**Tapşırıq:**
1. Bu sorğuda komissiyası NULL olan işçilər neçə sətirdə göstərilir?
```sql
SELECT commission_pct, COUNT(*) FROM employees GROUP BY commission_pct;
```
2. `WHERE commission_pct = NULL` ilə müqayisədə `GROUP BY` NULL-lara niyə fərqli yanaşır?

<details><summary>✅ Cavab</summary>

GROUP BY bütün NULL-ları bir qrupda birləşdirir. Yəni `commission_pct` NULL olan bütün işçilər bir sətirdə sayılır. Bu, "komissiyasız işçilər" qrupunu görmək üçün faydalıdır.

Bu davranış `=` operatorundan fərqlidir (orada NULL bərabər deyil), amma qruplaşdırmada NULL-lar bərabər sayılır.
</details>

**Sual 9 — `WHERE`, `GROUP BY` və `HAVING` hansı ardıcıllıqla icra olunur və bu niyə vacibdir?**

**Vəziyyət:** Maaşı 3000-dən çox olan işçilər arasında orta maaşı 8000-dən yuxarı olan şöbələri tapmaq lazımdır.

**Tapşırıq:**
1. Sorğunu yaz.
2. Hansı şərt `WHERE`-ə, hansı şərt `HAVING`-ə yazılmalıdır? Niyə?
3. Üç hissənin icra ardıcıllığını göstər.

<details><summary>✅ Cavab</summary>

Əvvəl `WHERE` sətirləri süzür (qruplaşmadan əvvəl), sonra `GROUP BY` qruplaşdırır, sonra `HAVING` qrupları süzür. Bu sıra ona görə vacibdir ki, `WHERE`-də aqreqat olmur, `HAVING`-də isə sətir süzgəci lazım olsa səmərəsiz olur.

Yaxşı qayda: sətir şərti `WHERE`-də, qrup şərti `HAVING`-də.
</details>

**Sual 10 — `GROUP BY ROLLUP` adi `GROUP BY`-a əlavə olaraq hansı sətirləri qaytarır?**

**Vəziyyət:** Rəhbər həm hər şöbə-vəzifə cütü üzrə maaş cəmini, həm hər şöbənin cəmini, həm də şirkət üzrə ümumi cəmi bir hesabatda görmək istəyir.

**Tapşırıq:**
1. Bu sorğu hansı səviyyələrdə sətir qaytarır?
```sql
SELECT department_id, job_id, SUM(salary)
FROM employees
GROUP BY ROLLUP(department_id, job_id);
```
2. Alt cəm və ümumi cəm sətirlərini nəticədə necə tanıyırsan?
3. `CUBE` istifadə etsək nə dəyişərdi?

<details><summary>✅ Cavab</summary>

`GROUP BY ROLLUP(department_id, job_id)` üç səviyyəli nəticə verir: hər (şöbə, vəzifə) cütü, hər şöbənin cəmi və ümumi cəm. Səviyyələr sağdan soldan azalır.

Hesabat üçün çox faydalıdır: bir sorğuda alt cəmlər və ümumi cəm. `CUBE` isə bütün kombinasiyaları verir.
</details>

**Sual 11 — `GROUPING()` funksiyası nə qaytarır və ROLLUP nəticəsində nə üçün lazımdır?**

**Vəziyyət:** ROLLUP nəticəsində ümumi cəm sətrində `department_id` NULL görünür. Amma şöbəsi olmayan işçilərin qrupunda da `department_id` NULL-dur. İkisini ayırmaq lazımdır.

**Tapşırıq:**
1. `GROUPING(department_id)` hansı sətirdə `1`, hansında `0` qaytarır?
2. Ümumi cəm sətrində `department_id` yerinə `Ümumi` yazan sorğunu yaz.

<details><summary>✅ Cavab</summary>

`GROUPING(department_id)` sütun ROLLUP cəm sətrinə daxil olduqda 1, normal qrup sətirində 0 qaytarır. Bu, cəm sətrini normal sətirdən ayırmaq üçündür, məsələn `CASE` ilə "Ümumi" yazmaq.

Əks halda cəm sətrində şöbə adı NULL olur və istifadəçi bunu qrup kimi qəbul edə bilər.
</details>

**Sual 12 — `AVG(salary)` həmişə tam ədəd qaytarırmı?**

**Vəziyyət:** Şöbələr üzrə orta maaşı hesabatda göstərirsən və bəzi nəticələr `6461.68224299` kimi uzun kəsrlə çıxır.

**Tapşırıq:**
1. `AVG` niyə kəsrli nəticə verir?
2. Orta maaşı (a) 2 onluq rəqəmlə, (b) tam ədəd kimi göstərən sorğunu yaz.
3. `ROUND` ilə `TRUNC` burada nəticəni necə fərqli edir?

<details><summary>✅ Cavab</summary>

Xeyr, `AVG` kəsr verə bilər: maaşların ortası 6500.5 ola bilər. Oracle `AVG` nəticəsini NUMBER kimi saxlayır və dəqiqliyi qoruyur. Tam ədəd üçün `ROUND` və ya `TRUNC` tətbiq olunur.

Qeyd: ortanın yuvarlaqlaşdırılması hesabatda cəmlərin uyğunsuzluğuna səbəb ola bilər, ona görə qayda sənədə yazılmalıdır.
</details>

**Sual 13 — Şöbəsi olmayan (`department_id` NULL) işçilər `GROUP BY department_id` nəticəsində harada görünür?**

**Vəziyyət:** HR-da bir işçinin şöbəsi yoxdur, yəni onun `department_id` dəyəri NULL-dur. Hər şöbədə neçə işçi olduğunu sayırsan:

```sql
SELECT department_id, COUNT(*) AS emp_count
FROM employees
GROUP BY department_id
ORDER BY department_id;
```

**Tapşırıq:**
1. Bu sorğu neçə sətir qaytarır: yalnız mövcud şöbələr qədər, yoxsa bir sətir artıq?
2. Şöbəsi olmayan işçi nəticədə harada və necə görünür?
3. Həmin sətirdə `department_id` boş yerinə `Şöbəsiz` yazan sorğunu yaz.

<details><summary>✅ Cavab</summary>

`SELECT COUNT(*) FROM employees GROUP BY department_id` hər fərqli `department_id` üçün bir sətir qaytarır, NULL şöbə də ayrıca qrupdur. Yəni şöbəsi olmayan işçilər ayrıca sətirdə sayılır.

Bu, hesabatda "şöbəsi yoxdur" qrupunu görmək üçün faydalıdır. Lazım deyilsə `WHERE department_id IS NOT NULL` ilə çıxarılır.
</details>

**Sual 14 — `SELECT 'x', COUNT(*) FROM employees` `GROUP BY` olmadan işləyirmi?**

**Vəziyyət:** Aqreqat funksiya ilə yanaşı `GROUP BY`-da olmayan sütun yazmaq xəta verir (`ORA-00937`). Amma sabit dəyər (literal) yazanda vəziyyət fərqlidir.

**Tapşırıq:**
1. Bu iki sorğudan hansı işləyir, hansı xəta verir? Niyə?
```sql
SELECT 'Cəmi', COUNT(*) FROM employees;
SELECT last_name, COUNT(*) FROM employees;
```
2. İkinci sorğunu işlək etmək üçün iki yol göstər.

<details><summary>✅ Cavab</summary>

`SELECT 'x', COUNT(*) FROM employees` işləyir, çünki sabit (`'x'`) hər sətir üçün eynidir və GROUP BY olmadan aqreqat ilə birlikdə icazə verilir. Lakin `SELECT first_name, COUNT(*)` GROUP BY olmadan xəta verir, çünki `first_name` hər sətirdə fərqlidir.

Qayda: aqreqat olmayan hər sütun GROUP BY-da olmalıdır (sabitlər istisnadır).
</details>

**Sual 15 — `WHERE SUM(salary) > 100000` niyə xəta verir və necə düzəldilir?**

**Vəziyyət:** Maaş fondu 100 000-dən çox olan şöbələri tapmaq istəyirsən və belə yazırsan:

```sql
SELECT department_id, SUM(salary)
FROM employees
WHERE SUM(salary) > 100000
GROUP BY department_id;
```

**Tapşırıq:**
1. Oracle hansı xətanı verir və niyə?
2. Sorğunun düzgün variantını yaz.

<details><summary>✅ Cavab</summary>

`WHERE SUM(salary) > 100` xəta verir, çünki `WHERE` qruplaşmadan əvvəl icra olunur və hələ cəm mövcud deyil. Həll: `HAVING SUM(salary) > 100`.

Bu, icra sırasını bilmənin praktik nümunəsidir: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY.
</details>

**Sual 16 — `SUM(DISTINCT salary)` ilə `SUM(salary)` arasında fərq nədir?**

**Vəziyyət:** Bir şöbədə dörd işçi var, maaşları `5000, 5000, 5000, 7000`-dir.

**Tapşırıq:**
1. Bu şöbə üçün `SUM(salary)` və `SUM(DISTINCT salary)` nə qaytarır?
2. `COUNT(DISTINCT salary)` nə qaytarır?
3. Real hesabatda `SUM(DISTINCT ...)` niyə çox vaxt səhv nəticə verir?

<details><summary>✅ Cavab</summary>

`SUM(DISTINCT salary)` hər fərqli maaşı bir dəfə toplayır, `SUM(salary)` isə bütün sətirləri. Əgər 3 işçi 5000 alırsa, `SUM` 15000, `SUM(DISTINCT)` isə 5000 verir.

Bu, unikal dəyərlərin cəmi lazım olduqda istifadə olunur, lakin çox vaxt istənilən nəticə deyil. Biznes sualını dəqiq təyin etmək lazımdır.
</details>

**Sual 17 — `COUNT(commission_pct)` hansı işçiləri sayır, komissiyası olmayanlar da daxildirmi?**

**Vəziyyət:** Satış şöbəsinin müdiri soruşur: "Neçə işçimizin komissiyası var, neçəsinin yoxdur?"

**Tapşırıq:**
1. `COUNT(*)` ilə `COUNT(commission_pct)` bu sualın hansı hissəsinə cavab verir?
2. Bir sorğuda üç sütun çıxar: ümumi işçi sayı, komissiyası olanlar, komissiyası olmayanlar.

<details><summary>✅ Cavab</summary>

Komissiyası NULL olan işçiləri saymır. `COUNT(column)` yalnız NULL olmayan dəyərləri sayır, `COUNT(*)` isə bütün sətirləri. Bu fərq "komissiyası olanların sayı" sualına cavab verir.
</details>

**Sual 18 — Hər işçinin şöbə ortalaması ilə şirkət üzrə ümumi orta maaş arasındakı fərqi necə hesablayırsan?**

**Vəziyyət:** HR müdiri hər şöbə üçün görmək istəyir: şöbənin orta maaşı şirkətin ümumi orta maaşından nə qədər yuxarı və ya aşağıdır.

**Tapşırıq:** Bu sütunları çıxaran sorğunu yaz:
- `department_id`
- `dept_avg`: şöbənin orta maaşı
- `company_avg`: şirkətin ümumi orta maaşı
- `diff`: ikisinin fərqi

İpucu: ümumi ortalamanı subquery ilə hesablamaq olar.

<details><summary>✅ Cavab</summary>

İki yol var: correlated subquery (hər işçi üçün şöbə ortası) və ya inline view ilə şöbə ortalarını hesablayıb ümumi ortanı xaricdən çıxmaq. Ən sadə yanaşma: şöbə ortalarını `GROUP BY` ilə alıb ümumi `AVG` ilə müqayisə etmək.

Düzgün seçim cədvəlin ölçüsündən asılıdır: böyük cədvəldə bir dəfə GROUP BY, kiçikdə isə correlated də işləyir.
</details>

**Sual 19 — Oracle-da median necə hesablanır və `MEDIAN` ilə `AVG` nə vaxt fərqli nəticə verir?**

**Vəziyyət:** Bir şöbədə maaşlar `3000, 3200, 3500, 3800, 24000`-dir. Orta maaş bir nəfərin çox yüksək maaşı səbəbindən "şişir".

**Tapşırıq:**
1. Bu şöbə üçün `AVG(salary)` və `MEDIAN(salary)` nə qaytarır?
2. Hansı göstərici "tipik işçinin maaşını" daha düzgün göstərir? Niyə?
3. Şöbələr üzrə median maaşı göstərən sorğunu yaz.

<details><summary>✅ Cavab</summary>

Oracle-da `MEDIAN(salary)` adi aqreqat funksiyası kimi işləyir (Oracle 10g+). Analitik variant da var: `PERCENTILE_CONT` və `PERCENTILE_DISC`. Median ortalamadan fərqli olaraq ekstrem dəyərlərə həssas deyil, maaş bərabərsizliyini göstərmək üçün daha yaxşıdır.
</details>

**Sual 20 — Böyük cədvəldə `GROUP BY` niyə yavaş işləyə bilər və necə sürətləndirilir?**

**Vəziyyət:** `sales` cədvəlində 200 milyon sətir var. Bu sorğu dəqiqələrlə işləyir:

```sql
SELECT region_id, SUM(amount)
FROM sales
WHERE sale_date >= DATE '2025-01-01'
GROUP BY region_id;
```

**Tapşırıq:**
1. `GROUP BY` icrası zamanı hansı mərhələlər vaxt aparır?
2. Sorğunu sürətləndirmək üçün ən azı üç yol təklif et.

<details><summary>✅ Cavab</summary>

Böyük cədvəldə GROUP BY bütün sətirləri oxumalı, qrupları hash və ya sort ilə düzəltməlidir. Bu, PGA yaddaşı tələb edir və yaddaş çatmasa temp fayla yazır.

Yaxşılaşdırma yolları: uyğun indeks, partitioning (qrup sütunu üzrə), əvvəlcədən hesablanmış materialized view və lazımsız sütunları seçməmək.
</details>
