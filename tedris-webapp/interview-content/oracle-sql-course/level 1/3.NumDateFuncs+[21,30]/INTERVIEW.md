# Modul 3 — Interview Hazırlığı

Mövzular: ədəd funksiyaları (ROUND, TRUNC, MOD, CEIL, FLOOR, POWER) və tarix funksiyaları (SYSDATE, ADD_MONTHS, MONTHS_BETWEEN, NEXT_DAY, LAST_DAY, TO_CHAR/TO_DATE). Sxem: **HR**.

**Necə işləməli:** Modul 1-dəki qayda ilə eynidir (oxu → özün həll et → kömək → həll).

---

## Sual 1 — `ROUND` ilə `TRUNC` arasında fərq nədir?

> **Interviewer:** "`ROUND(45.926, 2)` və `TRUNC(45.926, 2)` nə qaytarır? `ROUND(45.926, -1)` necədir?"

### 📖 Oxu və başa düş
- `ROUND` ən yaxın qiymətə yuvarlaqlaşdırır (yarım dəyər yuxarı).
- `TRUNC` sadəcə kəsir, yuvarlaqlaşdırmır.
- Mənfi ikinci arqument tam hissəyə görə işləyir: `-1` onluqlara, `-2` yüzlüklərə.

### 🧩 Məsələ
Maaşların 1000-ə qədər yuvarlaqlaşdırılmış dəyərini və eyni maaşların aşağı tam onluğa kəsilmiş dəyərini göstərin (`first_name`, `salary`).

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Yuvarlaqlaşdırma üçün `ROUND(salary, -3)`.
- Aşağı tam onluq üçün `TRUNC(salary, -1)`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT first_name,
       salary,
       ROUND(salary, -3) AS round_to_thousand,
       TRUNC(salary, -1) AS trunc_to_ten
FROM employees;
```

**Tipik səhv:** `TRUNC`-u `ROUND` kimi düşünmək. Məsələn `TRUNC(2.99)` = `2`, `ROUND(2.99)` = `3`.

</details>

---

## Sual 2 — `MOD` ilə ədədin cüt və ya tək olduğunu necə yoxlayırsan?

> **Interviewer:** "Cüt `employee_id`-li işçiləri necə tapırsınız? `MOD` mənfi ədədlərdə necə işləyir?"

### 📖 Oxu və başa düş
- `MOD(a, b)` bölmədən qalanı verir. Nəticənin işarəsi **a**-nın işarəsi ilədir.
- Cüt yoxlanış: `MOD(employee_id, 2) = 0`.

**Interview-də qısa cavab:** "`MOD` qalanı verir, nəticənin işarəsi bölünənə görədir. Cüt üçün ikiyə bölünmə qalığı sıfırdır."

### 🧩 Məsələ
`employee_id`-si cüt olan işçilərin sayını tapın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `COUNT(*)` ilə birləşdir.
- `WHERE` şərtində `MOD`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT COUNT(*) AS even_id_count
FROM employees
WHERE MOD(employee_id, 2) = 0;
```

</details>

---

## Sual 3 — `ADD_MONTHS` və `MONTHS_BETWEEN` tarixlərlə necə işləyir?

> **Interviewer:** "`hire_date`-dən 6 ay sonrakı tarix nədir? `hire_date + 180` ilə fərq varmı?"

<details>
<summary>✅ Cavab</summary>

- `ADD_MONTHS(hire_date, 6)` təqvim ayını əlavə edir. Ayın sonu (məsələn 31 avqust + 6 ay) fevralda uyğun günə düşür.
- `hire_date + 180` isə 180 gün əlavə edir, bu da təxminən 6 ay, amma dəqiq deyil.

Qayda: "ay" üçün `ADD_MONTHS`, "gün" üçün sadə toplama.

`MONTHS_BETWEEN` iki tarix arasında kəsr ay verir, `DATE` çıxılması isə gün verir.

</details>

---

## Sual 4 — Tarixi `TO_CHAR` ilə istədiyin formatda mətnə necə çevirirsən?

> `TO_CHAR(hire_date, 'DD-MM-YYYY')` ilə `TO_CHAR(hire_date, 'YYYY')` fərqi nədir? Niyə `TO_DATE` zamanı formatı yazmaq vacibdir?

<details>
<summary>✅ Cavab</summary>

- `TO_CHAR(date, format)` tarixi mətnə çevirir, format əvəzində istənilən hissəni (il, ay, gün) seçə bilərsən.
- Format yazılmadan `TO_DATE` Oracle-ın `NLS_DATE_FORMAT` parametrinə görə oxuyur. Parametr başqa serverdə fərqli olduqda `01-02-2005` 1 fevral və ya 2 yanvar ola bilər.

Tipik səhv: `TO_DATE('01-02-2005')` yazmaq. Həmişə format maskasını yaz.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — CEIL və FLOOR.** `CEIL(-2.3)` və `FLOOR(-2.3)` nə verir?
<details><summary>✅ Cavab</summary>CEIL -2, FLOOR -3. CEIL yuxarı, FLOOR aşağı tam ədədə yuvarlaqlaşdırır, mənfidə də eyni qayda işləyir.</details>

**Sual 6 — POWER və SQRT.** `POWER(2, -1)` və `SQRT(-4)` nə verir?
<details><summary>✅ Cavab</summary>POWER 0.5. SQRT mənfi ədəd üçün xəta verir (ORA-01428).</details>

**Sual 7 — ROUND tarixlə.** `ROUND(SYSDATE, 'MM')` nə edir?
<details><summary>✅ Cavab</summary>Tarixi ən yaxın ayın birinci gününə yuvarlaqlaşdırır. Ayın ortasından sonrakı tarixlər növbəti ayın birinci gününə düşür.</details>

**Sual 8 — TRUNC tarixlə.** `TRUNC(SYSDATE)` nəyi verir?
<details><summary>✅ Cavab</summary>Vaxt hissəsini sıfırlayır, yəni bu günün 00:00:00 vaxtı. Gün üzrə müqayisədə çox faydalıdır.</details>

**Sual 9 — Tarix çıxılması.** `SYSDATE - hire_date` nə tipdə nəticə verir?
<details><summary>✅ Cavab</summary>NUMBER, günlərlə (kəsr hissə ilə). Ay üçün `MONTHS_BETWEEN` istifadə olunur.</details>

**Sual 10 — LAST_DAY.** `LAST_DAY(TO_DATE('01-02-2024','DD-MM-YYYY'))` nə verir?
<details><summary>✅ Cavab</summary>29 fevral 2024. İl kəbisədirsə, fevral 29 gün olur.</details>

**Sual 11 — NEXT_DAY.** `NEXT_DAY(SYSDATE, 'MONDAY')` nəyi verir?
<details><summary>✅ Cavab</summary>Cari tarixdən sonrakı birinci bazar ertəsi. Gün adı dil parametrindən asılıdır, bu səbəbdən tətbiqdə NLS ayarı yoxlanılır.</details>

**Sual 12 — MOD və mənfi bölünən.** `MOD(-7, 3)` nə verir?
<details><summary>✅ Cavab</summary>-1. Nəticənin işarəsi bölünənə (-7) görədir.</details>

**Sual 13 — ROUND mənfi dəqiqlik.** `ROUND(1234.5, -2)` nə verir?
<details><summary>✅ Cavab</summary>1200. Mənfi ikinci arqument yüzlüklərə yuvarlaqlaşdırır.</details>

**Sual 14 — TRUNC ədədlə.** `TRUNC(-2.9)` nə verir?
<details><summary>✅ Cavab</summary>-2. TRUNC sıfıra doğru kəsir, mənfidə də.</details>

**Sual 15 — ADD_MONTHS ay sonu.** `ADD_MONTHS(TO_DATE('31-08-2023','DD-MM-YYYY'), 6)` nə verir?
<details><summary>✅ Cavab</summary>29 fevral 2024. Ayın son günü tələb olunmayan ayda uyğun günə düşür.</details>

**Sual 16 — MONTHS_BETWEEN kəsr.** Nəticə niyə kəsrdir?
<details><summary>✅ Cavab</summary>Aylar bərabər uzunluqda deyil. Oracle günlərə görə kəsr hissəni hesablayır.</details>

**Sual 17 — Tarix saat hissəsi.** İki tarixin günlərini saat fərqi olmadan necə hesablayırsınız?
<details><summary>✅ Cavab</summary>`TRUNC(date1) - TRUNC(date2)`. Vaxt hissəsi çıxarılır.</details>

**Sual 18 — ROUND ədəd və ədəd sayı.** `ROUND(12.345)` və `ROUND(12.345, 0)` fərqlidirmi?
<details><summary>✅ Cavab</summary>Xeyr, ikisi də 12 verir. Default dəqiqlik 0-dır.</details>

**Sual 19 — Tarix müqayisəsi.** `WHERE hire_date = SYSDATE` niyə heç vaxt sətir qaytarmaya bilər?
<details><summary>✅ Cavab</summary>SYSDATE vaxt hissəsi ilə gəlir, hire_date isə çox vaxt gecə yarısıdır. Gün üçün `TRUNC(SYSDATE)` istifadə et.</details>

**Sual 20 — Riyaziyyat və NULL.** `ROUND(NULL, 2)` nə verir?
<details><summary>✅ Cavab</summary>NULL. Ədəd funksiyaları NULL girişdə NULL qaytarır.</details>

### Tez təkrar (interview-dən əvvəl)
| Mövzu | Bir cümlə |
|---|---|
| ROUND vs TRUNC | Biri yuvarlaqlaşdırır, digəri kəsir |
| Mənfi arqument | Tam hissəyə görə işləyir |
| MOD | Qalan, işarə bölünənə görə |
| ADD_MONTHS | Təqvim ayı; `+ n` gün |
| TO_DATE | Həmişə format yaz |
