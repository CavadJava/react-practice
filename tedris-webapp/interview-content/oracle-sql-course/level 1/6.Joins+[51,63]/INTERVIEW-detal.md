## Əlavə suallar (5–20)

**Sual 5 — `RIGHT JOIN` ilə `LEFT JOIN` arasında fərq nədir?**

**Vəziyyət:** Komandada bəziləri `employees RIGHT JOIN departments`, bəziləri `departments LEFT JOIN employees` yazır.

**Tapşırıq:**
1. Bu iki yazılış eyni nəticəni verirmi?
2. Komanda kodunda hansını seçmək daha yaxşıdır və niyə?

<details><summary>✅ Cavab</summary>

Fərq yalnız hansı cədvəlin tam saxlandığındadır. `A RIGHT JOIN B` ilə `B LEFT JOIN A` eyni nəticəni verir. Komanda kodunda bir üsulu seçib sabit saxlamaq daha oxunaqlıdır, əksər hallarda `LEFT JOIN` yazılır.
</details>

**Sual 6 — `FULL OUTER JOIN` nə vaxt lazımdır?**

**Vəziyyət:** Bir hesabatda həm işçisi olmayan şöbələri, həm də şöbəsi olmayan işçiləri görmək lazımdır.

**Tapşırıq:**
1. Hansı join növü lazımdır?
2. Sorğunu yaz və nəticədə hansı sətirlərin NULL ilə gələcəyini izah et.

<details><summary>✅ Cavab</summary>

Hər iki tərəfdə uyğunsuz sətirləri görmək istədikdə. Məsələn, işçisi olmayan şöbələr və şöbəsi olmayan işçilər eyni hesabatda. Bu, iki cədvəl arasında fərqləri tapmaq və ya tam uyğunluq yoxlaması üçün faydalıdır.
</details>

**Sual 7 — `LEFT JOIN`-dan sonra `WHERE` şərti niyə onu `INNER JOIN`-a çevirir?**

**Vəziyyət:** Bütün işçiləri, yanında isə yalnız IT şöbəsinin adını göstərmək istəyirsən:
```sql
SELECT e.last_name, d.department_name
FROM employees e
LEFT JOIN departments d ON e.department_id = d.department_id
WHERE d.department_name = 'IT';
```

**Tapşırıq:**
1. Nəticədə niyə yalnız IT işçiləri qalır?
2. Bütün işçiləri saxlamaq üçün şərti hara köçürürsən?

<details><summary>✅ Cavab</summary>

`LEFT JOIN d ... WHERE d.department_name = 'IT'` LEFT JOIN-u faktiki olaraq INNER JOIN-a çevirir, çünki uyğunsuz sətirlərdə `department_name` NULL olur və WHERE onları atır. Şərt sağ cədvəl üçündürsə, `ON` bəndinə yazılmalıdır.

Bu, LEFT JOIN-un ən çox rast gəlinən səhvidir və hesabatda sətirlərin itməsinə səbəb olur.
</details>

**Sual 8 — Üç cədvəl birləşdirəndə join-ların sırası nəticəyə təsir edirmi?**

**Vəziyyət:** `employees`, `departments` və `locations` birləşdirilir. Bir variantda hamısı `INNER JOIN`, digərində `LEFT JOIN`-dur.

**Tapşırıq:**
1. `INNER JOIN`-da sıranı dəyişmək nəticəyə təsir edirmi?
2. `LEFT JOIN`-da sıra niyə vacibdir?

<details><summary>✅ Cavab</summary>

INNER join-da sıra nəticəni dəyişmir (optimizator sırasını seçir). Lakin LEFT və ya RIGHT join-da sıra mənalıdır: `A LEFT JOIN B LEFT JOIN C` ilə `A LEFT JOIN (B LEFT JOIN C)` fərqli ola bilər.

Qayda: xarici join-ları hansı cədvəlin tam saxlanmalı olduğuna görə sıralayın.
</details>

**Sual 9 — `JOIN ... USING` ilə `JOIN ... ON` arasında fərq nədir?**

**Vəziyyət:**
```sql
SELECT * FROM employees JOIN departments USING (department_id);
SELECT * FROM employees e JOIN departments d ON e.department_id = d.department_id;
```

**Tapşırıq:**
1. Nəticədə `department_id` sütunu neçə dəfə görünür?
2. `USING`-i nə vaxt istifadə etmək olmur?

<details><summary>✅ Cavab</summary>

`JOIN departments USING (department_id)` eyni adlı sütunla birləşir və həmin sütunu nəticədə bir dəfə göstərir. `ON` isə şərti açıq yazır və hər iki cədvəlin sütununu saxlayır.

`USING`-də sütun adı hər iki cədvəldə eyni olmalıdır. Adları fərqlidirsə `ON` lazımdır.
</details>

**Sual 10 — `NATURAL JOIN` niyə təhlükəli sayılır?**

**Vəziyyət:** `employees NATURAL JOIN departments` uzun müddət düzgün işləyib. Sonra cədvələ yeni sütun əlavə olunur və hesabat dəyişir.

**Tapşırıq:**
1. `NATURAL JOIN` hansı sütunlara görə birləşir?
2. Yeni sütun əlavə olunanda nəticə niyə dəyişə bilər?

<details><summary>✅ Cavab</summary>

`NATURAL JOIN` eyni adlı bütün sütunlarla birləşir. Cədvələ yeni sütun əlavə olunanda, əgər digər cədvəldə də eyni adlı sütun varsa, sorğunun nəticəsi səssizcə dəyişir.

Buna görə tövsiyə olunmur. Açıq `JOIN ... ON` yazmaq həm etibarlı, həm də oxunaqlıdır.
</details>

**Sual 11 — Self join-da ləqəb (alias) vermək niyə məcburidir?**

**Vəziyyət:**
```sql
SELECT last_name, last_name
FROM employees JOIN employees ON manager_id = employee_id;
```

**Tapşırıq:**
1. Bu sorğu hansı xətanı verir?
2. Ləqəblərlə düzgün yaz.

<details><summary>✅ Cavab</summary>

Eyni cədvəlin iki nüsxəsi birləşdirildikdə Oracle hansı nüsxənin hansı sütun olduğunu ləqəbsiz ayıra bilmir və `ORA-00918: column ambiguously defined` verir. Ləqəb (`e` və `m`) hər sütun istinadını açıq edir.

Məsələn, `e.manager_id = m.employee_id` yazılışı həm oxunaqlı, həm də düzgündür.
</details>

**Sual 12 — Join nəticəsində təkrar sətirlər çıxanda `DISTINCT` əlavə etmək düzgün həlldirmi?**

**Vəziyyət:** İşçiləri `job_history` ilə birləşdirəndən sonra bəzi işçilər nəticədə iki-üç dəfə görünür. Kimsə `SELECT DISTINCT` əlavə etməyi təklif edir.

**Tapşırıq:**
1. Təkrar sətirlər adətən haradan yaranır?
2. `DISTINCT` niyə çox vaxt səbəbi gizlədir?
3. Düzgün yanaşma nədir?

<details><summary>✅ Cavab</summary>

Join nəticəsində təkrar sətir görünəndə `DISTINCT` ilə gizlətmək həmişə həll deyil. Təkrar adətən join şərtinin çox uyğunluq verməsindən gəlir (məsələn, bir sətir iki sətirlə uyğun gəlir).

Düzgün yol: səbəbi tapmaq, açar və şərti yoxlamaq. `DISTINCT` yalnız səbəb məlum və qəbul olunandırsa istifadə olunmalıdır.
</details>

**Sual 13 — Anti join nədir və uyğunluğu olmayan sətirləri hansı üsullarla tapırsan?**

**Vəziyyət:** Heç bir işçisi olmayan şöbələri tapmaq lazımdır.

**Tapşırıq:**
1. `LEFT JOIN ... WHERE ... IS NULL` ilə sorğunu yaz.
2. Eyni nəticəni `NOT EXISTS` ilə yaz.
3. Hansını seçirsən və niyə?

<details><summary>✅ Cavab</summary>

Heç bir uyğunluğu olmayan sətirləri tapmaq üçün iki yaygın üsul var: `LEFT JOIN ... WHERE sağ.key IS NULL` və `NOT EXISTS`. Hər ikisi eyni nəticə verir, lakin `NOT IN` NULL-a həssas olduğu üçün tövsiyə olunmur.

Məsələn, heç bir işçisi olmayan şöbələr: `LEFT JOIN employees e ON ... WHERE e.employee_id IS NULL`.
</details>

**Sual 14 — Semi join (`EXISTS`) adi join-dan nə ilə fərqlənir?**

**Vəziyyət:** Ən azı bir işçisi olan şöbələrin siyahısı lazımdır. `JOIN` ilə yazanda hər şöbə işçi sayı qədər təkrarlanır.

**Tapşırıq:**
1. Niyə təkrarlanır?
2. `EXISTS` ilə sorğunu yaz və fərqi izah et.

<details><summary>✅ Cavab</summary>

`EXISTS` hər sol sətir üçün yalnız uyğunluq olub-olmadığını yoxlayır və sətirləri təkrarlamır. Join isə hər uyğunluq üçün ayrı sətir verir. Əgər bir şöbədə 10 işçi varsa, join şöbəni 10 dəfə göstərə bilər, `EXISTS` isə bir dəfə.

Yalnız varlıq yoxlanılanda `EXISTS` daha düzgün və çox vaxt daha sürətlidir.
</details>

**Sual 15 — Köhnə `(+)` sintaksisi ilə `FULL OUTER JOIN` yazmaq olarmı?**

**Vəziyyət:** Köhnə layihədə yalnız `(+)` istifadə olunur və iki tərəfin bütün sətirləri lazımdır.

**Tapşırıq:**
1. `(+)` ilə `FULL OUTER JOIN` yazmaq mümkündürmü?
2. Köhnə yolla bu nəticə necə alınırdı?
3. ANSI sintaksisi ilə necə yazılır?

<details><summary>✅ Cavab</summary>

Köhnə sintaksisdə `(+)` yalnız LEFT və ya RIGHT üçün işləyir, FULL üçün birbaşa yoxdur. Köhnə yolla iki `UNION` lazım olurdu. ANSI `FULL OUTER JOIN` bunu bir sorğuda edir.

Yeni kodda ANSI sintaksisi tövsiyə olunur.
</details>

**Sual 16 — Join açarı hər iki tərəfdə NULL olanda sətirlər birləşirmi?**

**Vəziyyət:** İki cədvəldə `region_code` NULL olan sətirlər var və join nəticəsində görünmür.

**Tapşırıq:**
1. `ON a.region_code = b.region_code` niyə bu sətirləri birləşdirmir?
2. NULL-ları da birləşdirmək lazımdırsa nə edirsən?

<details><summary>✅ Cavab</summary>

`ON a.key = b.key` şərtində hər iki açar NULL olanda sətirlər birləşmir, çünki `NULL = NULL` UNKNOWN verir. Bu, bəzi cədvəllərdə NULL açarlı sətirlərin itməsinə səbəb olur.

Əgər NULL-ları bərabər saymaq lazımdırsa, `ON (a.key = b.key OR (a.key IS NULL AND b.key IS NULL))` yazılır. Bu, performansa təsir edə bilər.
</details>

**Sual 17 — Optimizator hash join-u nə vaxt seçir?**

**Vəziyyət:** İki böyük cədvəlin bərabərlik şərti ilə join-unda planda `HASH JOIN` görürsən.

**Tapşırıq:**
1. Hash join hansı şərtlərdə seçilir?
2. Statistikalar bu seçimə necə təsir edir?

<details><summary>✅ Cavab</summary>

Optimizator adətən bərabərlik şərti olan böyük cədvəllər üçün hash join seçir, xüsusilə bir cədvəl kiçik olduqda (hash cədvəli yaddaşa sığdıqda). Statistikaya görə qərar verilir.

Nested loop kiçik nəticə və indeks olduqda, sort-merge isə sıralanmış məlumatda üstündür.
</details>

**Sual 18 — Üç cədvəldən birinin join şərti unudulanda nə baş verir?**

**Vəziyyət:** `employees`, `departments` və `jobs` birləşdirilir, amma `jobs` üçün şərt yazılmayıb. Nəticə gözləniləndən qat-qat çoxdur.

**Tapşırıq:**
1. Nəticə niyə bu qədər böyükdür?
2. Bu səhvi tez necə aşkar edirsən?

<details><summary>✅ Cavab</summary>

Üç cədvəldə bir join şərti unudulsa, nəticə iki cədvəlin hasilinə çevrilir. Məsələn 107 işçi × 27 şöbə × 23 vəzifə ≈ 55000 sətir. Böyük cədvəllərdə bu, sorğunu və serveri ciddi yükləyir.

Qayda: hər yeni cədvəl üçün join şərti yazılıb-yazılmadığını yoxlayın. Planı `EXPLAIN` ilə görmək faydalıdır.
</details>

**Sual 19 — Eyni nəticəni join və ya subquery ilə yaza bilirsənsə, hansını seçirsən?**

**Vəziyyət:** Şöbə adı ilə birlikdə işçiləri göstərmək və ya yalnız müəyyən şöbələrin işçilərini süzmək lazımdır.

**Tapşırıq:**
1. Hansı halda join daha uyğundur?
2. Hansı halda subquery (`EXISTS`/`IN`) daha uyğundur?

<details><summary>✅ Cavab</summary>

Eyni nəticəni join və ya subquery ilə yazmaq olar. Join adətən daha aydındır və optimizator üçün əlverişlidir, xüsusilə nəticədə sütunlar lazım olduqda. `EXISTS` isə yalnız yoxlama üçün, nəticə sütunu olmadan daha uyğundur.

Qərar: nəticədə bu cədvəlin sütunları lazımdırsa join, yalnız varlıq yoxlanırsa EXISTS.
</details>

**Sual 20 — Join olan sorğuda `SELECT *` yazmaq niyə problem yaradır?**

**Vəziyyət:** `SELECT * FROM employees e JOIN departments d ON ...` nəticəsi tətbiqdə səhv oxunur.

**Tapşırıq:**
1. Nəticədə hansı sütunlar təkrarlanır?
2. Bu, tətbiqə və performansa necə təsir edir?

<details><summary>✅ Cavab</summary>

Join-da `*` eyni adlı sütunları (məsələn `department_id`) iki dəfə göstərir, nəticə qarışır və tətbiq sınır. Həm də lazımsız sütunlar şəbəkə ilə gəlir.

Həll: sütunları cədvəl ləqəbi ilə açıq yazmaq (`e.first_name, d.department_name`).
</details>
