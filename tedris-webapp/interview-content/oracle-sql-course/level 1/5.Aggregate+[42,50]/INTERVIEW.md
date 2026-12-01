# Modul 5 — Interview Hazırlığı

Mövzular: aqreqat funksiyalar (COUNT, SUM, AVG, MIN, MAX), GROUP BY, HAVING, DISTINCT aqreqatlarda. Sxem: **HR**.

---

## Sual 1 — `COUNT(*)` ilə `COUNT(sütun)` arasında fərq nədir?

> **Interviewer:** "`COUNT(*)`, `COUNT(commission_pct)` və `COUNT(DISTINCT department_id)` nə qaytarır?"

### 📖 Oxu və başa düş
- `COUNT(*)` bütün sətirləri sayır, NULL-lardan asılı deyil.
- `COUNT(column)` yalnız NULL olmayan dəyərləri sayır.
- `COUNT(DISTINCT column)` təkrarları çıxıb unikal NULL olmayan dəyərləri sayır.

**Interview-də qısa cavab:** "`*` sətir sayır, sütun adı NULL-ları çıxır, `DISTINCT` təkrarları da."

### 🧩 Məsələ
HR-da işçi sayı, komissiyası olan işçi sayı və neçə fərqli şöbə olduğunu bir sorğuda göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Üç aqreqatı eyni `SELECT`-də yaz, `FROM employees` ilə.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT COUNT(*)                       AS all_employees,
       COUNT(commission_pct)          AS with_commission,
       COUNT(DISTINCT department_id)  AS distinct_departments
FROM employees;
```

**Tipik səhv:** `COUNT(commission_pct)`-u bütün işçilər sayılır kimi qəbul etmək.

</details>

---

## Sual 2 — `GROUP BY` olan sorğunun `SELECT` siyahısına hansı sütunları yazmaq olar?

> **Interviewer:** "`SELECT department_id, first_name, AVG(salary) FROM employees GROUP BY department_id` niyə xəta verir?"

<details>
<summary>✅ Cavab</summary>

`GROUP BY`-da olmayan və aqreqat funksiyasının içində olmayan sütun (`first_name`) `SELECT`-də ola bilməz. Hər şöbə üçün bir sətir qaytarılır, onda hansı `first_name` göstərilməlidir? Oracle buna icazə vermir: `ORA-00979: not a GROUP BY expression`.

Düzəliş: `first_name`-i çıxar, ya da `GROUP BY`-a əlavə et (lakin bu, nəticəni dəyişir).

</details>

---

## Sual 3 — `HAVING` ilə `WHERE` arasında fərq nədir?

> **Interviewer:** "Ortalama maaşı 8000-dən çox olan şöbələri necə tapırsınız? `WHERE AVG(salary) > 8000` niyə işləmir?"

### 📖 Oxu və başa düş
- `WHERE` qruplaşmadan **əvvəl** sətirləri süzür, aqreqat funksiyası orada yoxdur.
- `HAVING` qruplaşdırmadan **sonra** qrupları süzür.
- İcra sırası: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY.

### 🧩 Məsələ
Ortalama maaşı 8000-dən çox olan şöbələri (`department_id`, ortalama maaş) göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `GROUP BY department_id` və sonra `HAVING AVG(salary) > 8000`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT department_id, AVG(salary) AS avg_salary
FROM employees
GROUP BY department_id
HAVING AVG(salary) > 8000;
```

**Qeyd:** `WHERE salary > 8000` yazsaydın, aşağı maaşlı işçilər qruplaşmadan çıxardı və ortalama dəyişərdi. Bu, səhv nəticə verir.

</details>

---

## Sual 4 — Aqreqat funksiyalar NULL dəyərlərlə necə davranır?

> `AVG(commission_pct)` nə hesablayır? NULL-lar ortalamaya daxil olurmu?

<details>
<summary>✅ Cavab</summary>

NULL-lar aqreqatlardan **kənarda qalır** (`SUM`, `AVG`, `MIN`, `MAX`). `AVG(commission_pct)` yalnız komissiyası olan işçilər üzərində hesablanır. Bütün dəyərlər NULL olsa, nəticə NULL-dur.

Əgər NULL-ları `0` kimi saymaq istəyirsənsə: `AVG(NVL(commission_pct, 0))`. Bu, ortalamanı aşağı salır — iki fərqli məna var, interviewer bunu soruşur.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — MIN/MAX mətn.** `MAX(last_name)` nə verir?
<details><summary>✅ Cavab</summary>Əlifba sırasına görə son soyadı. Mətn üçün də MIN və MAX işləyir.</details>

**Sual 6 — SUM NULL.** Bütün sətirlərdə NULL olan sütunda `SUM` nə qaytarır?
<details><summary>✅ Cavab</summary>NULL. Heç bir qeyri-NULL dəyər olmadığı üçün nəticə NULL-dur, 0 deyil.</details>

**Sual 7 — COUNT boş cədvəl.** Boş cədvəldə `COUNT(*)` və `MAX(salary)` nə verir?
<details><summary>✅ Cavab</summary>COUNT 0, MAX NULL. Aqreqat sorğu sətir yoxdursa da bir sətir qaytarır.</details>

**Sual 8 — GROUP BY NULL.** `GROUP BY commission_pct` NULL-ları necə qruplaşdırır?
<details><summary>✅ Cavab</summary>Bütün NULL-lar bir qrupda birləşir. GROUP BY NULL-ları bərabər sayır.</details>

**Sual 9 — HAVING olmadan filtr.** `GROUP BY` ilə `WHERE` də istifadə olunur. Hansı sıra ilə işləyir?
<details><summary>✅ Cavab</summary>WHERE əvvəl sətirləri süzür, sonra GROUP BY, sonra HAVING qrupları süzür.</details>

**Sual 10 — ROLLUP.** `GROUP BY ROLLUP(department_id, job_id)` nə əlavə edir?
<details><summary>✅ Cavab</summary>Hər şöbə üçün cəm və ümumi cəm sətirləri. Səviyyə-səviyyə alt cəmlər verir.</details>

**Sual 11 — GROUPING.** `GROUPING(department_id)` nə verir?
<details><summary>✅ Cavab</summary>Sütun ROLLUP cəm sətrində olduqda 1, adi sətirdə 0. Cəm sətrini ayırmaq üçündür.</details>

**Sual 12 — AVG ədəd tipi.** `AVG(salary)` tam ədəd verirmi?
<details><summary>✅ Cavab</summary>Xeyr, kəsr verə bilər. Tam istəsən `ROUND` və ya `TRUNC` tətbiq olunur.</details>

**Sual 13 — COUNT(*) və GROUP BY boş.** `SELECT COUNT(*) FROM employees GROUP BY department_id` neçə sətir qaytarır?
<details><summary>✅ Cavab</summary>Hər fərqli `department_id` üçün bir sətir. NULL şöbə də ayrıca qrup olur.</details>

**Sual 14 — SELECT-də sabit.** `SELECT 'x', COUNT(*) FROM employees` işləyirmi?
<details><summary>✅ Cavab</summary>Bəli, sabit aqreqatla birlikdə GROUP BY olmadan işləyir.</details>

**Sual 15 — Aqreqat WHERE-də.** `WHERE SUM(salary) > 100` niyə olmur?
<details><summary>✅ Cavab</summary>WHERE qruplaşmadan əvvəl icra olunur, aqreqat hələ yoxdur. HAVING istifadə olunur.</details>

**Sual 16 — DISTINCT aqreqat.** `SUM(DISTINCT salary)` və `SUM(salary)` fərqi?
<details><summary>✅ Cavab</summary>DISTINCT təkrar maaşları bir dəfə toplayır. Nəticə adətən fərqli olur.</details>

**Sual 17 — COUNT və NULL sütun.** `COUNT(commission_pct)` komissiyası olmayan işçiləri necə sayır?
<details><summary>✅ Cavab</summary>Saymır. Yalnız NULL olmayan dəyərlər sayılır.</details>

**Sual 18 — Orta maaşın sapması.** Şöbə ortası və ümumi orta fərqini necə hesablayırsınız?
<details><summary>✅ Cavab</summary>Şöbə üzrə AVG ilə ümumi AVG-ni correlated və ya inline view ilə birləşdirərək çıxmaq.</details>

**Sual 19 — MEDIAN.** Oracle-da median funksiyası var?
<details><summary>✅ Cavab</summary>Var, `MEDIAN(salary)` adi aqreqat kimi işləyir (Oracle 10g+). Analitik variantı da mövcuddur.</details>

**Sual 20 — Aqreqat performansı.** Böyük cədvəldə GROUP BY niyə yavaş ola bilər?
<details><summary>✅ Cavab</summary>Tam cədvəl oxunur, sıralama və ya hash üçün PGA yaddaşı lazım olur. İndeks və ya partition ilə kömək olur.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| COUNT | `*` hamısı, sütun NULL-suz, DISTINCT unikal |
| AVG / SUM | NULL-ları çıxır |
| GROUP BY | SELECT-də yalnız qrup sütunu və aqreqat |
| HAVING | Qrupları süzür, WHERE sətirləri |
