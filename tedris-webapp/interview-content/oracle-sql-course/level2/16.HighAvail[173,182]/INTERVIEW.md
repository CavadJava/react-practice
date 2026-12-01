# Modul 16 — Interview Hazırlığı (Yüksək əlçatanlıq və Cloud)

Mövzular: RAC, Data Guard, GoldenGate (anlayış), RTO/RPO, failover və switchover, backup strategiyası, Oracle Cloud (anlayış). Səviyyə 2.

---

## Sual 1 — RTO və RPO nədir?

> **Interviewer:** "RTO və RPO nədir? Bir bankın sistemi üçün hansı dəyərlər uyğundur və niyə?"

### 📖 Oxu və başa düş
- **RPO** (Recovery Point Objective): itirilə bilən məlumatın maksimal vaxtı (məsələn 5 dəqiqə).
- **RTO** (Recovery Time Objective): sistemin dayanmadan sonra bərpa olunmalı maksimal vaxtı (məsələn 15 dəqiqə).
- Bank üçün RPO adətən saniyə və ya sıfıra yaxın olur (sinxron replikasiya), çünki hər əməliyyat vacibdir.

### 🧩 Məsələ
Üç sistem üçün (ödəniş, hesabat, arxiv) RTO və RPO təklif edin və əsaslandırın.

### ✍️ Öz cavabın
```
-- bura yaz


```

<details>
<summary>💡 Kömək</summary>

- Ödəniş üçün sıfıra yaxın RPO, qısa RTO.
- Arxiv üçün uzun RTO və RPO qəbul oluna bilər.

</details>

<details>
<summary>✅ Həll</summary>

| Sistem | RPO | RTO | Səbəb |
|---|---|---|---|
| Ödəniş | 0 (sinxron Data Guard) | 5 dəq (failover) | Hər əməliyyat itməməlidir, dayanma müştəri itkisidir |
| Hesabat | 1 saat | 4 saat | Məlumat gecikə bilər, dayanma kritik deyil |
| Arxiv | 24 saat | 48 saat | Nadir istifadə, maliyyə təsiri azdır |

Qeyd: RPO və RTO-nun dəyəri xərclə düz mütənasibdir. Sıfır RPO daha bahalı replikasiya tələb edir, buna görə biznes qərarı verilir.

</details>

---

## Sual 2 — Data Guard-da switchover ilə failover arasında fərq nədir?

> **Interviewer:** "Primary və standby arasında fərq nədir? Switchover ilə failover necə fərqlənir?"

<details>
<summary>✅ Cavab</summary>

- **Primary** oxu-yazı verilənlər bazasıdır, **standby** onun kopyasıdır.
- **Switchover** planlı rol dəyişikliyidir: primary standby olur, standby primary olur. Məlumat itmir.
- **Failover** primary əlçatmaz olduqda standby-ın primary olmasıdır. Bəzi hallarda son məlumat itə bilər (asinxron rejimdə).

Interview üçün: switchover təcrübə və baxım üçündür, failover fövqəladə haldır.

</details>

---

## Sual 3 — RAC nədir və hansı problemi həll edir?

> **Interviewer:** "Oracle RAC ilə Data Guard fərqi nədir? RAC hansı problemi həll edir?"

<details>
<summary>✅ Cavab</summary>

- **RAC** (Real Application Clusters) bir verilənlər bazasını bir neçə serverdən (instance) eyni anda istifadə etməyə imkan verir. Məqsəd yüksək əlçatanlıq və horizontal miqyaslamadır. Bütün node-lar eyni datafile-ları paylaşır.
- **Data Guard** ayrı-ayrı serverdə məlumatın kopyasını saxlayır. Məqsəd fəlakətdən qorunma və bərpadır.

RAC bir node düşəndə digərləri işləməyə davam edir (hardware xətası üçün). Data Guard isə bütün saytın itməsi halı üçündür. Adətən ikisi birlikdə istifadə olunur.

</details>

---

## Sual 4 — Cloud-da məsuliyyət provayder ilə müştəri arasında necə bölünür?

> Oracle Cloud-da (və ya hər hansı managed database-də) hansı işləri siz, hansını provayder görür?

<details>
<summary>✅ Cavab</summary>

Managed xidmətdə provayder hardware, OS yamaqları, əsas backup və bəzi HA mexanizmlərini idarə edir. Müştəri isə sxem dizaynı, SQL performansı, istifadəçi icazələri, tətbiq məntiqi və öz backup/recovery testlərini görür.

Qayda: provayder "infrastrukturu" qorusa da, məlumatın düzgünlüyü və icazə siyasəti sizin məsuliyyətinizdədir. Yalnız "cloud-dadır, təhlükəsizdir" demək səhvdir.

</details>

---

## Əlavə suallar (5–20)

**Sual 5 — Maximum Availability.** Data Guard rejimləri arasında fərq?
<details><summary>✅ Cavab</summary>Maximum Protection (sıfır itki, primary dayanır), Maximum Availability (sinxron, failover olur), Maximum Performance (asinxron, itki mümkün).</details>

**Sual 6 — Active Data Guard.** Standby-da oxu sorğusu mümkündürmü?
<details><summary>✅ Cavab</summary>Bəli, Active Data Guard lisenziyası ilə standby açıq oxu rejimində hesabat üçün istifadə olunur.</details>

**Sual 7 — Redo transport.** Redo necə standby-a göndərilir?
<details><summary>✅ Cavab</summary>LGWR və ya ARCH prosesi ilə, şəbəkə üzərindən. Sinxron və asinxron rejimdə fərqli gecikmə var.</details>

**Sual 8 — Gap.** Archive gap nədir?
<details><summary>✅ Cavab</summary>Standby-da olmayan arxiv log-ları. Şəbəkə kəsilməsindən sonra yaranır və avtomatik düzəlir, əgər log-lar mövcuddursa.</details>

**Sual 9 — Fast-Start Failover.** Nə edir?
<details><summary>✅ Cavab</summary>Observer primary-nin əlçatmazlığını aşkar edib standby-ı avtomatik primary edir.</details>

**Sual 10 — RAC interconnect.** RAC node-ları arasında nə əlaqə var?
<details><summary>✅ Cavab</summary>Yüksək sürətli şəbəkə (interconnect), cache fusion və kilidlər üçün istifadə olunur.</details>

**Sual 11 — Cache Fusion.** Nə üçündür?
<details><summary>✅ Cavab</summary>Node-lar arasında bloku diskə yazmadan birbaşa ötürmək üçün.</details>

**Sual 12 — Service.** RAC-da service nə üçündür?
<details><summary>✅ Cavab</summary>Tətbiqləri node-lara yönləndirmək, yük balansı və failover üçün məntiqi ad.</details>

**Sual 13 — Load balancing.** Client load balancing nə edir?
<details><summary>✅ Cavab</summary>Bağlantıları node-lar arasında paylayır. Tns və ya SCAN ilə konfiqurasiya olunur.</details>

**Sual 14 — SCAN.** SCAN listener nə üçündür?
<details><summary>✅ Cavab</summary>RAC üçün bir ad, node dəyişəndə bağlantı ünvanı sabit qalır.</details>

**Sual 15 — Backup strategiyası.** Cloud-da backup üçün hansı prinsiplər?
<details><summary>✅ Cavab</summary>3-2-1 qaydası (3 nüsxə, 2 müxtəlif media, 1 kənar). Regular restore testi.</details>

**Sual 16 — Yenidən bərpa testi.** Backup-ın düzgünlüyünü necə yoxlayırsınız?
<details><summary>✅ Cavab</summary>Müntəzəm restore testi ayrı mühitdə. Yalnız backup-ın olması kifayət deyil.</details>

**Sual 17 — Rolling upgrade.** RAC-da patch necə tətbiq olunur?
<details><summary>✅ Cavab</summary>Node-lar bir-bir yenilənir, digərləri işləməyə davam edir. Bu, downtime-ı azaldır.</details>

**Sual 18 — Cloud məsuliyyəti.** Managed DB-də backup kimə aiddir?
<details><summary>✅ Cavab</summary>Provayder əsas backup-ı idarə edir, lakin müştəri retention siyasəti və restore testini tənzimləməlidir.</details>

**Sual 19 — Scaling.** Oxu yükü artanda nə edərdiniz?
<details><summary>✅ Cavab</summary>Read replica (Active Data Guard) və ya RAC node əlavə etmək, sorğuları oxu/yaz ayırmaq.</details>

**Sual 20 — Monitorinq.** Yüksək əlçatanlıq sistemində hansı göstəriciləri izləyərdiniz?
<details><summary>✅ Cavab</summary>Redo gap, standby gecikmə, node statusu, interconnect gecikməsi, backup uğuru, disk dolması.</details>

### Tez təkrar
| Mövzu | Bir cümlə |
|---|---|
| RPO | İtirilə bilən məlumat vaxtı |
| RTO | Bərpa üçün maksimal dayanma |
| Switchover | Planlı rol dəyişikliyi |
| Failover | Fövqəladə, bəzən məlumat itkisi |
| RAC | Bir DB, bir neçə node, yüksək əlçatanlıq |
| Data Guard | Ayrı serverdə kopya, fəlakət bərpası |
