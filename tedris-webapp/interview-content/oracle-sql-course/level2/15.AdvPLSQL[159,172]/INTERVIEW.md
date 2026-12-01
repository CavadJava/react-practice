# Modul 15 — Interview Hazırlığı (Qabaqcıl PL/SQL)

Mövzular: package, collection (associative array, nested table, VARRAY), bulk operations (BULK COLLECT, FORALL), dynamic SQL, trigger, performans və kontekst keçidləri. Səviyyə 2.

---

## Sual 1 — Package nədir və hansı üstünlükləri var?

> **Interviewer:** "Package nədir və niyə procedure-ları ayrıca saxlamaq əvəzinə package istifadə edirik?"

### 📖 Oxu və başa düş
- Package spesifikasiya (public interfeys) və body (implementasiya) hissəsindən ibarətdir.
- Üstünlüklər: məntiqi qruplaşdırma, private dəyişən və proseduralar, sessiyada state-in yaddaşda saxlanması, bir dəfə yüklənmə.
- Spesifikasiyanı dəyişmək bütün asılı obyektləri invalid edə bilər.

### 🧩 Məsələ
Maaş hesablamalarını saxlayan sadə package yazın: `get_bonus(emp_id)` function-u və `raise_salary(emp_id, pct)` procedure-u.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Əvvəl `CREATE PACKAGE ... IS ... END;` spesifikasiyası, sonra `CREATE PACKAGE BODY`.

</details>

<details>
<summary>✅ Həll</summary>

```sql
CREATE OR REPLACE PACKAGE pay_pkg IS
  FUNCTION get_bonus(p_emp_id IN NUMBER) RETURN NUMBER;
  PROCEDURE raise_salary(p_emp_id IN NUMBER, p_pct IN NUMBER);
END pay_pkg;
/
CREATE OR REPLACE PACKAGE BODY pay_pkg IS
  FUNCTION get_bonus(p_emp_id IN NUMBER) RETURN NUMBER IS
    v_sal employees.salary%TYPE;
  BEGIN
    SELECT salary INTO v_sal FROM employees WHERE employee_id = p_emp_id;
    RETURN ROUND(v_sal * 0.1, 2);
  END;

  PROCEDURE raise_salary(p_emp_id IN NUMBER, p_pct IN NUMBER) IS
  BEGIN
    UPDATE employees SET salary = salary * (1 + p_pct/100)
    WHERE employee_id = p_emp_id;
  END;
END pay_pkg;
/
```

**Tipik səhv:** spesifikasiyada olmayan proseduranı body-də `PUBLIC` kimi çağırmağa çalışmaq.

</details>

---

## Sual 2 — `BULK COLLECT` və `FORALL` performansı necə artırır?

> **Interviewer:** "100 000 sətiri tək-tək `FOR LOOP` ilə işləmək niyə yavaşdır? Bulk necə kömək edir?"

<details>
<summary>✅ Cavab</summary>

Hər sətir üçün PL/SQL və SQL mühiti arasında **kontekst keçidi** baş verir. Bulk əməliyyatlar bunu azaldır:

```sql
DECLARE
  TYPE t_ids IS TABLE OF employees.employee_id%TYPE;
  v_ids t_ids;
BEGIN
  SELECT employee_id BULK COLLECT INTO v_ids
  FROM employees WHERE department_id = 90;

  FORALL i IN 1 .. v_ids.COUNT
    UPDATE employees SET salary = salary * 1.05
    WHERE employee_id = v_ids(i);
END;
```

`BULK COLLECT` bütün sətirləri bir dəfəyə yaddaşa yükləyir, `FORALL` isə DML-i kolleksiya üzərində bir kontekst keçidi ilə icra edir. Böyük məlumatda yaddaşa diqqət lazımdır: `LIMIT` ilə hissə-hissə işləmək olar.

</details>

---

## Sual 3 — Dynamic SQL-də SQL injection riskindən necə qorunursan?

> **Interviewer:** "Cədvəl adını runtime-da dəyişmək lazımdır. `EXECUTE IMMEDIATE` ilə bunu necə edərsiniz və təhlükə nədir?"

<details>
<summary>✅ Cavab</summary>

```sql
DECLARE
  v_tab VARCHAR2(30) := 'EMPLOYEES';
  v_cnt NUMBER;
BEGIN
  EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM ' || DBMS_ASSERT.SIMPLE_SQL_NAME(v_tab)
  INTO v_cnt;
  DBMS_OUTPUT.PUT_LINE(v_cnt);
END;
/
```

Təhlükə: istifadəçi girişini birbaşa konkatenasiya etsəniz SQL injection olur. Cədvəl və sütun adları üçün `DBMS_ASSERT` ilə yoxlanır, dəyərlər üçün isə **bind variable** (`USING`) istifadə olunur.

</details>

---

## Sual 4 — Trigger nə vaxt istifadə olunmalı, nə vaxt yox?

> Trigger nə vaxt istifadə olunmalıdır? Trigger-də COMMIT yazmaq olarmı?

<details>
<summary>✅ Cavab</summary>

Trigger audit, məlumat bütövlüyü və ya avtomatik hesablama üçündür. Lakin:
- Gizli iş yaradır, tətbiq kodunda görünmür.
- Zəncirvari trigger-lər performansı və debug-u çətinləşdirir.
- Trigger-də `COMMIT` yazmaq olmaz (xəta verir), çünki tranzaksiya çağıran əməliyyata aiddir.

Qayda: mümkün olduqda məntiq tətbiqdə və ya package-də, trigger yalnız audit və ya ciddi bütövlük üçün.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Package state.** Package dəyişənləri sessiyada necə saxlanır?
<details><summary>✅ Cavab</summary>Hər sessiya üçün ayrıca. Bir sessiyada dəyişən digərində görünmür.</details>

**Sual 6 — Package initialization.** Package-in başlanğıc bloku nə zaman icra olunur?
<details><summary>✅ Cavab</summary>Package ilk dəfə sessiyada istifadə olunanda, bir dəfə.</details>

**Sual 7 — Associative array.** INDEX BY massivi ilə nested table fərqi?
<details><summary>✅ Cavab</summary>Associative array PL/SQL-də yaddaşda, indekslə (string və ya integer). Nested table SQL-də də istifadə oluna bilər və ardıcıl indeksə əsaslanır.</details>

**Sual 8 — VARRAY.** VARRAY-in məhdudiyyəti?
<details><summary>✅ Cavab</summary>Maksimum ölçüsü əvvəlcədən təyin olunur. Sıra qorunur.</details>

**Sual 9 — Collection metodları.** `EXISTS`, `COUNT`, `FIRST`, `NEXT` nə edir?
<details><summary>✅ Cavab</summary>Element yoxlamaq, sayı vermək və indeks üzrə naviqasiya. Mövcud olmayan elementə müraciət `NO_DATA_FOUND` verir.</details>

**Sual 10 — FORALL SAVE EXCEPTIONS.** Bulk DML-də bir sətir səhv olsa nə olur?
<details><summary>✅ Cavab</summary>Default olaraq bütün əməliyyat dayanır. `SAVE EXCEPTIONS` səhvləri toplayır, qalanları icra olunur.</details>

**Sual 11 — BULK COLLECT LIMIT.** `LIMIT` niyə lazımdır?
<details><summary>✅ Cavab</summary>Böyük məlumatda yaddaşı qorumaq üçün hissə-hissə işləmək.</details>

**Sual 12 — Dynamic SQL bind.** `EXECUTE IMMEDIATE ... USING` nə edir?
<details><summary>✅ Cavab</summary>Dəyərləri bind variable kimi ötürür. SQL injection riskini azaldır və parse-ı təkrar istifadə edir.</details>

**Sual 13 — DBMS_SQL.** `DBMS_SQL` nə zaman lazımdır?
<details><summary>✅ Cavab</summary>Sütun sayı və tipi runtime-da məlum olmadıqda. Adi hallarda EXECUTE IMMEDIATE kifayətdir.</details>

**Sual 14 — Trigger növləri.** Row-level və statement-level trigger fərqi?
<details><summary>✅ Cavab</summary>Row-level hər sətir üçün, statement-level əməliyyat üçün bir dəfə icra olunur.</details>

**Sual 15 — Compound trigger.** Compound trigger nə üçündür?
<details><summary>✅ Cavab</summary>Bir trigger-də BEFORE, AFTER, EACH ROW bölmələrini birləşdirir. Mutating table xətasının qarşısını almaq üçün faydalıdır.</details>

**Sual 16 — Mutating table.** ORA-04091 nə deməkdir?
<details><summary>✅ Cavab</summary>Trigger öz cədvəlini dəyişdirən sorğu ilə oxumağa çalışıb. Compound trigger və ya paket dəyişənləri ilə həll olunur.</details>

**Sual 17 — Pragma AUTONOMOUS_TRANSACTION.** Nə üçündür?
<details><summary>✅ Cavab</summary>Procedure-ün öz müstəqil tranzaksiyası olur, çağıranın COMMIT-indən asılı olmadan saxlanır (məs. audit log).</details>

**Sual 18 — Exception init.** `PRAGMA EXCEPTION_INIT` nə edir?
<details><summary>✅ Cavab</summary>Konkret ORA kodunu adlandırılmış exception-a bağlayır. Oxunaqlılığı artırır.</details>

**Sual 19 — Kontekst keçidi.** Bulk olmadan döngədə SQL çağırmağın dəyəri?
<details><summary>✅ Cavab</summary>Hər çağırış üçün PL/SQL-SQL keçidi, yəni yüksək overhead. Ümumi sətir sayı böyükdürsə ciddi yavaşlıq.</details>

**Sual 20 — Kod təşkilatı.** Böyük PL/SQL kodunu necə təşkil edərdiniz?
<details><summary>✅ Cavab</summary>Package-lərə bölmək, məntiqi ayırmaq, test etmək, versiyalamaq və sənədləşdirmək.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| Package | Spesifikasiya + body, state sessiyada |
| BULK COLLECT | Sətirləri bir dəfəyə yükləyir |
| FORALL | Kolleksiya ilə DML, az kontekst keçidi |
| EXECUTE IMMEDIATE | Dynamic SQL, bind variable, DBMS_ASSERT |
| Trigger | Gizli məntiq, COMMIT yoxdur |
