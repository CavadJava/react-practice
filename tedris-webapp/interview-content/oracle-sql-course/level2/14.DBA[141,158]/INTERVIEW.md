# Modul 14 — Interview Hazırlığı (DBA)

Mövzular: instance və database, SGA/PGA, istifadəçi və rol idarəsi, tablespace, backup/recovery (RMAN), performans (AWR, execution plan), undo və redo. Səviyyə 2.

---

## Sual 1 — SGA ilə PGA arasında fərq nədir?

> **Interviewer:** "Oracle yaddaşının əsas hissələri hansılardır? SGA ilə PGA fərqi nədir?"

### 📖 Oxu və başa düş
- **SGA** (System Global Area) bütün sessiyalar üçün paylaşılan yaddaşdır: buffer cache (məlumat blokları), shared pool (SQL planları, data dictionary), redo log buffer.
- **PGA** (Program Global Area) hər server prosesi üçün ayrıca yaddaşdır: sort, hash join, sessiya dəyişənləri.
- Shared pool dolursa hard parse artır, buffer cache kiçikdirsə disk I/O artır.

**Interview-də qısa cavab:** "SGA paylaşılandır və cache-lər burada, PGA hər sessiyanın öz sort/hash yaddaşıdır."

### 🧩 Məsələ
Bir sorğunun yavaş olduğunu düşünürsünüz. Hansı yaddaş komponentini əvvəl yoxlayarsınız və hansı görünüşdən (view) istifadə edərdiniz?

### ✍️ Öz cavabın
```sql
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- `V$SGA`, `V$SGASTAT`, `V$PGASTAT`.
- Hard parse üçün `V$SQL` və ya `V$SQLAREA`.

</details>

<details>
<summary>✅ Həll</summary>

Əvvəl SQL-in özünü yoxlayıram (execution plan, `V$SQL`), çünki yavaşlığın çox hissəsi SQL-dən gəlir. Sonra shared pool-u (`V$SGASTAT`) və buffer cache hit ratio-nu yoxlayıram. Sort yavaşdırsa PGA (`V$PGASTAT`) baxılır.

```sql
SELECT name, bytes FROM v$sgastat WHERE pool = 'shared pool' AND name = 'free memory';
SELECT name, value FROM v$pgastat WHERE name = 'total PGA allocated';
```

**Tipik səhv:** problemi yalnız yaddaş ölçüsünü artırmaqla həll etməyə çalışmaq. Çox vaxt kök səbəb SQL-dir.

</details>

---

## Sual 2 — Tablespace ilə datafile arasında əlaqə nədir?

> **Interviewer:** "Tablespace nədir? Cədvəl hansı tablespace-də yerləşir və bunu necə yoxlayırsınız?"

<details>
<summary>✅ Cavab</summary>

Tablespace məntiqi saxlama vahididir, bir və ya bir neçə datafile-dan ibarətdir. Cədvəl və index segment-lər şəklində tablespace-də saxlanılır.

```sql
SELECT table_name, tablespace_name FROM user_tables;
SELECT tablespace_name, SUM(bytes)/1024/1024 AS mb
FROM dba_data_files GROUP BY tablespace_name;
```

Məlumatların ayrılması (data və index tablespace-ləri) I/O və backup strategiyası üçün faydalıdır. SYSTEM və SYSAUX tablespace-ləri Oracle-ın özünə aiddir, istifadəçi məlumatı orada saxlanmamalıdır.

</details>

---

## Sual 3 — Backup və recovery strategiyası necə qurulur?

> **Interviewer:** "RMAN ilə full backup və incremental backup fərqi nədir? Bir sütun tamamilə yanlış silinərsə nə edərdiniz?"

<details>
<summary>✅ Cavab</summary>

- **Full backup** bütün blokları kopyalayır.
- **Incremental** yalnız son backup-dan dəyişmiş blokları kopyalayır (level 0 bazası ilə).

Yanlış silinmə üçün ilk seçim **flashback** (vaxta görə oxuma və ya `FLASHBACK TABLE`). Müddət keçibsə, **point-in-time recovery** ilə ayrı instansda bərpa, sonra məlumatın kopyalanması. Həmişə əvvəl test mühitində yoxlanılır.

Qeyd: RMAN ilə backup-ın yoxlanması (`RESTORE VALIDATE`) bərpa etmədən də mümkündür.

</details>

---

## Sual 4 — Execution plan-ı necə oxuyursan?

> `EXPLAIN PLAN` və `DBMS_XPLAN.DISPLAY` ilə planı necə oxuyursunuz? `FULL TABLE SCAN` həmişə pisdirmi?

<details>
<summary>✅ Cavab</summary>

Plan aşağıdan yuxarıya oxunur. Əsas əməliyyatlar: TABLE ACCESS FULL, INDEX RANGE SCAN, NESTED LOOPS, HASH JOIN. `Cost` və `Rows` təxmini göstəricilərdir; `ACTUAL` statistikası üçün `GATHER_PLAN_STATISTICS` ilə icra edilir.

`FULL TABLE SCAN` hər zaman pis deyil: kiçik cədvəldə və ya sorğu sətirlərin böyük hissəsini qaytaranda daha sürətlidir. Problem yalnız böyük cədvəldə, az sətir lazım olduqda olur.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Oracle instansı.** Instance və database fərqi nədir?
<details><summary>✅ Cavab</summary>Instance yaddaş və arxa plan prosesləridir, database isə fayllardır (datafile, redo, control). Bir database bir neçə instance tərəfindən açıla bilər (RAC).</details>

**Sual 6 — Arxa plan prosesləri.** DBWn, LGWR, SMON, PMON nə edir?
<details><summary>✅ Cavab</summary>DBWn dəyişmiş blokları diskə yazır, LGWR redo log yazır, SMON instansı bərpa və təmizləmə edir, PMON sessiya və kilidləri təmizləyir.</details>

**Sual 7 — Redo log.** Redo log nə üçündür?
<details><summary>✅ Cavab</summary>Hər dəyişikliyi qeyd edir ki, instans çökəndə bərpa mümkün olsun. COMMIT zamanı LGWR yazır.</details>

**Sual 8 — Control file.** Control file nəyi saxlayır?
<details><summary>✅ Cavab</summary>Database adı, datafile və redo log yolları, checkpoint məlumatı. Onsuz database açıla bilmir.</details>

**Sual 9 — Archivelog.** ARCHIVELOG rejimi nə verir?
<details><summary>✅ Cavab</summary>Dolmuş redo log-ları arxivləyir, point-in-time recovery və hot backup imkanı verir.</details>

**Sual 10 — Undo.** Undo məlumatı nə üçündür?
<details><summary>✅ Cavab</summary>ROLLBACK, read consistency və flashback üçün. UNDO_RETENTION müddətindən sonra təmizlənir.</details>

**Sual 11 — İstifadəçi və profil.** Profil nəyə nəzarət edir?
<details><summary>✅ Cavab</summary>Parol müddəti, uğursuz giriş limiti, sessiya və resurs limitləri.</details>

**Sual 12 — Rol və sistem icazəsi.** Sistem icazəsi ilə obyekt icazəsi fərqi?
<details><summary>✅ Cavab</summary>Sistem icazəsi bütün obyektlər üzərində əməliyyat (CREATE TABLE). Obyekt icazəsi konkret obyekt üzərində (SELECT ON employees).</details>

**Sual 13 — Least privilege.** Ən az icazə prinsipi necə tətbiq olunur?
<details><summary>✅ Cavab</summary>İstifadəçiyə yalnız lazım olan rolları və obyektləri vermək. DBA rolunu tətbiq istifadəçisinə vermək təhlükəlidir.</details>

**Sual 14 — Tablespace növləri.** Permanent, temporary, undo tablespace fərqi?
<details><summary>✅ Cavab</summary>Permanent cədvəl və index məlumatı, temporary sort və hash üçün, undo tranzaksiya geri alma üçün.</details>

**Sual 15 — Autoextend.** Datafile avtomatik böyüyəndə nə diqqət tələb edir?
<details><summary>✅ Cavab</summary>Disk dolması riski. MAXSIZE və monitorinq lazımdır.</details>

**Sual 16 — AWR.** AWR hesabatı nəyi göstərir?
<details><summary>✅ Cavab</summary>Son dövrdə performans statistikasını: ən çox vaxt aparan SQL, wait event-lər, yaddaş. Snapshot-lar arasında müqayisə olunur.</details>

**Sual 17 — Wait event.** `db file sequential read` nəyi göstərir?
<details><summary>✅ Cavab</summary>Tək blok oxumasını, adətən index scan. Yavaşdırsa, I/O və ya indeks strategiyası yoxlanılır.</details>

**Sual 18 — Hard parse.** Hard parse nə zaman baş verir və niyə pisdir?
<details><summary>✅ Cavab</summary>SQL shared pool-da yoxdursa. Bahalıdır, bind variable ilə azaldılır.</details>

**Sual 19 — SQL plan baseline.** Plan baseline nə üçündür?
<details><summary>✅ Cavab</summary>Yaxşı işləyən planı saxlayır, optimizator dəyişəndə planın qaytarılmasına imkan verir.</details>

**Sual 20 — Statistika.** Statistikanın köhnəlməsi nə edir?
<details><summary>✅ Cavab</summary>Optimizator səhv plan seçir. Gather statistics ilə yenilənir.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| SGA | Paylaşılan yaddaş, cache-lər |
| PGA | Hər sessiyanın sort/hash yaddaşı |
| Tablespace | Məntiqi saxlama, datafile-lardan |
| RMAN incremental | Son backup-dan dəyişənlər |
| Flashback | Vaxta görə bərpa, undo müddəti ilə |
| Execution plan | Aşağıdan yuxarıya oxu |
