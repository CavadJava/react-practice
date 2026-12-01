# Modul 10 — Interview Hazırlığı

Mövzular: INSERT (o cümlədən çoxlu sətir və subquery ilə), UPDATE (subquery ilə), DELETE, MERGE, tranzaksiyalar (COMMIT, ROLLBACK, SAVEPOINT), read consistency. Sxem: **HR**.

---

## Sual 1 — `COMMIT`, `ROLLBACK` və `SAVEPOINT` necə işləyir?

> **Interviewer:** "Üç sətir yeniləyib ikincisində səhv olsa nə etmək olar? SAVEPOINT nə üçündür?"

### 📖 Oxu və başa düş
- Tranzaksiya DML əməliyyatlarından ibarətdir və COMMIT və ya ROLLBACK ilə bitir.
- `SAVEPOINT` tranzaksiyanın daxilində ara nöqtə qoyur. `ROLLBACK TO savepoint_name` yalnız o nöqtədən sonrakı dəyişiklikləri geri alır.
- Oracle-da DDL əmrləri auto-commit edir.

### 🧩 Məsələ
Üç işçinin maaşını 10% artırın. İkinci işçidə xəta varsa (məsələn, maaş limitdən çıxır), yalnız birinci işçinin dəyişikliyini saxlayın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Birinci UPDATE-dən sonra `SAVEPOINT s1`.
- İkinci UPDATE-də xəta olsa `ROLLBACK TO s1`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
UPDATE employees SET salary = salary * 1.10 WHERE employee_id = 100;
SAVEPOINT s1;

UPDATE employees SET salary = salary * 1.10 WHERE employee_id = 101;
-- Əgər burada problem varsa:
ROLLBACK TO s1;          -- yalnız 101-in dəyişikliyi geri alınır

UPDATE employees SET salary = salary * 1.10 WHERE employee_id = 102;
COMMIT;                  -- 100 və 102 saxlanılır
```

**Tipik səhv:** SAVEPOINT-dən sonra `COMMIT` yazmaq. COMMIT bütün tranzaksiyanı təsdiqləyir, savepoint-lərin məqsədi itir.

</details>

---

## Sual 2 — `MERGE` nə vaxt lazımdır və necə yazılır?

> **Interviewer:** "Bir cədvəldəki məlumatı digərinə yeniləmək və ya əlavə etmək üçün `MERGE` nə zaman lazımdır? Üç ayrı `UPDATE` və `INSERT` ilə fərqi nədir?"

<details>
<summary>✅ Cavab</summary>

`MERGE` mənbədən hədəfə bir sorğuda iki əməliyyatı birləşdirir: sətir varsa `UPDATE`, yoxdursa `INSERT`.

```sql
MERGE INTO test_emp t
USING employees s
ON (t.employee_id = s.employee_id)
WHEN MATCHED THEN
  UPDATE SET t.salary = s.salary
WHEN NOT MATCHED THEN
  INSERT (employee_id, first_name, salary)
  VALUES (s.employee_id, s.first_name, s.salary);
```

Üstünlük: bir sorğu, bir tranzaksiya, daha az kod. Dəqiqlik: `ON` şərti eyni sətirin bir neçə dəfə uyğunlaşmasına icazə verməməlidir, əks halda `ORA-30926` verir.

</details>

---

## Sual 3 — Subquery ilə `UPDATE` necə yazılır?

> **Interviewer:** "Hər işçinin maaşını öz şöbəsinin orta maaşına bərabər edin."

<details>
<summary>✅ Cavab</summary>

```sql
UPDATE employees e
SET e.salary = (
  SELECT AVG(e2.salary)
  FROM employees e2
  WHERE e2.department_id = e.department_id
);
```

Bu correlated subquery-dir. Diqqət: bu əməliyyat real məlumatı dəyişir. Təhlükəsizlik üçün əvvəl `SELECT` ilə yoxla, sonra `UPDATE`-i tranzaksiyada icra et və ROLLBACK ola bilər halda saxla.

</details>

---

## Sual 4 — Read consistency nədir: uzun `SELECT` zamanı başqası məlumatı dəyişsə nə görürsən?

> Bir istifadəçi uzun SELECT icra edir, digəri bu zaman UPDATE edib COMMIT edir. İlk sorğu hansı məlumatı görür?

<details>
<summary>✅ Cavab</summary>

Oracle **read consistency** təmin edir: SELECT sorğusu başladığı andakı məlumatın anlıq görüntüsünü (snapshot) görür. Sonradan COMMIT olunan dəyişiklik həmin sorğuya təsir etmir. Bu, undo məlumatı ilə həyata keçirilir.

Interview üçün vacib nüans: oxuma yazmanı bloklamır, yazma oxumanı bloklamır (sadə hallarda).

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — INSERT ALL.** Bir sorğu ilə iki cədvələ yazmaq necə?
<details><summary>✅ Cavab</summary>`INSERT ALL INTO t1 ... INTO t2 ... SELECT ...`. Şərtli variant `INSERT FIRST WHEN ... THEN ...`.</details>

**Sual 6 — INSERT və DEFAULT.** `INSERT INTO t VALUES (DEFAULT, ...)` nə edir?
<details><summary>✅ Cavab</summary>Həmin sütun üçün default dəyəri yazır. Sütunun default-u yoxdursa NULL.</details>

**Sual 7 — INSERT sütun siyahısı.** Sütun siyahısını yazmadan INSERT təhlükəlidir?
<details><summary>✅ Cavab</summary>Bəli. Cədvələ sütun əlavə olunanda dəyərlər səhv yerə düşə bilər. Həmişə sütun adlarını yazmaq lazımdır.</details>

**Sual 8 — UPDATE çoxlu sütun.** `UPDATE t SET (a,b) = (SELECT x,y FROM s WHERE ...)` işləyirmi?
<details><summary>✅ Cavab</summary>Bəli, Oracle-da çoxlu sütun subquery ilə yeniləmə dəstəklənir.</details>

**Sual 9 — UPDATE WHERE olmadan.** `UPDATE employees SET salary = 0` nə edir?
<details><summary>✅ Cavab</summary>Bütün sətirləri yeniləyir. Təhlükəlidir, ona görə WHERE və əvvəl SELECT yoxlaması vacibdir.</details>

**Sual 10 — DELETE və FK.** Uşaq sətirləri olan ana sətir silinəndə nə olur?
<details><summary>✅ Cavab</summary>FK məhdudiyyəti səbəbindən xəta verir, ON DELETE CASCADE varsa uşaqlar da silinir.</details>

**Sual 11 — Autocommit.** SQL Developer-də autocommit açıq olsa nə olur?
<details><summary>✅ Cavab</summary>Hər DML əməliyyatı dərhal COMMIT olunur, ROLLBACK ilə geri alınmır. Test zamanı autocommit-i söndürmək yaxşıdır.</details>

**Sual 12 — Tranzaksiya başlanğıcı.** Oracle-da tranzaksiya necə başlayır?
<details><summary>✅ Cavab</summary>İlk DML ilə başlayır, COMMIT, ROLLBACK və ya DDL ilə bitir. Ayrıca BEGIN yazılmır.</details>

**Sual 13 — Lock və SELECT FOR UPDATE.** `SELECT ... FOR UPDATE` nə edir?
<details><summary>✅ Cavab</summary>Seçilmiş sətirləri tranzaksiya müddətində kilidləyir, başqası həmin sətirləri dəyişə bilmir. NOWAIT və SKIP LOCKED variantları var.</details>

**Sual 14 — Deadlock.** Deadlock nədir?
<details><summary>✅ Cavab</summary>İki sessiya bir-birinin tutduğu kilidi gözləyir. Oracle birini geri alır (ORA-00060). Kilidləri eyni sıra ilə almaq qarşısını alır.</details>

**Sual 15 — MERGE şərti.** MERGE `ON` şərtində bir hədəf sətir bir neçə mənbə sətirlə uyğun gələrsə nə olur?
<details><summary>✅ Cavab</summary>ORA-30926 xətası. Mənbədə dublikat açar olmamalıdır.</details>

**Sual 16 — DML nəticəsi.** `SQL%ROWCOUNT` nəyi verir?
<details><summary>✅ Cavab</summary>Son DML əməliyyatında təsir olunan sətir sayını (PL/SQL-də).</details>

**Sual 17 — Sətir yeniləmə və trigger.** Trigger olan cədvəldə UPDATE yavaş ola bilərmi?
<details><summary>✅ Cavab</summary>Bəli, hər sətir üçün trigger icra olunur. Trigger-də ağır iş olmamalıdır.</details>

**Sual 18 — NULL ilə yeniləmə.** `UPDATE t SET x = NULL WHERE x = NULL` neçə sətir yeniləyir?
<details><summary>✅ Cavab</summary>Heç biri. `x = NULL` UNKNOWN verir. `IS NULL` yazılmalıdır.</details>

**Sual 19 — Böyük DML.** Milyon sətir silmək üçün ən yaxşı yanaşma?
<details><summary>✅ Cavab</summary>Hissə-hissə silmək (batch), ya da partition drop və ya TRUNCATE (uyğun olduqda). Undo şişməsinin qarşısı alınır.</details>

**Sual 20 — DML və indeks.** Çox INSERT indeksləri olan cədvələ nə təsir edir?
<details><summary>✅ Cavab</summary>Hər indeks yenilənir, DML yavaşlayır. İndeks sayını yalnız lazımi qədər saxlamaq lazımdır.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| COMMIT | Tranzaksiyanı saxlayır |
| ROLLBACK TO SAVEPOINT | Yalnız o nöqtədən sonrasını geri alır |
| DDL | Auto-commit |
| MERGE | UPDATE + INSERT bir sorğuda |
| Read consistency | SELECT başladığı andakı snapshot-u görür |
