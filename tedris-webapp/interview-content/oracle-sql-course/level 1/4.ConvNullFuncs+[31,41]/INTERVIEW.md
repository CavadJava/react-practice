# Modul 4 — Interview Hazırlığı

Mövzular: çevirmə funksiyaları (TO_CHAR, TO_NUMBER, TO_DATE, implicit çevirmə) və NULL funksiyaları (NVL, NVL2, NULLIF, COALESCE, DECODE, CASE). Sxem: **HR**.

---

## Sual 1 — `NVL`, `NVL2` və `COALESCE` arasında fərq nədir?

> **Interviewer:** "`commission_pct` NULL olanda maaşa `0` əlavə etmək istəyirsiniz. Üç yol var: `NVL`, `NVL2`, `COALESCE`. Fərq nədir?"

### 📖 Oxu və başa düş
- `NVL(a, b)`: `a` NULL deyilsə `a`, NULL-dursa `b`.
- `NVL2(a, b, c)`: `a` NULL deyilsə `b`, NULL-dursa `c`. İki hal yoxlayır.
- `COALESCE(a, b, c, ...)`: ilk NULL olmayan arqumenti qaytarır. Standart SQL-dir və istənilən sayda arqument qəbul edir.

### 🧩 Məsələ
Hər işçi üçün ümumi maaş = `salary + salary * NVL(commission_pct, 0)` hesablayın və `NVL2` ilə eyni nəticəni göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `NVL2(commission_pct, salary * commission_pct, 0)` komissiyası olmayanlar üçün `0` verir.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name,
       salary + salary * NVL(commission_pct, 0)      AS total_nvl,
       salary + NVL2(commission_pct, salary * commission_pct, 0) AS total_nvl2,
       salary + COALESCE(salary * commission_pct, 0) AS total_coalesce
FROM employees;
```

**Tipik səhv:** `NVL(commission_pct, 0)`-u yazmadan `salary * commission_pct` hesablamaq. Nəticə NULL olur, sətir gizlənmiş kimi görünür.

</details>

---

## Sual 2 — `DECODE` ilə `CASE` arasında fərq nədir və hansını seçirsən?

> **Interviewer:** "`job_id` `IT_PROG`-dursa `Developer`, `SA_REP`-dirsə `Sales`, qalanı `Other` olsun. İki yol: `DECODE` və `CASE`. Hansını seçərsiniz?"

<details>
<summary>✅ Cavab</summary>

```sql
SELECT first_name,
       DECODE(job_id, 'IT_PROG', 'Developer', 'SA_REP', 'Sales', 'Other') AS role_name,
       CASE job_id
            WHEN 'IT_PROG' THEN 'Developer'
            WHEN 'SA_REP'  THEN 'Sales'
            ELSE 'Other'
       END AS role_case
FROM employees;
```

- `DECODE` Oracle-a xas, qısadır, amma yalnız bərabərlik yoxlayır və `NULL = NULL` üçün fərqli davranır (DECODE NULL-u bərabər sayır).
- `CASE` standart SQL-dir, şərt olaraq `>`, `LIKE`, `BETWEEN` də yoxlaya bilir.

Interview üçün: "Sadə bərabərlik üçün `DECODE` işləyir, amma mürəkkəb şərt və portativlik üçün `CASE` seçirəm."

</details>

---

## Sual 3 — `NULLIF` sıfıra bölmə xətasının qarşısını necə alır?

> `SELECT salary / NULLIF(commission_pct, 0) FROM employees;` niyə lazımdır? Bu sorğu nə vaxt xəta verərdi?

<details>
<summary>✅ Cavab</summary>

- `NULLIF(a, b)`: `a = b` olduqda NULL qaytarır, əks halda `a`.
- Burada `commission_pct = 0` olduqda `NULLIF` NULL verir və bölmə `ORA-01476: divisor is equal to zero` xətası vermir. Nəticə NULL olur.

Tipik səhv: `NULLIF` ilə `NVL`-i qarışdırmaq. `NVL` NULL-u dəyişir, `NULLIF` isə dəyəri NULL-a çevirir.

</details>

---

## Sual 4 — Gizli (implicit) tip çevirməsi hansı problemləri yaradır?

> `WHERE employee_id = '100'` işləyir. Amma `WHERE hire_date = '01-01-2005'` niyə bəzən səhv verir? Hansı tövsiyə olunur?

<details>
<summary>✅ Cavab</summary>

- `employee_id` NUMBER-dir, `'100'` mətn olsa da Oracle onu implicit olaraq NUMBER-ə çevirir. İşləyir, amma indeksin istifadəsinə təsir edə bilər.
- `hire_date` DATE-dir. `'01-01-2005'` mətnini Oracle `NLS_DATE_FORMAT`-a görə çevirir. Format fərqli serverdə səhv ola bilər və ya `ORA-01861` xətası verə bilər.

Tövsiyə: həmişə açıq çevirmə: `TO_DATE('01-01-2005','DD-MM-YYYY')`, `TO_NUMBER('100')` və ya rəqəm literalı `100`.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — TO_CHAR rəqəm formatı.** `TO_CHAR(salary, '99,999.00')` nə verir?
<details><summary>✅ Cavab</summary>Minglik vergüllü və iki onluq hissəli mətn (məs. `  24,000.00`). Format maskası sol tərəfdə boşluq qoya bilər.</details>

**Sual 6 — TO_NUMBER.** `TO_NUMBER('1,234.5', '9,999.9')` işləyirmi?
<details><summary>✅ Cavab</summary>Format maskası dəyərə uyğun olduqda işləyir. Maska uyğun gəlmirsə ORA-01722 verir.</details>

**Sual 7 — TO_CHAR tarixdə ay adı.** `TO_CHAR(hire_date, 'Month')` hansı dildə olur?
<details><summary>✅ Cavab</summary>Sessiyanın NLS_DATE_LANGUAGE parametrinə görə. Dil fərqli ola bilər, ona görə `'MONTH', 'NLS_DATE_LANGUAGE=ENGLISH'` yazmaq olar.</details>

**Sual 8 — NVL tipi.** `NVL(commission_pct, 'yoxdur')` işləyirmi?
<details><summary>✅ Cavab</summary>Xeyr, commission_pct NUMBER-dir, `'yoxdur'` mətndir, uyğun gəlmir. Ədəd üçün `NVL(commission_pct, 0)` və ya mətn üçün `TO_CHAR` lazımdır.</details>

**Sual 9 — NULLIF.** `NULLIF('A', 'A')` nə verir?
<details><summary>✅ Cavab</summary>NULL. İki arqument bərabərdirsə NULL qaytarılır.</details>

**Sual 10 — COALESCE tip.** `COALESCE(NULL, 'a', 5)` işləyirmi?
<details><summary>✅ Cavab</summary>Oracle tip uyğunsuzluğunu yoxlayır, mətn və ədəd qarışdırılanda xəta verə bilər. Eyni tip istifadə olunmalıdır.</details>

**Sual 11 — DECODE NULL.** `DECODE(NULL, NULL, 'bərabər', 'fərqli')` nə verir?
<details><summary>✅ Cavab</summary>`bərabər`. DECODE NULL-ları bərabər sayır, CASE və `=` belə etmir. Bu fərq interview-də tez-tez soruşulur.</details>

**Sual 12 — NVL2.** `NVL2(commission_pct, 'var', 'yox')` nəyi yoxlayır?
<details><summary>✅ Cavab</summary>Dəyərin NULL olub-olmamasını. NULL deyilsə `var`, NULL-dursa `yox` qaytarır.</details>

**Sual 13 — CASE axtarış forması.** `CASE WHEN salary > 10000 THEN 'A' ...` ilə `CASE job_id WHEN ...` fərqi?
<details><summary>✅ Cavab</summary>Birinci forma istənilən şərti (>, LIKE, BETWEEN) yoxlayır. İkinci forma yalnız bərabərliyi yoxlayır.</details>

**Sual 14 — Implicit çevirmə və indeks.** `WHERE employee_id = '100'` indeksdən istifadə edirmi?
<details><summary>✅ Cavab</summary>Adətən bəli, amma çevirmə sütun tərəfində olduqda (TO_CHAR(employee_id) = ...) indeks istifadə olunmur. Dəyəri düzgün tipdə yazmaq daha yaxşıdır.</details>

**Sual 15 — Ədəd və tarix çevirmə tarixi.** `TO_DATE(20240115, 'YYYYMMDD')` işləyirmi?
<details><summary>✅ Cavab</summary>Bəli, rəqəm əvvəlcə mətnə çevrilir və format ilə oxunur. Bu yanaşma açıq format tələb edir.</details>

**Sual 16 — NULL və konkatenasiya.** `NVL(first_name, '') || ' ' || last_name` niyə istifadə olunur?
<details><summary>✅ Cavab</summary>Əgər `first_name` NULL-dursa, `||` nəticəni NULL edə bilməz (Oracle-da boş kimi qəbul edir), amma `NVL` açıq boş dəyər verir. Oxunaqlılıq üçün faydalıdır.</details>

**Sual 17 — NULLIF bölmə.** `NULLIF` ilə bölmə xətasını necə qarşısını alırsınız?
<details><summary>✅ Cavab</summary>`salary / NULLIF(x, 0)` — sıfır olduqda NULL verir, ORA-01476 xətası olmur.</details>

**Sual 18 — TO_CHAR tarix formatı.** `TO_CHAR(SYSDATE, 'HH24:MI')` və `'HH:MI'` fərqi?
<details><summary>✅ Cavab</summary>HH24 24 saatlıq, HH 12 saatlıq formatdır. 12 saatlıqda AM/PM ayrıca yazılmalıdır.</details>

**Sual 19 — Dəyər tipi və DECODE.** `DECODE(job_id, 'IT_PROG', 1, '2')` işləyirmi?
<details><summary>✅ Cavab</summary>Nəticə tipi ilk nəticəyə görə təyin olunur (NUMBER). `'2'` mətnini çevirmək cəhd olunur, amma ardıcıl tip yazmaq daha təhlükəsizdir.</details>

**Sual 20 — Çevirmə funksiyalarının təhlükəsizliyi.** Niyə tətbiq kodunda tarixi mətn kimi birbaşa SQL-ə yazmaq təhlükəlidir?
<details><summary>✅ Cavab</summary>Format və NLS ayarları fərqli mühitdə dəyişə bilər, nəticə səhv olur. Həmişə açıq format və bind variable istifadə olunmalıdır.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| NVL | Bir NULL əvəzi |
| NVL2 | NULL olub-olmamasına görə iki yol |
| COALESCE | İlk NULL olmayan, standart |
| DECODE | Oracle-a xas, bərabərlik üçün |
| NULLIF | Dəyər bərabərdirsə NULL verir |
| Implicit çevirmə | Açıq çevirmə ilə əvəz et |
