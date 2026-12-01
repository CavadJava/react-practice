## Əlavə suallar (5–20)

**Sual 5 — Oracle-da instance ilə database arasında fərq nədir?**

**Vəziyyət:** Server yenidən başladılır, amma məlumat itmir.

**Tapşırıq:**
1. Instance nədən ibarətdir və restart zamanı ona nə olur?
2. Database nədən ibarətdir?

<details><summary>✅ Cavab</summary>

Instance yaddaş (SGA, PGA) və arxa plan proseslərindən (DBWn, LGWR, SMON, PMON) ibarətdir və müvəqqətidir: restart olunur. Database isə fayllardan ibarətdir (datafile, redo log, control file) və məlumatı saxlayır.

Adi quruluşda bir database bir instance tərəfindən açılır. RAC-da isə bir database bir neçə instance tərəfindən eyni anda istifadə olunur.
</details>

**Sual 6 — Oracle-ın əsas arxa plan prosesləri nə edir?**

**Vəziyyət:** `ps -ef | grep ora_` əmri `ora_dbw0`, `ora_lgwr`, `ora_ckpt`, `ora_smon`, `ora_pmon` proseslərini göstərir.

**Tapşırıq:** Hər prosesin əsas vəzifəsini bir cümlə ilə izah et.

<details><summary>✅ Cavab</summary>

- **DBWn** dəyişmiş məlumat bloklarını buffer cache-dən diskə yazır.
- **LGWR** redo log buffer-i redo log fayllarına yazır, COMMIT zamanı mütləq işləyir.
- **SMON** instansın bərpasını (crash recovery) və müvəqqəti yerlərin təmizlənməsini edir.
- **PMON** çöken sessiyaların kilidlərini və resurslarını azad edir.

Bu prosesləri bilmək `ORA-` xətalarının və performans problemlərinin səbəbini anlamaq üçün lazımdır.
</details>

**Sual 7 — Redo log nədir və niyə lazımdır?**

**Vəziyyət:** Server `COMMIT`-dən dərhal sonra elektrik kəsilməsi səbəbindən söndü, amma tranzaksiya itmədi.

**Tapşırıq:**
1. Bunu nə təmin etdi?
2. `COMMIT` zamanı LGWR nə edir?

<details><summary>✅ Cavab</summary>

Redo log hər dəyişikliyi ardıcıl qeyd edir ki, instans çöksə belə, COMMIT olunmuş məlumat bərpa oluna bilsin. Hər COMMIT-də LGWR redo-nu diskə yazır, buna görə COMMIT yavaş ola bilər.

Redo log qrupları dövri olaraq doldurulur və arxivlənir (ARCHIVELOG rejimində). Bu, point-in-time recovery üçün əsasdır.
</details>

**Sual 8 — Control file nə saxlayır və itərsə nə baş verir?**

**Vəziyyət:** Disk xətası səbəbindən control file zədələnib və database açılmır.

**Tapşırıq:**
1. Control file-da hansı məlumat var?
2. Bu riskə qarşı hansı tədbir görülür?

<details><summary>✅ Cavab</summary>

Control file database adını, datafile və redo log fayllarının yollarını, checkpoint məlumatını və RMAN üçün metadatanı saxlayır. Onsuz database açıla bilmir.

Adətən bir neçə nüsxə (multiplexing) saxlanılır, çünki zədələnməsi bütün bərpanı çətinləşdirir.
</details>

**Sual 9 — ARCHIVELOG rejimi nədir və nə üçün lazımdır?**

**Vəziyyət:** Dünən saat 14:30-a qədər olan vəziyyəti bərpa etmək lazımdır, database isə NOARCHIVELOG rejimindədir.

**Tapşırıq:**
1. Bu bərpa mümkündürmü? Niyə?
2. ARCHIVELOG rejimi hansı imkanları verir?

<details><summary>✅ Cavab</summary>

ARCHIVELOG rejimində dolmuş redo log-lar arxiv fayllarına köçürülür. Bu, point-in-time recovery və online (hot) backup üçün zəruridir.

NOARCHIVELOG rejimində yalnız soyuq (offline) backup mümkündür və son backup-dan sonrakı məlumat itirilir.
</details>

**Sual 10 — Undo məlumatı hansı məqsədlər üçün istifadə olunur?**

**Vəziyyət:** Uzun hesabat sorğusu `ORA-01555: snapshot too old` xətası verdi.

**Tapşırıq:**
1. Undo-nun üç əsas məqsədini sırala.
2. Bu xəta undo ilə necə əlaqəlidir?

<details><summary>✅ Cavab</summary>

Undo məlumatı üç məqsəd üçündür: ROLLBACK zamanı dəyişikliyi geri almaq, read consistency (başqa sessiyaların köhnə dəyərləri oxuması) və flashback sorğuları.

`UNDO_RETENTION` müddətindən sonra undo təmizlənir. Böyük tranzaksiyalar undo tablespace-i şişirdə bilər, buna görə monitorinq lazımdır.
</details>

**Sual 11 — İstifadəçi profili nədir və hansı limitləri təyin edir?**

**Vəziyyət:** Təhlükəsizlik tələbi: parol 90 gündən bir dəyişməli, 5 uğursuz girişdən sonra hesab bloklanmalıdır.

**Tapşırıq:** Bu tələbi profil ilə necə həyata keçirirsən?

<details><summary>✅ Cavab</summary>

Profil istifadəçi üçün limitləri təyin edir: parol müddəti və mürəkkəbliyi, uğursuz giriş cəhdi sayı (sonra hesab bloklanır), sessiya müddəti, CPU və I/O limitləri.

Təhlükəsizlik üçün profil standartlaşdırılır və servis hesabları üçün ayrıca profil yaradılır.
</details>

**Sual 12 — Sistem icazəsi ilə obyekt icazəsi arasında fərq nədir?**

**Vəziyyət:** Bir istifadəçiyə yeni cədvəl yaratmaq, digərinə isə yalnız `hr.employees` cədvəlini oxumaq icazəsi lazımdır.

**Tapşırıq:**
1. Hər biri üçün hansı icazə növü verilir?
2. `GRANT` əmrlərini yaz.

<details><summary>✅ Cavab</summary>

Sistem icazəsi bütün sxem üzərində əməliyyatdır (məsələn `CREATE TABLE`, `CREATE ANY TABLE`). Obyekt icazəsi konkret obyekt üzərində əməliyyatdır (`SELECT ON employees`).

Qayda: sistem icazələrini az vermək, mümkünsə rollar və obyekt icazələri ilə işləmək. `ANY` icazələri xüsusilə təhlükəlidir.
</details>

**Sual 13 — Ən az icazə prinsipi nədir və praktikada necə tətbiq olunur?**

**Vəziyyət:** Hesabat tətbiqi `DBA` rolu ilə bazaya qoşulur.

**Tapşırıq:**
1. Bu niyə təhlükəlidir?
2. Bu tətbiqə hansı icazələr verilməlidir?

<details><summary>✅ Cavab</summary>

İstifadəçiyə və tətbiq hesabına yalnız işi üçün lazım olan icazə verilir. Məsələn, hesabat istifadəçisinə yalnız `SELECT` icazəsi, yazma icazəsi yox.

`DBA` rolunu tətbiq hesabına vermək ciddi risk yaradır: SQL injection olsa, bütün database təhlükə altındadır.
</details>

**Sual 14 — Oracle-da hansı tablespace növləri var?**

**Vəziyyət:** Böyük `ORDER BY` sorğusu temp sahəsinin dolması səbəbindən dayandı.

**Tapşırıq:**
1. Tablespace növlərini və vəzifələrini sırala.
2. Bu problem hansı tablespace ilə əlaqəlidir?

<details><summary>✅ Cavab</summary>

- **Permanent:** cədvəl və index məlumatı.
- **Temporary:** sort, hash join və müvəqqəti əməliyyatlar üçün.
- **Undo:** tranzaksiya dəyişikliklərinin geri alınması üçün.

Hər növ ayrı saxlanır ki, bir növün dolması digərini bloklamasın.
</details>

**Sual 15 — Datafile üçün `AUTOEXTEND ON` nə edir və hansı risk var?**

**Vəziyyət:** Datafile avtomatik böyüyərək diski tam doldurdu və digər proseslər dayandı.

**Tapşırıq:**
1. `AUTOEXTEND` necə işləyir?
2. Bu riskin qarşısını necə alırsan?

<details><summary>✅ Cavab</summary>

`AUTOEXTEND ON` datafile-ı lazım olduqca böyüdür, əl ilə müdaxilə olmadan. Lakin `MAXSIZE` təyin olunmasa, disk tam dolana qədər böyüyə bilər və bu, bütün serveri təsir edə bilər.

Həll: `MAXSIZE` təyin etmək, boş yer üçün xəbərdarlıq (alert) qurmaq və tablespace istifadəsini monitorinq etmək.
</details>

**Sual 16 — AWR hesabatı nədir və orada nəyə baxırsan?**

**Vəziyyət:** İstifadəçilər dünən 10:00–11:00 arası sistemin yavaşladığını deyir.

**Tapşırıq:**
1. AWR bu araşdırmada necə kömək edir?
2. Hesabatda ilk olaraq hansı bölmələrə baxırsan?

<details><summary>✅ Cavab</summary>

AWR (Automatic Workload Repository) snapshot-lar əsasında performans statistikası verir: ən çox vaxt aparan SQL-lər, wait event-lər, yaddaş istifadəsi, I/O. İki snapshot arasında müqayisə olunur.

Hesabat performans problemini tapmaq üçün başlanğıc nöqtəsidir. Lakin Diagnostic və Tuning paketləri lisenziya tələb edir.
</details>

**Sual 17 — `db file sequential read` wait event-i nəyi göstərir?**

**Vəziyyət:** AWR-də ən çox vaxt aparan event `db file sequential read`-dir.

**Tapşırıq:**
1. Bu event hansı oxuma növünü göstərir?
2. Səbəbi necə araşdırırsan?

<details><summary>✅ Cavab</summary>

Bu wait event tək blok oxumasını göstərir, adətən index scan zamanı. Əgər bu event ən çox vaxt aparırsa, I/O yavaşdır və ya sorğu çox blok oxuyur.

Həll: indeks effektivliyini yoxlamaq, sorğunu optimallaşdırmaq və disk performansını ölçmək. Yaddaşı artırmaq hər zaman həll deyil.
</details>

**Sual 18 — Hard parse nədir və niyə bahalıdır?**

**Vəziyyət:** Tətbiq hər sorğunu dəyərləri birbaşa SQL mətninə yazaraq göndərir (`WHERE id = 101`, `WHERE id = 102` ...) və CPU yükü yüksəkdir.

**Tapşırıq:**
1. Bu niyə çoxlu hard parse yaradır?
2. Həll yolu nədir?

<details><summary>✅ Cavab</summary>

Hard parse SQL-in shared pool-da olmadığı halda optimizator tərəfindən yenidən analiz və plan qurulmasıdır. Bahalı əməliyyatdır və CPU istifadə edir.

Bind variable istifadə etmək (`WHERE id = :id` sabit dəyər əvəzinə) eyni SQL-in təkrar istifadəsini təmin edir və hard parse-ı azaldır.
</details>

**Sual 19 — SQL plan baseline nədir və nə üçün istifadə olunur?**

**Vəziyyət:** Statistika yeniləndikdən sonra vacib sorğu başqa plana keçdi və 10 dəfə yavaşladı.

**Tapşırıq:**
1. Plan baseline bunun qarşısını necə alır?
2. Yeni plan nə vaxt qəbul olunur?

<details><summary>✅ Cavab</summary>

Plan baseline əvvəl yaxşı işləyən execution planını saxlayır. Statistika dəyişəndə və ya yeni versiya gələndə optimizator başqa plan seçə bilər, baseline isə köhnə yaxşı planı təmin edir.

Bu, plan regressiyasının qarşısını almaq üçün istifadə olunur.
</details>

**Sual 20 — Statistika köhnələndə optimizatorda nə baş verir?**

**Vəziyyət:** Cədvəldə statistika toplanandan sonra sətir sayı 1000-dən 10 milyona çatıb.

**Tapşırıq:**
1. Optimizator hansı səhv qərarlar verə bilər?
2. Statistikanı necə yeniləyirsən?

<details><summary>✅ Cavab</summary>

Statistika köhnədirsə, optimizator cədvəlin real ölçüsünü və məlumat paylanmasını səhv bilir. Nəticədə səhv join sırası və ya index seçilir.

Həll: `DBMS_STATS.GATHER_TABLE_STATS` ilə yeniləmək. Oracle avtomatik statistika toplama işi də var, lakin böyük dəyişikliklərdə əl ilə yoxlamaq lazımdır.
</details>
