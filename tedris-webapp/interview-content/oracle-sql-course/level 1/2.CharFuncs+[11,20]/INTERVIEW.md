# Modul 2 — Interview Hazırlığı

Mövzular: simvol funksiyaları (LOWER, UPPER, INITCAP, LENGTH, CONCAT, SUBSTR, INSTR, LPAD, RPAD, TRIM, REPLACE). Sxem: **HR**.

**Necə işləməli:**
1. Sualı və izahı oxu, başa düş.
2. Məsələni özün həll et. Əvvəl `✍️ Öz cavabın` hissəsinə yaz.
3. İlişsən, `💡 Kömək` bölməsini aç.
4. Axırda `✅ Həll` ilə müqayisə et.

---

## Sual 1 — Böyük-kiçik hərfdən asılı olmayan axtarışı `UPPER` / `LOWER` ilə necə edirsən?

> **Interviewer:** "`WHERE last_name = 'king'` `King` soyadlı işçini tapırmı?"

### 📖 Oxu və başa düş
- Oracle-da mətn müqayisəsi adi halda **case-sensitive**-dir: `'king' ≠ 'King'`.
- Sərhəd yoxlanışı üçün sətri eyni registrə gətirmək olar: `UPPER(last_name) = 'KING'`.
- Lakin `UPPER` sütun üzərində funksiya olduğu üçün indeksi qeyri-aktiv edə bilər. Böyük cədvəldə funksional indeks (`CREATE INDEX ... ON employees (UPPER(last_name))`) və ya `NLS_SORT`/`NLS_COMP` parametrləri düşünülür.

**Interview-də qısa cavab:** "Xeyr, tapmaz. Registrdən asılı olmayan müqayisə üçün `UPPER` və ya `LOWER` işlədirəm, böyük cədvəldə isə funksional indeksə baxıram."

### 🧩 Məsələ
Soyadı `king` (istənilən registrdə) olan işçilərin `first_name` və `last_name` sütunlarını çıxarın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Hər iki tərəfi eyni registrə gətir.
- Müqayisədə ədəbiyyat sətri böyük hərflə yazılmalıdır.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name, last_name
FROM employees
WHERE UPPER(last_name) = 'KING';
```

**Tipik səhv:** `WHERE last_name = 'king'` yazıb boş nəticə almaq, sonra "məlumat yoxdur" demək.

</details>

---

## Sual 2 — Mətni `SUBSTR` və `INSTR` ilə hissələrə necə ayırırsan?

> **Interviewer:** "E-poçt ünvanından (`email`) `@`-dan əvvəlki hissəni necə çıxarırsınız? Əgər `@` yoxdursa nə olur?"

### 📖 Oxu və başa düş
- `INSTR(str, '@')` simvolun ilk mövqeyini qaytarır. Tapılmırsa `0` qaytarır.
- `SUBSTR(str, 1, pos - 1)` `pos`-dan əvvəlki hissəni verir.
- `pos = 0` olduqda `SUBSTR(str, 1, -1)` boş sətir və ya səhv nəticə verə bilər. Ona görə `CASE` və ya `DECODE` ilə qorunur.

**Interview-də qısa cavab:** "`INSTR` ilə mövqeyi tapıram, `SUBSTR` ilə kəsirəm, `@` yoxdursa tam sətri qaytarıram."

### 🧩 Məsələ
`employees.email`-dən `@` əvvəlki hissəni çıxarın. `@` olmayan sətirlər üçün tam dəyəri göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `INSTR(email, '@')` nəticəsini `CASE` ilə yoxla.
- `CASE WHEN INSTR(...) > 0 THEN ... ELSE email END`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT email,
       CASE WHEN INSTR(email, '@') > 0
            THEN SUBSTR(email, 1, INSTR(email, '@') - 1)
            ELSE email
       END AS local_part
FROM employees;
```

**Tipik səhv:** `SUBSTR(email, 1, INSTR(email,'@') - 1)` yazıb `@` olmayanda mənasız nəticəni qəbul etmək.

</details>

---

## Sual 3 — `TRIM` və `LPAD` ilə nömrəni sabit formata necə gətirirsən?

> `LPAD(employee_id, 5, '0')` nə qaytarır? `TRIM` iki tərəfdən boşluğu silirmi, yoxsa yalnız bir tərəfdən?

<details>
<summary>✅ Cavab</summary>

1. `LPAD` sətri soldan verilən simvolla (`'0'`) 5 simvola çatdırır. `employee_id = 100` üçün nəticə `00100`-dür.
2. `TRIM` default olaraq **hər iki** tərəfdən boşluğu silir. Yalnız bir tərəf üçün `LTRIM` və ya `RTRIM` istifadə olunur. `TRIM(BOTH 'x' FROM ...)` ilə başqa simvol də silinə bilər.

Tipik səhv: `LPAD` ilə uzun sətri kəsmək. `LPAD` sətri 5-dən uzun olduqda **kəsir**, uzatmır.

</details>

---

## Sual 4 — `REPLACE` ilə `TRANSLATE` arasında fərq nədir?

> `REPLACE('ABCABC', 'B', 'X')` və `TRANSLATE('ABCABC', 'BC', 'XY')` nə qaytarır? Fərq nədir?

<details>
<summary>✅ Cavab</summary>

- `REPLACE('ABCABC', 'B', 'X')` → `AXCAXC`. Hər alt sətri (`B`) bütövlükdə başqası ilə əvəz edir.
- `TRANSLATE('ABCABC', 'BC', 'XY')` → `AXYAXY`. Hər simvolu ayrıca xəritələyir (`B→X`, `C→Y`).

Fərq: `REPLACE` sətir əvəzləyir, `TRANSLATE` simvol-simvol xəritə edir. `TRANSLATE`-də ikinci və üçüncü arqument uzunluğu eyni olmalıdır, əks halda simvollar silinir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — LENGTH və boş sətir.** `LENGTH('')` nə qaytarır?
<details><summary>✅ Cavab</summary>NULL. Oracle-da boş sətir NULL kimi işlənir, ona görə `LENGTH` NULL verir.</details>

**Sual 6 — INITCAP.** `INITCAP('o''brien-smith')` nəyi dəyişir?
<details><summary>✅ Cavab</summary>Hər sözün birinci hərfini böyüdür, qalanını kiçildir. Söz sərhədi boşluq və ya simvoldur (məs. tire), ona görə `O'Brien-Smith` kimi nəticə verir.</details>

**Sual 7 — CONCAT.** `CONCAT` üç arqument qəbul edirmi?
<details><summary>✅ Cavab</summary>Yox, `CONCAT` yalnız iki arqument qəbul edir. Çox hissə üçün `||` və ya `CONCAT` iç-içə istifadə olunur.</details>

**Sual 8 — SUBSTR mənfi başlanğıc.** `SUBSTR('ABCDEF', -2, 2)` nə verir?
<details><summary>✅ Cavab</summary>`EF`. Mənfi başlanğıc sondan sayılır.</details>

**Sual 9 — INSTR ikinci mövqe.** `INSTR('banana', 'a', 1, 2)` nə qaytarır?
<details><summary>✅ Cavab</summary>4. Üçüncü arqument başlanğıc, dördüncü isə neçənci təkrar olduğudur. İkinci `a` dördüncü mövqedədir.</details>

**Sual 10 — LPAD simvol.** `LPAD('ab', 5, 'xy')` nə verir?
<details><summary>✅ Cavab</summary>`xyxab`. Doldurma simvolu təkrar olunur, sonuncu hissə kəsilmir, lazım olduğu qədər götürülür.</details>

**Sual 11 — RPAD və uzun sətir.** `RPAD('abcdef', 3, '*')` nə verir?
<details><summary>✅ Cavab</summary>`abc`. Sətir artıq uzundursa, RPAD onu kəsir.</details>

**Sual 12 — TRIM simvolu.** `TRIM(LEADING 'x' FROM 'xxaxx')` nə verir?
<details><summary>✅ Cavab</summary>`axx`. Yalnız baş tərəfdəki `x`-lər silinir.</details>

**Sual 13 — REPLACE üçüncü arqument yoxdur.** `REPLACE('abc', 'b')` nə qaytarır?
<details><summary>✅ Cavab</summary>`ac`. Üçüncü arqument verilməyəndə axtarılan hissə silinir.</details>

**Sual 14 — UPPER və indeks.** `WHERE UPPER(last_name) = 'KING'` indeksdən istifadə edirmi?
<details><summary>✅ Cavab</summary>Adi indeksdən yox. Funksional indeks (`CREATE INDEX ... ON employees (UPPER(last_name))`) yaradılmalıdır.</details>

**Sual 15 — Simvol və bayt.** `LENGTH` ilə `LENGTHB` fərqi nədir?
<details><summary>✅ Cavab</summary>LENGTH simvol sayını, LENGTHB bayt sayını verir. Unicode (məs. Azərbaycan hərfləri) üçün fərq olur.</details>

**Sual 16 — ASCII və CHR.** `ASCII('A')` və `CHR(65)` nə qaytarır?
<details><summary>✅ Cavab</summary>`ASCII('A')` 65, `CHR(65)` isə `A` verir. Biri kodu, digəri simvolu verir.</details>

**Sual 17 — Soyad formatı.** `INITCAP(last_name) || ', ' || UPPER(first_name)` nə yaradır?
<details><summary>✅ Cavab</summary>Soyad baş hərfi böyük, adı böyük hərflə olan format (məs. `King, STEVEN`). Hesabat üçün tipik istifadədir.</details>

**Sual 18 — REGEXP-siz axtarış.** Telefon nömrəsində boşluqları silmək üçün hansı funksiya?
<details><summary>✅ Cavab</summary>`REPLACE(phone, ' ', '')`. Daha mürəkkəb naxış üçün `REGEXP_REPLACE` (modul 13).</details>

**Sual 19 — NULL və simvol funksiyası.** `UPPER(NULL)` nə verir?
<details><summary>✅ Cavab</summary>NULL. Bütün standart simvol funksiyaları NULL giriş üçün NULL qaytarır.</details>

**Sual 20 — Funksiya nəticəsi və WHERE.** `WHERE SUBSTR(first_name,1,1) = 'S'` niyə bəzən yavaş işləyir?
<details><summary>✅ Cavab</summary>Sütun üzərində funksiya olduğu üçün adi indeks istifadə olunmur, cədvəl tam oxunur. Sürət üçün funksional indeks və ya sorğunun dəyişdirilməsi lazımdır.</details>

### Tez təkrar (interview-dən əvvəl)
| Mövzu | Bir cümlə |
|---|---|
| UPPER / LOWER | Registrdən asılı müqayisə üçün; indeks təsirinə bax |
| INSTR | Tapılmırsa 0 qaytarır |
| SUBSTR | Başlanğıc 1-dən, mənfi başlanğıc sondan sayır |
| LPAD / RPAD | Uzun sətri kəsir, uzatmır |
| TRIM | Default iki tərəfdən boşluq |
| REPLACE vs TRANSLATE | Sətir əvəzi vs simvol xəritəsi |
