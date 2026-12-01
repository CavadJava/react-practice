(function () {
  "use strict";
  /* Kredit limitim: maaş + gəlirlər + mövcud kreditlər → təxmini aylıq ödəniş imkanı və kredit məbləği aralığı.
     Qayda (Mərkəzi Bank): bütün istehlak kreditləri üzrə aylıq ödəniş / xalis gəlir (BGN, DTI)
       ≤ 45%  — normal;  45–70% — "əlavə riskli" (banklar adətən imtina edir);  > 70% — istehlak krediti verilmir.
     Aralıq: ehtiyatlı hal (yalnız rəsmi gəlir, DTI 40%, yüksək faiz) ↔ optimist hal (DTI 45%, qeyri-rəsmi gəlirin yarısı, aşağı faiz).
     Heç bir məlumat serverə göndərilmir. Parametrləri dəyişmək üçün CFG. */
  const CFG = {
    dtiNorm: 45,          // Mərkəzi Bank: normal hədd
    dtiMax: 70,           // Mərkəzi Bank: istehlak krediti qadağası
    dtiSafe: 40,          // ehtiyatlı hal (bankların ehtiyat payı)
    informalShare: 0.5,   // optimist halda qeyri-rəsmi gəlirin neçə hissəsi sayılır
    rateLow: 14,          // bank məlumatı yüklənməsə: optimist faiz
    rateHigh: 26,         // ehtiyatlı faiz
  };

  const $ = (id) => document.getElementById(id);
  if (!$("limForm")) return;
  const num = (el) => Math.max(0, parseFloat(String(el.value).replace(",", ".")) || 0);
  const money = (n) => Math.round(n).toLocaleString("az-AZ") + " ₼";
  const round = (n, step) => Math.floor(n / step) * step;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Annuitet: aylıq ödənişə görə maksimum məbləğ
  const pv = (pay, rate, n) => { const r = rate / 1200; return r === 0 ? pay * n : (pay * (1 - Math.pow(1 + r, -n))) / r; };

  /* ---------- Mövcud kreditlər siyahısı ---------- */
  const debts = $("limDebts");
  function addDebt(name = "", pay = "") {
    const row = document.createElement("div");
    row.className = "lim-debt";
    row.innerHTML = `<input type="text" class="form-control form-control-sm" placeholder="Kredit" aria-label="Kreditin adı" value="${esc(name)}">
      <div class="input-group input-group-sm"><input type="number" min="0" step="10" class="form-control" placeholder="0" aria-label="Aylıq ödəniş" value="${esc(pay)}" inputmode="decimal"><span class="input-group-text">₼/ay</span></div>
      <button type="button" class="btn btn-sm btn-link text-danger lim-del" aria-label="Sil">✕</button>`;
    debts.appendChild(row);
    return row;
  }
  $("limAddDebt").addEventListener("click", () => { addDebt().querySelector("input").focus(); calc(); });
  debts.addEventListener("click", (e) => { if (e.target.closest(".lim-del")) { e.target.closest(".lim-debt").remove(); calc(); } });
  addDebt("", "");

  /* ---------- Bank faizləri (data/banks.json, loan.js ilə eyni mənbə) ---------- */
  const CONSUMER = (name) => !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt|kart|təhsil|pensiya|ipoteka|avto|biznes|aqro|tələbə/i.test(name);
  let LOANS = [];
  let rateLow = CFG.rateLow, rateHigh = CFG.rateHigh;
  // Avtokredit: banks.json-da yoxdur — bankların elan etdiyi "…-dən" faizlər (təxmini, 2026; banco.az və bank saytlarında yoxlayın)
  const AUTO = [
    { bank: "ABB", name: "Avtomobil krediti", rate: 13, max: 200000 },
    { bank: "Xalq Bank", name: "Avtokredit", rate: 10, max: null },
    { bank: "Kapital Bank", name: "Avtokredit", rate: 12, max: null },
    { bank: "Bank Respublika", name: "Avtokredit", rate: 12, max: 100000 },
    { bank: "Yapı Kredi Bank", name: "Avtokredit", rate: 14, max: null },
  ];
  const AUTO_LOW = 12, AUTO_HIGH = 20; // Avtomobil tabındakı "Kreditim" bloku üçün
  const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))]; };
  fetch("data/banks.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.loans) return;
      LOANS = Object.entries(d.loans).flatMap(([bank, list]) =>
        list.filter(([name, rate]) => rate != null && rate > 0 && CONSUMER(name)).map(([name, rate, max]) => ({ bank, name, rate, max })));
      if (LOANS.length >= 3) {
        const rates = LOANS.map((l) => l.rate);
        rateLow = pct(rates, 0.25);              // elan olunan faizlərin aşağı dörddə biri
        rateHigh = Math.max(pct(rates, 0.75) + 5, rateLow + 6); // elan "…-dən" olduğu üçün real faiz adətən yuxarıdır
      }
      calc();
    })
    .catch(() => calc());

  /* ---------- Hesablama ---------- */
  function calc() {
    const salary = num($("limSalary")), other = num($("limOther")), informal = num($("limInformal"));
    const months = +$("limMonths").value, hist = $("limHistory").value, payroll = $("limPayroll").checked;
    const existing = [...debts.querySelectorAll('input[type="number"]')].reduce((s, i) => s + num(i), 0);

    const official = salary + other;
    const incomeOpt = official + informal * CFG.informalShare;
    const dtiNow = official > 0 ? (existing / official) * 100 : existing > 0 ? 999 : 0;

    // Risk amilləri: hər biri faizi qaldırır və/və ya borc yükü həddini endirir (bankların risk qiymətləndirməsinin təxmini modeli)
    const late = $("limLate").value, bokt = $("limBokt").value;
    const baseLo = rateLow, baseHi = rateHigh;
    let dtiLo = CFG.dtiSafe, dtiHi = CFG.dtiNorm, rLo = baseLo, rHi = baseHi;
    const adj = [], risk = (cond, txt, d) => {
      if (!cond) return;
      dtiLo += d.lo || 0; dtiHi += d.hi || 0; rLo += d.rl || 0; rHi += d.rh || 0;
      const parts = [];
      if (d.rl || d.rh) parts.push(`faiz +${d.rl === d.rh || !d.rh ? d.rl : `${d.rl}…${d.rh}`}%`);
      if (d.lo || d.hi) parts.push(`borc yükü həddi ${d.hi ? d.hi : d.lo}%`);
      adj.push(`${txt}: ${parts.join(", ")}`);
    };
    risk(!payroll, "Maaş rəsmi köçürülmür", { lo: -5, rl: 2, rh: 0 });
    risk(hist === "none", "Kredit tarixçəsi yoxdur", { rl: 1.5, rh: 1.5 });
    risk(late === "short", "Gecikmə olub (30 günədək)", { lo: -5, rl: 2, rh: 2 });
    risk(late === "long", "Gecikmə olub (30 gündən çox)", { lo: -10, hi: -10, rl: 5, rh: 5 });
    risk(late === "now", "Hazırda gecikmə var", { lo: -40, hi: -45, rl: 8, rh: 8 });
    risk(bokt === "closed", "BOKT krediti olub", { rl: 1, rh: 1 });
    risk(bokt === "active", "Hazırda BOKT krediti var", { lo: -5, rl: 2.5, rh: 2.5 });
    dtiLo = Math.max(0, dtiLo); dtiHi = Math.max(0, dtiHi);
    const rateAdd = rLo - baseLo;

    const payMin = Math.max(0, official * dtiLo / 100 - existing);
    const payMax = Math.max(0, incomeOpt * dtiHi / 100 - existing);
    const amtMin = round(pv(payMin, rHi, months), 100);
    const amtMax = round(pv(payMax, rLo, months), 100);
    const likely = round(pv((payMin + payMax) / 2, (rLo + rHi) / 2, months), 100);

    const st = $("limStatus"), why = [];
    $("limDtiNow").textContent = official > 0 ? `${dtiNow.toFixed(0)}%` : "—";
    const fill = $("limFill");
    fill.style.width = `${Math.min(100, (dtiNow / 80) * 100)}%`;
    fill.className = "lim-fill " + (dtiNow > CFG.dtiMax ? "bad" : dtiNow > CFG.dtiNorm ? "warn" : "ok");

    if (official <= 0) {
      $("limPay").textContent = "—"; $("limAmount").textContent = "—"; $("limLikely").textContent = "";
      st.className = "lim-status"; st.textContent = "Xalis maaşınızı və ya rəsmi gəlirinizi yazın.";
      $("limWhy").innerHTML = ""; renderBanks(0, 0, months); return;
    }

    if (dtiNow > CFG.dtiMax) {
      st.className = "lim-status bad";
      st.innerHTML = `⛔ Mövcud ödənişlər gəlirinizin ${dtiNow.toFixed(0)}%-i — ${CFG.dtiMax}%-dən çox olduqda yeni istehlak krediti verilmir.`;
    } else if (dtiNow >= CFG.dtiNorm) {
      st.className = "lim-status warn";
      st.innerHTML = `⚠️ Borc yükünüz ${dtiNow.toFixed(0)}% — ${CFG.dtiNorm}%-dən yuxarıdır. Banklar belə müraciətləri adətən rədd edir; əvvəlcə mövcud borcu azaltmaq məsləhətdir.`;
    } else if (late === "now") {
      st.className = "lim-status bad";
      st.textContent = "⛔ Hazırda gecikmə varsa, banklar yeni kredit vermir. Əvvəlcə gecikmiş borcu bağlayın.";
    } else if (payMax < 30) {
      st.className = "lim-status warn";
      st.textContent = "Yeni kredit üçün aylıq ödəniş yeri demək olar ki, qalmayıb.";
    } else {
      st.className = "lim-status ok";
      st.innerHTML = `✅ Borc yükünüz ${dtiNow.toFixed(0)}% — normal həddə. Yeni kredit üçün yeriniz var.`;
    }

    $("limPay").textContent = payMax <= 0 ? "0 ₼" : `${money(round(payMin, 10))} – ${money(round(payMax, 10))}`;
    $("limAmount").textContent = amtMax <= 0 ? "0 ₼" : `${money(amtMin)} – ${money(amtMax)}`;
    $("limLikely").textContent = amtMax > 0 ? `Ən ehtimal olunan: ≈ ${money(likely)} · ${months} ay · faiz ≈ ${rLo.toFixed(1)}–${rHi.toFixed(1)}%` : "";

    const m2 = (n) => Math.round(n).toLocaleString("az-AZ");
    const step = (t, f, r) => `<li><span class="lim-n-t">${t}</span><code>${f}</code><b>= ${r}</b></li>`;
    // Hesablama qeydi: hər addım düstur + istifadəçinin rəqəmləri
    const debtList = [...debts.querySelectorAll('input[type="number"]')].map(num).filter((v) => v > 0);
    const notes = [
      step("Rəsmi gəlir", `${m2(salary)} + ${m2(other)}`, money(official)),
      informal ? step("Optimist gəlir", `${m2(official)} + ${m2(informal)} × ${CFG.informalShare * 100}%`, money(incomeOpt)) : "",
      step("Mövcud aylıq ödənişlər", debtList.length ? debtList.map(m2).join(" + ") : "0", money(existing)),
      step("Hazırkı borc yükü", `${m2(existing)} ÷ ${m2(official)}`, `${dtiNow.toFixed(1)}%`),
      step("Ehtiyatlı ödəniş imkanı", `${m2(official)} × ${dtiLo}% − ${m2(existing)}`, money(payMin)),
      step("Optimist ödəniş imkanı", `${m2(incomeOpt)} × ${dtiHi}% − ${m2(existing)}`, money(payMax)),
      step("Minimum məbləğ", `${m2(payMin)} × (1 − (1 + ${rHi.toFixed(1)}%/12)<sup>−${months}</sup>) ÷ (${rHi.toFixed(1)}%/12)`, money(amtMin)),
      step("Maksimum məbləğ", `${m2(payMax)} × (1 − (1 + ${rLo.toFixed(1)}%/12)<sup>−${months}</sup>) ÷ (${rLo.toFixed(1)}%/12)`, money(amtMax)),
      step("Ən ehtimal olunan", `${m2((payMin + payMax) / 2)} ₼/ay · ${((rLo + rHi) / 2).toFixed(1)}% · ${months} ay`, `≈ ${money(likely)}`),
    ].filter(Boolean);
    if (adj.length) notes.splice(notes.findIndex((x) => x.includes("Minimum məbləğ")), 0, step("Faiz aralığı", `bazar ${baseLo.toFixed(1)}–${baseHi.toFixed(1)}% + risk əlavələri`, `${rLo.toFixed(1)}–${rHi.toFixed(1)}%`));
    $("limWhy").innerHTML = `<details class="lim-note" open><summary>📝 Hesablama necə aparıldı</summary><ol>${notes.join("")}</ol>
      ${adj.length ? `<div class="lim-n-adj">${adj.map((x) => `<div>• ${x}</div>`).join("")}</div>` : ""}
      <div class="lim-n-src">Faiz aralığı (${rLo.toFixed(1)}–${rHi.toFixed(1)}%) saytdakı bankların elan etdiyi nağd kredit faizlərindən götürülür. Hədlər: ${CFG.dtiNorm}% normal, ${CFG.dtiMax}% qadağa (Mərkəzi Bank).</div></details>`;

    renderBanks(payMin, payMax, months, rateAdd);
  }

  function renderBanks(payMin, payMax, months, add = 0) {
    const tb = $("limBanks");
    if (!LOANS.length) { tb.innerHTML = `<tr><td colspan="5" class="text-muted">Bank məlumatı yüklənmədi.</td></tr>`; return; }
    // Hər bank üçün ən aşağı faizli nağd/istehlak məhsulu
    const best = new Map();
    for (const l of LOANS) { const b = best.get(l.bank); if (!b || l.rate < b.rate) best.set(l.bank, l); }
    const rows = [...best.values()].map((l) => {
      const r = l.rate + add;
      let lo = round(pv(payMin, r + 4, months), 100), hi = round(pv(payMax, r, months), 100);
      const capped = l.max && hi > l.max;
      if (l.max) { hi = Math.min(hi, l.max); lo = Math.min(lo, l.max); }
      return { ...l, lo, hi, capped };
    }).sort((a, b) => b.hi - a.hi);
    tb.innerHTML = rows.map((x) => `<tr${x.hi <= 0 ? ' class="text-muted"' : ""}>
      <td><strong>${esc(x.bank.replace(/\s*\(.*\)\s*$/, ""))}</strong><div class="small text-muted">${esc(x.name)}</div></td>
      <td class="text-end">${x.rate.toFixed(1)}%</td>
      <td class="text-end">${x.max ? money(x.max) : "—"}</td>
      <td class="text-end"><strong>${x.hi > 0 ? `${money(x.lo)} – ${money(x.hi)}` : "—"}</strong>${x.capped ? '<div class="small text-muted">bank limiti ilə</div>' : ""}</td>
      <td class="text-end">${x.hi > 0 ? `<button type="button" class="btn btn-sm btn-outline-primary lim-go" data-bank="${esc(x.bank)}" data-name="${esc(x.name)}" data-rate="${x.rate}" data-max="${x.max || ""}" data-amt="${x.hi}">Hesabla</button>` : ""}</td>
    </tr>`).join("");
  }

  // "Hesabla" → Kredit tabında bu bank və məbləğlə ödəniş cədvəli
  $("limBanks").addEventListener("click", (e) => {
    const b = e.target.closest(".lim-go");
    if (!b) return;
    const d = b.dataset;
    const amt = document.getElementById("loanAmount"), mon = document.getElementById("loanMonths");
    if (amt) amt.value = d.amt;
    if (mon) mon.value = $("limMonths").value;
    if (window.LoanCalc) window.LoanCalc.pick({ bank: d.bank, name: d.name, rate: d.rate, max: d.max });
    const tab = document.querySelector('.side-tab[data-tab="loan"]');
    if (tab) tab.click();
  });

  /* ---------- Avtomobil tabında "Kreditim" bloku: gətirmə xərcinin yekunu + maaş → avtokredit ---------- */
  function carLoan() {
    const out = $("clOut");
    if (!out) return;
    const manual = num($("clPrice"));
    const price = manual || window.CarCost || 0, sal = num($("clSalary")), debt = num($("clDebt"));
    $("clPriceHint").textContent = manual ? "Əl ilə yazdığınız qiymət istifadə olunur." : window.CarCost ? `Boş qalsa — gətirmə xərcinin yekunu: ${money(window.CarCost)}` : "";
    const down = +$("clDown").value, months = +$("clMonths").value;
    const need = price * (1 - down / 100);
    const payAt = (rate) => { const r = rate / 1200; return r ? (need * r) / (1 - Math.pow(1 + r, -months)) : need / months; };
    const pLo = payAt(AUTO_LOW), pHi = payAt(AUTO_HIGH);
    if (price <= 0) { out.innerHTML = `<p class="small text-muted mb-0">Maşının qiymətini yazın və ya yuxarıda gətirmə xərcini hesablayın.</p>`; $("clBanks").innerHTML = ""; return; }
    const dtiNow = sal > 0 ? (debt / sal) * 100 : 0;
    const dtiNew = sal > 0 ? ((debt + (pLo + pHi) / 2) / sal) * 100 : 0;
    const room = sal * CFG.dtiNorm / 100 - debt;
    const cls = !sal ? "" : dtiNew <= CFG.dtiSafe ? "ok" : dtiNew <= CFG.dtiNorm ? "warn" : "bad";
    const msg = !sal ? "Maaşınızı yazın — imkanınıza uyğun olub-olmadığını yoxlayaq."
      : dtiNew <= CFG.dtiSafe ? "✅ İmkanınız daxilindədir."
      : dtiNew <= CFG.dtiNorm ? `⚠️ Sərhəddədir (${CFG.dtiNorm}%-ə yaxın) — bank razılaşmaya da bilər.`
      : `⛔ Borc yükü ${CFG.dtiNorm}%-i keçir — ilkin ödənişi artırın və ya müddəti uzadın.`;
    const maxCar = room > 0 ? round(pv(room, (AUTO_LOW + AUTO_HIGH) / 2, months) / (1 - down / 100), 500) : 0;
    out.innerHTML = `<dl class="car-loan-dl">
        <dt>İlkin ödəniş (${down}%)</dt><dd>${money(price - need)}</dd>
        <dt>Kredit məbləği</dt><dd>${money(need)}</dd>
        <dt>Aylıq ödəniş (${AUTO_LOW}–${AUTO_HIGH}%)</dt><dd><b>${money(pLo)} – ${money(pHi)}</b></dd>
        <dt>Ümumi faiz</dt><dd>${money(pLo * months - need)} – ${money(pHi * months - need)}</dd>
        ${sal ? `<dt>Borc yükü</dt><dd>${dtiNow.toFixed(0)}% → <b>${dtiNew.toFixed(0)}%</b></dd>` : ""}
      </dl>
      <div class="lim-status ${cls}">${msg}</div>
      ${sal && room > 0 ? `<p class="small text-muted mb-0">Bu maaşla ${months} aya ala biləcəyiniz maşın ≈ <b>${money(maxCar)}</b>-dək.</p>` : ""}
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">Kredit məbləği</span><code>${Math.round(price).toLocaleString("az-AZ")} × (1 − ${down}%)</code><b>= ${money(need)}</b></li>
        <li><span class="lim-n-t">Aylıq ödəniş</span><code>${Math.round(need).toLocaleString("az-AZ")} × r ÷ (1 − (1 + r)<sup>−${months}</sup>), r = faiz/12</code><b>= ${money(pLo)} – ${money(pHi)}</b></li>
        ${sal ? `<li><span class="lim-n-t">Yeni borc yükü</span><code>(${Math.round(debt)} + ${Math.round((pLo + pHi) / 2)}) ÷ ${Math.round(sal)}</code><b>= ${dtiNew.toFixed(1)}%</b></li>` : ""}
      </ol><div class="lim-n-src">Faiz aralığı (${AUTO_LOW}–${AUTO_HIGH}%) bankların elan etdiyi avtokredit faizlərindən götürülür (2026, təxmini). Hədd: ${CFG.dtiNorm}% (Mərkəzi Bank).</div></details>`;
    // Banklar üzrə aylıq ödəniş
    $("clBanks").innerHTML = AUTO.map((b) => ({ ...b, pay: payAt(b.rate), over: b.max && need > b.max })).sort((a, b) => a.pay - b.pay).map((b) =>
      `<tr${b.over ? ' class="text-muted"' : ""}><td><strong>${esc(b.bank)}</strong></td><td class="text-end">${b.rate}%</td><td class="text-end"><b>${money(b.pay)}</b>${b.over ? '<div class="small">limiti keçir</div>' : ""}</td><td class="text-end">${money(b.pay * months - need)}</td></tr>`).join("");
  }
  /* ---------- Kredit · lizinq · nağd: eyni maşın, eyni müddət — ümumi xərc ----------
     Kredit/lizinq: ilkin + aylıq × n + komissiya; nağd: qiymətin hamısı bu gün.
     Ədalətli olsun deyə hər variantda "itirilən depozit gəliri" əlavə olunur: bu gün verilən pul depozitdə n ay qalsaydı qazanacağı faiz. */
  function payCmp() {
    if (!$("pcCards")) return;
    const price = (num($("clPrice")) || window.CarCost || 0), down = +$("clDown").value, months = +$("clMonths").value;
    if (price <= 0) { $("pcCards").innerHTML = `<p class="small text-muted mb-0">Yuxarıda maşının qiymətini yazın.</p>`; $("pcNote").innerHTML = ""; return; }
    // İtirilən gəlir: bu gün verilən pul n ay, k-cı ayın ödənişi (n − k) ay depozitdə qalsaydı qazanacağı faiz
    const dep = num($("pcDep")) / 100, i = dep / 12, lost = (x) => x * (Math.pow(1 + i, months) - 1);
    const lostMonthly = (m) => { let s = 0; for (let k = 1; k <= months; k++) s += m * (Math.pow(1 + i, months - k) - 1); return s; };
    const pay = (amt, rate) => { const r = rate / 1200; return r ? (amt * r) / (1 - Math.pow(1 + r, -months)) : amt / months; };
    const opt = (key, name, rate, feePct) => {
      const first = price * down / 100, amt = price - first, m = pay(amt, rate), fee = amt * feePct / 100;
      const paid = first + m * months + fee, lostInc = lost(first + fee) + lostMonthly(m);
      return { key, name, first: first + fee, monthly: m, paid, lostInc, total: paid + lostInc, over: paid + lostInc - price };
    };
    const opts = [
      opt("loan", "🏦 Kredit", num($("pcLoanRate")), num($("pcLoanFee"))),
      opt("lease", "📄 Lizinq", num($("pcLeaseRate")), num($("pcLeaseFee"))),
      { key: "cash", name: "💵 Nağd", first: price, monthly: 0, paid: price, lostInc: lost(price), total: price + lost(price), over: lost(price) },
    ];
    const best = opts.reduce((a, b) => (b.total < a.total ? b : a));
    $("pcCards").innerHTML = opts.map((o) => `<div class="pc-card${o === best ? " win" : ""}">
        <div class="pc-name">${o.name}${o === best ? ' <span class="pc-badge">ən sərfəli</span>' : ""}</div>
        <dl>
          <dt>Bu gün ödəyirsiniz</dt><dd>${money(o.first)}</dd>
          <dt>Aylıq</dt><dd>${o.monthly ? money(o.monthly) + ` × ${months}` : "—"}</dd>
          <dt>Ümumi ödəniş</dt><dd>${money(o.paid)}</dd>
          <dt>İtirilən depozit gəliri</dt><dd>${money(o.lostInc)}</dd>
          <dt class="pc-tot">Əsl xərc</dt><dd class="pc-tot"><b>${money(o.total)}</b></dd>
          <dt>Qiymətdən artıq</dt><dd>+${money(o.over)}</dd>
        </dl></div>`).join("");
    const cash = opts[2], loan = opts[0];
    $("pcNote").innerHTML = `<div class="lim-status ok mt-2">${best.key === "cash"
        ? `💡 Pulunuz varsa, nağd almaq ${money(loan.total - cash.total)} ucuz başa gəlir: kredit faizi (${num($("pcLoanRate"))}%) depozit gəlirindən (${num($("pcDep"))}%) yüksəkdir.`
        : best.key === "loan"
          ? `💡 Kredit faizi depozitdən aşağı olduğu üçün pulu depozitdə saxlayıb kreditlə almaq sərfəlidir.`
          : `💡 Bu şərtlərlə lizinq ən sərfəlidir.`} Pulunuz yoxdursa, kredit və lizinqdən aşağı “Əsl xərc”i olanı seçin.</div>
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">Kredit/lizinq</span><code>ilkin ${down}% + aylıq × ${months} + komissiya</code></li>
        <li><span class="lim-n-t">Aylıq</span><code>məbləğ × r ÷ (1 − (1 + r)<sup>−${months}</sup>), r = faiz/12</code></li>
        <li><span class="lim-n-t">İtirilən depozit gəliri</span><code>hər ödəniş × ((1 + ${num($("pcDep"))}%/12)<sup>qalan ay</sup> − 1) — bu gün verilən pul ${months} ay, aylıq ödənişlər qalan aylar qədər</code></li>
        <li><span class="lim-n-t">Əsl xərc</span><code>ümumi ödəniş + itirilən depozit gəliri</code></li>
      </ol></details>`;
  }
  if ($("pcForm")) {
    ["input", "change"].forEach((ev) => { $("pcForm").addEventListener(ev, payCmp); $("carLoan").addEventListener(ev, payCmp); });
    $("pcForm").addEventListener("submit", (e) => e.preventDefault());
    document.addEventListener("car:total", payCmp);
    payCmp();
  }

  if ($("carLoan")) {
    ["input", "change"].forEach((ev) => $("carLoan").addEventListener(ev, carLoan));
    document.addEventListener("car:total", carLoan);
    // Ətraflı → Kredit limitim: maaş və mövcud ödəniş ötürülür (gəlir, gecikmə, BOKT riskləri orada)
    $("clMore").addEventListener("click", () => {
      $("limSalary").value = $("clSalary").value;
      const d = num($("clDebt"));
      debts.innerHTML = ""; addDebt("", d ? String(d) : "");
      calc();
    });
    carLoan();
  }

  $("limForm").addEventListener("input", calc);
  $("limForm").addEventListener("change", calc);
  $("limForm").addEventListener("submit", (e) => e.preventDefault());
  calc();
})();
