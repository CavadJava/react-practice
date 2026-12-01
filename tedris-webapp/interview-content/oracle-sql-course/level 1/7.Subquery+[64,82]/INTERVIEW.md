# Modul 7 — Interview Hazırlığı

Mövzular: scalar, single-row, multi-row subquery, correlated subquery, `IN`, `ANY`, `ALL`, `EXISTS`, `NOT IN` və NULL tələsi, inline view. Sxem: **HR**.

---

## Sual 1 — `NOT IN` subquery-də NULL olanda niyə boş nəticə qaytarır?

> **Interviewer:** "Heç bir işçinin menecer olmadığı şöbələri tapmaq istəyirsiniz. `WHERE department_id NOT IN (SELECT department_id FROM employees)` yazdınız. Nəticə boşdur. Niyə?"

### 📖 Oxu və başa düş
- `NOT IN` subquery-də **bir NULL** varsa, nəticə həmişə UNKNOWN olur və heç bir sətir qaytarılmır.
- Subquery-də `department_id` NULL olan sətir varsa, bu tələ işləyir.
- Həll: subquery-də NULL-ları çıxarmaq (`WHERE department_id IS NOT NULL`) və ya `NOT EXISTS` istifadə etmək.

**Interview-də qısa cavab:** "`NOT IN`-də NULL varsa, hamısı UNKNOWN olur. Ona görə `NOT EXISTS` və ya NULL-suz subquery istifadə edirəm."

### 🧩 Məsələ
Heç bir işçisi olmayan şöbələri (`department_id`, `department_name`) göstərin. Həll `NOT EXISTS` ilə olsun.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `NOT EXISTS (SELECT 1 FROM employees e WHERE e.department_id = d.department_id)`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT d.department_id, d.department_name
FROM departments d
WHERE NOT EXISTS (
  SELECT 1
  FROM employees e
  WHERE e.department_id = d.department_id
);
```

**Tipik səhv:** `NOT IN (SELECT department_id FROM employees)` yazıb nəticənin boş olmasını "şöbə yoxdur" kimi izah etmək.

</details>

---

## Sual 2 — Correlated subquery nədir və necə işləyir?

> **Interviewer:** "Hər işçini öz şöbəsinin orta maaşı ilə müqayisə etmək istəyirsiniz: maaşı şöbə ortasından yuxarı olanlar."

<details>
<summary>✅ Cavab</summary>

Subquery xarici sorğunun cari sətirinə istinad edir (correlated):

```sql
SELECT e.first_name, e.salary, e.department_id
FROM employees e
WHERE e.salary > (
  SELECT AVG(e2.salary)
  FROM employees e2
  WHERE e2.department_id = e.department_id
);
```

Hər sətir üçün subquery ayrıca icra olunur. Böyük cədvəldə bu yavaş ola bilər, ona görə `AVG` ilə inline view + `JOIN` alternativ kimi düşünülür.

</details>

---

## Sual 3 — `IN`, `ANY` və `ALL` operatorları arasında fərq nədir?

> `salary > ANY (...)` və `salary > ALL (...)` fərqi nədir?

<details>
<summary>✅ Cavab</summary>

- `> ANY (list)`: siyahıdakı **hər hansı** birindən böyük (minimumdan böyük).
- `> ALL (list)`: siyahıdakı **hamısından** böyük (maksimumdan böyük).

Boş siyahıda `ANY` FALSE, `ALL` TRUE qaytarır. Bu incəlik interview-də soruşulur.

</details>

---

## Sual 4 — Inline view ilə hər şöbənin ən yüksək maaşlı işçisini necə tapırsan?

> Hər şöbənin ən yüksək maaşlı işçisini subquery ilə necə tapırsınız?

<details>
<summary>✅ Cavab</summary>

```sql
SELECT e.first_name, e.department_id, e.salary
FROM employees e
JOIN (
  SELECT department_id, MAX(salary) AS max_sal
  FROM employees
  GROUP BY department_id
) m
  ON e.department_id = m.department_id
 AND e.salary = m.max_sal;
```

`FROM`-dakı subquery inline view-dır. Əgər eyni maaşlı iki işçi varsa, hər ikisi qayıdır. Bunu qeyd etmək artı nöqtədir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Scalar subquery.** Scalar subquery nə qaytarmalıdır və nə olar çox sətir qaytararsa?
<details><summary>✅ Cavab</summary>Bir sətir, bir sütun. Çox sətir olarsa ORA-01427 xətası verir.</details>

**Sual 6 — Single row müqayisə.** `salary = (SELECT salary FROM employees WHERE last_name='King')` çox King varsa nə olar?
<details><summary>✅ Cavab</summary>Xəta verir. Çox sətir üçün `IN` və ya `ANY` istifadə olunmalıdır.</details>

**Sual 7 — IN ilə NULL.** `WHERE 1 IN (2, NULL)` nə verir?
<details><summary>✅ Cavab</summary>UNKNOWN, sətir atılır. IN-də NULL olduqda FALSE yerinə UNKNOWN qaytarır.</details>

**Sual 8 — ANY boş siyahı.** `salary > ANY (SELECT salary FROM employees WHERE 1=0)` nə verir?
<details><summary>✅ Cavab</summary>FALSE. Boş siyahıda ANY heç vaxt doğru olmur.</details>

**Sual 9 — ALL boş siyahı.** `salary > ALL (boş siyahı)` nə verir?
<details><summary>✅ Cavab</summary>TRUE. Boş siyahıda ALL həmişə doğrudur.</details>

**Sual 10 — EXISTS sütun.** `EXISTS (SELECT salary FROM ...)` ilə `EXISTS (SELECT 1 ...)` fərqi?
<details><summary>✅ Cavab</summary>Fərq yoxdur. EXISTS sütun dəyərinə baxmır, yalnız sətirin olub-olmadığına baxır.</details>

**Sual 11 — Correlated və performans.** Correlated subquery niyə böyük cədvəldə yavaşdır?
<details><summary>✅ Cavab</summary>Hər xarici sətir üçün subquery təkrar icra olunur. Join və ya inline view ilə əvəz etmək olar.</details>

**Sual 12 — Subquery FROM-da alias.** `FROM (SELECT ...)` subquery-sinin alias-ı lazımdırmı?
<details><summary>✅ Cavab</summary>Oracle-da FROM-dakı inline view üçün alias tövsiyə olunur və bəzi hallarda məcburidir, sütunlara istinad üçün.</details>

**Sual 13 — WITH (CTE).** `WITH` ifadəsi nə üçündür?
<details><summary>✅ Cavab</summary>Sorğunu ad verilmiş mərhələlərə bölür. Oxunaqlılığı artırır, təkrar subquery-ni birdəfəlik yazmağa imkan verir.</details>

**Sual 14 — Subquery ilə INSERT.** `INSERT INTO t SELECT ...` subquery-də NULL varsa nə olur?
<details><summary>✅ Cavab</summary>NULL cədvəldə NOT NULL məhdudiyyətini pozursa xəta verir, yoxsa NULL kimi yazılır.</details>

**Sual 15 — Subquery və sıralama.** Subquery-də ORDER BY nə zaman icazəlidir?
<details><summary>✅ Cavab</summary>Inline view-də və ya ROWNUM/FETCH ilə birlikdə. Scalar və IN subquery-lərdə adətən mənası olmur.</details>

**Sual 16 — ROWNUM və subquery.** İlk 5 maaşı `ROWNUM` ilə necə alırsınız?
<details><summary>✅ Cavab</summary>Əvvəl ORDER BY-lu subquery, sonra xaricdə `ROWNUM <= 5`. Əks sıra ORDER BY-dan əvvəl ROWNUM-u tətbiq edir.</details>

**Sual 17 — NOT IN və boş subquery.** Subquery boş olanda `NOT IN` nə verir?
<details><summary>✅ Cavab</summary>Bütün sətirləri qaytarır, çünki heç bir dəyər uyğun gəlmir.</details>

**Sual 18 — Scalar subquery SELECT-də.** SELECT siyahısında scalar subquery performansa necə təsir edir?
<details><summary>✅ Cavab</summary>Hər sətir üçün icra olunur. Çox sətirdə yavaş ola bilər, join ilə əvəz etmək olar.</details>

**Sual 19 — Subquery ilə UPDATE.** `UPDATE ... WHERE x IN (subquery)` hansı problemlə gələ bilər?
<details><summary>✅ Cavab</summary>Subquery-də NULL və ya çox sətir olarsa gözlənilməz nəticə. Əvvəl SELECT ilə yoxlamaq lazımdır.</details>

**Sual 20 — Subquery okunaqlılığı.** Dərin iç-içə subquery-lər niyə problemdir?
<details><summary>✅ Cavab</summary>Oxumaq və debug etmək çətinləşir. WITH və ya ayrı view ilə mərhələlərə bölmək daha yaxşıdır.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| NOT IN + NULL | Bir NULL hamısını boş edir |
| NOT EXISTS | NULL-a həssas deyil |
| Correlated | Hər sətir üçün ayrı icra |
| ANY / ALL | Minimum vs maksimum müqayisə |
| Inline view | FROM-dakı subquery |
