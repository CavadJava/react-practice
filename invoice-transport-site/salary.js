(function () {
  "use strict";

  /* =========================================================
     Əmək haqqı hesablaması – Azərbaycan, 2026
     Mənbə: Dövlət Vergi Xidməti (taxes.gov.az), 2026 flayer 1_12 və buklet 1_16.
     ========================================================= */

  // Qeyri-dövlət, qeyri neft-qaz: 2 500 ₼-dək gəlirə vergi dərəcəsi ilə görə dəyişir
  const PRIVATE_BASE = { 2026: 0.03, 2027: 0.05, 2028: 0.07 };

  // Qəpiyə yuvarlaqlaşdırma (yarım qəpik yuxarı). Əvvəlcə float səhvi təmizlənir: 179.74499999… → 179.745 → 179.75
  const r2 = (n) => Math.round(Math.round(n * 1e6) / 1e4) / 100;
  const ALL = Infinity;

  /* Dərəcə cədvəlləri: [[həddə qədər, dərəcə], …] — pilləli faiz.
     Məs. qeyri-dövlət DSMF işçi: 200 ₼-dək 3%, 200 ₼-dən yuxarı hissəyə 10%. */
  function scales(o) {
    if (o.sector === "state") {
      return {
        tax: [[2500, 0.14], [ALL, 0.25]],
        ssEmp: [[ALL, 0.03]],
        ssEr: [[ALL, 0.22]],
        med: [[8000, 0.02], [ALL, 0.005]],
      };
    }
    const base = PRIVATE_BASE[o.year] || PRIVATE_BASE[2026];
    return {
      tax: [[2500, base], [8000, 0.10], [ALL, 0.14]],
      ssEmp: [[200, 0.03], [ALL, 0.10]],
      ssEr: [[200, 0.22], [8000, 0.15], [ALL, 0.11]],
      med: [[2500, 0.02], [ALL, 0.005]],
    };
  }

  // Məbləği pillələrə bölür: 1 159.77 ₼, [[200, 3%], [∞, 10%]] → [[200, 3%], [959.77, 10%]]
  function tiers(x, scale) {
    const out = [];
    let prev = 0;
    for (const [lim, rate] of scale) {
      if (x <= prev) break;
      out.push([Math.min(x, lim) - prev, rate]);
      prev = lim;
    }
    return out;
  }
  const sumParts = (parts) => parts.reduce((s, [amt, rate]) => s + amt * rate, 0);

  /**
   * Gross-dan hesablama.
   * Hər maddə: [ad, məbləğ, pillələr] — pillələr [[məbləğ, dərəcə], …] (dərəcə 0 = vergidən azad hissə).
   * @param {number} S gross aylıq əmək haqqı
   * @param {{sector:"private"|"state", year:number, main:boolean}} o
   */
  function fromGross(S, o) {
    S = Math.max(0, S || 0);
    const sc = scales(o);
    // Əsas iş yerində 2500 ₼-dək gəlirdə 200 ₼ vergidən azaddır
    const free = o.main && S <= 2500 ? Math.min(S, 200) : 0;
    const p = {
      tax: (free > 0 ? [[free, 0]] : []).concat(tiers(S - free, sc.tax)),
      ssEmp: tiers(S, sc.ssEmp),
      ssEr: tiers(S, sc.ssEr),
      med: tiers(S, sc.med),
      un: tiers(S, [[ALL, 0.005]]),
    };
    const item = (name, parts) => [name, r2(sumParts(parts)), parts];

    const employee = [
      item("Gəlir vergisi", p.tax),
      item("DSMF (sosial sığorta)", p.ssEmp),
      item("İşsizlikdən sığorta", p.un),
      item("İcbari tibbi sığorta", p.med),
    ];
    const employer = [
      item("DSMF (sosial sığorta)", p.ssEr),
      item("İşsizlikdən sığorta", p.un),
      item("İcbari tibbi sığorta", p.med),
    ];
    const ded = employee.reduce((s, [, v]) => s + v, 0);
    const er = employer.reduce((s, [, v]) => s + v, 0);
    return { gross: r2(S), net: r2(S - ded), deductions: r2(ded), employee, employer, employerTotal: r2(er), cost: r2(S + er) };
  }

  // Net-dən gross: net(gross) artan olduğu üçün ikili axtarış
  function fromNet(N, o) {
    N = Math.max(0, N || 0);
    let lo = 0, hi = N * 3 + 1000;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (fromGross(mid, o).net < N) lo = mid; else hi = mid;
    }
    let g = Math.ceil(hi * 100) / 100;
    // Qəpik yuvarlaqlaşdırmasına görə net hədəfdən 1 qəpik az çıxarsa, gross-u artır
    for (let k = 0; k < 5 && fromGross(g, o).net < N; k++) g = r2(g + 0.01);
    return fromGross(g, o);
  }

  // PAŞA Həyat tabı da istifadə edir
  window.SalaryCalc = { fromGross, fromNet };

  /* ---------------- UI ---------------- */
  const $ = (id) => document.getElementById(id);
  if (!$("salForm")) return;
  const money = (n) => Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₼";

  function opts() {
    return {
      sector: document.querySelector('input[name="salSector"]:checked').value,
      year: Number($("salYear").value),
      main: $("salMain").checked,
    };
  }

  function render() {
    const mode = document.querySelector('input[name="salMode"]:checked').value;
    $("salAmountLabel").textContent = mode === "gross" ? "Gross (hesablanmış) əmək haqqı" : "Net (əlinizə çatan) əmək haqqı";
    const amount = parseFloat($("salAmount").value) || 0;
    const o = opts();
    const r = mode === "gross" ? fromGross(amount, o) : fromNet(amount, o);

    $("salGrossOut").textContent = money(r.gross);
    $("salNetOut").textContent = money(r.net);
    const netPct = r.gross > 0 ? (r.net / r.gross) * 100 : 0;
    $("salBarNet").style.width = netPct + "%";
    $("salBarDed").style.width = (100 - netPct) + "%";
    $("salShare").textContent = r.gross > 0
      ? `Əlinizə: ${netPct.toFixed(1)}% · Tutulmalar: ${(100 - netPct).toFixed(1)}%`
      : "";

    const get = (list, name) => list.find(([n]) => n === name) || [name, 0, []];
    const pick = (list, name) => get(list, name)[1];
    const tax = pick(r.employee, "Gəlir vergisi");
    const penMe = pick(r.employee, "DSMF (sosial sığorta)");
    const penEr = pick(r.employer, "DSMF (sosial sığorta)");
    const insMe = pick(r.employee, "İşsizlikdən sığorta") + pick(r.employee, "İcbari tibbi sığorta");
    const pension = penMe + penEr;

    /* Hər sətrin faizi:
       - altında qayda: hansı hissəyə neçə faiz ("200 ₼ × 3% + 959.77 ₼ × 10%")
       - məbləğin altında: gross maaşın neçə faizidir (gross = 100%) */
    const amt = (n) => {
      const v = r2(n);
      return v.toLocaleString("az-AZ", Number.isInteger(v) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₼";
    };
    // Faiz gözə çarpsın: rəngli nişan
    const pct = (rate) => `<b class="sal-rate">${+(rate * 100).toFixed(2)}%</b>`;
    const rule = (parts) => parts
      .map(([a, rate]) => (rate ? `${amt(a)} × ${pct(rate)}` : `<span>${amt(a)} vergidən azad</span>`))
      .join(" + ");
    // Bütün maaşa tək dərəcədirsə sadəcə "2%", pillələrdirsə tam qayda
    const rateOf = (parts) => (parts.length === 1 ? pct(parts[0][1]) : rule(parts));
    const hintOf = (name, list = r.employee) => (r.gross > 0 ? rule(get(list, name)[2]) : "");
    const insHint = (list) => {
      if (!(r.gross > 0)) return "";
      const med = get(list, "İcbari tibbi sığorta"), un = get(list, "İşsizlikdən sığorta");
      const wrap = (parts) => (parts.length === 1 ? rateOf(parts) : `(${rule(parts)})`);
      return `<span>Tibbi ${money(med[1])}</span> ${wrap(med[2])} + <span>işsizlik ${money(un[1])}</span> ${wrap(un[2])}`;
    };
    const small = `class="text-muted fw-normal" style="font-size:.75rem"`;
    const share = (v) => (r.gross > 0 ? `<div ${small}>${((v / r.gross) * 100).toFixed(1)}%</div>` : "");

    const row = (n, v, cls = "", hint = "") =>
      `<tr class="${cls}"><td class="small">${n}${hint ? `<div ${small}>${hint}</div>` : ""}</td><td class="text-end">${money(v)}${share(v)}</td></tr>`;

    // Pensiya kartı (summary başlığının altında)
    $("salPension").innerHTML = r.gross > 0 ? `
      <div class="pension-card">
        <span class="pension-ico">🏦</span>
        <div class="flex-grow-1">
          <small>Sosial sığortaya (pensiya) hər ay</small>
          <strong>${money(pension)}</strong>
          <span>Sizdən ${money(penMe)} + işəgötürəndən ${money(penEr)} · ildə ${money(pension * 12)}</span>
        </div>
      </div>` : "";

    $("salTable").innerHTML =
      `<tr class="sal-group"><td colspan="2">Gross maaşınız (${money(r.gross)}${r.gross > 0 ? " = 100%" : ""}) necə bölünür</td></tr>` +
      row("💵 Əlinizə çatan (net)", r.net, "sal-net") +
      row("🏦 Sosial sığorta (pensiya) — sizin payınız", penMe, "", hintOf("DSMF (sosial sığorta)")) +
      row("🏛️ Gəlir vergisi", tax, "", hintOf("Gəlir vergisi")) +
      row("🩺 Tibbi və işsizlik sığortası", insMe, "", insHint(r.employee)) +
      `<tr class="sal-group"><td colspan="2">İşəgötürən maaşdan əlavə ödəyir</td></tr>` +
      row("🏦 Sosial sığorta (pensiya) — işəgötürən payı", penEr, "", hintOf("DSMF (sosial sığorta)", r.employer)) +
      row("🩺 Tibbi və işsizlik sığortası", r.employerTotal - penEr, "", insHint(r.employer)) +
      row("<strong>İşəgötürənin sizə görə ümumi xərci</strong>", r.cost, "sal-sum");
    $("salFoot").textContent = `${o.sector === "state" ? "Dövlət və neft-qaz sektoru" : "Qeyri-dövlət, qeyri neft-qaz sektoru"} · ${o.year} · ${o.main ? "əsas iş yeri" : "əlavə iş yeri"}`;
  }

  $("salForm").addEventListener("input", render);
  $("salForm").addEventListener("change", render);
  $("salForm").addEventListener("submit", (e) => e.preventDefault());
  render();
})();
