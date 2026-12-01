## Əlavə suallar (5–20)

**Sual 5 — `CEIL` və `FLOOR` mənfi ədədlərdə nə qaytarır?**

**Vəziyyət:**
```sql
SELECT CEIL(-2.3), FLOOR(-2.3) FROM dual;
```

**Tapşırıq:**
1. Hər birinin nəticəsi nədir?
2. `CEIL` və `FLOOR` hansı istiqamətə yuvarlaqlaşdırır?

<details><summary>✅ Cavab</summary>

`CEIL(-2.3)` nəticəsi `-2`, `FLOOR(-2.3)` nəticəsi `-3`-dür. `CEIL` ədədi ən yaxın böyük tam ədədə, `FLOOR` ən yaxın kiçik tam ədədə yuvarlaqlaşdırır. Mənfi ədəddə "böyük" və "kiçik" yönləri dəyişmir: -2 -2.3-dən böyükdür, -3 isə kiçikdir.

Bu, ödəmə və ya limit hesablamalarında fərq yarada bilər. Yuvarlaqlaşdırma qaydasını (`ROUND`, `CEIL`, `FLOOR`, `TRUNC`) sənədə yazmaq vacibdir.
</details>

**Sual 6 — `POWER` mənfi üstlə və `SQRT` mənfi ədədlə nə qaytarır?**

**Vəziyyət:**
```sql
SELECT POWER(2, -1) FROM dual;
SELECT SQRT(-4) FROM dual;
```

**Tapşırıq:**
1. Birinci sorğunun nəticəsi nədir?
2. İkinci sorğuda nə baş verir?

<details><summary>✅ Cavab</summary>

`POWER(2, -1)` nəticəsi `0.5`-dir. Mənfi üst kəsr deməkdir: 2⁻¹ = 1/2. `SQRT(-4)` isə həqiqi ədəd deyil və Oracle `ORA-01428` xətası verir.

Mənfi ədədin kvadrat kökü lazımdırsa, əvvəl işarəni yoxlamaq və ya `SIGN` ilə qorumaq lazımdır. Kompleks ədədlər standart SQL-də yoxdur.
</details>

**Sual 7 — `ROUND(tarix, 'MM')` tarixi necə yuvarlaqlaşdırır?**

**Vəziyyət:** `ROUND(DATE '2024-03-10', 'MM')` və `ROUND(DATE '2024-03-20', 'MM')` hesablanır.

**Tapşırıq:**
1. Hər birinin nəticəsi nədir?
2. Ay üzrə yuvarlaqlaşdırmanın qaydası nədir?

<details><summary>✅ Cavab</summary>

`ROUND(SYSDATE, 'MM')` tarixi ən yaxın ayın birinci gününə yuvarlaqlaşdırır. Qayda: ayın ortasından (15-dən) sonrakı tarixlər növbəti ayın 1-inə düşür. `ROUND(SYSDATE, 'YYYY')` isə il üçün eyni məntiqlə işləyir.

Bu, dövrlər üzrə qruplaşdırma üçün faydalıdır, amma yuvarlaqlaşdırma həmişə istənilən nəticə vermir. Ay əvvəli lazımdırsa `TRUNC(date, 'MM')` daha aydındır.
</details>

**Sual 8 — `TRUNC(SYSDATE)` nə qaytarır və nə üçün faydalıdır?**

**Vəziyyət:** Bu gün işə qəbul olunan işçiləri tapmaq lazımdır.

**Tapşırıq:**
1. `TRUNC(SYSDATE)` nəticəsində vaxt hissəsi nə olur?
2. Bu gün işə qəbul olunanları tapan şərti yaz.

<details><summary>✅ Cavab</summary>

`TRUNC(SYSDATE)` vaxt hissəsini 00:00:00-a qədər sıfırlayır. Gün üzrə müqayisə üçün ən təhlükəsiz yoldur: `WHERE TRUNC(hire_date) = TRUNC(SYSDATE)` bu günə işə qəbul olanları tapır.

`TRUNC(date, 'MM')` ayın birinci günü, `TRUNC(date, 'YYYY')` ilin birinci günü verir. Format maskası ilə sütun üzərində funksiya olduğu üçün indeks diqqət tələb edir (funksional indeks və ya aralıq şərt).
</details>

**Sual 9 — İki tarixi bir-birindən çıxanda nəticə hansı tipdə və vahiddə olur?**

**Vəziyyət:** İşçinin neçə gün işlədiyini bilmək istəyirsən:
```sql
SELECT SYSDATE - hire_date FROM employees;
```

**Tapşırıq:**
1. Nəticənin tipi və vahidi nədir? Niyə kəsrli ədəd çıxır?
2. Ay fərqi üçün hansı funksiyadan istifadə olunur?

<details><summary>✅ Cavab</summary>

`SYSDATE - hire_date` NUMBER verir, vahidi günlərdir və kəsr hissə ilə gəlir (vaxt fərqi daxil olur). Ay üçün `MONTHS_BETWEEN` istifadə olunur, bu isə kəsr ay verir.

Tam gün fərqi lazımdırsa, `TRUNC(d1) - TRUNC(d2)` vaxt hissəsini çıxarır. Bu, hesabat və müddət hesablamalarında gözlənilməz kəsr nəticələrin qarşısını alır.
</details>

**Sual 10 — `LAST_DAY` kəbisə ilində fevral üçün nə qaytarır?**

**Vəziyyət:**
```sql
SELECT LAST_DAY(TO_DATE('01-02-2024', 'DD-MM-YYYY')) FROM dual;
```

**Tapşırıq:**
1. Nəticə nədir və niyə?
2. 2023-cü il üçün nəticə nə olardı?

<details><summary>✅ Cavab</summary>

`LAST_DAY(TO_DATE('01-02-2024','DD-MM-YYYY'))` 29 fevral 2024 verir, çünki 2024 kəbisə ilidir. 2023-də eyni sorğu 28 fevral verərdi.

Ayın son gününü tapmaq üçün ən sadə yoldur, əllə gün sayını yazmaq lazım deyil. Ay sonu ödəniş, hesabat və müddət bitmə tarixlərində geniş istifadə olunur.
</details>

**Sual 11 — `NEXT_DAY` nə qaytarır və sessiyanın dili ona necə təsir edir?**

**Vəziyyət:** `NEXT_DAY(SYSDATE, 'MONDAY')` bir kompüterdə işləyir, başqasında xəta verir.

**Tapşırıq:**
1. Funksiya hansı günü qaytarır?
2. Xətanın səbəbi nədir və necə qarşısı alınır?

<details><summary>✅ Cavab</summary>

`NEXT_DAY(SYSDATE, 'MONDAY')` cari tarixdən sonrakı birinci bazar ertəsini verir. Lakin gün adı `NLS_DATE_LANGUAGE` parametrinə görə tanınır: Azərbaycan dilində sessiya qurulubsa, `'MONDAY'` xəta verə bilər.

Həll: dil parametrini açıq təyin etmək (`ALTER SESSION SET NLS_DATE_LANGUAGE = 'ENGLISH'`) və ya gün nömrəsini istifadə etmək (`NEXT_DAY(SYSDATE, 2)` – 1 bazar, 2 bazar ertəsi).
</details>

**Sual 12 — `MOD(-7, 3)` nə qaytarır və qalığın işarəsi nədən asılıdır?**

**Vəziyyət:** Mənfi ədədlərlə qalıq hesablayırsan.

**Tapşırıq:**
1. `MOD(-7, 3)` nəticəsi nədir?
2. Həmişə müsbət qalıq lazımdırsa nə edirsən?

<details><summary>✅ Cavab</summary>

`MOD(-7, 3)` nəticəsi `-1`-dir. Qalığın işarəsi bölünənin (-7) işarəsi ilə eynidir. Yəni `-7 = 3 * (-2) + (-1)`.

Müsbət qalıq lazımdırsa (məsələn dövrü indeks), `MOD(MOD(x, n) + n, n)` ilə düzəldilir. Bu, massiv indeksləri və dövr hesablamalarında vacibdir.
</details>

**Sual 13 — `ROUND`-da mənfi ikinci arqument nə deməkdir?**

**Vəziyyət:**
```sql
SELECT ROUND(1234.5, -2) FROM dual;
```

**Tapşırıq:**
1. Nəticə nədir?
2. `-1` və `-3` yazsaq nəticə nə olar?

<details><summary>✅ Cavab</summary>

`ROUND(1234.5, -2)` nəticəsi `1200`-dür. İkinci arqument mənfi olduqda yuvarlaqlaşdırma onluqlara yox, yüzlüklərə olur. `-1` onluq, `-3` min deməkdir.

Maaşları minə yuvarlaqlaşdırmaq üçün `ROUND(salary, -3)` yazılır. Bu, hesabat və büdcə planlamasında istifadə olunur.
</details>

**Sual 14 — Mənfi ədədlərdə `TRUNC` ilə `FLOOR` niyə fərqli nəticə verir?**

**Vəziyyət:**
```sql
SELECT TRUNC(-2.9), FLOOR(-2.9) FROM dual;
```

**Tapşırıq:**
1. Hər birinin nəticəsi nədir?
2. Fərqin səbəbini izah et.

<details><summary>✅ Cavab</summary>

`TRUNC(-2.9)` nəticəsi `-2`-dir. TRUNC ədədi sıfıra doğru kəsir, yəni mənfidə yuxarıya (sıfıra) doğru. `FLOOR(-2.9)` isə `-3` verir, çünki aşağıya yuvarlaqlaşdırır.

Yəni `TRUNC` və `FLOOR` mənfidə fərqlənir, müsbətdə eynidir. Bu fərqi interview-də bilmək artı nöqtədir.
</details>

**Sual 15 — `ADD_MONTHS` ayın sonuna düşən tarixlərlə necə işləyir?**

**Vəziyyət:**
```sql
SELECT ADD_MONTHS(DATE '2023-08-31', 6) FROM dual;
```

**Tapşırıq:**
1. Nəticə nədir?
2. Nəticə ayında belə gün olmayanda Oracle hansı qaydanı tətbiq edir?

<details><summary>✅ Cavab</summary>

`ADD_MONTHS(31 avqust 2023, 6)` nəticəsi `29 fevral 2024`-dür. Altı ay sonra fevralda 31 gün olmadığı üçün Oracle ayın son gününə düşür. Məntiq: ay əlavə edilir, gün mümkün olmadıqda həmin ayın son gününə keçilir.

Gün əlavə etmək üçün `+ 180` yazmaq fərqli nəticə verir: 180 gün əlavə olunur və tarix başqa olur. "Ay" üçün həmişə `ADD_MONTHS` seçilir.
</details>

**Sual 16 — `MONTHS_BETWEEN` niyə çox vaxt kəsr ədəd qaytarır?**

**Vəziyyət:** `MONTHS_BETWEEN(DATE '2024-02-16', DATE '2024-01-01')` tam ədəd vermir.

**Tapşırıq:**
1. Kəsr hissə haradan yaranır?
2. Tam ay sayını necə alırsan?

<details><summary>✅ Cavab</summary>

Aylar bərabər uzunluqda deyil (28–31 gün), ona görə Oracle iki tarix arasında tam aylar və günlərin kəsr hissəsini hesablayır. Məsələn, 1 yanvar və 16 fevral arasında təxminən 1.5 ay olur.

Əgər yalnız tam ay lazımdırsa, `TRUNC(MONTHS_BETWEEN(d1, d2))` istifadə olunur. Kəsr hissəni yuvarlaqlaşdırmaq qərarı biznes qaydasıdır və sənəddə yazılmalıdır.
</details>

**Sual 17 — Vaxt hissəsini nəzərə almadan iki tarix arasındakı tam gün sayını necə hesablayırsan?**

**Vəziyyət:** Tarixlərdə saat da var (`10-01-2024 23:00` və `11-01-2024 01:00`). Fərq 1 gün çıxmalıdır, amma `0.08` çıxır.

**Tapşırıq:** Düzgün tam gün sayını verən ifadəni yaz.

<details><summary>✅ Cavab</summary>

`TRUNC(date1) - TRUNC(date2)` hər iki tarixdən vaxt hissəsini çıxarır və nəticə tam gün sayıdır. Bu, gecə yarısı ilə qarışıq vaxtlı tarixlər olduqda fərqi düzgün verir.

Yanlış yol: `date1 - date2` ilə `FLOOR` etmək. Bu, mənfi tarixlərdə və kəsr hissədə səhv ola bilər.
</details>

**Sual 18 — `ROUND(12.345)` ilə `ROUND(12.345, 0)` arasında fərq varmı?**

**Vəziyyət:** İkinci arqument yazılmayıb.

**Tapşırıq:**
1. Hər iki ifadənin nəticəsi nədir?
2. İkinci arqumentin default dəyəri nədir?

<details><summary>✅ Cavab</summary>

`ROUND(12.345)` və `ROUND(12.345, 0)` eyni nəticə verir: 12. İkinci arqument default olaraq 0-dır. Yəni ikinci arqumenti yazmaq və ya yazmamaq nəticəni dəyişmir.

Bu, kodu oxuyanın yanlış anlamasına səbəb ola bilər, ona görə açıq yazmaq daha aydındır.
</details>

**Sual 19 — `WHERE hire_date = SYSDATE` niyə demək olar ki, heç vaxt sətir qaytarmır?**

**Vəziyyət:** Bu gün işə qəbul olunanları tapmaq üçün belə yazmısan və nəticə boşdur.

**Tapşırıq:**
1. Səbəb nədir?
2. Düzgün şərti yaz.

<details><summary>✅ Cavab</summary>

`WHERE hire_date = SYSDATE` demək olar ki, heç vaxt sətir qaytarmır, çünki `SYSDATE` saniyəyə qədər vaxt daşıyır, `hire_date` isə çox vaxt gecə yarısıdır. Bu gün üçün `WHERE TRUNC(hire_date) = TRUNC(SYSDATE)` və ya aralıq şərt (`>= TRUNC(SYSDATE) AND < TRUNC(SYSDATE) + 1`) istifadə olunur.

Aralıq şərt indeks üçün də daha yaxşıdır, çünki sütun üzərində funksiya yoxdur.
</details>

**Sual 20 — `ROUND(NULL)` nə qaytarır və NULL hesablamalarda necə yayılır?**

**Vəziyyət:** İllik gəliri `salary * 12 + salary * 12 * commission_pct` kimi hesablayırsan və komissiyası olmayan işçilərdə nəticə NULL çıxır.

**Tapşırıq:**
1. `ROUND(NULL)` nə qaytarır?
2. Yuxarıdakı hesablamanı NULL-a davamlı necə yazırsan?

<details><summary>✅ Cavab</summary>

NULL. Ədəd funksiyaları NULL girişdə NULL qaytarır. Bu, hesablamalarda NULL-un yayılmasına səbəb olur: `salary * NULL` də NULL verir. Bunun qarşısını almaq üçün giriş sütununu `NVL` ilə qorumaq (`ROUND(NVL(bonus, 0), 2)`) tətbiq olunur.
</details>
