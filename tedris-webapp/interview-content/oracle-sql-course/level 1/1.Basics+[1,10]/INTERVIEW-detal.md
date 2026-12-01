## Əlavə suallar (6–20)

**Sual 6 — Niyə production kodunda `SELECT *` yazmaq tövsiyə olunmur?**

**Vəziyyət:** Tətbiq kodunda `SELECT * FROM employees` yazılıb və nəticə sütun nömrəsinə görə oxunur. Bir gün DBA cədvələ yeni sütun əlavə edir.

**Tapşırıq:**
1. Bu dəyişiklikdən sonra tətbiqdə nə baş verə bilər?
2. `SELECT *`-in performansa təsiri nədir?
3. Düzgün yazılış necə olmalıdır?

<details><summary>✅ Cavab</summary>

`SELECT *` cədvəldəki bütün sütunları qaytarır. Üç əsas problemi var:

1. **Tətbiq sınır:** cədvələ sütun əlavə olunanda və ya sütunun sırası dəyişəndə, kod indeksə görə oxuyursa, səhv məlumat oxuya bilər.
2. **Lazımsız I/O:** tətbiqin istifadə etmədiyi sütunlar da şəbəkə ilə gəlir. Böyük `CLOB` sütunu varsa, bu xüsusilə bahalıdır.
3. **İndeks imkanı itir:** yalnız lazım olan sütunları seçən sorğu bəzən indeksin özündən cavab ala bilər (index-only scan). `*` bunu əngəlləyir.

```sql
-- Pis
SELECT * FROM employees;
-- Yaxşı
SELECT employee_id, first_name, salary FROM employees;
```

Interview-də: "Development üçün `*` rahatdır, amma production kodunda sütunları açıq yazıram."
</details>

**Sual 7 — `SELECT DISTINCT` bir neçə sütunla yazılanda təkrarları necə müəyyən edir?**

**Vəziyyət:** Hansı şöbədə hansı vəzifələrin olduğunu görmək istəyirsən:
```sql
SELECT DISTINCT department_id, job_id FROM employees;
```

**Tapşırıq:**
1. `DISTINCT` burada hər sütuna ayrıca, yoxsa iki sütunun cütünə tətbiq olunur?
2. Eyni `department_id` nəticədə bir neçə dəfə görünə bilərmi? Niyə?

<details><summary>✅ Cavab</summary>

`DISTINCT` yalnız sütun adının qarşısında deyil, bütün `SELECT` siyahısı üzrə işləyir. `SELECT DISTINCT department_id, job_id` yazanda Oracle `(department_id, job_id)` cütlüyünü bir dəyər kimi qəbul edir. Yəni `(90, 'AD_PRES')` və `(90, 'AD_VP')` iki ayrı sətirdir.

Yaygın səhv: `SELECT DISTINCT first_name, DISTINCT job_id` — bu sintaksis xətasıdır, `DISTINCT` yalnız bir dəfə, siyahının əvvəlində yazılır. `DISTINCT` həm də sıralamanı qaydaya salmır; sıralama üçün `ORDER BY` lazımdır.
</details>

**Sual 8 — Alias-da `AS` yazmaq məcburidirmi və boşluqlu alias necə yazılır?**

**Vəziyyət:** Hesabatda sütun başlığı `İllik maaş` kimi görünməlidir.

**Tapşırıq:**
1. `salary*12 AS annual` ilə `salary*12 annual` arasında fərq varmı?
2. `İllik maaş` başlığını necə yazırsan?
3. Cədvəl alias-ında (`FROM employees e`) `AS` yazmaq olarmı?

<details><summary>✅ Cavab</summary>

Sütun və ya cədvəl üçün `AS` açar sözü ixtiyaridir. Oracle-da `salary AS maaş` və `salary maaş` eyni nəticəni verir. Cədvəl aliasında `AS` yazılmır, çünki Oracle bəzi versiyalarda onu qəbul etmir (`FROM employees e`).

Boşluq, xüsusi simvol və ya kiçik-böyük hərf saxlamaq istəsəniz ikiqat dırnaq lazımdır:

```sql
SELECT salary "Aylıq maaş" FROM employees;
```

Dırnaqsız alias Oracle-da böyük hərflə saxlanılır (`SALARY`). Dırnaqlı alias isə yazıldığı kimi qalır.
</details>

**Sual 9 — Oracle-da `||` operatoru NULL ilə birləşdirəndə nə qaytarır?**

**Vəziyyət:** Ad və soyadı birləşdirirsən, bəzi işçilərin adı NULL-dur.

**Tapşırıq:**
1. `'A' || NULL` nə qaytarır?
2. Oracle-da boş sətir `''` ilə NULL arasında fərq varmı?
3. Bu davranış digər bazalardan (məsələn PostgreSQL) necə fərqlənir?

<details><summary>✅ Cavab</summary>

Oracle-da boş sətir (`''`) NULL ilə eynidir. Buna görə `'A' || NULL` nəticəsi `'A'`-dır, NULL deyil. Lakin ikinci tərəf NULL olanda ümumi ifadə yenə də NULL qalmır, çünki `||` NULL-u boş sətir kimi qəbul edir.

Digər DBMS-lərdə (məsələn SQL Server, MySQL-in bəzi rejimlərində) eyni ifadə NULL verə bilər. Bu fərq köçürülən sorğularda səhv nəticə yaradır. Həll: `NVL(first_name, '')` ilə açıq yazmaq və ya `COALESCE`.
</details>

**Sual 10 — `WHERE commission_pct <> 0` komissiyası NULL olan işçiləri də qaytarırmı?**

**Vəziyyət:** Komissiyası sıfır olmayan bütün işçiləri tapmaq istəyirsən və belə yazırsan:
```sql
SELECT last_name, commission_pct FROM employees WHERE commission_pct <> 0;
```

**Tapşırıq:**
1. Komissiyası NULL olan işçilər nəticəyə düşürmü? Niyə?
2. NULL-ları da daxil etmək lazımdırsa sorğunu necə dəyişirsən?

<details><summary>✅ Cavab</summary>

`WHERE commission_pct <> 0` yalnız komissiyası NULL olmayan və sıfır olmayan sətirləri qaytarır. NULL-lu sətirlər `<> 0` şərtinə görə UNKNOWN olur və atılır.

Əgər "sıfır olmayan və ya boş" istəyirsənsə:

```sql
WHERE NVL(commission_pct, 0) <> 0
-- və ya
WHERE commission_pct <> 0 OR commission_pct IS NULL
```

İkinci variant indeks üçün daha yaxşıdır, çünki sütun üzərində funksiya yoxdur.
</details>

**Sual 11 — `IN` ilə bir neçə `OR` şərti arasında fərq varmı?**

**Vəziyyət:** İki yazılış:
```sql
WHERE job_id IN ('IT_PROG', 'SA_REP')
WHERE job_id = 'IT_PROG' OR job_id = 'SA_REP'
```

**Tapşırıq:**
1. Bu iki şərt eyni sətirləri qaytarırmı?
2. Hansı yazılış daha əlverişlidir və niyə?

<details><summary>✅ Cavab</summary>

Məntiqi olaraq eynidir: `job_id IN ('A','B')` və `job_id = 'A' OR job_id = 'B'` eyni sətirləri qaytarır. `IN` daha qısa və oxunaqlıdır, siyahı böyüdükcə üstünlüyü artır.

Bir incəlik: `IN` içində NULL olarsa, `NOT IN` nəticəsi boş qala bilər (bax: modul 7). `IN` tək başına səhv verməsə də, `NOT IN` ilə birləşəndə diqqət tələb olunur.
</details>

**Sual 12 — `BETWEEN` və `NOT BETWEEN` sərhəd dəyərlərini daxil edirmi?**

**Vəziyyət:** Maaşı 5000 olan bir işçi var.

**Tapşırıq:**
1. `salary BETWEEN 5000 AND 10000` bu işçini qaytarırmı?
2. `salary NOT BETWEEN 5000 AND 10000` bu işçini qaytarırmı?
3. `BETWEEN`-i müqayisə operatorları ilə necə yazırsan?

<details><summary>✅ Cavab</summary>

`BETWEEN a AND b` `>= a AND <= b` ilə eynidir, yəni hər iki sərhəd daxildir. `NOT BETWEEN` isə sərhədləri də xaric edir: `salary NOT BETWEEN 5000 AND 10000` 5000 və 10000 olan sətirləri qaytarmır.

Tarixlərdə diqqət: `BETWEEN` DATE üçün vaxt hissəsini də nəzərə alır. Gün aralığı üçün `>=` və `<` (növbəti gün) daha təhlükəsizdir.
</details>

**Sual 13 — Mətndə hərfi `_` və ya `%` simvolunu `LIKE` ilə necə axtarırsan?**

**Vəziyyət:** Məhsul kodlarında alt xətt var (`AB_12`, `ABX12`). Yalnız içində həqiqi `_` olan kodları tapmaq lazımdır.

**Tapşırıq:**
1. `WHERE code LIKE '%_%'` niyə bütün kodları qaytarır?
2. `ESCAPE` ilə düzgün sorğunu yaz.

<details><summary>✅ Cavab</summary>

`_` tək simvol, `%` sıfır və ya çox simvol deməkdir. Əgər məqsəd hərfi `_` və ya `%` axtarmaqdırsa, escape simvolu lazımdır:

```sql
WHERE product_code LIKE '%\_%' ESCAPE '\'
```

Bu sorğu tərkibində hərfi alt xətt olan sətirləri tapır. Escape simvolu istənilən ola bilər (`!`, `#`), amma eyni sorğuda sabit saxlanmalıdır. `LIKE` və büyük-kiçik hərf: Oracle default olaraq registrə həssasdır, `UPPER` və ya `NLS_COMP` ilə dəyişdirilir.
</details>

**Sual 14 — `ORDER BY` NULL dəyərləri siyahının əvvəlinə, yoxsa sonuna qoyur?**

**Vəziyyət:** İşçiləri komissiyaya görə sıralayırsan, bir çoxunun komissiyası NULL-dur.

**Tapşırıq:**
1. `ORDER BY commission_pct` (ASC) zamanı NULL-lar harada görünür?
2. `ORDER BY commission_pct DESC` zamanı?
3. NULL-ların yerini necə dəyişirsən?

<details><summary>✅ Cavab</summary>

Oracle default olaraq NULL-ları ən böyük dəyər kimi qəbul edir. Buna görə:
- `ASC` zamanı NULL-lar sonda gəlir.
- `DESC` zamanı NULL-lar başda gəlir.

Dəyişmək üçün `NULLS FIRST` və ya `NULLS LAST` yazılır:

```sql
ORDER BY commission_pct DESC NULLS LAST
```

Hesabatlarda bu fərq ciddi qarışıqlıq yarada bilər, ona görə qaydanı açıq yazmaq yaxşıdır.
</details>

**Sual 15 — `ORDER BY department_id, salary DESC` nəticəni necə sıralayır?**

**Vəziyyət:** Hər şöbədə ən çox qazananları yuxarıda görmək istəyirsən.

**Tapşırıq:**
1. Bu sıralamada birinci və ikinci sütun hansı qaydada işləyir?
2. `DESC` hansı sütuna aiddir?

<details><summary>✅ Cavab</summary>

`ORDER BY department_id, salary DESC` əvvəl şöbəyə görə artan, sonra hər şöbədə maaşa görə azalan sıralayır. İkinci sütun yalnız birinci sütunda bərabərlik olduqda işləyir.

Sıralamanın sırası əhəmiyyətlidir: `ORDER BY salary DESC, department_id` ilə nəticə tamamilə fərqli olur. Qarışıq istiqamət (biri ASC, biri DESC) də mümkündür və bu, hər sütun üçün ayrıca yazılır.
</details>

**Sual 16 — Sütun alias-ı `ORDER BY`-da işləyirmi, `WHERE`-də işləyirmi?**

**Vəziyyət:**
```sql
SELECT last_name, salary*12 AS annual
FROM employees
ORDER BY annual;
```

**Tapşırıq:**
1. Bu sorğu işləyirmi? Niyə?
2. `WHERE annual > 100000` əlavə etsək nə baş verir və necə düzəldilir?

<details><summary>✅ Cavab</summary>

`SELECT salary*12 AS annual ... ORDER BY annual` işləyir, çünki `ORDER BY` `SELECT`-dən sonra icra olunur və alias artıq mövcuddur. Eyni alias `WHERE`-də işləmir, çünki `WHERE` `SELECT`-dən əvvəl icra olunur (bax: əsas Sual 4).

Qayda: alias sıralama və ümumi nəticə üçündür, filtr üçün isə ifadənin özü yazılır.
</details>

**Sual 17 — `ORDER BY 2` nə deməkdir və niyə zərərli sayılır?**

**Vəziyyət:** Köhnə hesabat sorğusunda `ORDER BY 2` yazılıb. Kimsə `SELECT` siyahısının əvvəlinə yeni sütun əlavə edir.

**Tapşırıq:**
1. `ORDER BY 2` hansı sütuna görə sıralayır?
2. Sütun əlavə olunandan sonra nə dəyişir?
3. Daha təhlükəsiz yazılış hansıdır?

<details><summary>✅ Cavab</summary>

`ORDER BY 2` SELECT siyahısının ikinci sütununa görə sıralayır. Bu, qısa yazılışdır, amma iki problemi var:

1. Sütun siyahısı dəyişəndə (sütun əlavə, sıra dəyişikliyi) sıralama səssizcə başqa sütuna keçir.
2. Oxuyan adam hansı sütunun sıralandığını dərhal görmür.

Ad və ya ifadə yazmaq həm etibarlı, həm də oxunaqlıdır.
</details>

**Sual 18 — Single row funksiya ilə aqreqat funksiya arasında fərq nədir?**

**Vəziyyət:** İki sorğu:
```sql
SELECT UPPER(first_name) FROM employees;
SELECT MAX(salary) FROM employees;
```

**Tapşırıq:**
1. Hər sorğu neçə sətir qaytarır və niyə?
2. Hər növ funksiyaya daha bir nümunə ver.

<details><summary>✅ Cavab</summary>

Single row funksiya hər giriş sətri üçün bir nəticə verir: `UPPER(first_name)` hər işçi üçün bir böyük hərfli ad qaytarır. Aqreqat funksiya bir qrup sətirdən bir nəticə çıxarır: `SUM(salary)` bütün maaşları toplayıb tək rəqəm verir.

Aqreqatla single row-u birlikdə istifadə etmək olar (`UPPER(MAX(first_name))`), amma qrup qaydası (GROUP BY) ona görə tələb olunur. Bu fərqi bilmək modul 5-in əsasıdır.
</details>

**Sual 19 — `SELECT COUNT(*) FROM employees WHERE 1=0` nə qaytarır?**

**Vəziyyət:** Şərt heç bir sətri keçirmir.

**Tapşırıq:**
1. Sorğu neçə sətir qaytarır: sıfır, yoxsa bir?
2. Qaytarılan dəyər nədir?
3. `COUNT(*)` əvəzinə `MAX(salary)` yazsaq nəticə nə olar?

<details><summary>✅ Cavab</summary>

Şərt heç bir sətri keçmədiyi üçün aqreqat funksiyaya daxil olan sətir yoxdur. Lakin `COUNT(*)` GROUP BY olmadan yazıldıqda həmişə bir sətir qaytarır və dəyəri 0-dır. `SUM` və ya `MAX` isə bu halda NULL verir.

Bu, hesabatlarda "boş nəticə" hallarını idarə etmək üçün vacibdir: `COUNT` 0 verir, amma `SUM` NULL-dur, ona görə `NVL(SUM(...), 0)` lazım ola bilər.
</details>

**Sual 20 — `DUAL` cədvəli nədir və nə üçün lazımdır?**

**Vəziyyət:** Cari tarixi və ya `2*3` hesabının nəticəsini görmək istəyirsən, amma heç bir cədvəldən məlumat lazım deyil.

**Tapşırıq:**
1. Oracle-da `SELECT SYSDATE;` niyə işləmir?
2. `DUAL` cədvəlinin quruluşu necədir və necə istifadə olunur?

<details><summary>✅ Cavab</summary>

Oracle-da hər `SELECT` `FROM` tələb edir. `DUAL` bir sətirli, bir sütunlu sistem cədvəlidir və sadə ifadələri (tarix, riyaziyyat, funksiya nəticəsi) yoxlamaq üçün istifadə olunur:

```sql
SELECT SYSDATE FROM dual;
SELECT 2 * 21 FROM dual;
```

Bu, PL/SQL-də dəyişən təyin etmək və ya funksiyanı sınamaq üçün də işləyir. Oracle 23ai-də `FROM` ixtiyari ola bilər, amma köhnə versiyalarda məcburidir.
</details>
