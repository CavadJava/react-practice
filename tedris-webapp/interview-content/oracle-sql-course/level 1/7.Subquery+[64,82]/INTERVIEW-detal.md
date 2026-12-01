## Əlavə suallar (5–20)

**Sual 5 — Scalar subquery birdən çox sətir və ya heç bir sətir qaytaranda nə baş verir?**

**Vəziyyət:** `SELECT` siyahısında hər işçi üçün şöbə adını subquery ilə gətirirsən.

**Tapşırıq:**
1. Subquery iki sətir qaytarsa nə olur?
2. Heç bir sətir qaytarmasa nə olur?

<details><summary>✅ Cavab</summary>

Scalar subquery tam bir sətir və bir sütun qaytarmalıdır. Əgər çox sətir qaytararsa, Oracle `ORA-01427: single-row subquery returns more than one row` xətası verir.

Çox sətir gözlənilirsə `IN`, `ANY` və ya `ALL` istifadə olunur. Scalar subquery ən çox tək dəyər (məsələn, ən son tarix və ya tək ID) üçün yazılır.
</details>

**Sual 6 — Subquery birdən çox sətir qaytaranda `=` operatoru niyə xəta verir?**

**Vəziyyət:** King ilə eyni maaşı alan işçiləri axtarırsan, amma şirkətdə iki King var:
```sql
WHERE salary = (SELECT salary FROM employees WHERE last_name = 'King')
```

**Tapşırıq:**
1. Hansı xəta çıxır?
2. Sorğunu iki fərqli şəkildə düzəlt.

<details><summary>✅ Cavab</summary>

`salary = (SELECT salary FROM employees WHERE last_name = 'King')` sorğusunda bir neçə King varsa, xəta verir. Həll: `salary IN (...)` yazmaq, və ya şərti sorğunu daraltmaq (məsələn, employee_id ilə).

Bu, tətbiqdə gözlənilməz xətaya səbəb ola bilər, ona görə unikal açarla müraciət tövsiyə olunur.
</details>

**Sual 7 — Siyahıda NULL olanda `IN` necə davranır?**

**Vəziyyət:**
```sql
SELECT 'tapıldı' FROM dual WHERE 1 IN (2, NULL);
```

**Tapşırıq:**
1. Sorğu sətir qaytarırmı?
2. `IN`-i `OR` şərtlərinə açaraq səbəbi izah et.

<details><summary>✅ Cavab</summary>

`WHERE 1 IN (2, NULL)` nəticəsi UNKNOWN-dur, sətir atılır. Çünki `1 = NULL` UNKNOWN verir və `IN` bütün müqayisələri OR ilə birləşdirir: `1=2 OR 1=NULL` → `FALSE OR UNKNOWN` = UNKNOWN.

Müsbət nəticə üçün 1 siyahıda olmalıdır. NULL-ın varlığı `NOT IN` ilə birlikdə daha təhlükəlidir (bax: əsas Sual 1).
</details>

**Sual 8 — `> ANY` subquery-si heç bir sətir qaytarmasa nəticə nə olur?**

**Vəziyyət:** `WHERE salary > ANY (SELECT salary FROM employees WHERE department_id = 999)`, belə şöbə yoxdur.

**Tapşırıq:**
1. Şərt TRUE, FALSE, yoxsa UNKNOWN olur?
2. Neçə sətir qayıdır?

<details><summary>✅ Cavab</summary>

`salary > ANY (boş siyahı)` nəticəsi FALSE-dur. ANY "hər hansı birindən böyük" deməkdir, siyahı boşdursa heç biri yoxdur və şərt doğru ola bilməz.

Bu incəlik müsahibədə tez-tez soruşulur, çünki intuisiyaya zidd gəlir.
</details>

**Sual 9 — `> ALL` subquery-si heç bir sətir qaytarmasa nəticə nə olur?**

**Vəziyyət:** `WHERE salary > ALL (SELECT salary FROM employees WHERE department_id = 999)`, belə şöbə yoxdur.

**Tapşırıq:**
1. Şərt TRUE, FALSE, yoxsa UNKNOWN olur?
2. Bu, hansı gözlənilməz nəticəyə gətirə bilər?

<details><summary>✅ Cavab</summary>

`salary > ALL (boş siyahı)` nəticəsi TRUE-dur. ALL "hamısından böyük" deməkdir və boş siyahıda yoxlanılacaq heç nə olmadığı üçün şərt boşluqda doğru sayılır.

Yəni `ANY` boşda FALSE, `ALL` boşda TRUE verir. Bu məntiqi bilmək NULL və boş nəticə hallarının düzgün idarəsi üçün vacibdir.
</details>

**Sual 10 — `EXISTS`-in içində hansı sütunu seçmək nəticəyə təsir edirmi?**

**Vəziyyət:** İki yazılış:
```sql
WHERE EXISTS (SELECT salary FROM employees e WHERE e.department_id = d.department_id)
WHERE EXISTS (SELECT 1      FROM employees e WHERE e.department_id = d.department_id)
```

**Tapşırıq:**
1. Nəticələr fərqlidirmi?
2. `EXISTS` əslində nəyi yoxlayır?

<details><summary>✅ Cavab</summary>

`EXISTS (SELECT salary FROM ...)` ilə `EXISTS (SELECT 1 ...)` eyni nəticə verir. EXISTS sütun dəyərinə baxmır, yalnız sətirin olub-olmadığını yoxlayır. Ona görə ən çox `SELECT 1` yazılır, bu da niyyəti aydın göstərir.
</details>

**Sual 11 — Correlated subquery böyük cədvəldə niyə yavaş ola bilər?**

**Vəziyyət:** 100 000 sətirlik cədvəldə hər işçini öz şöbəsinin ortalaması ilə müqayisə edən correlated subquery dəqiqələrlə işləyir.

**Tapşırıq:**
1. Yavaşlığın səbəbi nədir?
2. Sorğunu daha sürətli necə yaza bilərsən?

<details><summary>✅ Cavab</summary>

Correlated subquery xarici sorğunun hər sətri üçün təkrar icra olunur. 100 000 sətirlik cədvəldə bu, 100 000 ayrı sorğu deməkdir.

Həll: join və ya inline view ilə bir dəfəyə hesablamaq. Optimizator bəzən bunu özü edir (unnesting), lakin hər zaman yox.
</details>

**Sual 12 — Inline view-a alias vermək nə vaxt lazımdır?**

**Vəziyyət:**
```sql
SELECT x.dept, x.avg_sal
FROM (SELECT department_id dept, AVG(salary) avg_sal
      FROM employees GROUP BY department_id) x;
```

**Tapşırıq:**
1. `x` alias-ı nə üçündür?
2. Inline view içindəki hesablanmış sütunlara niyə də alias vermək lazımdır?

<details><summary>✅ Cavab</summary>

`FROM (SELECT ...) alias` yazılışında alias çox vaxt tələb olunur, xüsusilə xarici sorğuda həmin inline view-un sütunlarına istinad etmək üçün. Alias olmadan bəzi hallarda `ORA-00942` və ya belə xətalar çıxa bilər.

Qayda: inline view-a həmişə qısa, aydın alias verin.
</details>

**Sual 13 — `WITH` (CTE) nə üçün istifadə olunur?**

**Vəziyyət:** Eyni subquery sorğuda üç yerdə təkrarlanır və oxumaq çətinləşib.

**Tapşırıq:**
1. `WITH` ilə bu sorğunu necə sadələşdirirsən?
2. CTE-nin subquery-dən əsas üstünlükləri nədir?

<details><summary>✅ Cavab</summary>

`WITH` sorğunun mərhələlərini adlandırılmış bloklara bölür. Eyni subquery bir neçə yerdə lazım olduqda bir dəfə yazılır və istifadə olunur. Oxunaqlılıq çox artır.

Oracle bəzən CTE-ni materialize edir, bəzən isə sorğuya inline edir. Performans üçün `/*+ MATERIALIZE */` hint-i də mövcuddur.
</details>

**Sual 14 — `INSERT INTO ... SELECT` sorğusunda subquery NULL qaytaranda nə baş verir?**

**Vəziyyət:** İşçiləri arxiv cədvəlinə köçürürsən, bəzilərinin `department_id`-si NULL-dur, arxivdə isə bu sütun `NOT NULL`-dur.

**Tapşırıq:**
1. Nə baş verir?
2. Bu problemi əvvəlcədən necə aşkar edirsən?

<details><summary>✅ Cavab</summary>

`INSERT INTO t SELECT ...` subquery-də NULL varsa, hədəf sütunda NOT NULL məhdudiyyəti olduqda xəta verir. Əks halda NULL olaraq yazılır.

Qayda: sorğunun nəticəsini `INSERT` etməzdən əvvəl `SELECT` ilə yoxlayın, xüsusilə NULL və tip uyğunluğu.
</details>

**Sual 15 — Subquery-də `ORDER BY` nə vaxt mənalıdır?**

**Vəziyyət:** Kimsə `WHERE dept_id IN (SELECT ... ORDER BY ...)` yazıb.

**Tapşırıq:**
1. Burada `ORDER BY` nəticəyə təsir edirmi?
2. Subquery-də `ORDER BY` hansı halda vacibdir?

<details><summary>✅ Cavab</summary>

Scalar və `IN` subquery-də `ORDER BY` mənasızdır, çünki nəticə sıra ilə istifadə olunmur. Inline view-da və ya `ROWNUM` / `FETCH FIRST` ilə birlikdə ORDER BY mənalıdır.

Oracle 12c-dən `FETCH FIRST n ROWS ONLY` ilə yuxarı sətirləri sıralı şəkildə seçmək olar.
</details>

**Sual 16 — Ən yüksək 5 maaşı `ROWNUM` ilə necə düzgün tapırsan?**

**Vəziyyət:** Bu sorğu ən yüksək 5 maaşı qaytarmalıdır, amma təsadüfi 5 sətir verir:
```sql
SELECT last_name, salary FROM employees
WHERE ROWNUM <= 5
ORDER BY salary DESC;
```

**Tapşırıq:**
1. Səhv haradadır?
2. Düzgün sorğunu yaz.

<details><summary>✅ Cavab</summary>

Düzgün yol: əvvəl `ORDER BY` ilə sıralayan inline view, sonra xaricdə `ROWNUM <= 5`. Əgər `ROWNUM` sıralamadan əvvəl tətbiq olunsa, səhv 5 sətir seçilir.

Oracle 12c+ üçün ən sadə yol: `ORDER BY salary DESC FETCH FIRST 5 ROWS ONLY`.
</details>

**Sual 17 — Subquery heç bir sətir qaytarmasa `NOT IN` nə qaytarır?**

**Vəziyyət:** `WHERE department_id NOT IN (SELECT department_id FROM closed_departments)`, `closed_departments` isə boşdur.

**Tapşırıq:**
1. Xarici sorğu neçə sətir qaytarır?
2. Bu nəticə məntiqi cəhətdən düzgündürmü?

<details><summary>✅ Cavab</summary>

Subquery heç bir sətir qaytarmırsa, `NOT IN` bütün xarici sətirləri qaytarır, çünki heç bir dəyər siyahıda yoxdur. Bu məntiqi düzgündür, lakin gözlənilməz görünə bilər.

Yoxlama: `NOT EXISTS` də eyni nəticəni verir və NULL-a həssas deyil.
</details>

**Sual 18 — `SELECT` siyahısındakı scalar subquery niyə yavaş ola bilər?**

**Vəziyyət:**
```sql
SELECT e.last_name,
       (SELECT d.department_name FROM departments d
        WHERE d.department_id = e.department_id) AS dept
FROM employees e;
```

**Tapşırıq:**
1. Böyük cədvəldə bu sorğu niyə yavaşdır?
2. Eyni nəticəni daha sürətli necə yazırsan?

<details><summary>✅ Cavab</summary>

`SELECT` siyahısındakı scalar subquery hər sətir üçün icra olunur, buna görə böyük cədvəldə yavaşdır. Məsələn, hər işçi üçün şöbə adını ayrı sorğu ilə almaq.

Həll: join ilə bir dəfəyə almaq. Scalar subquery kiçik nəticə və ya keş ilə işləyəndə uyğundur.
</details>

**Sual 19 — `UPDATE ... WHERE id IN (SELECT ...)` yazanda subquery hansı riskləri yaradır?**

**Vəziyyət:** Müəyyən şöbələrin işçilərinin maaşı subquery ilə seçilib artırılır.

**Tapşırıq:**
1. Subquery NULL və ya gözlənilməz sətirlər qaytarsa nə baş verə bilər?
2. `UPDATE`-dən əvvəl nəyi yoxlayırsan?

<details><summary>✅ Cavab</summary>

`UPDATE t SET x = ... WHERE id IN (SELECT ...)` subquery-də NULL və ya çox sətir olarsa gözlənilməz nəticə verə bilər. Yəni bəzi sətirlər yenilənməyə bilər və ya səhv dəyər alar.

Qayda: əvvəl subquery-ni `SELECT` ilə icra edib sayını və nümunəni yoxlayın, sonra `UPDATE` edin.
</details>

**Sual 20 — Dərin iç-içə subquery-lər niyə problemlidir?**

**Vəziyyət:** Hesabat sorğusunda dörd səviyyəli iç-içə subquery var, səhvi tapmaq çətindir.

**Tapşırıq:**
1. Belə sorğunun əsas problemləri nələrdir?
2. Onu necə sadələşdirirsən?

<details><summary>✅ Cavab</summary>

Üç-dörd səviyyəli iç-içə subquery oxumağı və debug etməyi çətinləşdirir, performansı da çətin proqnozlaşdırılır. Hər səviyyə ayrıca yoxlanmalıdır.

Həll: `WITH` ilə mərhələlərə bölmək, ayrı view yaratmaq və ya ara nəticəni müvəqqəti cədvəldə saxlamaq.
</details>
