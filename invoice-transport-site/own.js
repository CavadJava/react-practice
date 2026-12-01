(function () {
  "use strict";
  /* Maşın saxlamağın illik xərci: yanacaq, sığorta, vergi, texniki baxış, servis, dəyər itkisi, parkinq.
     Bütün standart rəqəmlər TƏXMİNİDİR (2026) — istifadəçi hər sətri öz rəqəmi ilə dəyişə bilər.
     Mənbə qiyməti: "Kreditim" blokundakı əl ilə qiymət və ya gətirmə xərcinin yekunu (window.CarCost). */
  const $ = (id) => document.getElementById(id);
  if (!$("ownForm")) return;
  const num = (el) => Math.max(0, parseFloat(String(el.value).replace(",", ".")) || 0);
  const money = (n) => Math.round(n).toLocaleString("az-AZ") + " ₼";
  const m2 = (n) => (Math.round(n * 100) / 100).toLocaleString("az-AZ");

  // Yanacaq: qiymət (₼ / litr və ya kVt·saat) və tipik sərfiyyat (100 km-ə)
  const FUEL = {
    ai92: { price: 1.10, use: 8.5, unit: "l" },
    ai95: { price: 1.60, use: 8.5, unit: "l" },
    diesel: { price: 1.10, use: 6.5, unit: "l" },
    hybrid: { price: 1.10, use: 5.0, unit: "l" },
    ev: { price: 0.11, use: 16, unit: "kVt·s" },
  };
  // İcbari sığorta (təxmini, mühərrik həcminə görə) — dəqiq məbləğ sığorta şirkətindən
  const osago = (cc, fuel) => (fuel === "ev" ? 50 : cc <= 1500 ? 50 : cc <= 2000 ? 55 : cc <= 2500 ? 60 : cc <= 3000 ? 65 : cc <= 3500 ? 70 : 80);
  // Servis/təmir və dəyər itkisi yaşa görə
  const service = (age, fuel) => (age < 3 ? 300 : age < 7 ? 600 : 1000) * (fuel === "ev" ? 0.5 : 1);
  const depRate = (age) => (age < 3 ? 15 : age < 7 ? 10 : 6);

  // Elektromobil bazarda bir az tez ucuzlaşır (batareya riski) — illik +3 faiz bəndi (təxmini)
  const depOf = (age, fuel) => depRate(age) + (fuel === "ev" ? 3 : 0);
  // car.js yanacaq adları → bu fayldakı adlar
  const fk = (f) => (f === "petrol" ? "ai92" : f === "phev" ? "hybrid" : FUEL[f] ? f : "ai92");
  // Başqa tablar üçün (Bid Cars müqayisəsi): illik xərc (dəyər itkisi xaric) və illər üzrə satış dəyəri
  window.CarOwn = {
    yearCost(fuel, cc, age, km = 15000) {
      const k = fk(fuel), f = FUEL[k];
      return (km / 100) * f.use * f.price + osago(cc, k) + (k === "ev" ? 0 : Math.round(cc * 0.02)) + 30 + service(age, k);
    },
    resale(price, age, fuel, years) {
      const out = []; let v = price;
      for (let y = 1; y <= years; y++) { v *= 1 - depOf(age + y - 1, fk(fuel)) / 100; out.push(v); }
      return out;
    },
  };

  const auto = new Set(["ownFuelPrice", "ownUse", "ownIns", "ownTax", "ownService"]); // istifadəçi dəyişməyibsə avtomatik doldurulur
  ["ownFuelPrice", "ownUse", "ownIns", "ownTax", "ownService"].forEach((id) =>
    $(id).addEventListener("input", () => auto.delete(id)));

  function price() {
    const manual = $("clPrice") ? num($("clPrice")) : 0;
    return num($("ownPrice")) || manual || window.CarCost || 0;
  }

  function calc() {
    const fuel = $("ownFuel").value, cc = num($("ownCc")), age = num($("ownAge")), km = num($("ownKm"));
    const f = FUEL[fuel];
    $("ownCcBox").hidden = fuel === "ev";
    $("ownUseUnit").textContent = `${f.unit}/100 km`;
    $("ownPriceUnit").textContent = `₼/${f.unit}`;
    if (auto.has("ownFuelPrice")) $("ownFuelPrice").value = f.price;
    if (auto.has("ownUse")) $("ownUse").value = f.use;
    if (auto.has("ownIns")) $("ownIns").value = osago(cc, fuel);
    if (auto.has("ownTax")) $("ownTax").value = fuel === "ev" ? 0 : Math.round(cc * 0.02);
    if (auto.has("ownService")) $("ownService").value = service(age, fuel);

    const p = price();
    $("ownPriceHint").textContent = num($("ownPrice")) ? "" : p ? `Boş qalsa — ${money(p)} (Kreditim və ya gətirmə xərcindən)` : "";
    const fuelCost = (km / 100) * num($("ownUse")) * num($("ownFuelPrice"));
    const kasko = $("ownKasko").checked ? p * 0.03 : 0;
    const dep = p * depRate(age) / 100;
    const rows = [
      ["⛽ Yanacaq / elektrik", fuelCost, `${m2(km)} km ÷ 100 × ${m2(num($("ownUse")))} ${f.unit} × ${m2(num($("ownFuelPrice")))} ₼`],
      ["🛡️ İcbari sığorta", num($("ownIns")), "mühərrik həcminə görə (təxmini)"],
      ["🛡️ KASKO", kasko, kasko ? `${m2(p)} × 3%` : "seçilməyib"],
      ["🏛️ Vergi", num($("ownTax")), fuel === "ev" ? "elektromobil" : `${m2(cc)} sm³ × 0.02 ₼ (təxmini)`],
      ["🔧 Texniki baxış", num($("ownInspect")), "ildə bir dəfə"],
      ["🛠️ Servis və təmir", num($("ownService")), `${age} yaş${fuel === "ev" ? ", elektromobil (−50%)" : ""}`],
      ["🅿️ Parkinq", num($("ownPark")) * 12, `${m2(num($("ownPark")))} ₼ × 12 ay`],
      ["📉 Dəyər itkisi", dep, p ? `${m2(p)} × ${depRate(age)}%` : "maşının qiyməti yoxdur"],
    ];
    const total = rows.reduce((s, r) => s + r[1], 0);
    const cash = total - dep;
    $("ownTotal").textContent = money(total);
    $("ownMonthly").textContent = `${money(total / 12)} / ay · ${km ? `${(total / km).toFixed(2)} ₼ / km` : "—"}`;
    $("ownCash").textContent = `Cibdən çıxan (dəyər itkisi xaric): ${money(cash)} / il · ${money(cash / 12)} / ay`;
    const max = Math.max(...rows.map((r) => r[1]), 1);
    $("ownRows").innerHTML = rows.map(([n, v, how]) => `<li class="${v ? "" : "zero"}">
        <div class="own-r"><span>${n}</span><b>${money(v)}</b></div>
        <div class="own-bar"><i style="width:${(v / max) * 100}%"></i></div>
        <div class="own-how">${how}</div></li>`).join("");
  }

  /* ---------- Sərfiyyat müqayisəsi: benzin · dizel · hibrid · elektrik ----------
     Hər sətir: maşının qiyməti (nümunə), sərfiyyat, yanacaq qiyməti → 100 km, illik yanacaq, N il cəmi (yanacaq + servis [+ qiymət]).
     "Özünü çıxarır": bahalı maşının qiymət fərqi neçə ildə ucuz yanacaqla qayıdır (benzinə nisbətən). */
  const FC = [
    { k: "ai92", name: "⛽ Benzin AI-92", price: 25000, use: 8.5, fuel: 1.10, unit: "l", svc: 600 },
    { k: "diesel", name: "🛢️ Dizel", price: 28000, use: 6.5, fuel: 1.10, unit: "l", svc: 700 },
    { k: "hybrid", name: "🔋 Hibrid", price: 32000, use: 5.0, fuel: 1.10, unit: "l", svc: 550 },
    { k: "ev", name: "⚡ Elektrik", price: 35000, use: 16, fuel: 0.11, unit: "kVt·s", svc: 300 },
  ];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const cell = (k, f, v, step) => `<input type="number" min="0" step="${step}" class="form-control form-control-sm text-end" data-k="${k}" data-f="${f}" value="${v}" aria-label="${f}">`;
  $("fcRows").innerHTML = FC.map((r) => `<tr data-k="${r.k}">
      <td><strong>${esc(r.name)}</strong></td>
      <td>${cell(r.k, "price", r.price, 500)}</td>
      <td><div class="input-group input-group-sm">${cell(r.k, "use", r.use, 0.1)}<span class="input-group-text">${r.unit}</span></div></td>
      <td>${cell(r.k, "fuel", r.fuel, 0.01)}</td>
      <td class="text-end fc-100"></td><td class="text-end fc-year"></td><td class="text-end fc-tot"></td></tr>`).join("");

  function fcCalc() {
    const km = num($("fcKm")), years = Math.max(1, num($("fcYears"))), buy = $("fcBuy").checked;
    $("fcTotHead").textContent = `${years} il cəmi`;
    const v = (k, f) => num($("fcRows").querySelector(`input[data-k="${k}"][data-f="${f}"]`));
    const res = FC.map((r) => {
      const per100 = v(r.k, "use") * v(r.k, "fuel"), year = (km / 100) * per100;
      const run = (year + r.svc) * years;
      return { ...r, per100, year, total: run + (buy ? v(r.k, "price") : 0), price: v(r.k, "price"), runYear: year + r.svc };
    });
    const best = res.reduce((a, b) => (b.total < a.total ? b : a));
    const base = res[0];
    res.forEach((r) => {
      const tr = $("fcRows").querySelector(`tr[data-k="${r.k}"]`);
      tr.classList.toggle("fc-win", r === best);
      tr.querySelector(".fc-100").textContent = `${r.per100.toFixed(2)} ₼`;
      tr.querySelector(".fc-year").textContent = money(r.year);
      tr.querySelector(".fc-tot").innerHTML = `<b>${money(r.total)}</b>`;
    });
    // Benzinə nisbətən: illik qənaət və qiymət fərqinin qayıtma müddəti
    const lines = res.slice(1).map((r) => {
      const save = base.runYear - r.runYear, extra = r.price - base.price;
      let pay = "";
      if (buy && extra > 0 && save > 0) { const y = extra / save; pay = y <= years ? ` · qiymət fərqi <b>${y.toFixed(1)} ildə</b> qayıdır ✅` : ` · qiymət fərqi ${y.toFixed(1)} ildə qayıdır (${years} ildən çox) ⚠️`; }
      else if (buy && extra > 0 && save <= 0) pay = " · qiymət fərqi qayıtmır ⛔";
      return `<li>${esc(r.name)}: ildə ${save >= 0 ? `<b>${money(save)}</b> qənaət` : `<b>${money(-save)}</b> artıq xərc`}${pay}</li>`;
    });
    $("fcVerdict").innerHTML = `<div class="fc-best">🏆 ${years} il üçün ən sərfəli: <b>${esc(best.name)}</b> — ${money(best.total)}</div>
      <ul class="small mb-0">${lines.join("")}</ul>
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">100 km</span><code>sərfiyyat × qiymət</code></li>
        <li><span class="lim-n-t">İllik yanacaq</span><code>${Math.round(km).toLocaleString("az-AZ")} km ÷ 100 × 100 km-in qiyməti</code></li>
        <li><span class="lim-n-t">${years} il cəmi</span><code>(illik yanacaq + servis) × ${years}${buy ? " + maşının qiyməti" : ""}</code></li>
        <li><span class="lim-n-t">Qayıtma müddəti</span><code>qiymət fərqi ÷ illik qənaət (benzinə nisbətən)</code></li>
      </ol><div class="lim-n-src">Servis (ildə): benzin 600, dizel 700, hibrid 550, elektrik 300 ₼ — təxmini.</div></details>`;
  }
  ["input", "change"].forEach((ev) => $("fcForm").addEventListener(ev, fcCalc));
  $("fcForm").addEventListener("submit", (e) => e.preventDefault());
  fcCalc();

  /* ---------- Satış dəyəri proqnozu: N ildən sonra təxminən neçəyə satılar ---------- */
  function rsCalc() {
    const fuel = $("ownFuel").value, age = num($("ownAge")), years = Math.min(15, Math.max(1, num($("rsYears"))));
    const p = num($("rsPrice")) || price();
    $("rsPriceHint").textContent = num($("rsPrice")) ? "" : p ? `Boş qalsa — ${money(p)} (yuxarıdakı qiymət)` : "";
    if (!p) { $("rsOut").innerHTML = `<p class="text-muted small mb-0">Maşının qiymətini yazın.</p>`; return; }
    const vals = window.CarOwn.resale(p, age, fuel, years);
    const last = vals[vals.length - 1];
    $("rsOut").innerHTML = `<div class="fc-best">📉 ${years} ildən sonra təxminən <b>${money(last)}</b> — itki ${money(p - last)} (${Math.round((1 - last / p) * 100)}%)</div>
      <div class="table-responsive"><table class="table table-sm mb-0"><thead><tr><th>İl</th><th>Yaş</th><th class="text-end">İllik itki</th><th class="text-end">Dəyər</th></tr></thead><tbody>
      ${vals.map((v, i) => `<tr><td>${i + 1}</td><td>${age + i + 1}</td><td class="text-end">${depOf(age + i, fuel)}%</td><td class="text-end"><b>${money(v)}</b></td></tr>`).join("")}
      </tbody></table></div>
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">Hər il</span><code>dəyər × (1 − illik itki)</code></li>
        <li><span class="lim-n-t">İllik itki yaşa görə</span><code>0–2 yaş 15% · 3–6 yaş 10% · 7+ yaş 6%${fuel === "ev" ? " · elektrik +3%" : ""}</code></li>
      </ol><div class="lim-n-src">Təxmini orta göstəricidir — marka, yürüş, qəza tarixçəsi və bazar vəziyyəti nəticəni xeyli dəyişir.</div></details>`;
  }
  ["input", "change"].forEach((ev) => $("rsForm").addEventListener(ev, rsCalc));
  $("rsForm").addEventListener("submit", (e) => e.preventDefault());
  ["input", "change"].forEach((ev) => $("ownForm").addEventListener(ev, rsCalc));
  document.addEventListener("car:total", rsCalc);
  rsCalc();

  ["input", "change"].forEach((ev) => $("ownForm").addEventListener(ev, calc));
  $("ownForm").addEventListener("submit", (e) => e.preventDefault());
  // Yuxarıdakı hesablar dəyişəndə (gətirmə xərci, Kreditim qiyməti) yenilə
  document.addEventListener("car:total", calc);
  if ($("clPrice")) $("clPrice").addEventListener("input", calc);
  calc();
})();
