## Əlavə suallar (5–20)

**Sual 5 — PL/SQL-də dəyişənə `:=` və `DEFAULT` ilə başlanğıc dəyər vermək arasında fərq varmı?**

**Vəziyyət:**
```sql
v_a NUMBER := 5;
v_b NUMBER DEFAULT 5;
```

**Tapşırıq:**
1. Bu iki elan arasında fərq varmı?
2. Sonradan dəyəri necə dəyişirsən?

<details><summary>✅ Cavab</summary>

`v_x NUMBER := 5;` ilə `v_x NUMBER DEFAULT 5;` eyni məna verir: dəyişən 5 ilə başlayır. Hər ikisi də istənilən yerdə `:=` ilə yenilənə bilər.

Fərq yalnız üslubdadır. Bəzi komandalar `DEFAULT` yazır ki, dəyişən elanı zamanı başlanğıc dəyər aydın olsun.
</details>

**Sual 6 — `NOT NULL` dəyişən başlanğıc dəyərsiz elan oluna bilərmi?**

**Vəziyyət:**
```sql
DECLARE
  v_x NUMBER NOT NULL;
BEGIN NULL; END;
```

**Tapşırıq:**
1. Bu blok niyə compile olmur?
2. Düzgün elanı yaz.

<details><summary>✅ Cavab</summary>

`v_x NUMBER NOT NULL;` xəta verir, çünki NOT NULL dəyişən mütləq başlanğıc dəyər tələb edir. PL/SQL compile zamanı bunu yoxlayır.

Düzgün yazılış: `v_x NUMBER NOT NULL := 0;`. Bu, dəyişənin heç vaxt NULL olmayacağını təmin edir.
</details>

**Sual 7 — `%ROWTYPE` nə edir?**

**Vəziyyət:** Cursor-dan oxunan sətrin bütün sütunlarını bir dəyişəndə saxlamaq lazımdır.

**Tapşırıq:**
1. `%ROWTYPE` ilə dəyişən elan et.
2. Sütunlara necə müraciət edirsən?
3. Cədvəl strukturu dəyişəndə nə olur?

<details><summary>✅ Cavab</summary>

`cur%ROWTYPE` cursor-un sütunlarına uyğun rekord tipi yaradır. Sütunlara `rec.first_name` kimi müraciət olunur. Cədvəl strukturu dəyişəndə kod avtomatik uyğunlaşır.

`%TYPE` isə tək sütunun tipini götürür. Hər ikisi kodun cədvəl strukturu ilə sinxron qalmasına kömək edir.
</details>

**Sual 8 — PL/SQL-də `ELSEIF` yazmaq olarmı?**

**Vəziyyət:**
```sql
IF v_sal > 10000 THEN ...
ELSEIF v_sal > 5000 THEN ...
END IF;
```

**Tapşırıq:**
1. Bu kod compile olurmu?
2. Düzgün açar söz hansıdır?

<details><summary>✅ Cavab</summary>

PL/SQL-də düzgün açar söz `ELSIF`-dir (bir E). `ELSEIF` sintaksis xətasıdır və kod compile olmaz.

Müqayisə üçün: bəzi dillərdə `else if` (iki söz) işləyir, PL/SQL-də isə `ELSIF` tək sözdür.
</details>

**Sual 9 — `WHILE ... LOOP` ilə `LOOP ... EXIT WHEN` arasında fərq nədir?**

**Vəziyyət:** Döngünün ən azı bir dəfə icra olunması lazımdır.

**Tapşırıq:**
1. Hər iki döngüdə şərt nə vaxt yoxlanılır?
2. Bu tələb üçün hansını seçirsən?

<details><summary>✅ Cavab</summary>

`WHILE şərt LOOP` şərti döngənin başlanğıcında yoxlayır. `LOOP ... EXIT WHEN şərt; END LOOP` isə döngənin istənilən yerində çıxış şərti qoymağa imkan verir.

Seçim: şərt başlanğıcda aydındırsa `WHILE`, döngə ortasında bir hadisə ilə bitəcəksə `EXIT WHEN`.
</details>

**Sual 10 — PL/SQL döngüsündə `CONTINUE` nə edir?**

**Vəziyyət:** 1-dən 10-a qədər döngüdə yalnız tək ədədləri çap etmək lazımdır.

**Tapşırıq:**
1. `CONTINUE WHEN` ilə kodu yaz.
2. `CONTINUE` hansı versiyadan dəstəklənir?

<details><summary>✅ Cavab</summary>

Oracle 11g-dən etibarən `CONTINUE` və `CONTINUE WHEN` dəstəklənir. Cari iterasiyanı atlayıb növbətiyə keçir. Köhnə versiyalarda eyni məqsəd üçün `IF` ilə döngə bədəni sarınır.

Oxunaqlılıq üçün `CONTINUE WHEN` şərtli keçid üçün çox yaxşıdır.
</details>

**Sual 11 — `GOTO` niyə tövsiyə olunmur?**

**Vəziyyət:** Köhnə PL/SQL kodunda çoxlu `GOTO` var və onu dəyişmək çətindir.

**Tapşırıq:**
1. `GOTO`-nun əsas problemi nədir?
2. Əvəzində nələrdən istifadə olunur?

<details><summary>✅ Cavab</summary>

`GOTO` kodun axınını qeyri-müəyyən edir, oxumaq və debug etməyi çətinləşdirir. Strukturlu döngə, `IF` və exception məntiqi bu ehtiyacların əksəriyyətini daha aydın həll edir.

PL/SQL-də `GOTO` var, lakin təcrübədə nadir istifadə olunur.
</details>

**Sual 12 — Explicit cursor-u (`OPEN`, `FETCH`, `CLOSE`) nə vaxt istifadə edirsən?**

**Vəziyyət:** Adətən cursor `FOR` döngüsü kifayət edir, amma bəzi hallarda əl ilə idarə lazımdır.

**Tapşırıq:**
1. Explicit cursor hansı hallarda lazımdır?
2. `OPEN`, `FETCH`, `CLOSE` ilə tam nümunə yaz.

<details><summary>✅ Cavab</summary>

Explicit cursor sətirləri nəzarətlə oxumaq istəyəndə lazımdır: sətirləri partiyalarla emal etmək, döngəni əl ilə idarə etmək və ya `BULK COLLECT` ilə birlikdə. Sadə hallarda `FOR LOOP` cursor-u avtomatik açıb bağladığı üçün kifayətdir.

Qayda: cursor-u həmişə bağlayın, xüsusilə exception halında (`EXCEPTION` bölməsində `CLOSE`).
</details>

**Sual 13 — Cursor-da `%NOTFOUND` nə vaxt TRUE olur?**

**Vəziyyət:** `LOOP ... FETCH ... END LOOP` döngüsü sonsuz davam edir.

**Tapşırıq:**
1. `%NOTFOUND` nə vaxt TRUE olur?
2. Döngünü düzgün dayandıran sətri yaz.

<details><summary>✅ Cavab</summary>

`%NOTFOUND` son `FETCH` heç bir sətir qaytarmadıqda TRUE olur. Döngədə `EXIT WHEN c%NOTFOUND;` yazılması döngənin sonunu bildirir.

Qeyd: `FETCH`-dən əvvəl `%NOTFOUND` yoxlanılsa, son sətir atlana bilər. Sıra düzgün olmalıdır.
</details>

**Sual 14 — Parametrli cursor necə yazılır və nə üçün faydalıdır?**

**Vəziyyət:** Eyni sorğunu 50, 60 və 90 nömrəli şöbələr üçün ayrıca açmaq lazımdır.

**Tapşırıq:**
1. Şöbə nömrəsini parametr kimi qəbul edən cursor yaz.
2. Onu fərqli dəyərlərlə necə açırsan?

<details><summary>✅ Cavab</summary>

`CURSOR c(p_dept NUMBER) IS SELECT ... WHERE department_id = p_dept;` yazılır, sonra `OPEN c(90);` ilə müxtəlif dəyərlərlə açılır. Eyni cursor müxtəlif şərtlərlə təkrar istifadə oluna bilər.

Bu, kod təkrarını azaldır və cursor-un yenidən yazılmasının qarşısını alır.
</details>

**Sual 15 — `DUP_VAL_ON_INDEX` exception-u nə vaxt atılır?**

**Vəziyyət:** Mövcud `employee_id` ilə yeni işçi əlavə etməyə çalışırsan.

**Tapşırıq:**
1. Hansı ORA xətası və hansı adlı exception yaranır?
2. Onu tutub istifadəçiyə anlaşıqlı mesaj verən kod yaz.

<details><summary>✅ Cavab</summary>

Unique və ya PRIMARY KEY məhdudiyyəti pozulanda (dublikat açar yazılanda) Oracle `ORA-00001` xətası verir və bu exception-a adlandırılmış olaraq `DUP_VAL_ON_INDEX` deyilir.

Tətbiqdə bu xəta tutulub istifadəçiyə "bu dəyər artıq mövcuddur" kimi aydın mesaj göstərmək olar.
</details>

**Sual 16 — `RAISE_APPLICATION_ERROR` nə edir?**

**Vəziyyət:** Maaş 50 000-dən çox yazılanda öz xəta mesajını vermək istəyirsən.

**Tapşırıq:**
1. Bu xətanı qaldıran kodu yaz.
2. Xəta kodu hansı aralıqda olmalıdır və niyə?

<details><summary>✅ Cavab</summary>

`RAISE_APPLICATION_ERROR(-20001, 'Maaş limitdən çoxdur')` öz xətamızı yaradır. Kod -20000 ilə -20999 arasında olmalıdır, bu diapazon tətbiq xətaları üçün ayrılıb.

Mesaj istifadəçiyə və ya tətbiqə ötürülür, exception bloku tərəfindən tutula bilər.
</details>

**Sual 17 — `SQLCODE` və `SQLERRM` nə qaytarır?**

**Vəziyyət:** `WHEN OTHERS` blokunda xətanı log cədvəlinə yazmaq lazımdır.

**Tapşırıq:**
1. Hər funksiya nə qaytarır?
2. Log yazan exception blokunu göstər.

<details><summary>✅ Cavab</summary>

Exception bloku daxilində `SQLCODE` xəta kodunu (məsələn -1403), `SQLERRM` isə mesajı verir. Bunlar log yazmaq üçün istifadə olunur.

Qeyd: `SQLERRM` uzun mətn verə bilər, ona görə log cədvəlinə yazanda uzunluq yoxlanılır.
</details>

**Sual 18 — Anonim blokda `COMMIT` yazmaq olarmı? Trigger-də niyə olmaz?**

**Vəziyyət:** Bir proqramçı trigger-in içinə `COMMIT` yazıb və xəta alıb.

**Tapşırıq:**
1. Anonim blokda `COMMIT` işləyirmi?
2. Trigger-də niyə xəta verir?

<details><summary>✅ Cavab</summary>

Anonim blok öz tranzaksiyasını idarə edə bilər, `COMMIT` və `ROLLBACK` yazmaq olar. Lakin trigger-də `COMMIT` olmaz, çünki trigger çağıran əməliyyatın tranzaksiyasına aiddir.

Procedure-də də COMMIT adətən çağıran tərəfin işidir. Tranzaksiya sərhədini bir yerdə təyin etmək daha təmizdir.
</details>

**Sual 19 — PL/SQL blokunun içində lokal procedure təyin etmək olarmı?**

**Vəziyyət:** Bir blokda eyni hesablama bir neçə dəfə təkrarlanır.

**Tapşırıq:**
1. Lokal procedure harada elan olunur?
2. Onun görünmə sahəsi (scope) nədir?

<details><summary>✅ Cavab</summary>

Anonim və ya adlandırılmış blokun `DECLARE` bölməsində procedure və ya function təyin etmək olar. Bu, yalnız həmin blok daxilində görünür və təkrar istifadə üçün yox, məntiqi bölmək üçündür.

Böyük kodda eyni məntiq bir neçə yerdə lazım olduqda, bunu package-ə çıxarmaq daha yaxşıdır.
</details>

**Sual 20 — Döngüdə hər sətir üçün ayrıca SQL icra etmək niyə yavaşdır?**

**Vəziyyət:** 100 000 işçinin maaşı döngüdə bir-bir `UPDATE` ilə artırılır və proses çox uzun çəkir.

**Tapşırıq:**
1. Yavaşlığın səbəbi nədir?
2. Bunu necə sürətləndirirsən?

<details><summary>✅ Cavab</summary>

Hər SQL çağırışı PL/SQL mühərriki ilə SQL mühərriki arasında kontekst keçidi yaradır. 100 000 sətir üçün 100 000 keçid, bu da ciddi overhead deməkdir.

Həll: `BULK COLLECT` ilə oxumaq, `FORALL` ilə yazmaq və ya tək SQL ilə bütün işi bir dəfəyə görmək.
</details>
