# Modul 1 — Interview Hazırlığı

Mövzular: SELECT, WHERE, operatorlar, ORDER BY (Dərslər 1–10). Sxem: **HR**.

**Necə işləməli:**
1. Sualı və izahı oxu, başa düş.
2. Məsələni özün həll et. Əvvəl `✍️ Öz cavabın` hissəsinə yaz.
3. Ilişsən, `💡 Kömək` bölməsini aç.
4. Axırda `✅ Həll` ilə müqayisə et.

Sual 1 və 2 tam nümunədir. Sual 3, 4 və 5 yalnız testdir və cavab gizlidir.

---

## Sual 1 — NULL nədir və niyə `WHERE col = NULL` heç vaxt sətir qaytarmır?

> **Interviewer:** "`WHERE commission_pct = NULL` nə qaytarır? Niyə?"

### 📖 Oxu və başa düş
- **NULL** "dəyər yoxdur / məlum deyil" deməkdir. Nə 0, nə boş sətirdir.
- NULL ilə hər müqayisənin nəticəsi `TRUE` və ya `FALSE` olmur. Nəticə **UNKNOWN**-dur.
- `WHERE` yalnız şərt `TRUE` olan sətirləri qaytarır. UNKNOWN sətirlər düşür.
- Ona görə `= NULL` və `!= NULL` heç vaxt sətir qaytarmır. Düzgün yazılış `IS NULL` və `IS NOT NULL`-dır.
- `NULL = NULL` də `TRUE` deyil, UNKNOWN-dur.
- `ORDER BY`-da NULL-lar `ASC` zamanı sonda, `DESC` zamanı başda gəlir. `NULLS FIRST` / `NULLS LAST` ilə dəyişdirilir.

**Interview-də qısa cavab:** "NULL ilə müqayisə UNKNOWN verir və WHERE UNKNOWN sətirləri atır. Ona görə `IS NULL` işlədirəm."

### 🧩 Məsələ
Komissiyası **olmayan** (NULL) işçilərin `first_name`, `salary` və `commission_pct` sütunlarını çıxarın. Nəticəni maaşa görə azalan sıralayın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- NULL yoxlamaq üçün yeganə düzgün operator `IS NULL`-dır.
- Sıralama üçün `ORDER BY salary DESC` yaz.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name, salary, commission_pct
FROM employees
WHERE commission_pct IS NULL
ORDER BY salary DESC;
```

**Tipik səhv:** `WHERE commission_pct = NULL` yazılsa 0 sətir qayıdır, amma xəta verilmir. Bu daha təhlükəlidir.

</details>

---

## Sual 2 — `AND` və `OR` birlikdə yazılanda hansı əvvəl icra olunur?

> **Interviewer:** "`WHERE job_id = 'IT_PROG' OR job_id = 'SA_REP' AND salary > 8000` hansı sətirləri qaytarır?"

### 📖 Oxu və başa düş
- Prioritet: **NOT → AND → OR**.
- `AND` `OR`-dan əvvəl hesablanır. Yuxarıdakı şərt belə oxunur: `job_id = 'IT_PROG' OR (job_id = 'SA_REP' AND salary > 8000)`.
- Nəticədə **bütün** `IT_PROG` işçiləri gəlir, maaşından asılı olmayaraq. `SA_REP` işçiləri isə yalnız maaşı 8000-dən çox olanda gəlir.
- Niyyət "hər iki vəzifədə maaşı > 8000" idisə, mötərizə lazımdır: `(A OR B) AND C`.
- Qayda: `AND` və `OR` qarışanda həmişə mötərizə yaz.

**Interview-də qısa cavab:** "AND OR-dan güclüdür. Niyyətim fərqlidirsə mötərizə qoyuram."

### 🧩 Məsələ
Vəzifəsi `IT_PROG` **və ya** `SA_REP` olan və maaşı **8000-dən çox** olan işçiləri çıxarın (`first_name`, `job_id`, `salary`).

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- İki vəzifə şərtini `OR` ilə birləşdir və **mötərizəyə al**.
- Sonra `AND salary > 8000` əlavə et.
- Alternativ: `job_id IN ('IT_PROG', 'SA_REP')`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name, job_id, salary
FROM employees
WHERE (job_id = 'IT_PROG' OR job_id = 'SA_REP')
  AND salary > 8000;

-- Eyni nəticə, daha qısa:
SELECT first_name, job_id, salary
FROM employees
WHERE job_id IN ('IT_PROG', 'SA_REP')
  AND salary > 8000;
```

**Tipik səhv:** Mötərizəsiz yazılışda bütün IT_PROG işçiləri (maaşı aşağı olanlar da) nəticəyə düşür.

</details>

---

## Sual 3 — `BETWEEN` sərhədləri daxil edirmi və tarixlərdə hansı tələ var?

> Aşağıdakı sorğu 2005-ci ildə işə qəbul olunanları tapmaq üçün yazılıb. İki sual:
> 1. `BETWEEN` sərhədləri daxil edir, yoxsa xaric?
> 2. Bu sorğu nə vaxt səhv nəticə verə bilər?
>
> ```sql
> SELECT first_name, hire_date
> FROM employees
> WHERE hire_date BETWEEN TO_DATE('01-01-2005','DD-MM-YYYY')
>                     AND TO_DATE('31-12-2005','DD-MM-YYYY');
> ```

<details>
<summary>✅ Cavab</summary>

1. `BETWEEN` **hər iki sərhədi daxil edir** (`>= low AND <= high`).
2. Oracle `DATE` tipi vaxt hissəsi də saxlayır. `TO_DATE('31-12-2005', ...)` yazanda vaxt `00:00:00` olur. 31 dekabr 2005 tarixində saat 10:00-da yazılmış sətir nəticəyə **düşməz**. HR-da hire_date adətən gecə yarısıdır, ona görə burada problem görünmür. Real cədvəllərdə görünür.

Təhlükəsiz variant:
```sql
WHERE hire_date >= DATE '2005-01-01'
  AND hire_date <  DATE '2006-01-01';
```

</details>

---

## Sual 4 — Sütun alias-ı niyə `WHERE`-də işləmir, amma `ORDER BY`-da işləyir?

> Bu sorğu xəta verir. Niyə? Necə düzəldərsən?
> ```sql
> SELECT salary * 12 AS annual
> FROM employees
> WHERE annual > 100000
> ORDER BY annual;
> ```

<details>
<summary>✅ Cavab</summary>

SQL sorğusu yazıldığı sırada icra olunmur. Məntiqi icra sırası belədir: `FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY`.

- `WHERE` `SELECT`-dən **əvvəl** icra olunur, o anda alias hələ yoxdur. Nəticədə `ORA-00904: "ANNUAL": invalid identifier` xətası çıxır.
- `ORDER BY` `SELECT`-dən **sonra** icra olunur, ona görə alias orada işləyir.

Düzəliş:
```sql
SELECT salary * 12 AS annual
FROM employees
WHERE salary * 12 > 100000
ORDER BY annual;
```
Alternativ olaraq alias-ı subquery/inline view daxilində yaradıb xaricdən filtrləyə bilərsən.

</details>

---

## Sual 5 — `LIKE`-da `_` və `%` nə deməkdir və hərfi `_` necə axtarılır?

> `job_id` dəyərləri `SA_REP`, `SA_MAN`, `SALES_X` kimidir.
> 1. `WHERE job_id LIKE 'SA_%'` yalnız `SA_` ilə başlayanları tapırmı?
> 2. Hərfi `_` simvolunu necə axtarırsan?

<details>
<summary>✅ Cavab</summary>

1. **Xeyr.** `_` wildcard-dır və **tam bir istənilən simvol** deməkdir. `'SA_%'` "SA + bir simvol + istənilən davamı" kimi oxunur. Ona görə `SALES_X` da uyğun gəlir (`L` bir simvoldur). Nəticədə lazımsız sətirlər gələ bilər.
2. `ESCAPE` ilə:
```sql
WHERE job_id LIKE 'SA\_%' ESCAPE '\'
```
`\_` hərfi alt xətt deməkdir. Escape simvolunu özün seçirsən (`\`, `!` və s.).

Yadda saxla: `%` sıfır və ya daha çox simvol, `_` tam bir simvoldur. Mətn müqayisələri **case-sensitive**-dir: `'King' ≠ 'KING'`.

</details>

---

## Əlavə suallar (6–20)

**Sual 6 — SELECT * və sütun seçimi.** Niyə `SELECT *` production kodunda tövsiyə olunmur?
<details><summary>✅ Cavab</summary>Sütunlar dəyişəndə tətbiq sınır, lazımsız məlumat oxunur, indeksdən yalnız-indeks (covering index) istifadə imkanı itir. Lazım olan sütunları açıq yazmaq daha etibarlıdır.</details>

**Sual 7 — DISTINCT.** `SELECT DISTINCT department_id, job_id` nə verir?
<details><summary>✅ Cavab</summary>Sütunların cütlüyü üzrə unikal sətirləri verir. Tək sütun deyil, kombinasiya əsasdır.</details>

**Sual 8 — Alias.** `AS` yazmaq məcburidirmi? Boşluqlu alias necə yazılır?
<details><summary>✅ Cavab</summary>Oracle-da cədvəl üçün `AS` olmadan da olar, sütun üçün də `AS` ixtiyaridir. Boşluq və ya xüsusi simvol varsa ikiqat dırnaq lazımdır: `salary "Aylıq maaş"`.</details>

**Sual 9 — Konkatenasiya.** `||` operatorunun NULL ilə davranışı necədir?
<details><summary>✅ Cavab</summary>Oracle-da NULL ilə `||` nəticəsi NULL deyil, NULL olan hissə boş sətir kimi qəbul olunur. Digər DBMS-lərdən fərqli olduğu üçün interview-də soruşulur.</details>

**Sual 10 — `=` və `<>` operatorları.** `WHERE commission_pct <> 0` NULL-lu sətirləri daxil edirmi?
<details><summary>✅ Cavab</summary>Xeyr. NULL ilə müqayisə UNKNOWN verir, WHERE onları atır. NULL-ları da istəyirsənsə, `OR commission_pct IS NULL` əlavə etmək lazımdır.</details>

**Sual 11 — IN və OR.** `job_id IN ('A','B')` ilə `job_id = 'A' OR job_id = 'B'` fərqi varmı?
<details><summary>✅ Cavab</summary>Nəticə eynidir. IN daha qısa və oxunaqlıdır. Siyahı böyük olduqda optimizator üçün də rahatdır.</details>

**Sual 12 — BETWEEN və NOT BETWEEN.** `salary NOT BETWEEN 5000 AND 10000` sərhədləri daxil edirmi?
<details><summary>✅ Cavab</summary>BETWEEN sərhədləri daxil edir, NOT BETWEEN onları xaric edir (5000 və 10000 nəticəyə düşmür).</details>

**Sual 13 — LIKE və escape.** `LIKE '%\_%' ESCAPE '\'` nə axtarır?
<details><summary>✅ Cavab</summary>Tərkibində hərfi alt xətt (`_`) olan sətirləri. Escape simvolu wildcard-ı hərfi mənaya çevirir.</details>

**Sual 14 — NULL və ORDER BY.** `ORDER BY commission_pct` NULL-ları haraya qoyur?
<details><summary>✅ Cavab</summary>ASC zamanı NULL-lar sonda, DESC zamanı başda gəlir. `NULLS FIRST` / `NULLS LAST` ilə dəyişdirilir.</details>

**Sual 15 — Çoxlu sütun sıralama.** `ORDER BY department_id, salary DESC` nə edir?
<details><summary>✅ Cavab</summary>Əvvəl şöbəyə görə artan, sonra hər şöbədə maaşa görə azalan sıralayır. İkinci sütun yalnız birincidə bərabərlik olduqda işləyir.</details>

**Sual 16 — ORDER BY alias.** `SELECT salary*12 AS annual ... ORDER BY annual` işləyirmi?
<details><summary>✅ Cavab</summary>Bəli. ORDER BY SELECT-dən sonra icra olunur, ona görə alias görünür. WHERE üçün bu işləmir (Sual 4-ə bax).</details>

**Sual 17 — ORDER BY mövqeyi.** `ORDER BY 2` nə deməkdir və niyə tövsiyə olunmur?
<details><summary>✅ Cavab</summary>SELECT siyahısındakı ikinci sütuna görə sıralamaq deməkdir. Sütun siyahısı dəyişəndə səhv sıralama olur, ona görə ad yazmaq daha etibarlıdır.</details>

**Sual 18 — Single row funksiyalar.** Single row funksiya ilə aqreqat funksiya fərqi nədir?
<details><summary>✅ Cavab</summary>Single row hər sətir üçün ayrıca nəticə verir (UPPER, SUBSTR). Aqreqat bir neçə sətirdən bir nəticə çıxarır (SUM, COUNT).</details>

**Sual 19 — Sətir sayı.** `SELECT COUNT(*) FROM employees WHERE 1=0` nə qaytarır?
<details><summary>✅ Cavab</summary>0. Şərt heç bir sətri keçmir, amma aqreqat sorğu həmişə bir sətir qaytarır.</details>

**Sual 20 — DUAL.** `SELECT SYSDATE FROM dual` niyə `FROM` tələb edir?
<details><summary>✅ Cavab</summary>Oracle-da `FROM` məcburidir. `DUAL` bir sətirli köməkçi cədvəldir, sadə ifadələri yoxlamaq üçün istifadə olunur.</details>

### Tez təkrar (interview-dən əvvəl)
| Mövzu | Bir cümlə |
|---|---|
| NULL | `IS NULL`, `= NULL` heç vaxt |
| AND/OR | AND güclüdür, mötərizə qoy |
| BETWEEN | sərhədlər daxildir, DATE-də vaxta diqqət |
| İcra sırası | WHERE alias görmür, ORDER BY görür |
| LIKE | `%` çox, `_` bir simvol, hərfi üçün ESCAPE |
