## Əlavə suallar (5–20)

**Sual 5 — `SYS_CONNECT_BY_PATH` nə qaytarır?**

**Vəziyyət:** Hər işçi üçün rəhbərlik zəncirini `/King/Kochhar/Greenberg` formatında göstərmək lazımdır.

**Tapşırıq:** `SYS_CONNECT_BY_PATH` ilə iyerarxik sorğunu yaz.

<details><summary>✅ Cavab</summary>

`SYS_CONNECT_BY_PATH(first_name, '/')` kökdən cari sətrə qədər yolu verir, məsələn `/King/Kochhar/Greenberg`. Bu, menecer zəncirini bir sətirdə göstərmək üçün istifadə olunur.

Yol uzun ola bilər, ona görə hesabatda uzunluq limiti yoxlanılmalıdır.
</details>

**Sual 6 — `CONNECT_BY_ROOT` nə edir?**

**Vəziyyət:** Hər işçinin yanında onun zəncirindəki ən yuxarı rəhbərin adını göstərmək lazımdır.

**Tapşırıq:** `CONNECT_BY_ROOT` ilə sorğunu yaz.

<details><summary>✅ Cavab</summary>

`CONNECT_BY_ROOT first_name` hər sətir üçün ağacın kökünün dəyərini verir. Məsələn, hər işçinin ən yuxarı rəhbərinin adını bir sütunda göstərmək olar.

Bu funksiya yalnız `CONNECT BY` sorğusunda işləyir.
</details>

**Sual 7 — `CONNECT_BY_ISLEAF` nə qaytarır?**

**Vəziyyət:** Heç kimə rəhbərlik etməyən işçiləri (ağacın yarpaqlarını) tapmaq lazımdır.

**Tapşırıq:**
1. `CONNECT_BY_ISLEAF` hansı dəyərləri qaytarır?
2. Yarpaqları süzən sorğunu yaz.

<details><summary>✅ Cavab</summary>

`CONNECT_BY_ISLEAF = 1` olan sətir yarpaqdır, yəni uşağı olmayan sətir. Ağacda son işçiləri tapmaq üçün istifadə olunur.

Bu, ağac hesabatında yarpaqları fərqləndirmək üçün faydalıdır, məsələn yarpaqlarda fərqli rəng və ya işarə.
</details>

**Sual 8 — İyerarxik məlumatda dövrə olanda `CONNECT BY` nə edir?**

**Vəziyyət:** Səhv məlumat səbəbindən A işçisinin rəhbəri B, B-nin rəhbəri isə A olub.

**Tapşırıq:**
1. `CONNECT BY` sorğusu hansı xətanı verir?
2. `NOCYCLE` və `CONNECT_BY_ISCYCLE` ilə problemli sətri necə tapırsan?

<details><summary>✅ Cavab</summary>

Əgər məlumatda dövrə varsa (A → B → A), Oracle `ORA-01436: CONNECT BY loop in user data` xətası verir. Bu, səhv məlumatın göstəricisidir.

Həll: `NOCYCLE` ilə dövrəni qırmaq və `CONNECT_BY_ISCYCLE` ilə dövrəli sətirləri işarələmək. Əsl həll isə məlumatı düzəltməkdir.
</details>

**Sual 9 — `UNPIVOT` nə edir?**

**Vəziyyət:** Cədvəldə hər məhsul üçün `q1`, `q2`, `q3`, `q4` rüblük satış sütunları var. Hesabat üçün `rüb` və `məbləğ` sütunlu uzun format lazımdır.

**Tapşırıq:** `UNPIVOT` ilə sorğunu yaz.

<details><summary>✅ Cavab</summary>

`UNPIVOT (value FOR col IN (q1, q2, q3))` sütunları sətrə çevirir. Məsələn, rüblük satış sütunlarından "rüb" və "dəyər" sütunlu uzun cədvəl yaradır.

`PIVOT`-un tərsidir. Uzun formatda məlumat analiz və ya əlavə emal üçün daha rahatdır.
</details>

**Sual 10 — `JSON_TABLE` nə edir?**

**Vəziyyət:** Sütunda `[{"id":1,"name":"A"},{"id":2,"name":"B"}]` kimi JSON massivi saxlanır.

**Tapşırıq:** Massivin hər elementini `id` və `name` sütunlu ayrıca sətir kimi qaytaran sorğunu yaz.

<details><summary>✅ Cavab</summary>

`JSON_TABLE(json_col, '$[*]' COLUMNS (id NUMBER PATH '$.id', name VARCHAR2(50) PATH '$.name'))` JSON massivini cədvəl sətirlərinə çevirir. Oracle 12c+ JSON dəstəyi ilə gəlir.

Bu, JSON formatında gələn məlumatı SQL ilə emal etmək üçün güclü vasitədir.
</details>

**Sual 11 — `JSON_VALUE` ilə `JSON_QUERY` arasında fərq nədir?**

**Vəziyyət:** JSON sənədindən həm müştərinin adını (mətn), həm də ünvan obyektini çıxarmaq lazımdır.

**Tapşırıq:**
1. Ad üçün hansı funksiya istifadə olunur?
2. Ünvan obyekti üçün hansı?

<details><summary>✅ Cavab</summary>

`JSON_VALUE` JSON-dan skalyar dəyər (mətn, ədəd) çıxarır. `JSON_QUERY` isə obyekt və ya massiv qaytarır.

Məsələn, `JSON_VALUE(doc, '$.name')` ad verir, `JSON_QUERY(doc, '$.items')` isə items massivinin özünü verir.
</details>

**Sual 12 — E-poçtdan domeni `REGEXP_SUBSTR` ilə necə çıxarırsan?**

**Vəziyyət:** `ali@example.com` kimi ünvanlardan `example.com` hissəsini almaq lazımdır.

**Tapşırıq:**
1. `REGEXP_SUBSTR` ilə ifadəni yaz.
2. İstifadə etdiyin regex-in hər hissəsini izah et.

<details><summary>✅ Cavab</summary>

`REGEXP_SUBSTR(email, '[^@]+$')` `@`-dan sonrakı hissəni verir. `[^@]` `@` olmayan simvolları, `+$` isə sətir sonuna qədər olan hissəni göstərir.

Sadə hallarda `SUBSTR` + `INSTR` də işləyir, lakin regex daha az kod və daha aydın ifadədir.
</details>

**Sual 13 — Mətndəki ardıcıl boşluq simvollarını bir boşluqla necə əvəz edirsən?**

**Vəziyyət:** Ünvanlarda `Bakı    şəhəri` kimi çoxlu boşluq, tab və yeni sətir var.

**Tapşırıq:** `REGEXP_REPLACE` ilə mətni normallaşdıran ifadəni yaz.

<details><summary>✅ Cavab</summary>

`REGEXP_REPLACE(s, '\s+', ' ')` ardıcıl boş yerləri (boşluq, tab, yeni sətir) bir boşluqla əvəz edir. Mətn təmizləmə və normallaşdırma üçün çox faydalıdır.

Regex ağır əməliyyatdır, böyük cədvəldə həmin sütun üzərində indeks işləməyəcək.
</details>

**Sual 14 — `FLASHBACK TABLE ... TO TIMESTAMP` nə edir və hansı şərtlər lazımdır?**

**Vəziyyət:** Səhv `UPDATE` 15 dəqiqə əvvəl commit olunub və bütün cədvəli o vaxta qaytarmaq lazımdır.

**Tapşırıq:**
1. Əmri yaz.
2. Bunun üçün cədvəldə nə aktiv olmalıdır və hansı limit var?

<details><summary>✅ Cavab</summary>

`FLASHBACK TABLE t TO TIMESTAMP ...` cədvəli bütövlükdə əvvəlki vaxta qaytarır. Bunun üçün cədvəldə `ENABLE ROW MOVEMENT` aktiv olmalıdır və undo məlumatı (`UNDO_RETENTION` müddəti) kifayət etməlidir.

Bu, yanlış toplu dəyişikliyi geri qaytarmaq üçün ən sürətli yoldur.
</details>

**Sual 15 — `DROP TABLE` ilə silinmiş cədvəli necə bərpa edirsən?**

**Vəziyyət:** Səhvən `DROP TABLE orders` icra olundu.

**Tapşırıq:**
1. Cədvəli necə geri qaytarırsan?
2. `PURGE` ilə silinibsə nə edirsən?

<details><summary>✅ Cavab</summary>

`DROP TABLE` cədvəli silmir, recycle bin-ə köçürür. `FLASHBACK TABLE t TO BEFORE DROP` ilə bərpa olunur. Əgər `PURGE` ilə silinibsə və ya recycle bin təmizlənibsə, bərpa mümkün deyil.

Qayda: production-da əhəmiyyətli obyektləri `PURGE` ilə silməyin.
</details>

**Sual 16 — Recycle bin nədir və necə idarə olunur?**

**Vəziyyət:** Disk yeri azalıb və silinmiş cədvəllər hələ də yer tutur.

**Tapşırıq:**
1. Recycle bin-dəki obyektləri necə görürsən?
2. Onu necə təmizləyirsən?

<details><summary>✅ Cavab</summary>

`SHOW RECYCLEBIN` (və ya `USER_RECYCLEBIN` görünüşü) silinmiş obyektləri göstərir. Yer lazım olduqda `PURGE RECYCLEBIN` ilə təmizləmək olar.

Recycle bin obyektləri disk yerini tutur, ona görə monitorinq vacibdir.
</details>

**Sual 17 — Virtual sütun üzərində index yaratmaq olarmı?**

**Vəziyyət:** `annual_salary` virtual sütununa görə tez-tez axtarış edilir.

**Tapşırıq:**
1. Bu sütunda index yaratmaq olarmı?
2. Bu, function-based index ilə necə əlaqəlidir?

<details><summary>✅ Cavab</summary>

Virtual sütun üzərində indeks yaratmaq olar, bu funksional indeks kimi işləyir. Hesablanmış dəyər indeksə yazılır və sorğu həmin dəyərə görə sürətlənir.

Bu, sütun üzərində funksiya olan sorğular üçün həll yoludur və kodu sadə saxlayır.
</details>

**Sual 18 — Global temporary table-da optimizator statistikası niyə problem yaradır?**

**Vəziyyət:** Temporary cədvəldə bir sessiyada 10 sətir, digərində 1 milyon sətir olur və sorğular gah sürətli, gah çox yavaş işləyir.

**Tapşırıq:**
1. Səbəb nədir?
2. Bunu necə həll edirsən?

<details><summary>✅ Cavab</summary>

Hər sessiyada temporary table fərqli sayda sətir ola bilər, ona görə statistika bir sessiya üçün digərinə uyğun olmaya bilər. Optimizator səhv plan seçə bilər.

Həll: sessiyada `DBMS_STATS` ilə statistika toplamaq və ya dinamik statistikaya (`dynamic_sampling` hint) etibar etmək.
</details>

**Sual 19 — Mürəkkəb sorğunu başqalarının başa düşməsi üçün necə sənədləşdirirsən?**

**Vəziyyət:** 200 sətirlik analitik sorğunu komanda yoldaşına təhvil verirsən.

**Tapşırıq:** Sorğunu oxunaqlı etmək üçün üç üsul göstər.

<details><summary>✅ Cavab</summary>

Mürəkkəb analitik sorğunu üç yolla sənədləşdirmək olar: sorğunun başında qısa izah komenti, `WITH` bloklarının aydın adlandırılması və hər mərhələnin nəticəsinin nə olduğunu yazmaq.

Təqdimatda ara nəticələri göstərmək və nümunə nəticəni əl ilə yoxlamaq güvən yaradır.
</details>

**Sual 20 — Regex və JSON funksiyaları böyük cədvəldə niyə yavaşdır?**

**Vəziyyət:** `WHERE REGEXP_LIKE(...)` və `JSON_VALUE(...)` şərtli sorğu milyonlarla sətirdə çox yavaşdır.

**Tapşırıq:**
1. Yavaşlığın səbəbi nədir?
2. Bunu necə sürətləndirirsən?

<details><summary>✅ Cavab</summary>

Regex və JSON funksiyaları hər sətir üçün hesablanır və adi indeks bunları əvəz etmir. Böyük cədvəldə bu, yavaşlıq yaradır.

Həll: funksional indeks, əvvəlcədən hesablanmış virtual sütun və ya materialized view. Sorğunu mümkün qədər məhdud sətirlərə tətbiq etmək də kömək edir.
</details>
