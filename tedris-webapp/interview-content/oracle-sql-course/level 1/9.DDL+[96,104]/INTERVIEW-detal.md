## Əlavə suallar (5–20)

**Sual 5 — `CREATE TABLE AS SELECT` mənbə cədvəlin constraint-lərini köçürürmü?**

**Vəziyyət:** `CREATE TABLE emp_copy AS SELECT * FROM employees` ilə surət yaratdın.

**Tapşırıq:**
1. Hansı constraint-lər köçürülür, hansılar köçürülmür?
2. Surətdə primary key lazımdırsa nə edirsən?

<details><summary>✅ Cavab</summary>

`CREATE TABLE t AS SELECT ...` sütunları və məlumatı kopyalayır, lakin PRIMARY KEY, FOREIGN KEY, UNIQUE və CHECK constraint-lərini kopyalamır. NOT NULL isə adətən kopyalanır.

Constraint-ləri sonradan `ALTER TABLE ... ADD CONSTRAINT` ilə əlavə etmək lazımdır. Bu, yeni cədvəldə məlumat keyfiyyətini yoxlamağı unutmamaq üçün vacibdir.
</details>

**Sual 6 — Sütunun `DEFAULT` dəyəri necə işləyir?**

**Vəziyyət:** `created_at DATE DEFAULT SYSDATE` sütunu var.

**Tapşırıq:**
1. `INSERT`-də bu sütun göstərilməsə nə yazılır?
2. Açıq şəkildə `NULL` yazılsa nə olur?

<details><summary>✅ Cavab</summary>

`DEFAULT SYSDATE` sətir əlavə edilərkən həmin sütun üçün dəyər verilməyəndə cari tarixi yazır. Dəyər açıq verilsə, default istifadə olunmur.

Default ifadə yalnız sabit və ya sadə funksiya ola bilər, başqa cədvələ istinad etmək olmaz.
</details>

**Sual 7 — Virtual sütun nədir və harada saxlanır?**

**Vəziyyət:** İllik maaşı hər sorğuda `salary*12` kimi hesablamaq əvəzinə cədvəldə sütun kimi görmək istəyirsən.

**Tapşırıq:**
1. Virtual sütunla bunu necə edirsən?
2. Virtual sütunun dəyəri diskdə saxlanırmı?

<details><summary>✅ Cavab</summary>

`salary_annual NUMBER GENERATED ALWAYS AS (salary*12) VIRTUAL` dəyəri hesablanmış sütundur. Cədvəldə saxlanmır (VIRTUAL) və ya saxlanır (STORED, Oracle 12c+). Birbaşa yazmaq olmaz, dəyər ifadədən gəlir.

Üstünlük: məlumat təkrarlanmır, həmişə düzgün qalır. İndeks də yaratmaq olar.
</details>

**Sual 8 — IDENTITY sütunu ilə sequence arasında fərq nədir?**

**Vəziyyət:** Yeni cədvəldə avtomatik artan ID lazımdır.

**Tapşırıq:**
1. IDENTITY ilə sequence-in əsas fərqi nədir?
2. Hansı halda sequence daha uyğundur?

<details><summary>✅ Cavab</summary>

`GENERATED ALWAYS AS IDENTITY` sütuna bağlıdır, Oracle onu avtomatik idarə edir və insert zamanı dəyər verilmir. Sequence isə müstəqil obyektdir, tətbiq onu `NEXTVAL` ilə əl ilə çağırır.

Yeni layihələrdə identity daha sadədir. Sequence isə bir neçə cədvəl arasında paylaşılan nömrə üçün lazımdır.
</details>

**Sual 9 — Sətirləri olan cədvələ `NOT NULL` sütun necə əlavə edirsən?**

**Vəziyyət:** `employees` cədvəlinə `status` sütunu əlavə edirsən və hər işçidə mütləq dəyər olmalıdır:
```sql
ALTER TABLE employees ADD status VARCHAR2(10) NOT NULL;
```

**Tapşırıq:**
1. Bu əmr niyə xəta verir?
2. Düzgün addımları yaz.

<details><summary>✅ Cavab</summary>

Əgər cədvəldə sətirlər varsa, birbaşa `ADD col NUMBER NOT NULL` xəta verir, çünki mövcud sətirlər NULL olacaq. Düzgün ardıcıllıq: əvvəl sütunu NULL olaraq əlavə etmək, sonra məlumatı doldurmaq (`UPDATE`), sonra `MODIFY col NOT NULL`.

Böyük cədvəldə bu, uzun sürən əməliyyatdır və kilid riski var.
</details>

**Sual 10 — Cədvəlin və sütunun adını necə dəyişirsən?**

**Vəziyyət:** `emp` cədvəlini `employees_old`, `sal` sütununu isə `salary` adlandırmaq lazımdır.

**Tapşırıq:** Hər iki dəyişiklik üçün əmrləri yaz.

<details><summary>✅ Cavab</summary>

`RENAME old TO new` cədvəl adı üçündür. Sütun üçün `ALTER TABLE t RENAME COLUMN a TO b` yazılır. Funksional olaraq eynidir, sadəcə sintaksis fərqlidir.

Sütun adını dəyişmək tətbiq kodunu sındıra bilər, ona görə əvvəl bütün istinadları yoxlamaq lazımdır.
</details>

**Sual 11 — `DROP COLUMN` geri alınırmı və böyük cədvəldə sütunu təhlükəsiz necə silirsən?**

**Vəziyyət:** Milyonlarla sətirlik cədvəldən istifadə olunmayan sütunu silmək lazımdır, iş saatında sistem dayanmamalıdır.

**Tapşırıq:**
1. `DROP COLUMN`-dan sonra `ROLLBACK` işləyirmi?
2. Daha təhlükəsiz yanaşma hansıdır?

<details><summary>✅ Cavab</summary>

Adətən alınmır, çünki DDL-dir və auto-commit edir. Təhlükəsiz yol: əvvəl `ALTER TABLE t SET UNUSED COLUMN a` ilə sütunu gizlətmək, tətbiqi yoxlamaq, sonra `DROP UNUSED COLUMNS` ilə silmək.

Bu iki mərhələli yanaşma production-da riski azaldır.
</details>

**Sual 12 — Constraint-ə ad vermək nə üçün vacibdir?**

**Vəziyyət:** Tətbiq loglarında `ORA-02290: check constraint (HR.SYS_C0012345) violated` görürsən.

**Tapşırıq:**
1. Bu addan hansı qaydanın pozulduğunu anlamaq niyə çətindir?
2. Constraint-ə ad verərək cədvəli necə yaradırsan?

<details><summary>✅ Cavab</summary>

Constraint-ə ad vermək xəta mesajında onun adını göstərir və sonradan `DROP CONSTRAINT` və ya `DISABLE` üçün istifadə olunur. Adsız constraint Oracle-ın `SYS_C0012345` kimi sistem adı alır, bu da oxunmaz olur.

Qayda: həmişə açıq ad verin, məsələn `emp_pk`, `emp_dept_fk`.
</details>

**Sual 13 — Constraint-i `DISABLE` edəndə nə baş verir?**

**Vəziyyət:** Böyük məlumat yüklənməsindən əvvəl FK constraint söndürülür, sonra yenidən yandırılır.

**Tapşırıq:**
1. Söndürülmüş constraint yeni sətirləri yoxlayırmı?
2. `ENABLE VALIDATE` zamanı pozuntu varsa nə olur?

<details><summary>✅ Cavab</summary>

Söndürülmüş constraint yeni sətirlər üçün yoxlanmır. Yenidən aktiv edəndə (`ENABLE VALIDATE`) mövcud məlumat yoxlanılır, əgər pozulmuş sətir varsa, xəta verir.

Böyük yükləmə zamanı sürət üçün constraint söndürülür, sonra `ENABLE VALIDATE` ilə yoxlanılır. Bu, məlumat keyfiyyətini itirmədən sürəti artırır.
</details>

**Sual 14 — Global temporary table nədir?**

**Vəziyyət:** Hesabat zamanı aralıq nəticələri saxlamaq lazımdır, amma hər istifadəçi yalnız öz məlumatını görməlidir.

**Tapşırıq:**
1. Global temporary table bunu necə təmin edir?
2. `ON COMMIT DELETE ROWS` və `ON COMMIT PRESERVE ROWS` fərqi nədir?

<details><summary>✅ Cavab</summary>

Global temporary table strukturu daimidir, məlumat isə sessiya və ya tranzaksiya müddətincədir. `ON COMMIT DELETE ROWS` default-dur, `ON COMMIT PRESERVE ROWS` sessiya bitənə qədər saxlayır.

Hər sessiya öz məlumatını görür, digərləri görmür. Müvəqqəti hesablamalar üçün faydalıdır.
</details>

**Sual 15 — Oracle-da obyekt adının maksimum uzunluğu nə qədərdir?**

**Vəziyyət:** Uzun cədvəl adı bir serverdə xəta verir, başqasında işləyir.

**Tapşırıq:**
1. Versiyalara görə limitlər necədir?
2. Ad seçəndə nəyi nəzərə alırsan?

<details><summary>✅ Cavab</summary>

Oracle 12.2-dən etibarən obyekt adları 128 bayta qədərdir. Əvvəlki versiyalarda 30 bayt məhdudiyyəti var idi. Versiyaya görə fərq ola bilər, ona görə tətbiqdə uzun adlardan qaçmaq yaxşıdır.

Həmçinin adlar böyük hərflə saxlanır (dırnaqsız), dırnaqlı adlar isə yazıldığı kimi qalır.
</details>

**Sual 16 — Production bazasında DDL dəyişikliyini necə planlaşdırırsan?**

**Vəziyyət:** Canlı sistemdə böyük cədvələ sütun əlavə etmək və index yaratmaq lazımdır.

**Tapşırıq:** Bu dəyişikliyi təhlükəsiz icra etmək üçün addımları sırala.

<details><summary>✅ Cavab</summary>

Addımlar: test mühitində yoxlamaq, geri dönüş (rollback) skriptini hazırlamaq, backup almaq, pik saatdan kənarda icra etmək, kilid vaxtını ölçmək və iş növbəsi üçün dəqiq ardıcıllıq yazmaq.

Böyük cədvəldə onlayn əmrlər (`ONLINE` seçimi) istifadə olunur ki, cədvəl uzun müddət bloklanmasın.
</details>

**Sual 17 — `VARCHAR2` sütununun uzunluğunu azaltmaq nə vaxt xəta verir?**

**Vəziyyət:** `VARCHAR2(10)` sütununu `VARCHAR2(5)` etmək istəyirsən.

**Tapşırıq:**
1. Bu nə vaxt alınmır?
2. Dəyişiklikdən əvvəl hansı sorğunu işlədirsən?

<details><summary>✅ Cavab</summary>

`VARCHAR2(10)` → `VARCHAR2(5)` dəyişikliyi uzun dəyər olan sətirlərdə xəta verir. Əvvəl maksimal uzunluğu yoxlamaq lazımdır: `SELECT MAX(LENGTH(col)) FROM t`.

Uzunluğu artırmaq isə adətən təhlükəsizdir və sürətlidir.
</details>

**Sual 18 — Partition olunmuş cədvəldə DDL əməliyyatlarının üstünlüyü nədir?**

**Vəziyyət:** Satış cədvəli aylara görə bölünüb və 5 il əvvəlki məlumatı silmək lazımdır.

**Tapşırıq:**
1. `DELETE` ilə `DROP PARTITION` arasında fərq nədir?
2. Partition səviyyəsində DDL nə üçün daha sürətlidir?

<details><summary>✅ Cavab</summary>

Partitioned cədvəldə bəzi əməliyyatlar yalnız bir partition üzərində icra olunur (məsələn `DROP PARTITION`), bu da kilidi və vaxtı azaldır. Köhnə məlumatı silmək üçün ən sürətli üsul partition drop-dur.

Bütün cədvəl üzərində DDL isə daha çox resurs tələb edir.
</details>

**Sual 19 — `COMMENT ON` nə edir və şərhlər harada saxlanır?**

**Vəziyyət:** Komandaya `salary` sütununun valyutası və mənası barədə məlumat vermək lazımdır.

**Tapşırıq:**
1. Sütuna şərh yazan əmri yaz.
2. Şərhləri hansı data dictionary görünüşündən oxuyursan?

<details><summary>✅ Cavab</summary>

`COMMENT ON COLUMN employees.salary IS 'Aylıq baza maaş, AZN'` data dictionary-də təsvir saxlayır. Bu, `USER_COL_COMMENTS` görünüşündə oxunur.

Sənədləşdirmə və data governance üçün faydalıdır: yeni komanda üzvü sütunun mənasını dərhal görür.
</details>

**Sual 20 — `ALTER TABLE` əmrləri niyə DML-i bloklaya bilər?**

**Vəziyyət:** İş saatında böyük cədvəldə sütun tipini dəyişdin və tətbiqdə sorğular gözləməyə başladı.

**Tapşırıq:**
1. Səbəb nədir?
2. Bu riski necə azaldırsan?

<details><summary>✅ Cavab</summary>

Bəzi `ALTER` əmrləri cədvəli uzun müddət eksklüziv kilidə alır, bu zaman DML bloklanır. Məsələn, sütun tipini dəyişmək böyük cədvəldə dəqiqələr çəkə bilər.

Həll: `ONLINE` seçimi (məsələn `ALTER TABLE ... MOVE ONLINE`), pik saatdan kənar icra və kilid vaxtının ölçülməsi.
</details>
