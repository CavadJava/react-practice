# Modul 9 — Interview Hazırlığı

Mövzular: CREATE, ALTER, DROP, TRUNCATE, constraint-lər (PK, FK, UNIQUE, CHECK, NOT NULL), DDL-in auto-commit təsiri. Sxem: **HR** və öz test cədvəlləriniz.

---

## Sual 1 — `DELETE`, `TRUNCATE` və `DROP` arasında fərq nədir?

> **Interviewer:** "Cədvəldən məlumatı silmək üçün üç əmr var. Fərq nədir, hansı geri qaytarıla bilər?"

### 📖 Oxu və başa düş
- `DELETE` DML-dir, sətirləri tək-tək silir, `WHERE` ilə filtr olur, tranzaksiyada geri qaytarıla bilər (ROLLBACK).
- `TRUNCATE` DDL-dir, bütün sətirləri çox sürətli silir, cədvəlin strukturu qalır, adətən geri qaytarıla bilməz.
- `DROP` cədvəlin özünü silir (struktur və məlumat), geri qaytarmaq üçün flashback və ya backup lazımdır.

**Interview-də qısa cavab:** "`DELETE` filtrlə və geri alınaraq, `TRUNCATE` hamısını sürətlə, `DROP` cədvəli tamamilə silir."

### 🧩 Məsələ
Öz test cədvəlinizdə (`test_emp`) yalnız `department_id = 90` olan sətirləri silin, sonra cədvəli boşaldın, nəhayət cədvəli silin. Hər addımda hansı əmrin nə etdiyini yazın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `DELETE FROM test_emp WHERE department_id = 90;`
- `TRUNCATE TABLE test_emp;`
- `DROP TABLE test_emp;`

</details>

<details>
<summary>✅ Həll</summary>

```sql
DELETE FROM test_emp WHERE department_id = 90;   -- DML, geri ala bilərsən (ROLLBACK)
TRUNCATE TABLE test_emp;                          -- DDL, auto-commit, geri alınmır
DROP TABLE test_emp;                              -- DDL, cədvəl tamamilə silinir
```

**Tipik səhv:** `DELETE` yazıb ROLLBACK-in hər halda işləyəcəyini düşünmək. `DDL` əmrləri (TRUNCATE, DROP) auto-commit edir, əvvəlki DML-i də təsdiqləyir.

</details>

---

## Sual 2 — PRIMARY KEY, FOREIGN KEY, UNIQUE və CHECK constraint-ləri nə edir?

> **Interviewer:** "Primary key, foreign key, unique və check constraint-lərini bir cümlədə izah edin. FK olan sütunda NULL olabilirmi?"

<details>
<summary>✅ Cavab</summary>

- **PRIMARY KEY:** unikal və NOT NULL, cədvəldə bir dəfə.
- **FOREIGN KEY:** başqa cədvəlin PK/UNIQUE sütununa istinad edir, referensial bütövlük təmin edir.
- **UNIQUE:** dəyərin təkrarlanmasının qarşısını alır, NULL-a icazə verir (Oracle-da bir neçə NULL ola bilər).
- **CHECK:** şərt (məsələn `salary > 0`).

FK sütunu NULL ola bilər: NULL FK "istinad yoxdur" deməkdir. Bu, məqbuldur, əgər sütun NOT NULL deyilsə.

</details>

---

## Sual 3 — `ALTER TABLE` əmrləri nəyə təsir edir və niyə diqqət tələb edir?

> `ALTER TABLE` ilə sütun əlavə etmək və ya sütunun tipini dəyişmək nəyə təsir edir? Böyük cədvəldə nə diqqət tələb edir?

<details>
<summary>✅ Cavab</summary>

- Sütun əlavə etmək adətən sürətli, amma default dəyər və NOT NULL ilə birlikdə yazılanda bütün sətirlər yenilənə bilər.
- Tipi dəyişmək məlumatı çevirir, uyğun olmayan dəyər varsa xəta verir və ya uzun sürən kilid yaranır.
- DDL auto-commit olduğu üçün geri alınmır. Production-da əvvəl test mühitində yoxlanılır və planlanır.

</details>

---

## Sual 4 — Şöbəni silmək istəyəndə niyə `ORA-02292` xətası çıxır?

> `DELETE FROM departments WHERE department_id = 10;` `ORA-02292` xətası verir. Niyə?

<details>
<summary>✅ Cavab</summary>

Həmin şöbəyə istinad edən `employees` sətirləri var (FK). Oracle referensial bütövlüyü qorumaq üçün şöbəni silməyə icazə vermir.

Üç yol:
1. Əvvəl həmin işçiləri başqa şöbəyə köçür və ya sil.
2. FK-ni `ON DELETE CASCADE` ilə yaradılıbsa, uşaq sətirlər avtomatik silinir (diqqətli ol, məlumat itə bilər).
3. `ON DELETE SET NULL` ilə FK NULL olur.

Hansının seçiləcəyi biznes qaydasından asılıdır.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — CREATE TABLE AS SELECT.** `CREATE TABLE t AS SELECT ...` constraint-ləri kopyalayırmı?
<details><summary>✅ Cavab</summary>NOT NULL kopyalanır, PK, FK, CHECK kopyalanmır. Constraint-ləri əl ilə əlavə etmək lazımdır.</details>

**Sual 6 — DEFAULT.** `DEFAULT SYSDATE` sütunu sətir əlavə edilməsində nə edir?
<details><summary>✅ Cavab</summary>Dəyər verilməyəndə cari tarixi avtomatik yazır.</details>

**Sual 7 — Virtual sütun.** `GENERATED ALWAYS AS (salary*12)` nə üçündür?
<details><summary>✅ Cavab</summary>Dəyəri hesablanmış virtual sütun, cədvəldə saxlanmır (və ya indekslənə bilir). Yazmaq olmaz.</details>

**Sual 8 — Identity sütun.** `GENERATED ALWAYS AS IDENTITY` ilə sequence fərqi?
<details><summary>✅ Cavab</summary>Identity cədvələ bağlıdır, sequence müstəqildir. Identity avtomatik nömrə verir, sequence-i əl ilə istifadə etmək lazımdır.</details>

**Sual 9 — ALTER ADD NOT NULL.** Dolu cədvələ NOT NULL sütun necə əlavə olunur?
<details><summary>✅ Cavab</summary>Əvvəl default dəyərlə əlavə edib doldurmaq, sonra NOT NULL təyin etmək. Birbaşa NOT NULL boş olmayan cədvəldə xəta verir.</details>

**Sual 10 — RENAME.** `RENAME` və `ALTER TABLE ... RENAME TO` fərqi?
<details><summary>✅ Cavab</summary>Funksional olaraq eynidir. Sütun adı üçün `ALTER TABLE ... RENAME COLUMN` istifadə olunur.</details>

**Sual 11 — DROP COLUMN.** Sütunu silmək geri alınırmı?
<details><summary>✅ Cavab</summary>Adətən alınmır (DDL). Bəzən əvvəl `SET UNUSED` ilə gizlədib sonra silmək təhlükəsizdir.</details>

**Sual 12 — Constraint adı.** Constraint-ə ad vermək niyə vacibdir?
<details><summary>✅ Cavab</summary>Xəta mesajında və sonradan silmək və ya dəyişdirmək üçün adla istinad olunur. Adsız constraint sistem adı alır.</details>

**Sual 13 — DISABLE constraint.** Constraint-i söndürmək və yenidən aktiv etmək nə deməkdir?
<details><summary>✅ Cavab</summary>Söndürülmüş constraint yoxlanmır. Yenidən aktiv edəndə mövcud məlumatı yoxlamaq lazımdır, əks halda səhv məlumat qala bilər.</details>

**Sual 14 — Temporary table.** Temporary table məlumatı harada saxlayır?
<details><summary>✅ Cavab</summary>Strukturu qalıcıdır, məlumat sessiya və ya tranzaksiya müddəti üçündür. Adı hamı üçün görünür, məlumat yalnız sessiyaya aiddir.</details>

**Sual 15 — Cədvəl adı limiti.** Oracle-da cədvəl adı nə qədər ola bilər?
<details><summary>✅ Cavab</summary>Oracle 12.2+ üçün 128 bayt (əvvəlki versiyalarda 30 bayt). Konkret versiyaya görə yoxlanılır.</details>

**Sual 16 — DDL təhlükəsizlik.** Production-da DDL-i necə planlaşdırırsınız?
<details><summary>✅ Cavab</summary>Test mühitində yoxlamaq, geri dönüş skriptini hazırlamaq, pik saatdan kənarda icra etmək, backup almaq.</details>

**Sual 17 — Sütun tipi dəyişməsi.** `VARCHAR2(10)`-u `VARCHAR2(5)`-ə endirmək niyə problemdir?
<details><summary>✅ Cavab</summary>Uzun dəyərlər var isə xəta verir. Əvvəl maksimal uzunluğu yoxlamaq lazımdır.</details>

**Sual 18 — Partition və DDL.** Partitioned cədvəldə DDL-in təsiri?
<details><summary>✅ Cavab</summary>Hər partition üçün ayrıca əməliyyat ola bilər. Bəzi əmrlər yalnız bir partition üçün icra olunur, bu da kilidi azaldır.</details>

**Sual 19 — COMMENT.** `COMMENT ON COLUMN` nə üçündür?
<details><summary>✅ Cavab</summary>Data dictionary-də sütun təsviri saxlayır. Sənədləşdirmə və data governance üçün faydalıdır.</details>

**Sual 20 — DDL və kilid.** DDL uzun müddət kilid saxlaya bilərmi?
<details><summary>✅ Cavab</summary>Bəli, bəzi ALTER əmrləri cədvəli uzun müddət bloklayır. Online əmrlərdən istifadə olunmalıdır.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| DELETE | DML, filtrli, ROLLBACK ilə geri |
| TRUNCATE | DDL, sürətli, geri yox |
| DROP | Cədvəli silir |
| DDL | Auto-commit |
| FK | Referensial bütövlük, ORA-02292 |
| UNIQUE + NULL | NULL-a icazə verir |
