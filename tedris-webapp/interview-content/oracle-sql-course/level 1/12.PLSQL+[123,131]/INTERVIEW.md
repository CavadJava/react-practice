# Modul 12 — Interview Hazırlığı

Mövzular: PL/SQL blok strukturu, dəyişənlər, IF/LOOP/FOR, cursor-lar, exception-lar, procedure və function. Sxem: **HR**.

---

## Sual 1 — PL/SQL blokunun hissələri hansılardır?

> **Interviewer:** "PL/SQL blokunun hissələri hansılardır? DECLARE olmadan blok işləyirmi?"

### 📖 Oxu və başa düş
- Blok: `DECLARE` (ixtiyari), `BEGIN` (məcburi), `EXCEPTION` (ixtiyari), `END` (məcburi).
- Dəyişən lazım deyilsə `DECLARE` yazılmır, blok `BEGIN ... END;` ilə işləyir.

### 🧩 Məsələ
Bir işçinin maaşını `employee_id = 100` üçün `DBMS_OUTPUT` ilə çap edən anonim blok yazın.

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `SET SERVEROUTPUT ON` yazın.
- `SELECT salary INTO v_sal FROM employees WHERE employee_id = 100;`

</details>

<details>
<summary>✅ Həll</summary>

```sql
SET SERVEROUTPUT ON;
DECLARE
  v_sal employees.salary%TYPE;
BEGIN
  SELECT salary INTO v_sal
  FROM employees
  WHERE employee_id = 100;
  DBMS_OUTPUT.PUT_LINE('Maaş: ' || v_sal);
END;
/
```

`%TYPE` dəyişənin tipini cədvəl sütunundan götürür. Bu, tipi sinxron saxlayır.

</details>

---

## Sual 2 — Implicit və explicit cursor arasında fərq nədir?

> **Interviewer:** "`SELECT ... INTO` bir sətirdən çox qaytararsa nə olur? Bunu cursor ilə necə həll edərsiniz?"

<details>
<summary>✅ Cavab</summary>

- Bir sətir gözlənilirsə `SELECT INTO` işləyir. Sətir yoxdursa `NO_DATA_FOUND`, çoxdursa `TOO_MANY_ROWS` exception-u atılır.
- Çox sətir üçün explicit cursor:

```sql
DECLARE
  CURSOR c_emp IS
    SELECT first_name, salary FROM employees WHERE department_id = 90;
BEGIN
  FOR r IN c_emp LOOP
    DBMS_OUTPUT.PUT_LINE(r.first_name || ' - ' || r.salary);
  END LOOP;
END;
/
```

`FOR ... LOOP` cursor-u avtomatik açır, oxuyur və bağlayır. Implicit cursor (`SQL%ROWCOUNT`, `SQL%FOUND`) DML əməliyyatlarında təsir olunan sətir sayını verir.

</details>

---

## Sual 3 — PL/SQL-də exception-ları necə idarə edirsən?

> **Interviewer:** "Sətir tapılmayanda blok çökməsin deyə nə edərsiniz? `WHEN OTHERS` istifadə etmək yaxşıdırmı?"

<details>
<summary>✅ Cavab</summary>

```sql
BEGIN
  SELECT salary INTO v_sal FROM employees WHERE employee_id = 9999;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    DBMS_OUTPUT.PUT_LINE('İşçi tapılmadı');
END;
```

`WHEN OTHERS` hər xətanı tutur, lakin səbəbi gizlədə bilər. Yaxşı qayda: konkret exception-ları tutmaq, `OTHERS`-da isə xətanı log etmək və yenidən `RAISE` etmək. Yalnız sakitcə udmaq (`WHEN OTHERS THEN NULL`) pis təcrübədir.

</details>

---

## Sual 4 — Procedure ilə function arasında fərq nədir?

> Procedure ilə function fərqi nədir? Function nə vaxt SQL sorğusunda istifadə oluna bilər?

<details>
<summary>✅ Cavab</summary>

- **Procedure** əməliyyat icra edir, dəyər qaytarmır (və ya OUT parametrləri ilə qaytarır), `CALL` və ya blokdan çağırılır.
- **Function** mütləq bir dəyər qaytarır və `SELECT` içində istifadə oluna bilər.

Function-un SQL-də istifadə olunması üçün yan təsiri (DML) olmamalıdır. Yan təsirli function sorğu nəticəsini etibarsız edir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Dəyişən elanı.** `v_x NUMBER := 5;` ilə `v_x NUMBER DEFAULT 5;` fərqi?
<details><summary>✅ Cavab</summary>Funksional olaraq eynidir. `:=` və `DEFAULT` eyni məna verir.</details>

**Sual 6 — NOT NULL dəyişən.** `v_x NUMBER NOT NULL;` niyə xəta verir?
<details><summary>✅ Cavab</summary>NOT NULL dəyişən mütləq başlanğıc dəyər tələb edir, yoxsa PL/SQL compile xətası verir.</details>

**Sual 7 — %ROWTYPE.** `cur%ROWTYPE` nə verir?
<details><summary>✅ Cavab</summary>Cursor sütunlarına uyğun strukturda rekord tipi. Sütun adları ilə müraciət olunur.</details>

**Sual 8 — IF ELSIF.** `ELSEIF` yazmaq olarmı?
<details><summary>✅ Cavab</summary>Xeyr, PL/SQL-də `ELSIF` (bir E) yazılır. `ELSEIF` sintaksis xətasıdır.</details>

**Sual 9 — WHILE LOOP.** `EXIT WHEN` və `WHILE` fərqi?
<details><summary>✅ Cavab</summary>WHILE şərtini əvvəldə yoxlayır. EXIT WHEN döngənin içində istənilən yerdə çıxış şərti qoyur.</details>

**Sual 10 — CONTINUE.** `CONTINUE` ilə növbəti iterasiyaya keçmək?
<details><summary>✅ Cavab</summary>Oracle 11g-dən `CONTINUE WHEN` dəstəklənir. Əvvəlki versiyalarda IF ilə əvəz olunur.</details>

**Sual 11 — GOTO.** Niyə GOTO tövsiyə olunmur?
<details><summary>✅ Cavab</summary>Kodun axınını çətinləşdirir. Strukturlu döngə və IF daha oxunaqlıdır.</details>

**Sual 12 — Explicit cursor açmaq.** `OPEN`, `FETCH`, `CLOSE` nə vaxt lazımdır?
<details><summary>✅ Cavab</summary>Cursor-u nəzarət altında oxumaq istəyəndə. Sadə döngədə FOR LOOP kifayətdir.</details>

**Sual 13 — Cursor atributları.** `%NOTFOUND` nə vaxt TRUE olur?
<details><summary>✅ Cavab</summary>FETCH heç bir sətir qaytarmadıqda. Döngədə çıxış üçün istifadə olunur.</details>

**Sual 14 — Parametrli cursor.** Cursor-a parametr necə verilir?
<details><summary>✅ Cavab</summary>`CURSOR c(p NUMBER) IS SELECT ... WHERE x = p;` və `OPEN c(10);`.</details>

**Sual 15 — Exception adı.** `DUP_VAL_ON_INDEX` nə zaman atılır?
<details><summary>✅ Cavab</summary>Unique və ya PK məhdudiyyəti pozulduqda (ORA-00001).</details>

**Sual 16 — RAISE_APPLICATION_ERROR.** Öz xətamızı necə atırıq?
<details><summary>✅ Cavab</summary>`RAISE_APPLICATION_ERROR(-20001, 'mesaj')`. Kod -20000 ilə -20999 arasında olmalıdır.</details>

**Sual 17 — SQLCODE və SQLERRM.** Exception bloku daxilində onlar nə verir?
<details><summary>✅ Cavab</summary>SQLCODE xəta kodunu, SQLERRM isə mesajı verir. Log üçün faydalıdır.</details>

**Sual 18 — Anonim blok və COMMIT.** Anonim blokda COMMIT yazmaq olarmı?
<details><summary>✅ Cavab</summary>Bəli, anonim blok öz tranzaksiyasını idarə edə bilər. Trigger-də isə olmaz.</details>

**Sual 19 — Local procedure.** Blok daxilində procedure təyin etmək olarmı?
<details><summary>✅ Cavab</summary>Bəli, DECLARE bölməsində. Yalnız həmin blok daxilində görünür.</details>

**Sual 20 — PL/SQL performans.** Döngədə hər sətir üçün SQL çağırmaq niyə yavaşdır?
<details><summary>✅ Cavab</summary>Hər çağırış PL/SQL və SQL arasında kontekst keçidi yaradır. Bulk və ya tək SQL ilə əvəz etmək daha sürətlidir.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| Blok | DECLARE ixtiyari, BEGIN və END məcburi |
| %TYPE | Tipi sütundan götürür |
| SELECT INTO | Bir sətir gözlənilir |
| FOR LOOP cursor | Avtomatik aç/oxu/bağla |
| WHEN OTHERS | Konkret exception-lar tutulsun |
| Function vs Procedure | Function dəyər qaytarır, SQL-də istifadə olunur |
