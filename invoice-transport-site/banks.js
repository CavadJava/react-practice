(function () {
  "use strict";

  /* =========================================================
     BANK MƏLUMATLARI
     Mənbə: banco.az
       - Kreditlər: banco.az/az/online-order/cash ("Minimal faiz" və maks. məbləğ)
       - Məzənnələr: banco.az/az/bank-azn-courses (USD, EUR)
     Toplanma tarixi: 2026-11-22. Mənbə səhifələrdə tarix göstərilmir.
     null olan yerlər cədvəldə "—" kimi görünür.

     loans:    [[ad, min. faiz %, maks. məbləğ ₼]]
     deposits: [{ cur, rate, months, min }]
     fx:       { USD: [alış, satış], EUR: [alış, satış] }
     ========================================================= */
  // Aşağıdakı rəqəmlər ehtiyat üçündür; data/banks.json (gündəlik job) yüklənəndə əvəz olunur
  let UPDATED = "2026-11-22";
  let DEP_UPDATED = null; // data/deposits.json-dan
  const SOURCE = "banco.az";

  const BANKS = [
    { name: "Kapital Bank", site: "https://www.kapitalbank.az",
      loans: [["Gündəlik Tələbat Krediti", 20, 20000], ["Təminatlı manat krediti", 25, 10000], ["Əmanət təminatlı kredit", 5, 10000], ["Nağd kredit", 21, null], ["Kredit xətləri", 25, 5000]] },
    { name: "PAŞA Bank", site: "https://www.pashabank.az",
      fx: { USD: [1.6975, 1.7020], EUR: [1.8970, 1.9510] } },
    { name: "ABB (Azərbaycan Beynəlxalq Bankı)", site: "https://abb-bank.az",
      loans: [["Əmanətçi kredit limiti", 28, 50000], ["Əmanətçi nağd krediti", 5, 50000], ["Kart üzrə kredit limiti", 24, 5000], ["Pensiya krediti", 20, 20000], ["Əmək haqqı krediti", 20, 20000]],
      fx: { USD: [1.6970, 1.7030], EUR: [1.8789, 1.9348] } },
    { name: "Bank Respublika", site: "https://www.bankrespublika.az",
      loans: [["Nağd pul krediti", 16, 30000], ["Əmanət təminatı ilə kredit", 5, 50000], ["Lombard krediti", 26, 30000], ["Daşınmaz əmlak krediti", 23, 50000], ["Valyuta əsasında kredit", 30, 30000]],
      fx: { USD: [1.6900, 1.7030], EUR: [1.9050, 1.9500] } },
    { name: "Xalq Bank", site: "https://www.xalqbank.az",
      loans: [["İstehlak", 16, 100000], ["Təmir", 16, 100000], ["Təhsil krediti", 15, 100000], ["Məvacib +", 18, null]] },
    { name: "Unibank", site: "https://unibank.az",
      loans: [["Nağd kreditlər", 18, 20000], ["Əmək haqqı krediti", 18, 20000], ["Refinans krediti", 17, 15000]],
      fx: { USD: [1.6980, 1.7020], EUR: [1.9060, 1.9346] } },
    { name: "AccessBank", site: "https://www.accessbank.az",
      loans: [["AKİA kreditləri", 7, 200000], ["Zəmanətli kredit", 3, 100000], ["Nağd kredit", 19, 30000]] },
    { name: "Yelo Bank", site: "https://www.yelo.az",
      loans: [["İstehlak krediti", 12, 50000], ["Onlayn kredit", 12, 50000], ["Daşınmaz əmlak girov krediti", 14, 100000], ["Əmanət təminatlı kredit", 10, 20000]] },
    { name: "Bank of Baku", site: "https://www.bankofbaku.com",
      loans: [["50.000 AZN-dək nağd pul krediti", 9.9, 50000], ["Çox al, az ödə!", 9.9, 50000], ["Kreditini bizə gətir", 9.9, 50000], ["Komissiyasız kredit", 10.9, 50000], ["Dövlət qulluqçularına özəl kredit", 10.9, 50000], ["Səhiyyə işçilərinə özəl komissiyasız kredit", 10.9, 50000], ["Təhsil işçilərinə özəl komissiyasız kredit", 10.9, 50000], ["Neft-qaz işçilərinə özəl komissiyasız kredit", 10.9, 50000], ["Pensiyaçılara özəl kredit", 12.9, 50000], ["Təminatlı istehlak krediti", 14, 70000], ["Daşınmaz əmlak krediti", 15, 100000], ["Təhsil haqqı krediti", 16, 20000], ["5%-dək endirimlə lombard krediti", 19, 50000], ["Lombard krediti", 24, 50000]],
      fx: { USD: [1.6980, 1.7020], EUR: [1.9000, 1.9600] } },
    { name: "Rabitəbank", site: "https://www.rabitabank.com",
      fx: { USD: [1.6990, 1.7025], EUR: [1.9070, 1.9420] } },
    { name: "Expressbank", site: "https://www.expressbank.az",
      loans: [["Nağd istehlak krediti (təminatsız)", 17, 30000], ["Nağd istehlak krediti (təminatlı)", 22, 40000], ["Qızıl təminatlı kredit", 24, 15000]],
      fx: { USD: [1.6900, 1.7030], EUR: [1.9070, 1.9470] } },
    { name: "Turan Bank", site: "https://www.turanbank.az",
      loans: [["İstehlak kreditləri", 12.5, 30000], ["Lombard kreditləri", 20, null]],
      fx: { USD: [1.6980, 1.7030], EUR: [1.9095, 1.9395] } },
    { name: "Ziraat Bank Azərbaycan", site: "https://www.ziraatbank.az",
      fx: { USD: [1.6980, 1.7015], EUR: [1.9100, 1.9465] } },
    { name: "Yapı Kredi Bank Azərbaycan", site: "https://www.yapikredi.az",
      loans: [["Şəxsi məqsədlər üçün istehlak krediti", 4, 100000], ["Əmək haqqı krediti", 15, 10000], ["Neftçi krediti", 17, 10000], ["İT və telekommunikasiya krediti", 17, 10000], ["Təkrar müştəri krediti", 18, 10000], ["Səyahət krediti", 19, 10000], ["Yeni müştəri krediti", 19.9, 10000], ["Sürətli kredit", 20, 5000]],
      fx: { USD: [1.6950, 1.7030], EUR: [1.8693, 1.9656] } },
    { name: "Premium Bank", site: "https://www.premiumbank.az" },
    { name: "Bank Avrasiya", site: "https://www.bankavrasiya.az" },
    { name: "AFB Bank", site: "https://www.afb.az",
      fx: { USD: [1.6990, 1.7010], EUR: [1.9160, 1.9380] } },
    { name: "Azər Türk Bank", site: "https://www.azerturkbank.az",
      // EUR satış mənbədə 1.7100 göstərilib (alışdan aşağı, səhv kimi görünür) – göstərilmir
      fx: { USD: [1.6970, 1.7020], EUR: [1.9100, null] } },
    { name: "AGBank", site: "https://www.agbank.az",
      fx: { USD: [1.6950, 1.7030], EUR: [1.8926, 1.9560] } },
    { name: "Amrahbank", site: "https://www.amrahbank.az",
      fx: { USD: [1.6990, 1.7010], EUR: [1.9250, 1.9400] } },
    { name: "Bank BTB", site: "https://www.btb.az",
      loans: [["Nağd pul krediti", 18, 30000], ["Daşınmaz əmlak təminatlı kredit", 16, 70000], ["Daşınmaz əmlak təminatlı xüsusi kredit", 23, 70000], ["Lombard krediti", 20, 15000], ["Qızıl təminatlı kredit xətti", 27, 10000]] },
    { name: "VTB Bank (Azərbaycan)", site: "https://www.vtb.az",
      loans: [["Nağd kredit", 18, 10000], ["Əmanət girovlu kredit", 3, 150000]] },
  ].map((b) => ({ loans: [], deposits: [], fx: null, ...b }));

  // Müqayisə tabı eyni (birləşdirilmiş) məlumatı istifadə edir; job məlumatı yüklənəndə "banks:ready" göndərilir
  window.BankData = {
    banks: BANKS,
    get updated() { return UPDATED; },
    get depUpdated() { return DEP_UPDATED; },
  };

  // Kredit adına görə kateqoriya (filtr üçün)
  function catOf(name) {
    const n = name.toLowerCase();
    if (/lombard|qızıl/.test(n)) return "Lombard / qızıl";
    if (/daşınmaz|ipoteka/.test(n)) return "Daşınmaz əmlak";
    if (/əmanət|zəmanət/.test(n)) return "Əmanət / zəmanət təminatlı";
    if (/limit|xətt|kart/.test(n)) return "Kredit xətti / kart";
    return "Nağd / istehlak";
  }

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dash = '<span class="text-muted">—</span>';
  const fmtPct = (v) => (v == null ? dash : `${Number(v).toFixed(2)}%`);
  const fmtNum = (v, suf = "") => (v == null ? dash : `${Number(v).toLocaleString("az-AZ")}${suf}`);
  const fmt4 = (v) => (v == null ? dash : Number(v).toFixed(4));
  const initials = (n) => n.replace(/[()]/g, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const bankCell = (b) =>
    `<div class="d-flex align-items-center gap-2"><span class="bank-logo sm">${esc(initials(b.name))}</span>
     <a href="${esc(b.site)}" target="_blank" rel="noopener" class="bank-name">${esc(b.name)}</a></div>`;
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

  /* ---------- Görünüşlər: sütunlar, sətirlər, standart sıralama ---------- */
  const VIEWS = {
    fx: {
      filterLabel: "Valyuta", filterOptions: () => ["USD", "EUR"], filterRequired: true,
      defaultSort: ["sell", "asc"],
      rows: (banks, cur) => banks.filter((b) => b.fx && b.fx[cur]).map((b) => {
        const [buy, sell] = b.fx[cur];
        return { b, buy, sell, spread: buy != null && sell != null ? sell - buy : null };
      }),
      cols: (cur, best) => [
        { key: "bank", label: "Bank", sort: (r) => r.b.name, html: (r) => bankCell(r.b) },
        { key: "buy", label: `${cur} alış`, num: true, sort: (r) => r.buy,
          html: (r) => `<span class="${r.buy != null && r.buy === best.buy ? "best" : ""}">${fmt4(r.buy)}</span>` },
        { key: "sell", label: `${cur} satış`, num: true, sort: (r) => r.sell,
          html: (r) => `<span class="${r.sell != null && r.sell === best.sell ? "best" : ""}">${fmt4(r.sell)}</span>` },
        { key: "spread", label: "Fərq", num: true, sort: (r) => r.spread, html: (r) => `<span class="text-muted">${fmt4(r.spread)}</span>` },
      ],
      sortOptions: [["sell", "asc", "Satış: ucuzdan bahaya"], ["sell", "desc", "Satış: bahadan ucuza"],
        ["buy", "desc", "Alış: bahadan ucuza"], ["buy", "asc", "Alış: ucuzdan bahaya"],
        ["spread", "asc", "Fərq: kiçikdən böyüyə"], ["bank", "asc", "Bank: A → Z"]],
    },
    loans: {
      filterLabel: "Kredit növü", filterOptions: () => uniq(BANKS.flatMap((b) => b.loans.map((l) => catOf(l[0])))).sort(),
      defaultSort: ["rate", "asc"],
      rows: (banks, cat, q) => banks.flatMap((b) => b.loans.map(([name, rate, max]) => ({ b, name, rate, max, cat: catOf(name) })))
        .filter((r) => (!cat || r.cat === cat) && (!q || r.b.name.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))),
      cols: () => [
        { key: "bank", label: "Bank", sort: (r) => r.b.name, html: (r) => bankCell(r.b) },
        { key: "name", label: "Kredit", sort: (r) => r.name, html: (r) => `${esc(r.name)}<div><span class="cat-badge">${esc(r.cat)}</span></div>` },
        { key: "rate", label: "Faiz (min.)", num: true, sort: (r) => r.rate, html: (r) => `<strong>${fmtPct(r.rate)}</strong>` },
        { key: "max", label: "Maks. məbləğ", num: true, sort: (r) => r.max, html: (r) => fmtNum(r.max, " ₼") },
        { key: "act", label: "", html: (r) => (r.rate != null ? `<button type="button" class="btn btn-sm btn-outline-primary bank-calc" data-bank="${esc(r.b.name)}" data-name="${esc(r.name)}" data-rate="${r.rate}" data-max="${r.max != null ? r.max : ""}">Hesabla</button>` : "") },
      ],
      sortOptions: [["rate", "asc", "Faiz: aşağıdan yuxarı"], ["rate", "desc", "Faiz: yuxarıdan aşağı"],
        ["max", "desc", "Məbləğ: böyükdən kiçiyə"], ["max", "asc", "Məbləğ: kiçikdən böyüyə"], ["bank", "asc", "Bank: A → Z"]],
    },
    deposits: {
      filterLabel: "Valyuta", filterOptions: () => uniq(BANKS.flatMap((b) => b.deposits.map((d) => d.cur))).sort(), filterRequired: true,
      defaultSort: ["end", "desc"],
      rows: (banks, cur) => banks.flatMap((b) => b.deposits.filter((d) => !cur || d.cur === cur).map((d) => ({ b, ...d }))),
      cols: (cur, best) => [
        { key: "bank", label: "Bank", sort: (r) => r.b.name, html: (r) => bankCell(r.b) },
        { key: "name", label: "Əmanət", sort: (r) => r.name,
          html: (r) => `${esc(r.name)}<div><span class="cat-badge">${esc(r.cur)} · ${r.months} ay</span>${r.remark ? `<div class="small text-muted mt-1">${esc(r.remark)}</div>` : ""}</div>` },
        { key: "monthly", label: "Faiz (aylıq ödəniş)", num: true, sort: (r) => r.monthly,
          html: (r) => `<span class="${r.monthly != null && r.monthly === best.monthly ? "best" : ""}">${fmtPct(r.monthly)}</span>` },
        { key: "end", label: "Faiz (müddət sonunda)", num: true, sort: (r) => r.end,
          html: (r) => `<strong class="${r.end != null && r.end === best.end ? "best" : ""}">${fmtPct(r.end)}</strong>` },
      ],
      sortOptions: [["end", "desc", "Müddət sonunda: yüksəkdən"], ["end", "asc", "Müddət sonunda: aşağıdan"],
        ["monthly", "desc", "Aylıq: yüksəkdən"], ["monthly", "asc", "Aylıq: aşağıdan"], ["bank", "asc", "Bank: A → Z"]],
    },
  };

  let view = "loans";
  let filter = "";
  let sort = VIEWS.loans.defaultSort.slice();

  function setView(v) {
    view = v;
    filter = "";
    sort = VIEWS[v] ? VIEWS[v].defaultSort.slice() : null;
    document.querySelectorAll("#banks .bank-pills .nav-link").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    renderControls();
    render();
  }

  function renderControls() {
    const V = VIEWS[view];
    // Filtr
    if (V && V.filterOptions) {
      const opts = V.filterOptions();
      if (V.filterRequired && !opts.includes(filter)) filter = opts[0];
      $("bankFilterWrap").innerHTML = `<select id="bankFilter" class="form-select" aria-label="${V.filterLabel}">
        ${V.filterRequired ? "" : `<option value="">${V.filterLabel}: hamısı</option>`}
        ${opts.map((o) => `<option ${o === filter ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
      $("bankFilter").addEventListener("change", (e) => { filter = e.target.value; render(); });
    } else {
      $("bankFilterWrap").innerHTML = "";
    }
    // Sıralama seçimi
    const sel = $("bankSort");
    sel.parentElement.classList.toggle("d-none", !V);
    if (V) {
      sel.innerHTML = V.sortOptions.map(([k, d, label]) => `<option value="${k}:${d}">${label}</option>`).join("")
        + `<option value="custom" hidden>Sütuna görə</option>`;
    }
    syncSortSelect();
  }

  function syncSortSelect() {
    const sel = $("bankSort");
    if (!sort) return;
    const v = `${sort[0]}:${sort[1]}`;
    sel.value = [...sel.options].some((o) => o.value === v) ? v : "custom";
  }

  function compare(getter, dir) {
    const m = dir === "asc" ? 1 : -1;
    return (a, b) => {
      const x = getter(a), y = getter(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;   // boş dəyərlər həmişə sonda
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y, "az") : x - y) * m;
    };
  }

  function statCard(label, value, sub = "") {
    return `<div class="col-6 col-xl-3"><div class="stat-tile"><small>${label}</small><strong>${value}</strong>${sub ? `<span>${sub}</span>` : ""}</div></div>`;
  }

  function render() {
    const q = $("bankSearch").value.trim().toLowerCase();
    const isList = view === "list";
    $("bankTableWrap").classList.toggle("d-none", isList);
    $("bankList").classList.toggle("d-none", !isList);

    if (isList) {
      const banks = BANKS.filter((b) => b.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, "az"));
      $("bankStats").innerHTML = "";
      $("bankList").innerHTML = banks.map((b) => `
        <div class="col-sm-6 col-xl-4"><div class="bank-card">
          <span class="bank-logo">${esc(initials(b.name))}</span>
          <div class="flex-grow-1 min-w-0">
            <strong class="d-block text-truncate">${esc(b.name)}</strong>
            <span class="small text-muted">${b.loans.length} kredit · ${b.fx ? "məzənnə var" : "məzənnə yoxdur"}</span><br>
            <a href="${esc(b.site)}" target="_blank" rel="noopener" class="small">${esc(b.site.replace(/^https?:\/\/(www\.)?/, ""))}</a>
          </div></div></div>`).join("") || `<div class="col-12 text-center text-muted py-4">Bank tapılmadı.</div>`;
      $("bankCount").textContent = `${banks.length} bank`;
      $("bankNote").textContent = notes().list;
      return;
    }

    const V = VIEWS[view];
    const banks = view === "loans" ? BANKS : BANKS.filter((b) => b.name.toLowerCase().includes(q));
    let rows = V.rows(banks, filter, q);

    // Statistika kartları
    let best = {};
    if (view === "fx") {
      const buys = rows.filter((r) => r.buy != null), sells = rows.filter((r) => r.sell != null);
      const bBuy = buys.reduce((a, r) => (!a || r.buy > a.buy ? r : a), null);
      const bSell = sells.reduce((a, r) => (!a || r.sell < a.sell ? r : a), null);
      best = { buy: bBuy?.buy, sell: bSell?.sell };
      $("bankStats").innerHTML = rows.length ? [
        statCard(`Ən yaxşı ${filter} alış`, bBuy ? fmt4(bBuy.buy) : "—", bBuy ? esc(bBuy.b.name) : ""),
        statCard(`Ən yaxşı ${filter} satış`, bSell ? fmt4(bSell.sell) : "—", bSell ? esc(bSell.b.name) : ""),
        statCard("Orta alış", buys.length ? avg(buys.map((r) => r.buy)).toFixed(4) : "—", `${buys.length} bank`),
        statCard("Orta satış", sells.length ? avg(sells.map((r) => r.sell)).toFixed(4) : "—", `${sells.length} bank`),
      ].join("") : "";
    } else if (view === "loans") {
      const low = rows.reduce((a, r) => (r.rate != null && (!a || r.rate < a.rate) ? r : a), null);
      const big = rows.reduce((a, r) => (r.max != null && (!a || r.max > a.max) ? r : a), null);
      $("bankStats").innerHTML = rows.length ? [
        statCard("Ən aşağı faiz", low ? fmtPct(low.rate) : "—", low ? esc(low.b.name) : ""),
        statCard("Orta faiz", avg(rows.filter((r) => r.rate != null).map((r) => r.rate))?.toFixed(2) + "%", `${rows.length} təklif`),
        statCard("Ən böyük məbləğ", big ? fmtNum(big.max, " ₼") : "—", big ? esc(big.b.name) : ""),
        statCard("Bank sayı", String(uniq(rows.map((r) => r.b.name)).length), "təklif verən"),
      ].join("") : "";
    } else if (view === "deposits") {
      const topEnd = rows.reduce((a, r) => (r.end != null && (!a || r.end > a.end) ? r : a), null);
      const topMon = rows.reduce((a, r) => (r.monthly != null && (!a || r.monthly > a.monthly) ? r : a), null);
      best = { end: topEnd?.end, monthly: topMon?.monthly };
      const ends = rows.filter((r) => r.end != null).map((r) => r.end);
      $("bankStats").innerHTML = rows.length ? [
        statCard("Ən yüksək (müddət sonunda)", topEnd ? fmtPct(topEnd.end) : "—", topEnd ? esc(topEnd.b.name) : ""),
        statCard("Ən yüksək (aylıq)", topMon ? fmtPct(topMon.monthly) : "—", topMon ? esc(topMon.b.name) : ""),
        statCard("Orta faiz", ends.length ? avg(ends).toFixed(2) + "%" : "—", "müddət sonunda"),
        statCard("Bank sayı", String(uniq(rows.map((r) => r.b.name)).length), `1 illik ${esc(filter)} əmanəti`),
      ].join("") : "";
    } else {
      $("bankStats").innerHTML = "";
    }

    // Sıralama
    const cols = V.cols(filter, best);
    const sc = cols.find((c) => c.key === sort[0] && c.sort) || cols.find((c) => c.sort);
    rows = rows.slice().sort(compare(sc.sort, sort[1]));

    // Cədvəl başlığı – klikləyəndə sıralanır
    $("bankHead").innerHTML = `<tr>${cols.map((c) => {
      if (!c.sort) return `<th></th>`;
      const active = c.key === sc.key;
      const arrow = active ? (sort[1] === "asc" ? "▲" : "▼") : "↕";
      return `<th class="${c.num ? "text-end" : ""}" aria-sort="${active ? (sort[1] === "asc" ? "ascending" : "descending") : "none"}">
        <button type="button" class="th-sort ${active ? "active" : ""}" data-key="${c.key}">${c.label} <span class="arrow">${arrow}</span></button></th>`;
    }).join("")}</tr>`;

    const empty = view === "deposits" ? "Cari depozit məlumatı yoxdur." : "Axtarışa uyğun nəticə tapılmadı.";
    $("bankBody").innerHTML = rows.length
      ? rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.num ? "text-end" : ""}">${c.html(r)}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${cols.length}" class="text-center text-muted py-5">${empty}</td></tr>`;

    $("bankCount").textContent = `${rows.length} nəticə`;
    $("bankNote").textContent = notes()[view];
    syncSortSelect();
  }

  const notes = () => ({
    loans: `Mənbə: ${SOURCE}. Faiz — bankın elan etdiyi minimal illik faizdir; real faiz müştəriyə görə dəyişir. Dəqiq şərtlər üçün bankın rəsmi saytına baxın.`,
    deposits: DEP_UPDATED
      ? `Mənbə: ${SOURCE}, ${DEP_UPDATED} tarixli cədvəl (1 illik əmanət). Milli valyutada qorunan əmanətlər üzrə illik faizin yuxarı həddi 12%, xarici valyutada 2.5%-dir; 100 000 AZN-dək əmanətlər sığortalanır. Dəqiq şərtlər üçün bankın saytına baxın.`
      : "Depozit məlumatı yüklənmədi (data/deposits.json).",
    fx: `Mənbə: ${SOURCE}. Nağd məzənnələr gün ərzində dəyişir — əməliyyatdan əvvəl bankda dəqiqləşdirin. Yaşıl: ən sərfəli alış (bank sizdən ən baha alır) və satış (bank sizə ən ucuz satır).`,
    list: "Bankların rəsmi saytlarına keçid.",
  });

  function renderUpdated() {
    $("bankUpdated").textContent = `Yeniləndi: ${UPDATED} · ${SOURCE}`;
  }

  /* ---------- Hadisələr ---------- */
  document.querySelectorAll("#banks .bank-pills .nav-link").forEach((btn) =>
    btn.addEventListener("click", () => setView(btn.dataset.view)));

  // Sütun başlığına klik: eyni sütun → istiqaməti dəyiş, yeni sütun → standart istiqamət
  $("bankHead").addEventListener("click", (e) => {
    const btn = e.target.closest(".th-sort");
    if (!btn) return;
    const key = btn.dataset.key;
    if (sort[0] === key) sort[1] = sort[1] === "asc" ? "desc" : "asc";
    else sort = [key, ["bank", "name", "cur"].includes(key) ? "asc" : (VIEWS[view].defaultSort[0] === key ? VIEWS[view].defaultSort[1] : "asc")];
    render();
  });

  $("bankSort").addEventListener("change", (e) => {
    if (e.target.value === "custom") return;
    sort = e.target.value.split(":");
    render();
  });

  // "Hesabla": faizi kredit kalkulyatoruna ötürür
  $("bankBody").addEventListener("click", (e) => {
    const btn = e.target.closest(".bank-calc");
    if (!btn) return;
    const d = btn.dataset; // bankın adı da ötürülür — kalkulyatorda hansı bank olduğu görünür
    if (window.LoanCalc) window.LoanCalc.pick({ bank: d.bank, name: d.name, rate: d.rate, max: d.max });
    else $("loanRate").value = d.rate;
    location.hash = "loan";
    $("loanForm").requestSubmit();
  });

  $("bankSearch").addEventListener("input", render);
  setView("loans");
  renderUpdated();

  // Gündəlik job-un yaratdığı data/banks.json-u yüklə və cədvəlləri yenilə
  function applyData(data) {
    const byName = new Map(BANKS.map((b) => [b.name, b]));
    const ensure = (name) => {
      if (!byName.has(name)) {
        const b = { name, site: "https://banco.az", loans: [], deposits: [], fx: null };
        BANKS.push(b);
        byName.set(name, b);
      }
      return byName.get(name);
    };
    if (data.fx) {
      BANKS.forEach((b) => { b.fx = null; });
      Object.entries(data.fx).forEach(([name, fx]) => { ensure(name).fx = fx; });
    }
    if (data.loans) {
      BANKS.forEach((b) => { b.loans = []; });
      Object.entries(data.loans).forEach(([name, list]) => { ensure(name).loans = list; });
    }
    if (data.updated) {
      const d = new Date(data.updated);
      UPDATED = isNaN(d) ? data.updated
        : d.toLocaleString("az-AZ", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    }
  }

  const load = (url) => fetch(url, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .catch(() => null); // fayl yoxdursa daxili ehtiyat məlumat göstərilir

  Promise.all([load("data/banks.json"), load("data/deposits.json")]).then(([data, dep]) => {
    if (data) applyData(data);
    if (dep && Array.isArray(dep.items)) {
      const byName = new Map(BANKS.map((b) => [b.name, b]));
      BANKS.forEach((b) => { b.deposits = []; });
      dep.items.forEach((d) => {
        let b = byName.get(d.bank);
        if (!b) {
          b = { name: d.bank, site: "https://banco.az", loans: [], deposits: [], fx: null };
          BANKS.push(b);
          byName.set(d.bank, b);
        }
        b.deposits.push(d);
      });
      DEP_UPDATED = dep.updated;
    }
    renderControls();
    render();
    renderUpdated();
    document.dispatchEvent(new Event("banks:ready"));
  });
})();
