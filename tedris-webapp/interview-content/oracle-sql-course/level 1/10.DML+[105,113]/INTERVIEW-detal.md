## Əlavə suallar (5–20)

**Sual 5 — `INSERT ALL` nə edir və şərtli variantı necə yazılır?**

**Vəziyyət:** Bir `SELECT`-in nəticəsini maaşa görə iki cədvələ paylamaq lazımdır: `high_emp` (10000 və yuxarı) və `low_emp` (qalanlar).

**Tapşırıq:**
1. Şərtsiz `INSERT ALL` nə edir?
2. Şərtli `INSERT ALL` ilə bu paylamanı yaz.

<details><summary>✅ Cavab</summary>

`INSERT ALL INTO t1 ... INTO t2 ... SELECT ...` bir `SELECT` nəticəsini bir neçə cədvələ eyni anda yazır. Hər `INTO` üçün dəyərlər ayrıca verilir.

`INSERT FIRST WHEN şərt THEN ...` isə şərtə görə yalnız bir cədvələ yazır (birinci uyğun). `INSERT ALL WHEN şərt THEN ...` isə şərtə uyğun hər cədvələ yazır. Bu, məlumatı bölmək üçün çox səmərəlidir.
</details>

**Sual 6 — `INSERT`-də `DEFAULT` açar sözü nə edir?**

**Vəziyyət:** `orders` cədvəlində `status` sütununun default dəyəri `'NEW'`-dur.

**Tapşırıq:**
1. `INSERT INTO orders VALUES (1, DEFAULT)` `status`-a nə yazır?
2. Sütunun default dəyəri yoxdursa nə yazılır?

<details><summary>✅ Cavab</summary>

`INSERT INTO t VALUES (DEFAULT, 'x')` həmin sütun üçün cədvəldə təyin olunmuş default dəyəri yazır. Default yoxdursa, NULL yazılır (NOT NULL-dursa xəta).

Bu, sütun siyahısını yazmadan da işləyir, lakin `VALUES`-də hər sütun üçün bir dəyər olmalıdır.
</details>

**Sual 7 — `INSERT`-də sütun siyahısını yazmaq niyə vacibdir?**

**Vəziyyət:** Kodda `INSERT INTO emp_archive VALUES (...)` yazılıb. DBA cədvələ yeni sütun əlavə edəndən sonra yükləmə dayanır.

**Tapşırıq:**
1. Niyə dayandı və hansı xəta çıxdı?
2. Düzgün yazılışı göstər.

<details><summary>✅ Cavab</summary>

Sütun siyahısı olmadan `INSERT INTO t VALUES (...)` yazılanda dəyərlər cədvəlin sütun sırası ilə uyğunlaşdırılır. Cədvələ yeni sütun əlavə olunanda və ya sıra dəyişəndə dəyərlər səhv yerə düşə bilər, və bu, xəta vermədən baş verə bilər.

Həmişə sütun adlarını yazmaq həm təhlükəsiz, həm də oxunaqlıdır.
</details>

**Sual 8 — Bir `UPDATE` ilə subquery-dən iki sütunu eyni anda necə yeniləyirsən?**

**Vəziyyət:** 105 nömrəli işçinin həm vəzifəsi, həm də maaşı 104 nömrəli işçininki ilə eyni olmalıdır.

**Tapşırıq:**
1. Hər iki sütunu bir `UPDATE` ilə yeniləyən sorğunu yaz.
2. Subquery birdən çox sətir qaytarsa nə olur?

<details><summary>✅ Cavab</summary>

Oracle-da `UPDATE t SET (a, b) = (SELECT x, y FROM s WHERE ...)` işləyir. Subquery tək sətir qaytarmalıdır, əks halda xəta verir.

Bu, bir neçə sütunu eyni mənbədən bir dəfəyə yeniləmək üçün rahatdır və kodu qısaldır.
</details>

**Sual 9 — `WHERE` olmadan yazılmış `UPDATE` nə edir və bu səhvdən necə qorunursan?**

**Vəziyyət:** Bir işçinin maaşını sıfırlamaq istəyirdin, amma tələsikdən belə yazdın:
```sql
UPDATE employees SET salary = 0;
```

**Tapşırıq:**
1. Nə baş verdi?
2. Hələ `COMMIT` etməmisənsə nə edirsən?
3. Gələcəkdə bu səhvin qarşısını necə alırsan?

<details><summary>✅ Cavab</summary>

`UPDATE employees SET salary = 0` cədvəldəki bütün sətirləri yeniləyir. Bu, ən təhlükəli səhvlərdən biridir. Qorunma: əvvəl `SELECT` ilə şərti yoxlamaq, tranzaksiyada işləmək və ROLLBACK imkanını saxlamaq.

Production-da bəzi komandalar `UPDATE` üçün sətir sayı limiti qoyur.
</details>

**Sual 10 — Uşaq sətirləri olan ana sətri silməyə çalışanda nə baş verir?**

**Vəziyyət:** İçində işçilər olan 50-ci şöbəni silmək istəyirsən:
```sql
DELETE FROM departments WHERE department_id = 50;
```

**Tapşırıq:**
1. Hansı xəta çıxır və niyə?
2. Bu vəziyyətdə hansı seçimlərin var?

<details><summary>✅ Cavab</summary>

FK məhdudiyyəti səbəbindən `ORA-02292` xətası verilir. Oracle uşaq sətirləri olan ana sətiri silməyə icazə vermir.

Üç seçim: uşaqları əvvəl silmək və ya başqa yerə köçürmək, `ON DELETE CASCADE` ilə avtomatik silmək, və ya `ON DELETE SET NULL` ilə uşaq FK-sini NULL etmək.
</details>

**Sual 11 — Autocommit nədir və açıq olanda hansı risk var?**

**Vəziyyət:** SQL Developer-də `DELETE` icra etdin, sonra səhv olduğunu görüb `ROLLBACK` yazdın, amma sətirlər qayıtmadı.

**Tapşırıq:**
1. Səbəb nə ola bilər?
2. Bu riski necə aradan qaldırırsan?

<details><summary>✅ Cavab</summary>

Autocommit açıq olanda hər DML dərhal COMMIT olunur və ROLLBACK ilə geri alınmır. SQL Developer-də default bəzən açıqdır, buna görə test zamanı səhv dəyişiklik qalır.

Təhlükəsiz iş üçün autocommit söndürülür və dəyişiklikdən sonra açıq COMMIT və ya ROLLBACK yazılır.
</details>

**Sual 12 — Oracle-da tranzaksiya nə vaxt başlayır və nə vaxt bitir?**

**Vəziyyət:** Başqa bazalarda `BEGIN TRANSACTION` yazmağa öyrəşmisən.

**Tapşırıq:**
1. Oracle-da tranzaksiya nə ilə başlayır?
2. Tranzaksiyanı hansı hadisələr bitirir?

<details><summary>✅ Cavab</summary>

Oracle-da `BEGIN TRANSACTION` yazılmır. Tranzaksiya ilk DML əməliyyatı ilə başlayır və COMMIT, ROLLBACK və ya DDL ilə bitir. DDL həmişə əvvəlki tranzaksiyanı COMMIT edir.

Yəni `INSERT` və sonra `CREATE TABLE` yazsanız, insert də təsdiqlənir.
</details>

**Sual 13 — `SELECT ... FOR UPDATE` nə edir və nə vaxt istifadə olunur?**

**Vəziyyət:** İki kassir eyni anda eyni hesabın balansını oxuyub dəyişir və bir əməliyyat itir.

**Tapşırıq:**
1. `FOR UPDATE` bu problemi necə həll edir?
2. Kilid nə vaxt açılır?

<details><summary>✅ Cavab</summary>

Seçilmiş sətirləri tranzaksiya bitənə qədər kilidləyir, digər sessiyalar onları dəyişə bilmir. Bu, eyni sətirə iki tərəfdən yazılmanın qarşısını alır.

Variantlar: `NOWAIT` (kilid yoxdursa dərhal xəta), `SKIP LOCKED` (kilidli sətirləri keçir, növbə üçün faydalıdır).
</details>

**Sual 14 — Deadlock nədir və Oracle onu necə həll edir?**

**Vəziyyət:** Sessiya A əvvəl 100-cü, sonra 101-ci sətri yeniləyir. Sessiya B eyni anda əvvəl 101-ci, sonra 100-cü sətri yeniləyir.

**Tapşırıq:**
1. Nə baş verir?
2. Oracle hansı xətanı verir və nə edir?
3. Bunun qarşısını necə alırsan?

<details><summary>✅ Cavab</summary>

İki sessiya bir-birinin tutduğu kilidi gözləyirsə deadlock yaranır. Oracle bunu aşkar edib birini geri alır və `ORA-00060` verir.

Qarşısını almaq üçün kilidləri həmişə eyni sırada almaq, tranzaksiyaları qısa saxlamaq və lazım olmayan kilidləri buraxmaq lazımdır.
</details>

**Sual 15 — `MERGE`-də mənbədə eyni açar təkrarlananda nə baş verir?**

**Vəziyyət:** Mənbə cədvəldə eyni `employee_id` iki dəfə var və `MERGE` icra olunur.

**Tapşırıq:**
1. Hansı xəta çıxır?
2. Mənbəni necə təmizləyirsən?

<details><summary>✅ Cavab</summary>

Eyni hədəf sətir mənbədə bir neçə sətirlə uyğun gələrsə, Oracle `ORA-30926: unable to get a stable set of rows` verir. Bu, qeyri-müəyyən yeniləməni qoruyur.

Həll: mənbəni əvvəl unikal açarla deduplicate etmək (`ROW_NUMBER` ilə).
</details>

**Sual 16 — `SQL%ROWCOUNT` nə qaytarır və nə üçün istifadə olunur?**

**Vəziyyət:** PL/SQL-də `UPDATE` icra edirsən və heç bir sətir yenilənmədiyini bilmək istəyirsən.

**Tapşırıq:**
1. `SQL%ROWCOUNT` nə göstərir?
2. Sətir yenilənməyəndə xəta qaldıran kod yaz.

<details><summary>✅ Cavab</summary>

PL/SQL-də son DML əməliyyatında təsir olunan sətir sayını verir. `UPDATE` və ya `DELETE` sonra yoxlanılır, məsələn heç bir sətir yenilənməyibsə xəbərdarlıq üçün.

Qeyd: `SELECT INTO` üçün `SQL%ROWCOUNT` mənasız olur, o üçün `SQL%FOUND` istifadə olunur.
</details>

**Sual 17 — Trigger-i olan cədvəldə `UPDATE` niyə yavaş ola bilər?**

**Vəziyyət:** 100 000 sətri yeniləyən `UPDATE` çox yavaş işləyir, cədvəldə isə `FOR EACH ROW` trigger var.

**Tapşırıq:**
1. Yavaşlığın səbəbi nədir?
2. Bunu necə yaxşılaşdırırsan?

<details><summary>✅ Cavab</summary>

Trigger olan cədvəldə `UPDATE` yavaş ola bilər, çünki hər sətir üçün (`FOR EACH ROW` olduqda) trigger icra olunur. Trigger-də ağır sorğu və ya uzun məntiq olmamalıdır.

Ağır iş üçün trigger əvəzinə toplu proses və ya tətbiq məntiqi daha yaxşıdır.
</details>

**Sual 18 — `UPDATE t SET x = NULL WHERE x = NULL` neçə sətri yeniləyir?**

**Vəziyyət:** NULL dəyərləri sıfırlamaq istəyirdin, amma heç bir sətir yenilənmədi.

**Tapşırıq:**
1. Səbəb nədir?
2. Düzgün şərti yaz.

<details><summary>✅ Cavab</summary>

`UPDATE t SET x = NULL WHERE x = NULL` heç bir sətir yeniləmir, çünki `x = NULL` UNKNOWN verir. NULL-u yoxlamaq üçün `IS NULL` yazılmalıdır: `WHERE x IS NULL`.

Bu, modul 1-in əsas qaydasıdır və DML-də də eyni şəkildə tətbiq olunur.
</details>

**Sual 19 — Milyonlarla sətri bir `DELETE` ilə silmək niyə problemlidir?**

**Vəziyyət:** Log cədvəlindən 50 milyon köhnə sətri silmək lazımdır.

**Tapşırıq:**
1. Tək böyük `DELETE` hansı problemləri yaradır?
2. Daha yaxşı üsulları sırala.

<details><summary>✅ Cavab</summary>

Bir böyük `DELETE` undo məlumatını şişirdir və uzun kilid yaradır. Daha yaxşı yol: hissə-hissə (batch) silmək (məsələn min sətir), hər hissədən sonra COMMIT.

Əgər bütün cədvəl silinirsə və ROLLBACK lazım deyilsə, `TRUNCATE` daha sürətlidir. Partition varsa, `DROP PARTITION` ən təmiz üsuldur.
</details>

**Sual 20 — Çoxlu index-i olan cədvəldə DML niyə yavaşlayır?**

**Vəziyyət:** Cədvəldə on index var və `INSERT` əməliyyatları çox yavaşdır.

**Tapşırıq:**
1. Səbəb nədir?
2. Bunu necə yaxşılaşdırırsan?

<details><summary>✅ Cavab</summary>

Hər `INSERT`, `UPDATE`, `DELETE` bütün indeksləri də yeniləməlidir, buna görə DML yavaşlayır. Cədvəldə on indeks varsa, hər yazış on əlavə iş deməkdir.

Qayda: indeksləri sorğu üçün lazım olduqca saxlamaq, istifadə olunmayanları silmək (`V$OBJECT_USAGE` ilə yoxlanılır).
</details>
