# Modul 6 — Interview Hazırlığı

Mövzular: INNER, LEFT/RIGHT/FULL OUTER, CROSS, self join, ANSI və köhnə (Oracle `(+)`) sintaksis. Sxem: **HR**.

---

## Sual 1 — `INNER JOIN` ilə `LEFT JOIN` arasında fərq nədir?

> **Interviewer:** "Şöbəsi olmayan işçiləri də göstərmək istəyirsiniz. Hansı join? Nəticə sətir sayı necə dəyişir?"

### 📖 Oxu və başa düş
- `INNER JOIN` hər iki tərəfdə uyğun sətiri göstərir.
- `LEFT JOIN` soldakı cədvəlin bütün sətirlərini saxlayır, sağda uyğunluq yoxdursa NULL qoyur.
- Şöbəsi (`department_id`) NULL olan işçilər `INNER JOIN`-da düşür, `LEFT JOIN`-da qalır.

### 🧩 Məsələ
Bütün işçilərin adını və şöbə adını göstərin (şöbəsi olmayanlar da daxil).

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `employees` soldadır, `departments` sağda.
- `LEFT JOIN departments d ON e.department_id = d.department_id`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT e.first_name, d.department_name
FROM employees e
LEFT JOIN departments d
       ON e.department_id = d.department_id;
```

**Tipik səhv:** `WHERE d.department_name = ...` şərtini `LEFT JOIN`-dan sonra yazmaq. Bu şərt NULL sətirləri yenidən süzür və LEFT JOIN-ın məqsədini pozur.

</details>

---

## Sual 2 — Hər işçinin menecerini self join ilə necə göstərirsən?

> **Interviewer:** "Hər işçinin menecerinin adını necə göstərərsiniz? (`manager_id` `employees`-də öz cədvəlinə istinad edir.)"

<details>
<summary>✅ Cavab</summary>

Cədvəl özünə qoşulur, iki ləqəb ilə:

```sql
SELECT e.first_name AS employee,
       m.first_name AS manager
FROM employees e
LEFT JOIN employees m
       ON e.manager_id = m.employee_id;
```

`LEFT JOIN` istifadə olunur, çünki rəhbəri olmayan (məsələn, prezident) işçi də göstərilməlidir. Onun `manager` sütunu NULL olacaq.

</details>

---

## Sual 3 — Köhnə `(+)` sintaksisi ilə ANSI `JOIN` arasında fərq nədir?

> `WHERE e.department_id = d.department_id` (köhnə) ilə `JOIN ... ON` (ANSI) fərqi nədir? Hansı tövsiyə olunur?

<details>
<summary>✅ Cavab</summary>

Nəticə eynidir, amma:
- Köhnə sintaksis şərtləri `WHERE`-də qarışdırır, xarici join üçün Oracle-a xas `(+)` istifadə olunur (`e.department_id = d.department_id(+)`). Bu sintaksis oxunması çətindir və bəzi hallarda səhv nəticə verir.
- ANSI `JOIN ... ON` join şərtini `ON`-da, filtri `WHERE`-də saxlayır və standartdır.

Tövsiyə: ANSI sintaksis.

</details>

---

## Sual 4 — Cartesian product nədir və nə vaxt yaranır?

> `SELECT * FROM employees, departments;` nə qaytarır? Bu nə vaxt faydalıdır?

<details>
<summary>✅ Cavab</summary>

Bütün cütlüklər: `107 işçi × 27 şöbə` ≈ 2889 sətir. Bu **cartesian product**-dur, join şərti yoxdur. Adətən səhvdir, çünki məqsəd bir-biri ilə əlaqəli sətirləri tapmaqdır.

Faydalı olduğu nadir hal: bütün kombinasiyaları yaratmaq lazım olduqda (məsələn, bütün ölçü/rəng cütlükləri). Bu halda belə `CROSS JOIN` yazmaq niyyəti açıq göstərir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — RIGHT JOIN.** `RIGHT JOIN` ilə `LEFT JOIN` fərqi nədir?
<details><summary>✅ Cavab</summary>Yalnız cədvəllərin tərəf sırasıdır. `A RIGHT JOIN B` = `B LEFT JOIN A`.</details>

**Sual 6 — FULL OUTER JOIN.** Hansı halda FULL OUTER JOIN lazımdır?
<details><summary>✅ Cavab</summary>Hər iki tərəfdə uyğunsuz sətirləri görmək istədikdə. Məsələn, işçisi olmayan şöbələr və şöbəsi olmayan işçilər.</details>

**Sual 7 — Join şərti WHERE-də.** `LEFT JOIN d ... WHERE d.department_name = 'IT'` nə edir?
<details><summary>✅ Cavab</summary>LEFT JOIN-u INNER JOIN-a çevirir. NULL sətirlər WHERE ilə atılır. Şərti ON-a qoymaq lazımdır.</details>

**Sual 8 — Çoxlu cədvəl join.** Üç cədvəlin join sırası nəticəni dəyişirmi?
<details><summary>✅ Cavab</summary>INNER join üçün nəticə eynidir, amma LEFT və ya RIGHT join üçün sıra nəticəni dəyişə bilər.</details>

**Sual 9 — USING.** `JOIN departments USING (department_id)` ilə `ON` fərqi?
<details><summary>✅ Cavab</summary>USING ümumi sütun adına görə birləşdirir və həmin sütunu bir dəfə göstərir. ON isə şərti açıq yazır.</details>

**Sual 10 — NATURAL JOIN.** `NATURAL JOIN` nə üçün təhlükəlidir?
<details><summary>✅ Cavab</summary>Eyni adlı bütün sütunlarla birləşir. Cədvəl dəyişəndə gözlənilməz join yaranır. Tövsiyə olunmur.</details>

**Sual 11 — Self join və ORDER.** Eyni cədvəlin iki nüsxəsi üçün ləqəb niyə vacibdir?
<details><summary>✅ Cavab</summary>Oracle hansı nüsxənin hansı sütun olduğunu ləqəbsiz ayıra bilmir, `ambiguous column` xətası olur.</details>

**Sual 12 — Join və DISTINCT.** Join nəticəsində təkrar sətir görünəndə DISTINCT həmişə həll olurmu?
<details><summary>✅ Cavab</summary>Yox. Təkrar bir join şərtinin çox uyğunluq verməsindən gələ bilər. Səbəbi tapmaq və join şərtini düzəltmək lazımdır.</details>

**Sual 13 — Anti join.** Heç bir siyahıda olmayan sətirləri necə tapırsınız?
<details><summary>✅ Cavab</summary>`LEFT JOIN ... WHERE sağ.key IS NULL` və ya `NOT EXISTS`. Hər iki üsul eyni nəticə verir.</details>

**Sual 14 — Semi join.** `EXISTS` join-dan nə ilə fərqlənir?
<details><summary>✅ Cavab</summary>EXISTS hər sol sətir üçün yalnız uyğunluq olub-olmadığını yoxlayır, sətirləri təkrarlamır. Join isə hər uyğunluq üçün sətir verir.</details>

**Sual 15 — Oracle (+) və FULL.** `(+)` ilə FULL OUTER JOIN yazmaq olarmı?
<details><summary>✅ Cavab</summary>Köhnə sintaksisdə FULL üçün `(+)` yoxdur, iki `UNION` lazım olurdu. ANSI `FULL OUTER JOIN` tövsiyə olunur.</details>

**Sual 16 — Join və NULL açarı.** `ON a.key = b.key` NULL açarlı sətirləri birləşdirirmi?
<details><summary>✅ Cavab</summary>Xeyr. NULL = NULL UNKNOWN verir, sətirlər birləşmir.</details>

**Sual 17 — Join performansı.** Böyük cədvəllərdə hash join nə vaxt seçilir?
<details><summary>✅ Cavab</summary>Bir cədvəl kiçik olduqda və ya bərabərlik şərti varsa. Optimizator statistikaya görə qərar verir.</details>

**Sual 18 — Cartesian xəbərdarlığı.** Üç cədvəldə bir join şərti unudulsa nə olar?
<details><summary>✅ Cavab</summary>Məhsul kimi böyüyən cartesian nəticə yaranır, performans kəskin düşür.</details>

**Sual 19 — Join ilə subquery.** Eyni nəticəni join və ya subquery ilə yazmaq olar. Hansını seçərdiniz?
<details><summary>✅ Cavab</summary>Oxunaqlılıq və optimizator üçün join adətən daha aydındır. Yoxlamalar üçün EXISTS faydalıdır.</details>

**Sual 20 — Join və sütun seçimi.** Join-da hər cədvəlin sütunlarını `*` ilə seçmək niyə zərərlidir?
<details><summary>✅ Cavab</summary>Eyni adlı sütunlar təkrarlanır, sorğu ağırlaşır və tətbiq sınır. Açıq sütun siyahısı yazılmalıdır.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| INNER | Yalnız uyğun sətirlər |
| LEFT | Soldakı hamısı, uyğunsuzluqda NULL |
| LEFT + WHERE sağ cədvəl | LEFT-i INNER-ə çevirir, diqqət |
| Self join | Eyni cədvəl iki ləqəblə |
| (+) | Köhnə sintaksis, ANSI-yə üstünlük |
| CROSS | Cartesian, join şərti yoxdur |
