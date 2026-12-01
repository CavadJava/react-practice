(function () {
  "use strict";

  // Təxmini məzənnə (1 $ = ₼)
  const USD_AZN = 1.70;
  // Yaş "cari il − buraxılış ili" kimi hesablanır
  const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());

  const PRICE = {
    copartGate: 79,     // $
    copartEnv: 10,      // $
    iaaiGate: 150,      // ₼ (təxmini)
    storagePerDay: 15,  // ₼
    freeDays: 5,
    auctionToPort: 400, // ₼
    insPct: 0.015,
    insMin: 80,         // ₼
    vat: 18,
    transit: 100,       // ₼
  };

  /* ---------- Azərbaycan gömrük ödənişləri — 2026 qaydaları ----------
     Rüsum (8703): hər sm³ üçün $; "işlənmiş" — istehsal tarixindən 1 il və çox keçib.
     Elektrik: 3 ilədək 0%, 3 ildən köhnə — gömrük dəyərinin 15%-i.
     Aksiz: Vergi Məcəlləsi (taxes.gov.az, 2026 buklet); 7 ildən köhnə: benzin ×1.5, dizel ×2.
     ƏDV: (gömrük dəyəri + rüsum + aksiz) × 18% — 1 yanvar 2026-dan hibrid və elektrikə də.
     Utilizasiya: NK-nın 31.01.2024 tarixli 61 nömrəli qərarı — 4–7 il 400 ₼, 7 il və çox 700 ₼. */
  const FUEL_LABEL = { ev: "Elektrik", petrol: "Benzin", diesel: "Dizel", hybrid: "Hibrid", phev: "Plug-in hibrid" };
  const DUTY_USD = { newSmall: 0.40, newBig: 0.70, usedSmall: 0.70, usedBig: 1.20 };
  const SMALL_CC = 1500;
  const EV_FREE_AGE = 3;  // bundan gənc elektromobil rüsumdan azaddır
  const EV_DUTY_PCT = 15;
  // [yuxarı sərhəd sm³, baza ₼, hər sm³ ₼ — 3 ilədək | baza ₼, hər sm³ ₼ — 3 ildən köhnə]
  const EXCISE = [
    [2000, 0, 0.3, 0, 0.3],
    [3000, 600, 5, 600, 5],
    [4000, 5600, 13, 5600, 15],
    [5000, 18600, 35, 20600, 40],
    [Infinity, 53600, 70, 60600, 80],
  ];
  const RULE_NOTE = {
    ev: "Elektrik: 3 ilədək gömrük rüsumu 0%, daha köhnə — gömrük dəyərinin 15%-i. Aksiz yoxdur. ƏDV güzəşti 2026-da bitib — 18% tutulur.",
    petrol: "Benzin: rüsum hər sm³ üçün 0.40–1.20 $ (yeni və ya işlənmiş, 1500 sm³ sərhədi), aksiz mühərrik həcminə görə — 7 ildən köhnəyə ×1.5. Üstəgəl ƏDV 18%.",
    diesel: "Dizel: rüsum benzinli ilə eynidir (0.40–1.20 $ / sm³), amma 7 ildən köhnə maşında aksiz ×2 artırılır. Üstəgəl ƏDV 18%.",
    hybrid: "Hibrid: benzinli kimi hesablanır — rüsum və aksiz mühərrik həcminə görə. ƏDV güzəşti 2026-da bitib — 18% tutulur.",
    phev: "Plug-in hibrid: adi hibrid kimi — rüsum və aksiz benzin mühərrikinin həcminə görə, ƏDV 18%.",
  };

  function dutyOf(fuel, cc, age, value) {
    if (fuel === "ev") {
      return age < EV_FREE_AGE
        ? { amount: 0, label: "0%", text: `elektrik, ${EV_FREE_AGE} ilədək — rüsumdan azaddır` }
        : { amount: value * EV_DUTY_PCT / 100, label: `${EV_DUTY_PCT}%`, text: `gömrük dəyərinin ${EV_DUTY_PCT}%-i (elektrik, ${EV_FREE_AGE} ildən köhnə)` };
    }
    if (cc <= 0) return { amount: 0, label: "—", text: "mühərrik həcmini yazın" };
    const used = age >= 1;
    const big = cc > SMALL_CC;
    const rate = DUTY_USD[(used ? "used" : "new") + (big ? "Big" : "Small")];
    return {
      amount: cc * rate * USD_AZN,
      label: `${rate.toFixed(2)} $/sm³`,
      text: `${cc} sm³ × ${rate.toFixed(2)} $ (${used ? "işlənmiş" : "yeni"}, ${big ? "1500 sm³-dən çox" : "1500 sm³-dək"})`,
    };
  }

  function exciseOf(fuel, cc, age) {
    if (fuel === "ev") return { amount: 0, text: "" };
    if (cc <= 0) return { amount: 0, text: "mühərrik həcmini yazın" };
    const old = age >= 3; // 3000 sm³-dən böyük mühərriklərdə ayrıca dərəcə
    let from = 0, base = 0, text = "";
    for (const [to, b, r, bOld, rOld] of EXCISE) {
      if (cc <= to) {
        const b0 = old ? bOld : b, r0 = old ? rOld : r;
        base = b0 + (cc - from) * r0;
        text = b0 ? `${b0} ₼ + ${cc - from} sm³ × ${r0} ₼` : `${cc} sm³ × ${r0.toFixed(2)} ₼`;
        break;
      }
      from = to;
    }
    const k = age >= 7 ? (fuel === "diesel" ? 2 : 1.5) : 1;
    if (k > 1) text += ` × ${k} (7 ildən köhnə${fuel === "diesel" ? ", dizel" : ""})`;
    return { amount: base * k, text };
  }

  const utilFee = (age) => (age >= 7 ? 700 : age >= 4 ? 400 : 0);

  const $ = (id) => document.getElementById(id);
  const money = (n) => Number(n || 0).toFixed(2) + " ₼";
  // Qəpiyə yuvarlaqlaşdırma, yarım qəpik yuxarı: 2193.165 → 2193.17. Təkcə toFixed(2) ikilik kəsrə görə bunu
  // "2193.16" edir, müqayisə tabı isə "…17" — iki tabda 1 qəpik fərq çıxırdı. Hər sətir bir dəfə yuvarlanır, cəmlər ondan toplanır
  const r2 = (n) => Math.round(Number(((Number(n) || 0) * 100).toFixed(6))) / 100;
  // Sahədən rəqəm oxuyur, mənfi və boş dəyərləri 0 qəbul edir
  const val = (id) => {
    const v = parseFloat($(id).value);
    return isFinite(v) && v > 0 ? v : 0;
  };

  // Copart – qeyri-lisenziyalı alıcı, təmiz title, standart avtomobil
  // [alt sərhəd $, Secured $, Unsecured $] (ebayfeescalculator.com, 2024 tarixli)
  const COPART_BUYER = [
    [0, 25.00, 27.50], [50, 45.00, 50.00], [100, 80.00, 90.00], [200, 120.00, 135.00],
    [300, 120.00, 137.50], [350, 120.00, 140.00], [400, 160.00, 182.50], [450, 160.00, 185.00],
    [500, 185.00, 212.50], [550, 185.00, 215.00], [600, 210.00, 245.00], [700, 230.00, 270.00],
    [800, 250.00, 295.00], [900, 275.00, 325.00], [1000, 325.00, 385.00], [1200, 350.00, 415.00],
    [1300, 365.00, 435.00], [1400, 380.00, 455.00], [1500, 390.00, 470.00], [1600, 410.00, 495.00],
    [1700, 420.00, 510.00], [1800, 440.00, 540.00], [2000, 470.00, 590.00], [2400, 480.00, 605.00],
    [2500, 500.00, 650.00], [3000, 600.00, 775.00], [3500, 675.00, 875.00], [4000, 710.00, 935.00],
    [4500, 750.00, 1000.00], [5000, 750.00, 1000.00], [5500, 750.00, 1000.00], [6000, 800.00, 1050.00],
    [6500, 800.00, 1050.00], [7000, 800.00, 1050.00], [7500, 815.00, 1065.00], [8000, 840.00, 1090.00],
    [8500, 840.00, 1090.00], [9000, 840.00, 1090.00], [10000, 850.00, 1200.00], [10500, 850.00, 1200.00],
    [11000, 850.00, 1200.00], [11500, 850.00, 1200.00], [12000, 850.00, 1200.00], [12500, 850.00, 1200.00],
  ];

  // Virtual bid haqqı – Pre-Bid [alt sərhəd $, fee $]
  const COPART_VIRTUAL_PREBID = [
    [0, 0], [100, 39], [500, 49], [1000, 69], [1500, 79],
    [2000, 89], [4000, 99], [6000, 119], [8000, 129],
  ];

  function lookup(table, usd) {
    let found = table[0];
    for (const row of table) if (usd >= row[0]) found = row;
    return found;
  }

  function copartBuyerFee(usd, secured) {
    if (usd <= 0) return 0;
    if (usd >= 15000) return usd * (secured ? 0.0725 : 0.1225);
    const row = lookup(COPART_BUYER, usd);
    return secured ? row[1] : row[2];
  }

  function copartVirtualBidFee(usd) {
    return usd > 0 ? lookup(COPART_VIRTUAL_PREBID, usd)[1] : 0;
  }

  function iaaiBuyerFee(usd) {
    if (usd <= 0) return 0;
    if (usd <= 1000) return 100;
    if (usd <= 2500) return 200;
    return 350;
  }

  // Qrupların açıq / bağlı vəziyyəti
  const open = { auction: false, delivery: false, customs: false, parts: false };

  /* ---------- Əlavə hissələr: detal, qiymət, say ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function addPartRow(name = "", price = "", count = 1) {
    const row = document.createElement("div");
    row.className = "parts-row";
    row.innerHTML = `
      <input class="form-control form-control-sm p-name" placeholder="Məs: ön bufer" value="${esc(name)}" aria-label="Detal">
      <div class="input-group input-group-sm">
        <input class="form-control p-price" type="number" min="0" step="0.01" value="${price}" aria-label="Qiymət">
        <select class="form-select cur-sel p-cur" aria-label="Valyuta"><option value="USD" selected>$</option><option value="AZN">₼</option></select></div>
      <input class="form-control form-control-sm p-count" type="number" min="1" step="1" value="${count}" aria-label="Say">
      <span class="p-sum text-end">$0.00</span>
      <button type="button" class="btn btn-sm btn-link text-danger p-del" aria-label="Sil">✕</button>`;
    $("partsList").appendChild(row);
  }

  const CUR_SYM = { USD: "$", AZN: "₼" };
  const rateOf = (cur) => (cur === "USD" ? USD_AZN : 1);
  // Sahənin dəyəri, müştərinin seçdiyi valyutadan AZN-ə çevrilmiş
  const toAzn = (id) => val(id) * rateOf(($(id + "Cur") || {}).value || "USD");
  const curOf = (id) => ($(id + "Cur") || {}).value || "USD";

  // [{ ad, qiymət, say, valyuta, cəmi (AZN) }]
  function readParts() {
    return [...document.querySelectorAll("#partsList .parts-row")].map((row, i) => {
      const name = row.querySelector(".p-name").value.trim() || `Detal ${i + 1}`;
      const price = Math.max(0, parseFloat(row.querySelector(".p-price").value) || 0);
      const count = Math.max(1, parseInt(row.querySelector(".p-count").value, 10) || 1);
      const cur = row.querySelector(".p-cur").value;
      const sumCur = price * count;
      row.querySelector(".p-sum").textContent = sumCur.toFixed(2) + " " + CUR_SYM[cur];
      return { name, price, count, cur, sumCur, sum: sumCur * rateOf(cur) };
    });
  }

  // Mühərrik həcmi: "1.6" kimi litr yazılıbsa sm³-ə çevrilir
  function readEngine() {
    const v = val("carEngine");
    return v > 0 && v < 20 ? Math.round(v * 1000) : Math.round(v);
  }

  function syncEngineField(isEv, cc) {
    const inp = $("carEngine");
    const raw = parseFloat(inp.value);
    inp.disabled = isEv;
    inp.classList.toggle("is-invalid", !isEv && cc <= 0);
    $("carEngineHint").textContent = isEv
      ? "Elektromobildə mühərrik həcmi nəzərə alınmır."
      : cc <= 0 ? "Mühərrik həcmini yazın — rüsum və aksiz ona görə hesablanır."
        : raw > 0 && raw < 20 ? `${raw} L = ${cc} sm³`
          : "Litrlə də yaza bilərsiniz: 1.6 → 1600 sm³";
  }

  $("partsAdd").addEventListener("click", () => { addPartRow(); calculate(); });
  $("partsList").addEventListener("click", (e) => {
    if (!e.target.closest(".p-del")) return;
    e.target.closest(".parts-row").remove();
    calculate();
  });
  addPartRow();

  // bidOverride (₼, rəqəm) verilsə — heç nə çəkmədən yalnız yekunu qaytarır (Bid Cars tabı üçün)
  function calculate(bidOverride) {
    // rəqəm — udulma (₼); obyekt — {bid (₼), year, fuel, cc}: müqayisə variantları üçün
    const ov = typeof bidOverride === "number" ? { bid: bidOverride } : bidOverride && bidOverride.quiet ? bidOverride : null;
    const quiet = !!ov;
    const isCopart = $("carAuction").value === "copart";
    const secured = $("carPay").value === "secured";
    const bid = quiet ? ov.bid : toAzn("carBid");          // hesablama AZN ilə aparılır
    const bidUsd = bid / USD_AZN;         // auksion haqları dollar cədvəlinə görədir

    /* ---------- 1. Auksion: udulma, fee, sığorta ---------- */
    const auction = [["Udulma məbləği (bid)", bid]];
    if (isCopart) {
      const buyer = copartBuyerFee(bidUsd, secured);
      const virt = copartVirtualBidFee(bidUsd);
      const sum = buyer + virt + PRICE.copartEnv + PRICE.copartGate;
      auction.push(["Copart fee", sum * USD_AZN,
        `alıcı $${buyer.toFixed(2)} + virtual bid $${virt} + ətraf mühit $${PRICE.copartEnv} + gate $${PRICE.copartGate}`]);
    } else {
      const buyer = iaaiBuyerFee(bidUsd);
      auction.push(["IAAI fee", buyer + PRICE.iaaiGate, `alıcı ${money(buyer)} + gate ${money(PRICE.iaaiGate)}`]);
    }
    const insurance = $("carIns").checked ? Math.max(PRICE.insMin, bid * PRICE.insPct) : 0;
    if (insurance) auction.push([`Sığorta (1.5%, min ${PRICE.insMin} ₼)`, insurance]);
    const days = Math.max(0, Math.floor(val("carDays")) - PRICE.freeDays);
    if (days > 0) auction.push([`Saxlama (${days} gün × ${PRICE.storagePerDay} ₼)`, days * PRICE.storagePerDay]);

    /* ---------- 2. Çatdırılma: ABŞ → Gürcüstan → Bakı ---------- */
    const legUs = $("carLeg").checked ? PRICE.auctionToPort : 0;
    const usLeg = toAzn("carUsLeg");
    const geLeg = toAzn("carGeLeg");
    const landing = toAzn("carPort");      // Azərbaycanda ödənilir
    const localLeg = toAzn("carLocal");
    const partsShip = toAzn("carPartsShip");
    const note = (id) => (curOf(id) === "USD" ? `$${val(id).toFixed(2)}` : "");
    const delivery = [
      ["Auksion → liman (ABŞ daxili)", legUs],
      ["ABŞ → Gürcüstan (Poti / Batumi)", usLeg, note("carUsLeg")],
      ["Gürcüstan → Bakı", geLeg, note("carGeLeg")],
      ["Torpaq basdı (Azərbaycan)", landing, note("carPort")],
      ["Yerli daşınma (Bakı)", localLeg, note("carLocal")],
      ["Əlavə hissələrin daşınması", partsShip, note("carPartsShip")],
    ].filter(([, v]) => v > 0);

    /* ---------- 3. Azərbaycan gömrük və qeydiyyat ---------- */
    const parts = readParts();
    const partsVal = parts.reduce((s, p) => s + p.sum, 0); // AZN
    $("partsTotal").textContent = money(partsVal);
    const year = quiet && ov.year ? ov.year : Math.floor(val("carYear"));
    const age = year > 0 ? Math.max(0, CURRENT_YEAR - year) : 0;
    const fuelIn = quiet && ov.fuel ? ov.fuel : $("carFuel").value;
    const fuel = FUEL_LABEL[fuelIn] ? fuelIn : "ev";
    const isEv = fuel === "ev";
    const cc = isEv ? 0 : quiet && ov.cc ? (ov.cc < 20 ? Math.round(ov.cc * 1000) : ov.cc) : readEngine();
    if (!quiet) syncEngineField(isEv, cc);
    if (!quiet) $("carRuleNote").textContent = RULE_NOTE[fuel];
    const vatRate = $("carVat").checked ? PRICE.vat : 0;
    // CIF = dəyər + sərhədədək daşınma + sığorta + hissələr
    // (torpaq basdı və Bakı daxili daşınma Azərbaycanda ödənilir – daxil deyil)
    const cif = bid + legUs + usLeg + geLeg + partsVal + partsShip + insurance;
    // Gömrük öz dəyərini təyin edibsə, rüsum və ƏDV ondan hesablanır
    const declared = toAzn("carCustomsVal");
    const customsValue = r2(declared > 0 ? declared : cif);
    const duty = dutyOf(fuel, cc, age, customsValue);
    const excise = exciseOf(fuel, cc, age);
    duty.amount = r2(duty.amount); // gömrük kimi: əvvəl rüsum və aksiz qəpiyə, ƏDV onların üzərindən
    excise.amount = r2(excise.amount);
    const vat = r2((customsValue + duty.amount + excise.amount) * vatRate / 100);
    const util = utilFee(age);
    // 4-cü element: məbləğ 0 olsa da sətir göstərilsin (güzəşt və ya xəbərdarlıq)
    const customs = [[`Gömrük rüsumu (${duty.label})`, duty.amount, duty.text, true]];
    if (!isEv) customs.push(["Aksiz", excise.amount, excise.text, true]);
    if (vatRate) customs.push([`ƏDV (${vatRate}%)`, vat, `(gömrük dəyəri + rüsum + aksiz) × ${vatRate}%`]);
    if (util) customs.push(["Utilizasiya haqqı", util, age >= 7 ? "7 il və daha köhnə" : "4–7 il arası"]);
    customs.push(["Aformit (rəsmiləşdirmə)", val("carFormal")]);
    customs.push(["Qara şüşələrə ödəniş", val("carTint")]);
    customs.push(["Nömrə almaq (qeydiyyat)", val("carPlate")]);
    if ($("carTransit").checked) customs.push(["Tranzit", PRICE.transit]);

    /* ---------- Qruplar ---------- */
    const sum = (arr) => arr.reduce((s, [, v]) => s + v, 0);
    const groups = [
      { key: "auction", title: "1. Auksion", hint: "udulma, fee, sığorta", items: auction },
      { key: "delivery", title: "2. Çatdırılma", hint: "ABŞ → Gürcüstan → Bakı", items: delivery },
      { key: "customs", title: "3. Azərbaycan gömrük və qeydiyyat", hint: "rüsum, aksiz, ƏDV, aformit, nömrə", items: customs.filter(([, v, , keep]) => v > 0 || keep) },
    ];
    const partItems = parts.filter((p) => p.sum > 0)
      .map((p) => [esc(p.name), p.sum, `${p.price.toFixed(2)} ${CUR_SYM[p.cur]} × ${p.count}`]);
    if (partItems.length) {
      groups.push({ key: "parts", title: "4. Əlavə hissələr", hint: `${partItems.length} detal`, items: partItems });
    }
    const extras = [];
    const other = toAzn("carExtra");
    if (other) extras.push(["Digər əlavə xərc", r2(other)]);

    // Hər sətir qəpiyə yuvarlanır, cəm yuvarlaq sətirlərdən toplanır: ekrandakı sətirlər cəmi tam tutur,
    // müqayisə tabı ("Gətirmək vs Bakıda almaq") da eyni rəqəmi göstərir
    for (const g of groups) g.items = g.items.map(([n, v, ...rest]) => [n, r2(v), ...rest]);
    const total = r2(groups.reduce((s, g) => s + sum(g.items), 0) + sum(extras));
    if (quiet) return total;
    render(groups, extras, total, { bidUsd, cif, customsValue, declared: declared > 0, fuel, cc, age });
    // Müqayisə tabı ("Gətirmək vs Bakıda almaq") bu nəticəni istifadə edir
    window.CarCalc = {
      total, cif, customsValue, bidUsd, year, age, usdAzn: USD_AZN,
      fuel, fuelLabel: FUEL_LABEL[fuel], engine: cc,
      duty: duty.amount, dutyLabel: duty.label, excise: excise.amount, vat, util,
      taxes: r2(duty.amount + excise.amount + vat + util),
    };
    document.dispatchEvent(new Event("car:calc"));
  }

  function render(groups, extras, total, info) {
    const usdFmt = (azn) => "$" + (azn / USD_AZN).toFixed(2);
    const mode = $("carCur").value; // azn | usd | both
    const aznCell = (v) => (mode === "usd" ? usdFmt(v) : money(v));
    // "AZN və USD" rejimində dollar ayrıca sütunda yox, manatın altında — dar paneldə sığsın
    const usdLine = (v) => (mode === "both" ? `<div class="sum-usd">${usdFmt(v)}</div>` : "");
    const sum = (arr) => arr.reduce((s, [, v]) => s + v, 0);

    const row = (name, price, detail, cls = "", attrs = "") =>
      `<tr class="${cls}" ${attrs}><td class="small">${name}${detail ? `<div class="text-muted" style="font-size:.75rem">${detail}</div>` : ""}</td><td class="text-end">${aznCell(price)}${usdLine(price)}</td></tr>`;

    let html = "";
    for (const g of groups) {
      const isOpen = open[g.key];
      const caret = `<span class="caret">${isOpen ? "▾" : "▸"}</span> `;
      html += row(`${caret}<strong>${g.title}</strong>`, sum(g.items),
        g.hint + (isOpen ? "" : " · klikləyin"),
        "group-row", `data-group="${g.key}" role="button" tabindex="0" aria-expanded="${isOpen}"`);
      html += g.items.map(([n, p, d]) =>
        row("↳ " + n, p, d || "", "child-row" + (isOpen ? "" : " d-none"))).join("");
    }
    html += extras.map(([n, p]) => row(n, p, "")).join("");
    $("carTable").innerHTML = html;

    $("carTotal").textContent = mode === "usd" ? usdFmt(total) : money(total);
    $("carTotalUsd").textContent = mode === "both" ? usdFmt(total) : "";
    // Avtokredit bloku (limit.js) yekun məbləği buradan götürür
    window.CarCost = total;
    document.dispatchEvent(new CustomEvent("car:total", { detail: total }));
    const usd2 = (azn) => "$" + (azn / USD_AZN).toFixed(2);
    const base = info.declared
      ? `Gömrük dəyəri (əl ilə): ${usd2(info.customsValue)} · CIF: ${usd2(info.cif)}`
      : `Gömrük dəyəri (CIF): ${usd2(info.cif)}`;
    const car = `${FUEL_LABEL[info.fuel]}${info.cc ? `, ${info.cc} sm³` : ""}, ${info.age} yaş`;
    $("carCif").textContent = `${base} · Udulma: $${info.bidUsd.toFixed(2)} · ${car}`;
  }

  // Qrup sətrini aç / bağla
  const toggle = (e) => {
    const tr = e.target.closest(".group-row");
    if (!tr) return;
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    open[tr.dataset.group] = !open[tr.dataset.group];
    calculate();
  };
  $("carTable").addEventListener("click", toggle);
  $("carTable").addEventListener("keydown", toggle);

  $("carForm").addEventListener("input", calculate);
  $("carForm").addEventListener("change", calculate);
  $("carForm").addEventListener("submit", (e) => e.preventDefault());
  calculate();
  // Verilən udulma məbləği ($) üçün tam gətirmə xərci (₼) — formadakı digər parametrlərlə
  window.CarTotalFor = (bidUsd) => calculate(Math.max(0, bidUsd) * USD_AZN);
  window.CarUsdAzn = USD_AZN;
  // Variant üçün: {bidUsd, year, fuel, cc} → gətirmə xərci (₼)
  window.CarTotalOf = (o) => calculate({ quiet: true, bid: Math.max(0, o.bidUsd || 0) * USD_AZN, year: o.year, fuel: o.fuel, cc: o.cc });
})();
