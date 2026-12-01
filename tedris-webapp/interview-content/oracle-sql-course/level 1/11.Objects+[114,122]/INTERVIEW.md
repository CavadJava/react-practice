# Modul 11 — Interview Hazırlığı

Mövzular: view, sequence, index, synonym, temporary table, əsas Oracle obyektləri və onların istifadə məqsədləri. Sxem: **HR** və öz test obyektləriniz.

---

## Sual 1 — View nədir və nə vaxt istifadə olunur?

> **Interviewer:** "View ilə cədvəl arasında fərq nədir? View məlumatı saxlayırmı?"

### 📖 Oxu və başa düş
- View saxlanmış `SELECT` sorğusudur, öz məlumatı yoxdur (sadə view).
- Hər sorğuda view əsas cədvəllərdən məlumatı yenidən oxuyur.
- Məqsəd: mürəkkəb sorğunu sadələşdirmək, məlumatın bir hissəsini göstərmək, icazəni məhdudlaşdırmaq.

### 🧩 Məsələ
Yalnız maaşı 5000-dən çox olan işçilərin adını, soyadını və şöbəsini göstərən view yaradın (`high_paid_emp`). Sonra view-dan sorğu yazın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `CREATE VIEW high_paid_emp AS SELECT ... WHERE salary > 5000;`

</details>

<details>
<summary>✅ Həll</summary>

```sql
CREATE VIEW high_paid_emp AS
SELECT first_name, last_name, department_id
FROM employees
WHERE salary > 5000;

SELECT * FROM high_paid_emp;
```

**Tipik səhv:** view-ə məlumat əlavə etmək ümidi. Sadə view-a `INSERT` yalnız müəyyən şərtlərdə işləyir, o da əsas cədvələ yazır.

</details>

---

## Sual 2 — Sequence və IDENTITY sütunu necə işləyir?

> **Interviewer:** "Avtomatik artan ID üçün sequence necə işləyir? `NEXTVAL` və `CURRVAL` fərqi nədir?"

<details>
<summary>✅ Cavab</summary>

- Sequence müstəqil obyektdir, `NEXTVAL` növbəti dəyəri verir, `CURRVAL` sessiyada son verilmiş dəyəri göstərir.
- `CURRVAL`-ı sessiyada `NEXTVAL` çağırılmadan istifadə etmək olmaz (xəta verir).
- Oracle 12c+ `GENERATED ... AS IDENTITY` sütununu dəstəkləyir, bu da sequence-i daxili olaraq idarə edir.
- Sequence geri alınmır: ROLLBACK olsa da nömrə itmiş qalır. Bu, boşluqlu ID-lərin səbəbidir.

</details>

---

## Sual 3 — Index nə vaxt faydalıdır, nə vaxt yox?

> **Interviewer:** "Hansı sütunda index yaradardınız? Index hər zaman sorğunu sürətləndirirmi?"

<details>
<summary>✅ Cavab</summary>

Index sorğu oxunuşunu sürətləndirir, amma DML (INSERT, UPDATE, DELETE) yavaşlayır, çünki index də yenilənməlidir.

Index faydalı olan hallar:
- Tez-tez `WHERE`, `JOIN` və ya `ORDER BY`-da istifadə olunan sütun.
- Yüksək seçicilik (çox fərqli dəyər), məsələn `employee_id`, `email`.

Index faydasız olan hallar:
- Az fərqli dəyəri olan sütun (məsələn `gender`) — optimizator ondan istifadə etməyə bilər.
- Kiçik cədvəllər — full scan daha sürətli ola bilər.
- Funksiya ilə sarılmış sütun (`UPPER(last_name)`), əgər funksional index yoxdursa.

Qərar üçün `EXPLAIN PLAN` və ya real icra planı yoxlanılır.

</details>

---

## Sual 4 — Synonym nədir və nə üçün istifadə olunur?

> `CREATE SYNONYM emp FOR hr.employees;` nə edir? Nə üçün faydalıdır?

<details>
<summary>✅ Cavab</summary>

Synonym başqa obyektə alternativ addır. `emp` yazanda Oracle `hr.employees` cədvəlinə yönləndirir. Məqsəd: sxem adını gizlətmək, uzun adları qısaltmaq, cədvəlin yerini dəyişəndə tətbiq kodunu dəyişməmək.

Public synonym bütün istifadəçilər üçündür, private synonym yalnız yaradanına aiddir. İcazə yenə əsas obyekt üzərində yoxlanılır.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Unique index və NULL.** Unique indeks NULL-a icazə verirmi?
<details><summary>✅ Cavab</summary>Oracle-da bir neçə NULL-a icazə verir (tək sütunlu indeksdə). Tam NULL-suz istəyirsənsə NOT NULL əlavə et.</details>

**Sual 6 — Composite index sıra.** `(department_id, salary)` indeksi `WHERE salary > 1000` üçün işləyirmi?
<details><summary>✅ Cavab</summary>Adətən full scan olur. Sıra əvvəlki sütundan başlamalıdır (leading column).</details>

**Sual 7 — Index skip scan.** Skip scan nə vaxt işləyir?
<details><summary>✅ Cavab</summary>Leading sütun aşağı seçicilikli olduqda və sorğuda yalnız ikinci sütun şərt olduqda.</details>

**Sual 8 — Bitmap index.** Bitmap index nə vaxt uyğundur?
<details><summary>✅ Cavab</summary>Az fərqli dəyəri olan sütunlarda və data warehouse-da. OLTP-də yeniləmə ilə kilid problemi yarada bilər.</details>

**Sual 9 — Index yenidən qurma.** Index nə vaxt rebuild edilir?
<details><summary>✅ Cavab</summary>Çox parçalanma və ya silinmədən sonra. Ancaq əksər hallarda lazım olmur, əvvəl ölçmək lazımdır.</details>

**Sual 10 — Invisible index.** Index-i silmədən söndürmək necə?
<details><summary>✅ Cavab</summary>`ALTER INDEX ... INVISIBLE` ilə optimizator onu istifadə etmir, lakin index saxlanılır. Təsirini test etmək üçün faydalıdır.</details>

**Sual 11 — Sequence CACHE.** `CACHE 20` nə edir?
<details><summary>✅ Cavab</summary>Sessiya 20 nömrəni yaddaşda əvvəlcədən saxlayır, performansı artırır. Lakin restart zamanı boşluqlar yaranır.</details>

**Sual 12 — Sequence ORDER.** Sequence `ORDER` ilə yaradılanda nə dəyişir?
<details><summary>✅ Cavab</summary>RAC mühitində nömrələrin sıra ilə verilməsini təmin edir, performansa təsir edə bilər.</details>

**Sual 13 — Synonym və public.** Public synonym təhlükəsizlik riski yaradırmı?
<details><summary>✅ Cavab</summary>Bəli, hamı üçün görünür. İcazə hələ də əsas obyektdə yoxlanılır, lakin adların toqquşması ola bilər.</details>

**Sual 14 — View WITH CHECK OPTION.** Bu seçim nə edir?
<details><summary>✅ Cavab</summary>View vasitəsilə dəyişən sətirlərin view şərtinə uyğun qalmasını təmin edir.</details>

**Sual 15 — Materialized view.** Adi view ilə materialized view fərqi?
<details><summary>✅ Cavab</summary>Materialized view nəticəni saxlayır, refresh tələb edir. Adi view hər dəfə sorğunu yenidən icra edir.</details>

**Sual 16 — Refresh növləri.** ON DEMAND və ON COMMIT fərqi?
<details><summary>✅ Cavab</summary>ON DEMAND əl ilə və ya planla yeniləyir. ON COMMIT əsas cədvəl dəyişəndə tranzaksiya ilə yenilənir (məhdudiyyətləri var).</details>

**Sual 17 — Temporary table məlumat.** Global temporary table ON COMMIT PRESERVE ROWS nə edir?
<details><summary>✅ Cavab</summary>Məlumat sessiya bitənə qədər qalır, COMMIT-dən sonra da. Default olaraq ON COMMIT DELETE ROWS-dur.</details>

**Sual 18 — Directory obyekti.** Oracle-da DIRECTORY nə üçündür?
<details><summary>✅ Cavab</summary>Server fayl sisteminə yol verir (məsələn External Table və Data Pump üçün). Təhlükəsizlik üçün icazə məhdudlaşdırılır.</details>

**Sual 19 — Obyekt asılılığı.** View əsas cədvəl silinəndə nə olur?
<details><summary>✅ Cavab</summary>View invalid olur. Cədvəl yenidən yaradılsa, view yenidən compile olunur.</details>

**Sual 20 — Data dictionary.** Cədvəl haqqında məlumatı harada görürsən?
<details><summary>✅ Cavab</summary>`USER_TABLES`, `ALL_TABLES`, `DBA_TABLES`. Prefiks hüquq səviyyəsini göstərir.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| View | Saxlanmış sorğu, məlumatı özü saxlamır |
| Sequence | Müstəqil nömrə generatoru, geri alınmır |
| Index | Oxunuşu sürətləndirir, DML-i yavaşladır |
| Synonym | Obyektə alternativ ad |
| Temporary table | Sessiya və ya tranzaksiya müddətində məlumat |
