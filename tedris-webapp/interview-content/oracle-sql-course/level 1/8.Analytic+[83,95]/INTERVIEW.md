# Modul 8 — Interview Hazırlığı

Mövzular: analitik funksiyalar (ROW_NUMBER, RANK, DENSE_RANK, LAG, LEAD, FIRST_VALUE, LAST_VALUE, SUM/AVG OVER, PARTITION BY, window frame). Sxem: **HR**.

---

## Sual 1 — `ROW_NUMBER`, `RANK` və `DENSE_RANK` arasında fərq nədir?

> **Interviewer:** "Hər şöbədə maaşa görə sıralama aparın. Bərabər maaşda üç funksiya nə verir?"

### 📖 Oxu və başa düş
- `ROW_NUMBER()` hər sətirə unikal nömrə verir, bərabərlikdə belə.
- `RANK()` bərabərlikdə eyni nömrə verir, sonra boşluq buraxır (1, 1, 3).
- `DENSE_RANK()` bərabərlikdə eyni nömrə verir, boşluq buraxmır (1, 1, 2).

### 🧩 Məsələ
Hər şöbədə maaşa görə azalan sıra ilə üç funksiyanın nəticəsini eyni sorğuda göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `FUNC() OVER (PARTITION BY department_id ORDER BY salary DESC)`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name, department_id, salary,
       ROW_NUMBER() OVER (PARTITION BY department_id ORDER BY salary DESC) AS rn,
       RANK()       OVER (PARTITION BY department_id ORDER BY salary DESC) AS rnk,
       DENSE_RANK() OVER (PARTITION BY department_id ORDER BY salary DESC) AS drnk
FROM employees;
```

**Tipik səhv:** `ROW_NUMBER` ilə "ən yüksək maaş" tapmaq və bərabərlik halını nəzərə almamaq.

</details>

---

## Sual 2 — Hər şöbədə ən yüksək maaşlı işçini analitik funksiya ilə necə tapırsan?

> **Interviewer:** "`ROW_NUMBER` ilə hər şöbənin ən yüksək maaşlı işçisini tapın. Bərabərlikdə nə olar?"

<details>
<summary>✅ Cavab</summary>

```sql
SELECT first_name, department_id, salary
FROM (
  SELECT first_name, department_id, salary,
         ROW_NUMBER() OVER (PARTITION BY department_id ORDER BY salary DESC) rn
  FROM employees
)
WHERE rn = 1;
```

Bərabərlikdə `ROW_NUMBER` yalnız bir sətir seçir (qeyri-müəyyən). Hər iki işçini istəyirsənsə `RANK() = 1` istifadə et.

</details>

---

## Sual 3 — `LAG` və `LEAD` nə edir?

> **Interviewer:** "Hər işçinin maaşını əvvəlki işə qəbul olunmuş işçinin maaşı ilə müqayisə edin (hire_date sırası ilə)."

<details>
<summary>✅ Cavab</summary>

```sql
SELECT first_name, hire_date, salary,
       LAG(salary) OVER (ORDER BY hire_date) AS prev_salary,
       salary - LAG(salary) OVER (ORDER BY hire_date) AS diff
FROM employees;
```

`LAG` əvvəlki sətirin dəyərini, `LEAD` növbətinin dəyərini verir. Birinci sətirdə `LAG` NULL olur. İkinci arqument (offset) və üçüncü arqument (default) verilə bilər: `LAG(salary, 1, 0)`.

</details>

---

## Sual 4 — Kumulativ cəm (running total) necə hesablanır və `ROWS` ilə `RANGE` fərqi nədir?

> `SUM(salary) OVER (ORDER BY hire_date)` nə edir? `ROWS` ilə `RANGE` fərqi nədir?

<details>
<summary>✅ Cavab</summary>

`ORDER BY` ilə pəncərə default olaraq başlanğıcdan cari sətirə qədərdir, yəni **running total**-dur.

- `ROWS` fiziki sətir sayına görə çərçivə verir.
- `RANGE` dəyər fərqinə görə çərçivə verir. Eyni `ORDER BY` dəyərli sətirlər birlikdə işlənir.

Tarixdə eyni `hire_date` varsa, `RANGE` iki işçini eyni anda toplayır, `ROWS` isə ayrı-ayrı. Bu fərq nəticəni dəyişir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — PARTITION BY olmadan.** `ROW_NUMBER() OVER (ORDER BY salary)` nə edir?
<details><summary>✅ Cavab</summary>Bütün cədvəl bir pəncərədir, sıra cədvəl üzrə verilir.</details>

**Sual 6 — NTILE.** `NTILE(4) OVER (ORDER BY salary)` nə verir?
<details><summary>✅ Cavab</summary>Sətirləri 4 bərabər qrupa (kvartil) bölür və hər sətrə qrup nömrəsi verir.</details>

**Sual 7 — PERCENT_RANK.** Faizi necə hesablanır?
<details><summary>✅ Cavab</summary>(rank - 1) / (sətir sayı - 1). Birinci sətir 0, sonuncu 1 alır.</details>

**Sual 8 — FIRST_VALUE.** Hər şöbədə ən yüksək maaşı bütün sətirlərə necə yayırsınız?
<details><summary>✅ Cavab</summary>`FIRST_VALUE(salary) OVER (PARTITION BY department_id ORDER BY salary DESC)`.</details>

**Sual 9 — LAST_VALUE tələsi.** `LAST_VALUE` niyə gözlənilməz nəticə verir?
<details><summary>✅ Cavab</summary>Default çərçivə cari sətirə qədərdir, yəni son dəyər cari sətirdir. Çərçivəni `ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING` ilə təyin etmək lazımdır.</details>

**Sual 10 — COUNT OVER.** `COUNT(*) OVER (PARTITION BY department_id)` nə verir?
<details><summary>✅ Cavab</summary>Hər sətirdə öz şöbəsinin sətir sayı. Sətirlər itmir, GROUP BY-dan fərqli.</details>

**Sual 11 — Moving average.** Son 3 sətrin ortalamasını necə hesablayırsınız?
<details><summary>✅ Cavab</summary>`AVG(salary) OVER (ORDER BY hire_date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)`.</details>

**Sual 12 — Analitik və WHERE.** Analitik funksiyanı `WHERE`-də istifadə etmək olarmı?
<details><summary>✅ Cavab</summary>Xeyr. Analitik funksiyalar SELECT mərhələsində hesablanır, filtr üçün subquery və ya inline view lazımdır.</details>

**Sual 13 — LISTAGG.** Şöbədəki işçi adlarını vergüllə birləşdirmək üçün?
<details><summary>✅ Cavab</summary>`LISTAGG(first_name, ', ') WITHIN GROUP (ORDER BY first_name)` GROUP BY ilə birlikdə.</details>

**Sual 14 — RATIO_TO_REPORT.** Hər işçinin şöbə maaş fondundakı payı?
<details><summary>✅ Cavab</summary>`RATIO_TO_REPORT(salary) OVER (PARTITION BY department_id)`.</details>

**Sual 15 — CUME_DIST.** Kumulyativ paylanma nəyi göstərir?
<details><summary>✅ Cavab</summary>Cari sətirdən aşağı və ya ona bərabər sətirlərin nisbətini. Medianı və yuxarı faizləri anlamaq üçün faydalıdır.</details>

**Sual 16 — Analitik və NULL sıralama.** Analitik `ORDER BY`-da NULL-lar necə sıralanır?
<details><summary>✅ Cavab</summary>Oracle default olaraq NULL-ları sonda (ASC) qoyur. `NULLS FIRST` ilə dəyişdirmək olar.</details>

**Sual 17 — Eyni qiymət və RANK.** Üç işçi eyni maaşdadır, sonrakı maaşın rank-ı?
<details><summary>✅ Cavab</summary>RANK 1,1,1,4 verir (boşluq). DENSE_RANK 1,1,1,2 verir.</details>

**Sual 18 — Window adı.** Eyni pəncərəni bir neçə funksiyada təkrar yazmaq lazımdırmı?
<details><summary>✅ Cavab</summary>Xeyr, `WINDOW w AS (PARTITION BY ...)` ilə adlandırıb təkrar istifadə etmək olar.</details>

**Sual 19 — Analitik və performans.** Analitik funksiyalar niyə bəzən GROUP BY-dan sürətlidir?
<details><summary>✅ Cavab</summary>Bir sorğuda cədvəli bir dəfə oxuyur. Özünü birləşdirən çoxlu subquery əvəzinə istifadə edilir.</details>

**Sual 20 — LAG default.** `LAG(salary, 1, 0)` ilk sətir üçün nə verir?
<details><summary>✅ Cavab</summary>0. Üçüncü arqument əvvəlki sətir olmadıqda default dəyərdir.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| ROW_NUMBER | Unikal, bərabərlikdə də |
| RANK | Bərabər nömrə, boşluq buraxır |
| DENSE_RANK | Bərabər nömrə, boşluq yox |
| PARTITION BY | Qrup daxilində pəncərə |
| LAG / LEAD | Əvvəlki / sonrakı sətir |
| ROWS vs RANGE | Fiziki sətir vs dəyər |
