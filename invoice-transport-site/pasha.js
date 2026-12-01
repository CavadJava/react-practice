(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  if (!$("hysForm") || !window.SalaryCalc) return;
  // Göstərilən valyuta: hesablama həmişə AZN-dədir; USD seçiləndə giriş/çıxış CBAR məzənnəsi ilə çevrilir
  let CUR = "AZN";
  const fmt2 = (n) => Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => (CUR === "USD" ? "$" + fmt2(n / CBAR_USD) : fmt2(n) + " ₼");
  // Girişlər (maaş, yığım, artım) HƏMİŞƏ manatla yazılır; valyuta seçimi yalnız nəticələri dəyişir
  const azn = (n) => fmt2(n) + " ₼";
  const inp = (id) => Math.max(0, parseFloat(($(id) || {}).value) || 0);
  // Dollar imkanları üçün (ilk render-dən əvvəl elan olunmalıdır)
  const CBAR_USD = 1.70; // Mərkəzi Bankın rəsmi USD məzənnəsi (manat dollara bağlıdır)
  let USD_DEP = null, USD_FX = null;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // pasha-life.az saytından (22.11.2026)
  const PRODUCTS = [
    { name: "Uşaqlar üçün Həyat Sığortası", url: "https://pasha-life.az/products/usaqlar-ucun-heyat-sigortasi/",
      text: "Bir dəfə 30 AZN ödəməklə 3 il müddətinə 15 000 AZN təminat: xərçəng, böyrək çatışmazlığı, iflic, orqan transplantasiyası. 18 yaşınadək." , tag: "30 ₼ · 3 il" },
    { name: "Həyata bağlan sığortası", url: "https://pasha-life.az/products/heyata-baglan-sigortasi/",
      text: "Kritik xəstəliklər (xərçəng, insult, infarkt, böyrək çatışmazlığı, iflic, şuntlama) diaqnozu zamanı birdəfəlik iri məbləğdə təminat.", tag: "Kritik xəstəlik" },
    { name: "100 Qat Sığorta", url: "https://pasha-life.az/products/100-qat-sigorta/",
      text: "10 AZN sığorta haqqı ilə 1 il müddətinə 1170 AZN təminat: əlillik (1000 AZN) və sağalmaz xəstəliklər (170 AZN).", tag: "10 ₼ · 1 il" },
    { name: "Kredit Həyat Sığortası", url: "https://pasha-life.az/products/kredit-heyat-sigortasi/",
      text: "İstehlak krediti götürənlər üçün ölüm və əlillik risklərindən könüllü sığorta — kredit öhdəliyi qorunur.", tag: "Kredit" },
    { name: "İcbari Həyat Sığortası", url: "https://pasha-life.az/products/icbari-sigorta/",
      text: "İşəgötürənlər üçün: iş yerində bədbəxt hadisə risklərinə qarşı işçilərin icbari sığortası.", tag: "İşəgötürən" },
    { name: "Korporativ Həyat Sığortası", url: "https://pasha-life.az/products/korporativ-sigorta/",
      text: "İşçiləri dünyanın istənilən yerində hadisələrdən və 20-yə qədər kritik xəstəlikdən qoruyan korporativ sığorta.", tag: "Şirkətlər" },
  ];

  function renderProducts(list) {
    $("pashaProducts").innerHTML = list.map((p) => `
    <div class="col-md-6 col-xl-4">
      <a class="product-card" href="${esc(p.url)}" target="_blank" rel="noopener">
        ${p.tag ? `<span class="product-tag">${esc(p.tag)}</span>` : ""}
        <strong>${esc(p.name)}</strong>
        <p>${esc(p.text || "")}</p>
        <span class="btn-soft align-self-start">Ətraflı bax <span class="arr">↗</span></span>
      </a>
    </div>`).join("");
  }
  renderProducts(PRODUCTS);

  /* ---------------- HYS kalkulyatoru ----------------
     Müştəri net rəqəmləri bilir, ona görə giriş net-dir:
       - Aylıq maaş (net)            → gross maaş (SalaryCalc.fromNet)
       - "Ayda nə qədər yığmaq istəyirsiniz" = maaşın nə qədər azalacağı (net)
                                     → HYS-ə yönləndirilən GROSS məbləğ (ikili axtarış)
     hys.az rəsmi kalkulyatorunun məntiqi (nəticəsi ilə yoxlanıb):
       - Yönləndirmə (GROSS): min. 50 ₼; maks. özəl 46.43%, neft-qaz/dövlət 44.93%
       - "Özünüz yığsaydınız" = məbləğ × ay × (1 − gəlir vergisi − işçi DSMF)
       - "HYS ilə" = məbləğ × ay + işəgötürən DSMF payı (+ xalis gəlirlilik)
     Rəsmi kalkulyator yaşa görə həyat sığortası xərcini də nəzərə alır – o düstur açıq deyil. */
  // Ehtiyat dəyərlər; data/pasha.json (gündəlik job) yüklənəndə yenilənir
  let MIN_FEE = 50;
  let MAX_PCT = { private: 46.43, state: 44.93 };
  let syncing = false;

  const opts = () => ({ sector: $("hysSector").value, year: 2026, main: true });

  // Gross yönləndirmə C olduqda net maaş nə qədər azalır
  const netDrop = (gross, C, o) =>
    window.SalaryCalc.fromGross(gross, o).net - window.SalaryCalc.fromGross(Math.max(0, gross - C), o).net;

  // İstənilən net azalmaya uyğun gross yönləndirmə
  function grossForDrop(gross, drop, o) {
    let lo = 0, hi = gross;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (netDrop(gross, mid, o) < drop) lo = mid; else hi = mid;
    }
    // Yuxarı yuvarlaqlaşdır ki, maaşdan azalma daxil edilən məbləğdən az olmasın (500 → 499.99 olmasın)
    let c = Math.ceil(hi * 100) / 100;
    if (netDrop(gross, c, o) < drop - 0.004) c = Math.round((c + 0.01) * 100) / 100;
    return c;
  }

  // Digər tablar (məs. "Pulumu harada saxlayım?") üçün DOM-dan asılı olmayan HYS hesablaması
  window.HysCalc = {
    simulate(net, sector, save, years) {
      const o = { sector, year: 2026, main: true };
      const gross = net > 0 ? window.SalaryCalc.fromNet(net, o).gross : 0;
      const maxFee = Math.round(gross * MAX_PCT[sector]) / 100;
      if (gross <= 0) return { ok: false, err: "Maaşı daxil edin." };
      if (maxFee < MIN_FEE) return { ok: false, err: "Bu maaşla HYS-ə qoşulmaq mümkün deyil." };
      const C = Math.min(maxFee, Math.max(MIN_FEE, grossForDrop(gross, save, o)));
      const full = window.SalaryCalc.fromGross(gross, o);
      const rest = window.SalaryCalc.fromGross(gross - C, o);
      const er = (r) => r.employer.find(([k]) => k === "DSMF (sosial sığorta)")[1];
      const months = years * 12;
      const monthlyIn = C + (er(full) - er(rest));
      return { ok: true, gross, C, drop: full.net - rest.net, monthlyIn, months, total: monthlyIn * months };
    },
  };

  function limits() {
    const o = opts();
    const net = inp("hysNet");
    const gross = net > 0 ? window.SalaryCalc.fromNet(net, o).gross : 0;
    const maxPct = MAX_PCT[o.sector];
    const maxFee = Math.round(gross * maxPct) / 100;
    return { o, net, gross, maxPct, maxFee,
      minSave: gross > 0 ? netDrop(gross, MIN_FEE, o) : 0,
      maxSave: gross > 0 ? netDrop(gross, maxFee, o) : 0 };
  }

  function compute() {
    const L = limits();
    const { o, gross, maxFee } = L;
    const years = Math.max(3, Math.min(30, parseInt($("hysYears").value, 10) || 3));
    const yieldPct = Math.max(0, parseFloat($("hysYield").value) || 0);
    const months = years * 12;
    let save = saveAzn();

    let err = "", blocked = false;
    if (L.net <= 0) { err = "Maaşınızı daxil edin."; blocked = true; }
    else if (maxFee < MIN_FEE) { err = "Bu maaşla HYS-ə qoşulmaq mümkün deyil (minimum yönləndirmə 50 ₼ gross-dur)."; blocked = true; }
    else if (save < L.minSave - 0.005) { err = `Ən azı ayda ${money(L.minSave)} yığmaq olar.`; blocked = true; }
    else if (save > L.maxSave + 0.005) { err = `Bu maaşla ayda maksimum ${money(L.maxSave)} yığmaq olar — hesablama bu məbləğlə aparılır.`; save = L.maxSave; }

    const full = window.SalaryCalc.fromGross(gross, o);
    const emp = (r, n) => r.employee.find(([k]) => k === n)[1];
    const er = (r, n) => r.employer.find(([k]) => k === n)[1];

    // Artım planı: "N-ci ildən başlayaraq aylıq məbləği +X ₼ artır"
    const incAmt = inp("hysInc");
    const incFrom = Math.max(2, parseInt(($("hysIncFrom") || {}).value, 10) || 3);

    // Bir il üçün: maaşdan azalan net → gross yönləndirmə və marjinal tutulmalar
    const segment = (drop) => {
      const d = Math.min(drop, L.maxSave);
      const C = blocked ? 0 : Math.min(maxFee, Math.max(MIN_FEE, grossForDrop(gross, d, o)));
      const rest = window.SalaryCalc.fromGross(Math.max(0, gross - C), o);
      return {
        C, rest, capped: drop > L.maxSave + 0.005,
        netDrop: full.net - rest.net,
        tax: emp(full, "Gəlir vergisi") - emp(rest, "Gəlir vergisi"),
        ssEmp: emp(full, "DSMF (sosial sığorta)") - emp(rest, "DSMF (sosial sığorta)"),
        ssEr: er(full, "DSMF (sosial sığorta)") - er(rest, "DSMF (sosial sığorta)"),
      };
    };

    // İl-il hesablama; gəlirlilik aylıq mürəkkəb
    const i = yieldPct / 100 / 12;
    let fv = 0, contributed = 0, employerSs = 0, taxSaved = 0, ssEmpSaved = 0, selfSave = 0;
    const yearly = [];
    for (let y = 1; y <= years; y++) {
      const s = segment(save + (incAmt && y >= incFrom ? incAmt : 0));
      const monthlyIn = s.C + s.ssEr;
      for (let m = 0; m < 12; m++) fv = (fv + monthlyIn) * (1 + i);
      contributed += s.C * 12; employerSs += s.ssEr * 12;
      taxSaved += s.tax * 12; ssEmpSaved += s.ssEmp * 12; selfSave += s.netDrop * 12;
      yearly.push({ year: y, drop: s.netDrop, monthlyIn, C: s.C, capped: s.capped, balance: fv });
    }
    if (incAmt && yearly.some((y) => y.capped)) err = err || `Artımdan sonra məbləğ bu maaş üçün maksimumu (${azn(L.maxSave)}) keçir — həmin illər maksimumla hesablanır.`;

    const first = segment(save);
    return { ...L, C: first.C, save: first.netDrop, monthlyIn: first.C + first.ssEr, err, blocked, years, months, yieldPct,
      contributed, employerSs, yieldEarned: fv - contributed - employerSs, taxSaved, ssEmpSaved,
      total: fv, selfSave, full, rest: first.rest, sector: o.sector, yearly, incAmt, incFrom };
  }

  // Yığım sahəsi seçilmiş valyutadadır (hys.az kimi: maaş həmişə AZN, premium məbləği valyutaya görə).
  // Daxili hesablama AZN-dədir; USD-də yazılan məbləğ CBAR məzənnəsi ilə manata çevrilir.
  const toAzn = (v) => (CUR === "USD" ? v * CBAR_USD : v);
  const fromAzn = (v) => Math.round((CUR === "USD" ? v / CBAR_USD : v) * 100) / 100;
  const saveAzn = () => Math.round(toAzn(inp("hysSave")) * 100) / 100;

  function render(source) {
    // Məbləğ ↔ sürüşdürmə sinxronlaşdırması (sürüşdürmə: minimumdan maksimuma)
    if (!syncing) {
      syncing = true;
      const L = limits();
      const span = Math.max(0, L.maxSave - L.minSave);
      if (source === "hysSaveRange") {
        $("hysSave").value = fromAzn(Math.round(L.minSave + span * (parseFloat($("hysSaveRange").value) || 0) / 100));
      } else if (span > 0) {
        $("hysSaveRange").value = Math.max(0, Math.min(100, ((saveAzn() - L.minSave) / span) * 100));
      }
      syncing = false;
    }

    const r = compute();
    // Limitdən yuxarı yazılıbsa sahədə hesablanan (limit) məbləğ görünsün
    if (!r.blocked && Math.abs(r.save - saveAzn()) > 0.005) $("hysSave").value = fromAzn(r.save);
    $("hysErr").textContent = r.err;
    if (r.blocked) {
      $("hysTotal").textContent = "—";
      $("hysSub").textContent = "Hesablama üçün məlumatları düzgün daxil edin";
      $("hysTable").innerHTML = "";
      $("hysCompare").innerHTML = "";
      $("hysConv").innerHTML = "";
      return;
    }

    // Sadə izah: müştəri gross-u bilmir, biz göstəririk
    $("hysConv").innerHTML = `
      <div><span>Maaşınızdan ayda azalacaq</span><strong>${money(r.save)}</strong></div>
      <div><span>HYS hesabınıza ayda yığılacaq</span><strong class="text-success">${money(r.monthlyIn)}</strong></div>
      <details class="btn-details">
        <summary>Bu necə hesablanır?</summary>
        <p>Sizin gross (vergidən əvvəlki) maaşınız ≈ <b>${money(r.gross)}</b>. Gross-dan <b>${money(r.C)}</b> HYS-ə yönləndirilir —
        bu məbləğdən gəlir vergisi və DSMF tutulmur, işəgötürənin DSMF payı (<b>${money(r.monthlyIn - r.C)}</b>) da hesabınıza köçür.
        Ona görə maaşınız cəmi ${money(r.save)} azalır, hesabınıza isə ${money(r.monthlyIn)} yığılır.</p>
      </details>`;

    const gain = r.total - r.selfSave;
    // Artım planının qısa mətni
    const last = r.yearly[r.yearly.length - 1];
    const hasInc = r.incAmt > 0 && r.incFrom <= r.years && Math.abs(last.drop - r.save) > 0.5;
    const plan = hasInc
      ? `ilk ${r.incFrom - 1} il ayda ${azn(r.save)}, ${r.incFrom}-cü ildən ayda ${azn(last.drop)}`
      : `ayda ${azn(r.save)} yığmaqla`;
    $("hysIncText").textContent = hasInc
      ? `Plan: ${plan}.`
      : "Məs.: ilk 2 il ayda 500 ₼, 3-cü ildən +500 ₼ → ayda 1000 ₼.";
    const gainPct = r.selfSave > 0 ? (r.total / r.selfSave - 1) * 100 : 0;
    const monthlyGain = gain / r.months;
    const selfW = r.total > 0 ? (r.selfSave / r.total) * 100 : 0;

    // Müştərini cəlb edən müqayisə bloku
    $("hysCompare").innerHTML = `
      <div class="hys-alert" role="status">
        <span class="hys-alert-ico">💰</span>
        <div>
          <strong>HYS ilə ${r.years} ildə +${money(gain)} əlavə qazanırsınız</strong>
          <span>Eyni pulu özünüz yığmaqdan ${gainPct.toFixed(1)}% çox. Hər ay gecikmə ≈ ${money(monthlyGain)} itki deməkdir.</span>
        </div>
      </div>
      <div class="hys-vs">
        <div class="hys-col self">
          <small>Özünüz yığsanız</small>
          <strong>${money(r.selfSave)}</strong>
          <div class="hys-bar"><span style="width:${selfW.toFixed(1)}%"></span></div>
          <ul>
            <li>${plan}</li>
            <li>${r.years} il ərzində cəmi = ${money(r.selfSave)}</li>
            <li>Dövlətdən əlavə: ${money(0)}</li>
            <li>Həyat sığortası: yoxdur</li>
          </ul>
        </div>
        <div class="hys-col hys">
          <small>İndi HYS ilə yığsanız</small>
          <strong>${money(r.total)}</strong>
          <div class="hys-bar"><span style="width:100%"></span></div>
          <ul>
            <li>Maaşınız ayda azalır: ${hasInc ? `${money(r.save)} → ${money(last.drop)}` : money(r.save)}</li>
            <li>Hesabınıza ayda yığılır: ${hasInc ? `${money(r.monthlyIn)} → ${money(last.monthlyIn)}` : money(r.monthlyIn)} ✓</li>
            <li>Vergi güzəşti + işəgötürən payı: +${money(gain)} ✓</li>
            <li>Həyat sığortası: ${r.years} il ✓</li>
          </ul>
        </div>
      </div>
      <div class="hys-cta">
        <a class="btn btn-success btn-lg" href="https://hys.az/onlineapp/" target="_blank" rel="noopener">İndi qoşul — onlayn müraciət ↗</a>
        <span>Ayda ${money(r.minSave)}-dan başlamaq olar · istənilən vaxt məbləği azaltmaq və ya dondurmaq mümkündür</span>
      </div>
      ${usdPanel(r)}`;

    $("hysTotal").textContent = money(r.total);
    $("hysSub").textContent = `${r.years} il sonra · ${plan}`;

    const row = (n, v, cls = "") => `<tr class="${cls}"><td class="small">${n}</td><td class="text-end">${money(v)}</td></tr>`;
    // İllər üzrə cədvəl (artım planı olanda xüsusilə faydalıdır)
    const yearRows = `<tr class="sal-group"><td colspan="2">İllər üzrə</td></tr>` + r.yearly.map((y) =>
      `<tr><td class="small">${y.year}-ci il · maaşdan ayda ${money(y.drop)} → hesaba ${money(y.monthlyIn)}</td><td class="text-end">${money(y.balance)}</td></tr>`).join("");
    $("hysTable").innerHTML = yearRows +
      `<tr class="sal-group"><td colspan="2">Ətraflı hesablama (gross)</td></tr>` +
      row(hasInc ? "HYS-ə yönləndirilən gross (cəmi)" : `HYS-ə yönləndirilən gross (${money(r.C)} × ${r.months} ay)`, r.contributed) +
      row(`İşəgötürənin DSMF payı (${r.C > 0 ? ((r.employerSs / r.contributed) * 100).toFixed(1) : 0}%, hesabınıza köçür)`, r.employerSs) +
      (r.yieldPct ? row(`Xalis gəlirlilik (${r.yieldPct}% illik)`, r.yieldEarned) : "") +
      row("<strong>HYS ilə cəmi</strong>", r.total, "sal-sum") +
      row(`Tutulmayan gəlir vergisi (${r.C > 0 ? ((r.taxSaved / r.contributed) * 100).toFixed(1) : 0}%)`, r.taxSaved) +
      row(`Tutulmayan işçi DSMF (${r.C > 0 ? ((r.ssEmpSaved / r.contributed) * 100).toFixed(1) : 0}%)`, r.ssEmpSaved) +      `<tr class="sal-group"><td colspan="2">Aylıq maaşınız (əlinizə)</td></tr>` +
      row("İndi", r.full.net) +
      row("HYS ilə", r.rest.net) +
      (hasInc ? row(`HYS ilə (${r.incFrom}-cü ildən)`, r.full.net - last.drop) : "");
    $("hysFoot").textContent = `${r.sector === "state" ? "Dövlət / neft-qaz" : "Özəl"} sektor · gross maaş ≈ ${money(r.gross)} · 2026 vergi qaydaları · rəsmi kalkulyator yaşa görə sığorta xərcini də hesablayır, nəticə bir qədər fərqlənə bilər`;
  }

  // Valyuta dəyişəndə sahələrdəki rəqəmləri də çevir (məna eyni qalsın: 3500 ₼ ↔ $2059)
  // Valyuta seçimi yalnız nəticələrin göstərilməsini dəyişir (girişlər manatda qalır)
  // USD seçiləndə yığım sahəsindəki məbləğ dollara çevrilir (eyni dəyər: 170 ₼ ↔ $100), sahə və simvol dəyişir
  function switchCur(next) {
    if (next === CUR) return;
    const azn = saveAzn();
    CUR = next;
    $("hysSave").value = fromAzn(azn);
    $("hysSave").step = next === "USD" ? "1" : "10";
    $("hysSaveSym").textContent = next === "USD" ? "$" : "₼";
    $("hysSave").setAttribute("aria-label", next === "USD" ? "Ayda yığılacaq məbləğ (dollar)" : "Ayda yığılacaq məbləğ (manat)");
  }

  $("hysForm").addEventListener("input", (e) => {
    if (e.target.name === "hysCur") switchCur(e.target.value);
    render(e.target.id);
  });
  $("hysForm").addEventListener("submit", (e) => e.preventDefault());
  render("hysSave");

  /* ---------- 💵 Dollarla imkanlar ----------
     hys.az: yığılmış məbləği ayda bir dəfə Mərkəzi Bankın məzənnəsi ilə komissiyasız dollara
     konvertasiya etmək olar. Müqayisə: eyni pulu hər ay bankda dollara çevirib dollar depozitində saxlamaq. */
  function usd(n) { return "$" + Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }

  function usdPanel(r) {
    const hysUsd = r.total / CBAR_USD;
    let alt = "";
    if (USD_DEP && USD_FX) {
      // Hər ay maaşdan azalan məbləği bankda dollara çevirib dollar depozitinə qoymaq (faizdən 10% vergi)
      const i = USD_DEP.end / 100 / 12;
      let bal = 0;
      // Hər ay maaşdan azalan məbləğ (artım planı ilə il-il dəyişir)
      for (const y of r.yearly) for (let m = 0; m < 12; m++) { bal += y.drop / USD_FX.sell; const int = bal * i; bal += int * 0.9; }
      const diff = hysUsd - bal;
      alt = `
        <div class="usd-row">
          <span>💲 Eyni pulu bankda dollar depozitində saxlasanız<small>${esc(USD_DEP.bank)} · ildə ${USD_DEP.end}% · hər ay ${USD_FX.sell.toFixed(4)} məzənnə ilə alış</small></span>
          <strong>${usd(bal)}</strong>
        </div>
        <div class="usd-verdict">${diff >= 0 ? "▲" : "▼"} HYS dollarla <b>${usd(Math.abs(diff))}</b> ${diff >= 0 ? "çox" : "az"} qazandırır</div>`;
    }
    return `
      <div class="usd-panel">
        <div class="usd-head"><strong>💵 Dollarla imkanlar</strong><span class="cat-badge">1 $ = ${CBAR_USD.toFixed(2)} ₼</span></div>
        <div class="usd-row">
          <span>🛡️ HYS yığımınız dollarla<small>${r.years} ildən sonra · ayda ${usd(r.monthlyIn / CBAR_USD)} yığılır</small></span>
          <strong class="text-success">${usd(hysUsd)}</strong>
        </div>
        ${alt}
        <p class="usd-note">Yığılmış məbləği ayda bir dəfə Şəxsi kabinetdən Mərkəzi Bankın məzənnəsi ilə <b>komissiyasız</b> dollara çevirmək olar (hys.az). Dollar depozitində isə bank alış-satış fərqi və faiz gəlirindən 10% vergi var.</p>
      </div>`;
  }

  const loadJson = (u) => fetch(u, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  Promise.all([loadJson("data/deposits.json"), loadJson("data/banks.json")]).then(([d, b]) => {
    if (d && Array.isArray(d.items)) USD_DEP = d.items.filter((x) => x.cur === "USD" && x.end != null).sort((a, z) => z.end - a.end)[0] || null;
    if (b && b.fx) {
      const list = Object.entries(b.fx).filter(([, f]) => f.USD && f.USD[1]);
      if (list.length) { const best = list.reduce((a, z) => (z[1].USD[1] < a[1].USD[1] ? z : a)); USD_FX = { sell: best[1].USD[1], bank: best[0] }; }
    }
    render("hysSave");
  });

  /* ---------- Gündəlik job-un məlumatı: data/pasha.json ---------- */
  fetch("data/pasha.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((d) => {
      if (d.hys) {
        if (d.hys.minFee > 0) MIN_FEE = d.hys.minFee;
        if (d.hys.maxPct && d.hys.maxPct.private > 0 && d.hys.maxPct.state > 0) MAX_PCT = d.hys.maxPct;
        render("hysSave");
      }
      if (Array.isArray(d.products) && d.products.length) {
        // Saytdakı aktual siyahı əsasdır; bizim qısa təsvirlər URL-ə görə birləşdirilir
        const curated = new Map(PRODUCTS.map((p) => [p.url, p]));
        const list = d.products
          .filter((p) => !/\/products\/hys\//.test(p.url)) // HYS yuxarıda kalkulyator kimi var
          .map((p) => ({ ...p, ...(curated.get(p.url) || { text: p.description, tag: p.amounts?.[0] || "" }), name: p.name }));
        renderProducts(list);
      }
      if (d.updated) {
        const when = new Date(d.updated).toLocaleString("az-AZ", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
        const badge = $("pashaUpdated");
        if (badge) badge.textContent = `Yeniləndi: ${when} · hys.az, pasha-life.az`;
      }
    })
    .catch(() => { /* fayl yoxdursa daxili ehtiyat məlumat göstərilir */ });
})();
