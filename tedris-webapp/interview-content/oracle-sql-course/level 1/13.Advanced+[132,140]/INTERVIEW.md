# Modul 13 — Interview Hazırlığı

Mövzular: qabaqcıl SQL (MERGE, hierarchical query CONNECT BY, pivot/unpivot, regex funksiyaları, JSON, flashback, data dictionary). Sxem: **HR**.

---

## Sual 1 — `CONNECT BY` ilə iyerarxik (ağac) sorğunu necə yazırsan?

> **Interviewer:** "Menecer ağacını (kim kimə tabedir) necə göstərərsiniz? `LEVEL` nədir?"

### 📖 Oxu və başa düş
- `START WITH` kökü təyin edir, `CONNECT BY PRIOR` valideyn-uşaq əlaqəsini verir.
- `LEVEL` ağacda dərinliyi göstərir (kök = 1).
- Dövrə (cycle) olduqda `NOCYCLE` ilə qorunur.

### 🧩 Məsələ
Prezident (`manager_id IS NULL`) və onun altındakıların ağacını, dərinliyi ilə birlikdə göstərin.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `START WITH manager_id IS NULL CONNECT BY PRIOR employee_id = manager_id`.
- `LPAD(' ', 2*(LEVEL-1)) || first_name` ilə girinti.

</details>

<details>
<summary>✅ Həll</summary>

```sql
SELECT LPAD(' ', 2*(LEVEL-1)) || first_name AS org_tree,
       LEVEL AS depth
FROM employees
START WITH manager_id IS NULL
CONNECT BY PRIOR employee_id = manager_id;
```

**Tipik səhv:** `PRIOR`-u yanlış tərəfə yazmaq. `PRIOR employee_id = manager_id` valideyni (employee_id) uşağın manager_id-si ilə əlaqələndirir.

</details>

---

## Sual 2 — `PIVOT` ilə sətirləri sütunlara necə çevirirsən?

> **Interviewer:** "Hər şöbə üçün işçi sayını sətir əvəzinə sütun kimi göstərmək istəyirsiniz (sətirdə şöbə, sütunda il). Necə?"

<details>
<summary>✅ Cavab</summary>

`PIVOT` sətirləri sütuna çevirir:

```sql
SELECT *
FROM (
  SELECT department_id, TO_CHAR(hire_date, 'YYYY') AS hire_year
  FROM employees
)
PIVOT (
  COUNT(*) FOR hire_year IN ('2003' AS y2003, '2004' AS y2004, '2005' AS y2005)
);
```

Sütun siyahısı əvvəlcədən məlumdur (`IN` içində). Dinamik il sayı üçün PL/SQL və ya `XMLAGG` ilə dinamik SQL lazım ola bilər. `UNPIVOT` tərsinə çevirir.

</details>

---

## Sual 3 — Regex funksiyaları nə vaxt `LIKE`-dan daha uyğundur?

> **Interviewer:** "E-poçtu düzgün formatda olan işçiləri necə tapırsınız? `LIKE` yetərlidirmi?"

<details>
<summary>✅ Cavab</summary>

`LIKE` sadə nümunə verir, amma mürəkkəb format üçün yetərsizdir. `REGEXP_LIKE` Oracle-da regular expression ilə yoxlayır:

```sql
SELECT email
FROM employees
WHERE REGEXP_LIKE(email, '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$');
```

Digər funksiyalar: `REGEXP_SUBSTR` (hissə çıxarmaq), `REGEXP_REPLACE` (əvəz etmək), `REGEXP_INSTR`. Regex bahalıdır, böyük cədvəldə diqqətli istifadə olunur.

</details>

---

## Sual 4 — Səhvən silinmiş məlumatı flashback ilə necə qaytarırsan?

> Yanlışlıqla `DELETE` edib COMMIT etmisiniz. Məlumatı necə geri qaytararsınız?

<details>
<summary>✅ Cavab</summary>

Oracle **Flashback Query** ilə əvvəlki vaxtın anlıq görüntüsünü oxumaq olar:

```sql
SELECT * FROM employees
AS OF TIMESTAMP (SYSTIMESTAMP - INTERVAL '10' MINUTE)
WHERE department_id = 90;
```

Sonra məlumatı yenidən `INSERT ... SELECT` ilə yükləmək olar. Daha böyük geri qaytarma üçün `FLASHBACK TABLE ... TO TIMESTAMP` istifadə olunur (`ENABLE ROW MOVEMENT` tələb edir). Bu, undo saxlanma müddətindən asılıdır (`UNDO_RETENTION`). Müddət keçəndə yalnız backup qalır.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — CONNECT BY yolu.** `SYS_CONNECT_BY_PATH` nə verir?
<details><summary>✅ Cavab</summary>Kökdən cari sətrə qədər yolu (məs. `/King/Kochhar`). Ağacın yolunu göstərmək üçün istifadə olunur.</details>

**Sual 6 — CONNECT_BY_ROOT.** Hər sətir üçün kökün adı necə alınır?
<details><summary>✅ Cavab</summary>`CONNECT_BY_ROOT first_name`.</details>

**Sual 7 — CONNECT_BY_ISLEAF.** Yarpaq sətiri necə tapırsınız?
<details><summary>✅ Cavab</summary>`CONNECT_BY_ISLEAF = 1` — uşağı olmayan sətir.</details>

**Sual 8 — Dövrə.** CONNECT BY-da dövrə olduqda nə baş verir?
<details><summary>✅ Cavab</summary>ORA-01436 xətası. `NOCYCLE` ilə dövrəni qırmaq və `CONNECT_BY_ISCYCLE` ilə yoxlamaq olar.</details>

**Sual 9 — UNPIVOT.** Sütunları sətirə çevirmək?
<details><summary>✅ Cavab</summary>`UNPIVOT (value FOR col IN (q1, q2, q3))`. Sətirlər yeni sütunda birləşir.</details>

**Sual 10 — JSON_TABLE.** JSON sənədindən cədvəl necə alırsınız?
<details><summary>✅ Cavab</summary>`JSON_TABLE(json_col, '$[*]' COLUMNS (...))` ilə sütunlara çevirmək olar.</details>

**Sual 11 — JSON_VALUE və JSON_QUERY.** Fərq nədir?
<details><summary>✅ Cavab</summary>JSON_VALUE skalyar dəyər verir, JSON_QUERY obyekt və ya massiv verir.</details>

**Sual 12 — REGEXP_SUBSTR.** Mətndən e-poçt domenini necə çıxarırsınız?
<details><summary>✅ Cavab</summary>`REGEXP_SUBSTR(email, '[^@]+$')` — `@`-dən sonrakı hissə.</details>

**Sual 13 — REGEXP_REPLACE.** Ardıcıl boşluqları bir boşluqla əvəz etmək?
<details><summary>✅ Cavab</summary>`REGEXP_REPLACE(s, '\s+', ' ')`.</details>

**Sual 14 — Flashback Table.** `FLASHBACK TABLE` üçün nə lazımdır?
<details><summary>✅ Cavab</summary>`ENABLE ROW MOVEMENT` və undo məlumatı. Cədvəl bütövlükdə əvvəlki vaxta qaytarılır.</details>

**Sual 15 — Flashback Drop.** Silinmiş cədvəli necə bərpa edirsiniz?
<details><summary>✅ Cavab</summary>`FLASHBACK TABLE t TO BEFORE DROP` — recycle bin-dən. `PURGE` edilibsə bərpa olunmur.</details>

**Sual 16 — Recycle bin.** `SHOW RECYCLEBIN` nə üçündür?
<details><summary>✅ Cavab</summary>Silinmiş obyektləri göstərir. Yer açmaq və bərpa üçün istifadə olunur.</details>

**Sual 17 — Virtual column index.** Virtual sütun üzrə indeks yaratmaq olarmı?
<details><summary>✅ Cavab</summary>Bəli, funksional indeks kimi. Hesablanmış dəyər üçün sorğu sürətlənir.</details>

**Sual 18 — Qlobal temporary table statistikası.** Temporary table-da statistika necə işləyir?
<details><summary>✅ Cavab</summary>Sessiyalar fərqli məlumat ola bilər, statistika hər sessiya üçün ayrıca olmaya bilər. Dinamik statistika faydalı ola bilər.</details>

**Sual 19 — Advanced SQL oxunaqlılığı.** Mürəkkəb analitik sorğunu necə sənədləşdirirsiniz?
<details><summary>✅ Cavab</summary>Komment, WITH bölmələri və ara nəticələrin adlandırılması ilə. Qısa izahat təqdimatda faydalıdır.</details>

**Sual 20 — Qabaqcıl funksiyanın riski.** Regex və JSON funksiyaları performansa necə təsir edir?
<details><summary>✅ Cavab</summary>Hər sətir üçün hesablanır, indeks adətən işləmir. Böyük cədvəldə diqqətli istifadə, mümkünsə əvvəlcədən hesablanmış sütun.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| CONNECT BY | Ağac sorğusu, START WITH kökü |
| LEVEL | Ağacda dərinlik |
| PIVOT / UNPIVOT | Sətir ↔ sütun |
| REGEXP_LIKE | Mürəkkəb format yoxlaması |
| Flashback | Vaxta görə oxuma və geri qaytarma, undo müddətindən asılı |
