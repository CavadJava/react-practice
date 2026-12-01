## Əlavə suallar (5–20)

**Sual 5 — `TO_CHAR(salary, '99,999.00')` nə edir və format simvolları nə deməkdir?**

**Vəziyyət:** Maaşı hesabatda `24,000.00` kimi göstərmək lazımdır.

**Tapşırıq:**
1. Bu formatda `9`, `0`, `,` və `.` nə deməkdir?
2. Nəticənin əvvəlində niyə boşluq olur?

<details><summary>✅ Cavab</summary>

`TO_CHAR(salary, '99,999.00')` maaşı minglik vergüllə və iki onluq hissə ilə mətnə çevirir: nümunə `  24,000.00`. Format maskasında hər `9` bir rəqəm yeri deməkdir, `0` isə həmişə rəqəm göstərir (boş qalmır).

Sol tərəfdə boşluq yaranır, çünki maska sabit uzunluqludur. Boşluqsuz nəticə üçün `TRIM(TO_CHAR(...))` istifadə olunur. Hesabat və ekran çıxışında format vacibdir, amma hesablama üçün mətn yox, ədəd saxlanılmalıdır.
</details>

**Sual 6 — `TO_NUMBER` format və NLS parametrləri uyğun gəlməyəndə nə baş verir?**

**Vəziyyət:** `TO_NUMBER('1,234.5', '9,999.9')` bir serverdə işləyir, başqasında `ORA-01722` xətası verir.

**Tapşırıq:**
1. Səbəb nədir?
2. Mühitdən asılı olmayan yazılış hansıdır?

<details><summary>✅ Cavab</summary>

`TO_NUMBER('1,234.5', '9,999.9')` format maskasına uyğun gəldikdə işləyir. Lakin ölkə parametrləri fərqli olanda (vergül və nöqtə yerdəyişir) `ORA-01722: invalid number` xətası verə bilər.

Həll: formatı açıq yazmaq və `NLS_NUMERIC_CHARACTERS` parametrini təyin etmək. Tətbiq kodunda ədədləri mətn kimi göndərmək əvəzinə, düzgün tipdə göndərmək daha təhlükəsizdir.
</details>

**Sual 7 — `TO_CHAR(hire_date, 'Month')` ay adını hansı dildə qaytarır?**

**Vəziyyət:** Hesabatda ay adları ingiliscə çıxır, amma başqa dil lazımdır.

**Tapşırıq:**
1. Ay adının dili nədən asılıdır?
2. Dili sorğu səviyyəsində necə göstərirsən?

<details><summary>✅ Cavab</summary>

`TO_CHAR(hire_date, 'Month')` ay adını sessiyanın `NLS_DATE_LANGUAGE` parametrinə görə verir. Azərbaycan dilində sessiya olsa belə, Oracle-da bəzi dillər üçün ad yoxdursa ingilis adı qaytarılır.

Dili sabit saxlamaq üçün `TO_CHAR(hire_date, 'MONTH', 'NLS_DATE_LANGUAGE=ENGLISH')` yazılır. Hesabatlarda ay adları tutarlı olmalıdırsa, bu üçüncü arqument məcburidir.
</details>

**Sual 8 — `NVL(commission_pct, 'yoxdur')` niyə xəta verir?**

**Vəziyyət:** Komissiyası olmayan işçilər üçün `yoxdur` yazmaq istəyirsən.

**Tapşırıq:**
1. Xətanın səbəbi nədir?
2. Düzgün sorğunu yaz.

<details><summary>✅ Cavab</summary>

`NVL(commission_pct, 'yoxdur')` xəta verir, çünki `commission_pct` NUMBER-dir və ikinci arqument mətndir. Oracle implicit çevirməyə cəhd edir, lakin `'yoxdur'` rəqəmə çevrilə bilmir.

Düzgün yollar: ədəd üçün `NVL(commission_pct, 0)`, ya da mətn üçün `NVL(TO_CHAR(commission_pct), 'yoxdur')`. Nəticə tipi bütün arqumentlərə uyğun olmalıdır.
</details>

**Sual 9 — `NULLIF` iki bərabər arqumentlə nə qaytarır və nə üçün istifadə olunur?**

**Vəziyyət:**
```sql
SELECT NULLIF('A', 'A'), NULLIF('A', 'B') FROM dual;
```

**Tapşırıq:**
1. Hər birinin nəticəsi nədir?
2. `NULLIF`-in ən çox rast gəlinən istifadəsi hansıdır?

<details><summary>✅ Cavab</summary>

`NULLIF('A', 'A')` NULL verir. Əgər iki arqument bərabərdirsə, NULL qaytarılır, əks halda birinci arqument. Məqsəd çox vaxt sıfıra bölməni qorumaqdır: `salary / NULLIF(x, 0)`.

Bu, "boş" dəyəri (məsələn, `'N/A'` və ya `''`) NULL-a çevirmək üçün də istifadə olunur ki, sonrakı NVL və ya COALESCE işləsin.
</details>

**Sual 10 — `COALESCE`-də fərqli tipli arqumentlər niyə xəta verə bilər?**

**Vəziyyət:**
```sql
SELECT COALESCE(NULL, 'a', 5) FROM dual;
```

**Tapşırıq:**
1. Bu sorğu niyə problemlidir?
2. Arqumentlərin tipi necə olmalıdır?

<details><summary>✅ Cavab</summary>

`COALESCE(NULL, 'a', 5)` xəta verə bilər, çünki Oracle nəticə tipini ilk qeyri-NULL arqumentə görə təyin etməyə çalışır və mətn ilə ədədi qarışdırır. Eyni tipdə arqumentlər istifadə olunmalıdır.

Qayda: `COALESCE`-ə verilən bütün arqumentlərin tipi eyni və ya uyğun olmalıdır. Lazım olsa `TO_CHAR` ilə əvvəlcədən çevirin.
</details>

**Sual 11 — `DECODE` NULL-ları bərabər sayırmı? `CASE` necə davranır?**

**Vəziyyət:**
```sql
SELECT DECODE(NULL, NULL, 'bərabər', 'fərqli') FROM dual;
```

**Tapşırıq:**
1. Nəticə nədir?
2. Eyni yoxlamanı `CASE WHEN NULL = NULL` ilə yazsaq nəticə nə olar?

<details><summary>✅ Cavab</summary>

`DECODE(NULL, NULL, 'bərabər', 'fərqli')` nəticəsi `bərabər`-dir. DECODE NULL-ları bərabər sayır, `CASE` və `=` operatoru isə `NULL = NULL` üçün UNKNOWN verir.

Bu, DECODE-un ən böyük fərqidir. Məntiqi NULL-ları fərqli saymaq lazımdırsa, `CASE WHEN a = b OR (a IS NULL AND b IS NULL)` yazılmalıdır.
</details>

**Sual 12 — `NVL2` nə edir və `NVL`-dən nə ilə fərqlənir?**

**Vəziyyət:** Hər işçi üçün komissiyası varsa `var`, yoxdursa `yox` yazmaq lazımdır.

**Tapşırıq:**
1. `NVL2` ilə sorğunu yaz.
2. Bunu `NVL` ilə niyə yazmaq olmur?

<details><summary>✅ Cavab</summary>

`NVL2(commission_pct, 'var', 'yox')` yalnız NULL olub-olmadığını yoxlayır. Dəyər NULL deyilsə `var`, NULL-dursa `yox` qaytarır. Dəyərin özü nəticəyə təsir etmir.

Bu, "var/yox" tipli sadə qərarlar üçün `CASE`-dən qısadır. Lakin üç və daha çox hal üçün `CASE` daha aydındır.
</details>

**Sual 13 — `CASE`-in sadə və axtarış formaları arasında fərq nədir?**

**Vəziyyət:** Vəzifəyə görə bonus faizi və maaş aralığına görə kateqoriya təyin etmək lazımdır.

**Tapşırıq:**
1. Hansı tapşırıq üçün sadə, hansı üçün axtarış forması uyğundur?
2. Hər iki formaya bir nümunə yaz.

<details><summary>✅ Cavab</summary>

İki forma var:
- **Sadə forma:** `CASE job_id WHEN 'IT_PROG' THEN ...` – yalnız bərabərliyi yoxlayır.
- **Axtarış forması:** `CASE WHEN salary > 10000 THEN ...` – istənilən şərti (>, BETWEEN, LIKE) yoxlayır.

Məhdudiyyət: sadə formada NULL yoxlaması işləmir (`WHEN NULL` heç vaxt doğru olmur). NULL üçün axtarış forması (`WHEN col IS NULL`) lazımdır.
</details>

**Sual 14 — Gizli tip çevirməsi hansı halda index-in istifadəsinə mane olur?**

**Vəziyyət:** İki sorğu:
```sql
WHERE employee_id = '100'      -- employee_id NUMBER
WHERE phone_number = 5151234   -- phone_number VARCHAR2
```

**Tapşırıq:**
1. Hər sorğuda Oracle nəyi nəyə çevirir?
2. Hansında index istifadə olunmaya bilər və niyə?

<details><summary>✅ Cavab</summary>

`WHERE employee_id = '100'` adətən işləyir və indeksdən istifadə edir, çünki Oracle mətni ədədə çevirir və çevirmə sorğu tərəfində olur. Lakin `WHERE TO_CHAR(employee_id) = '100'` yazsaydın, sütun funksiya ilə sarılardı və indeks istifadə olunmazdı.

Qayda: çevirməni dəyər tərəfində et, sütun tərəfində yox. Düzgün tipdə dəyər yazmaq ən yaxşısıdır (`= 100`).
</details>

**Sual 15 — `TO_DATE` rəqəm arqumentlə işləyirmi?**

**Vəziyyət:** Tarixlər faylda `20240115` kimi rəqəm şəklində gəlir.

**Tapşırıq:**
1. `TO_DATE(20240115, 'YYYYMMDD')` işləyirmi? Oracle bunu necə emal edir?
2. Daha təhlükəsiz yazılış hansıdır?

<details><summary>✅ Cavab</summary>

`TO_DATE(20240115, 'YYYYMMDD')` işləyir: rəqəm əvvəlcə mətnə çevrilir, sonra format ilə tarixə oxunur. Bu, şəkilçi formatında gələn məlumat üçün faydalıdır.

Format maskası həmişə yazılmalıdır, çünki tətbiqdə rəqəm və ya mətn formatı fərqli ola bilər. Mask olmadan `NLS_DATE_FORMAT`-a görə oxunur və səhv tarix ola bilər.
</details>

**Sual 16 — Ad NULL olanda `first_name || ' ' || last_name` nə qaytarır?**

**Vəziyyət:** Bəzi işçilərin adı yoxdur, nəticədə soyadın əvvəlində artıq boşluq görünür.

**Tapşırıq:**
1. Nəticə nə olur?
2. Artıq boşluğu aradan qaldıran ifadəni yaz.

<details><summary>✅ Cavab</summary>

`NVL(first_name, '') || ' ' || last_name` ilə `first_name` NULL olanda da nəticə düzgün görünür. Oracle-da `||` NULL-u boş kimi qəbul etdiyi üçün nəticə NULL olmur, lakin `NVL` aydınlıq verir və digər DBMS-lərə köçürəndə problem yaratmır.

Oxunaqlılıq baxımından da faydalıdır: kodu oxuyan NULL-un nə etdiyini dərhal görür.
</details>

**Sual 17 — `salary / NULLIF(commission_pct, 0)` nə üçün yazılır?**

**Vəziyyət:** Bəzi işçilərin komissiyası `0`-dır və bölmə zamanı xəta çıxır.

**Tapşırıq:**
1. `NULLIF`-siz hansı xəta çıxır?
2. `NULLIF` ilə nəticə nə olur?

<details><summary>✅ Cavab</summary>

`salary / NULLIF(commission_pct, 0)` komissiya sıfır olanda NULL verir, `ORA-01476: divisor is equal to zero` xətası olmur. Nəticə NULL olduğu üçün sonrakı hesablamada da NULL yayılır, buna görə `NVL` ilə qorumaq lazım ola bilər.

Bu üsul sorğunu dayandırmadan sıfır bölməni idarə etmək üçün standart yoldur.
</details>

**Sual 18 — `HH24` ilə `HH` saat formatları arasında fərq nədir?**

**Vəziyyət:** Saat 15:00 hesabatda `03:00` kimi görünür.

**Tapşırıq:**
1. Səbəb nədir?
2. Düzgün formatı yaz.

<details><summary>✅ Cavab</summary>

`HH24:MI` 24 saatlıq formatdır (00–23). `HH:MI` 12 saatlıq formatdır (01–12) və AM/PM yazılmadan gecə və gündüz qarışır. Məsələn, 15:00 `03:00` kimi görünə bilər.

12 saatlıq formatda `HH:MI AM` yazılmalıdır. Ümumi praktika: daxili hesablamada 24 saatlıq, ekranda isə istifadəçi formatı.
</details>

**Sual 19 — `DECODE` fərqli tipli nəticələrlə hansı tipi qaytarır?**

**Vəziyyət:**
```sql
SELECT DECODE(job_id, 'IT_PROG', 1, '2') FROM employees;
```

**Tapşırıq:**
1. Nəticə hansı tipdə olacaq və bu nədən asılıdır?
2. Nə vaxt xəta çıxa bilər?

<details><summary>✅ Cavab</summary>

`DECODE(job_id, 'IT_PROG', 1, '2')` ilk nəticə (1) NUMBER olduğu üçün tip NUMBER təyin edilir və `'2'` rəqəmə çevrilməyə cəhd olunur. Oracle bunu işlədə bilər, lakin fərqli dəyərlər qarışdıqda gözlənilməz nəticə ola bilər.

Qayda: bütün nəticə dəyərlərini eyni tipdə yaz. Qarışıq tip lazımdırsa, hamısını `TO_CHAR` ilə mətnə çevir.
</details>

**Sual 20 — Tarix və ədədləri SQL-ə mətn kimi yazmaq niyə risklidir?**

**Vəziyyət:** Tətbiq kodu SQL-i belə qurur: `"WHERE hire_date = '" + tarix + "'"`.

**Tapşırıq:**
1. Bu yanaşmanın iki əsas riski nədir?
2. Daha təhlükəsiz yol hansıdır?

<details><summary>✅ Cavab</summary>

Tarixi və ya ədədi tətbiq kodunda mətn kimi birbaşa SQL-ə yazmaq iki risk yaradır: NLS parametrləri mühitdən mühitə dəyişdiyi üçün nəticə fərqli olur, və SQL injection riski var.

Həll: həmişə açıq format maskası, bind variable (`:param`) və tipə uyğun dəyər göndərmək. Bu, həm düzgünlük, həm təhlükəsizlik üçün standartdır.
</details>
