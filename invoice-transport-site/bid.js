(function () {
  "use strict";
  /* Bid Cars: auksionda ən çox neçəyə təklif verməli (gətirmə xərci tərsinə), VIN yoxlama (NHTSA vPIC), axtarış keçidləri.
     Gətirmə xərci "Avtomobil gətirmək" tabındakı parametrlərlə (auksion, daşınma, il, yanacaq, mühərrik) hesablanır. */
  const $ = (id) => document.getElementById(id);
  if (!$("bidForm")) return;
  const num = (id) => Math.max(0, parseFloat(String($(id).value).replace(",", ".")) || 0);
  const money = (n) => Math.round(n).toLocaleString("az-AZ") + " ₼";
  const usd = (n) => "$" + Math.round(n).toLocaleString("az-AZ");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FUEL_LABEL = { ev: "Elektrik", petrol: "Benzin", diesel: "Dizel", hybrid: "Hibrid", phev: "Plug-in hibrid" };

  // budget (₼) daxilində ən böyük udulma məbləği ($) — xərc udulmaya görə artandır, ikili axtarış
  function maxBid(budget) {
    const f = window.CarTotalFor;
    if (!f || f(0) > budget) return null;
    let lo = 0, hi = 300000;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) <= budget) lo = m; else hi = m; }
    return Math.floor(lo / 10) * 10;
  }

  function carInfo() {
    const fuel = $("carFuel").value, cc = $("carEngine").value, year = $("carYear").value;
    const auc = $("carAuction").value === "copart" ? "Copart" : "IAAI";
    return `${auc} · ${year} · ${FUEL_LABEL[fuel] || fuel}${fuel === "ev" ? "" : `, ${cc} sm³`}`;
  }

  function calc() {
    const market = num("bidMarket"), repair = num("bidRepair"), margin = num("bidMargin");
    $("bidCarInfo").textContent = carInfo();
    if (!market || !window.CarTotalFor) { $("bidResult").innerHTML = `<p class="text-muted mb-0">Bakıdakı bazar qiymətini yazın.</p>`; return; }
    // Yaxşı hal: təmir yazıldığı kimi; pis hal: təmir +50%, satış qiyməti −10%
    const cases = [
      ["🟢 Yaxşı hal", market - repair - margin, `${money(market)} − təmir ${money(repair)} − qazanc ${money(margin)}`],
      ["🔴 Pis hal", market * 0.9 - repair * 1.5 - margin, `${money(market)} × 90% − təmir ${money(repair)} × 1.5 − qazanc ${money(margin)}`],
    ].map(([n, budget, how]) => {
      const b = maxBid(budget);
      return { n, budget, how, b, total: b == null ? 0 : window.CarTotalFor(b) };
    });
    const [good, bad] = cases;
    lastRange = good.b == null ? "" : `${usd(bad.b ?? 0)}–${usd(good.b)}`;
    const head = good.b == null
      ? `<div class="bid-big bad">⛔ Sərfəli deyil</div><p class="small mb-2">Hətta $0 udulmada da gətirmə xərci (${money(window.CarTotalFor(0))}) büdcəni keçir.</p>`
      : `<div class="bid-label">Maksimum təklif</div><div class="bid-big">${usd(bad.b ?? 0)} – ${usd(good.b)}</div>
         <p class="small mb-2">Bundan yuxarı təklif versəniz, Bakıda almaq daha sərfəli olur.</p>`;
    $("bidResult").innerHTML = head + `<ul class="bid-cases">${cases.map((c) => `<li>
        <div class="d-flex justify-content-between"><span>${c.n}</span><b>${c.b == null ? "—" : usd(c.b)}</b></div>
        <div class="small text-muted">Büdcə: ${money(c.budget)}${c.b == null ? "" : ` · tam gətirmə xərci ${money(c.total)}`}</div></li>`).join("")}</ul>
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        ${cases.map((c) => `<li><span class="lim-n-t">${c.n} — büdcə</span><code>${c.how} = ${money(c.budget)}</code></li>`).join("")}
        <li><span class="lim-n-t">Maksimum təklif</span><code>gətirmə xərci(udulma) ≤ büdcə olan ən böyük udulma</code></li>
      </ol><div class="lim-n-src">Gətirmə xərcinə auksion fee, sığorta, daşınma, rüsum, aksiz, ƏDV və qeydiyyat daxildir — "Avtomobil gətirmək" tabındakı parametrlərlə. Hamısı təxminidir.</div></details>`;
  }

  /* ---------- VIN yoxlama: NHTSA vPIC (ABŞ hökumətinin pulsuz, açıq servisi) — yalnız VIN göndərilir ---------- */
  let decoded = null;
  function fuelOf(r) {
    const el = (r.ElectrificationLevel || "").toUpperCase(), f = (r.FuelTypePrimary || "").toLowerCase();
    if (el.includes("PHEV")) return "phev";
    if (el.includes("BEV") || f.includes("electric")) return "ev";
    if (el.includes("HEV")) return "hybrid";
    if (f.includes("diesel")) return "diesel";
    return f ? "petrol" : "";
  }
  async function decodeVin() {
    const vin = $("bidVin").value.trim().toUpperCase();
    const out = $("bidVinOut");
    links(vin);
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { out.innerHTML = `<p class="text-danger small mb-0">VIN 17 simvol olmalıdır (I, O, Q hərfləri olmur).</p>`; return; }
    out.innerHTML = `<p class="small text-muted mb-0">Yoxlanılır…</p>`;
    try {
      const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
      const r = (await res.json()).Results[0];
      if (!r.Make) throw new Error(r.ErrorText || "tapılmadı");
      const cc = Math.round(parseFloat(r.DisplacementCC) || 0);
      decoded = { year: parseInt(r.ModelYear, 10) || 0, fuel: fuelOf(r), cc, name: [r.ModelYear, r.Make, r.Model].filter(Boolean).join(" ") };
      const rows = [["Marka", r.Make], ["Model", [r.Model, r.Trim].filter(Boolean).join(" ")], ["İl", r.ModelYear],
        ["Kuzov", r.BodyClass], ["Yanacaq", FUEL_LABEL[decoded.fuel] || r.FuelTypePrimary], ["Mühərrik", cc ? `${cc} sm³${r.EngineCylinders ? `, ${r.EngineCylinders} silindr` : ""}` : ""],
        ["Ötürücü", r.DriveType], ["İstehsal", [r.PlantCountry, r.Manufacturer].filter(Boolean).join(" · ")]].filter(([, v]) => v);
      out.innerHTML = `<table class="table table-sm bid-vin mb-2"><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
        <button type="button" class="btn btn-sm btn-primary" id="bidApply">⬇️ İl, yanacaq və mühərriki hesablamaya ötür</button>`;
      $("bidApply").addEventListener("click", applyVin);
    } catch (e) {
      out.innerHTML = `<p class="text-danger small mb-0">VIN tapılmadı və ya servis cavab vermir (${esc(e.message)}).</p>`;
    }
  }
  function applyVin() {
    if (!decoded) return;
    if (decoded.year) $("carYear").value = decoded.year;
    if (decoded.fuel) $("carFuel").value = decoded.fuel;
    if (decoded.cc) $("carEngine").value = decoded.cc;
    $("carForm").dispatchEvent(new Event("input", { bubbles: true }));
    calc();
    $("bidApply").textContent = "✅ Ötürüldü";
  }

  /* ---------- Axtarış keçidləri: tarixçəyə istifadəçi özü baxır ---------- */
  function links(q) {
    q = (q || $("bidVin").value).trim();
    const e = encodeURIComponent(q);
    $("bidLinks").innerHTML = q ? [
      ["Copart", `https://www.copart.com/lotSearchResults?query=${e}`],
      ["IAAI", `https://www.iaai.com/Search?Keyword=${e}`],
      ["bid.cars", `https://bid.cars/en/search/results?search-type=typing&query=${e}`],
    ].map(([n, u]) => `<a class="btn-soft" href="${u}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join("") : "";
  }

  /* ---------- 4. Təklif qeydləri: yalnız bu brauzerdə (localStorage) ---------- */
  const NKEY = "bidNotes.v1";
  const loadNotes = () => { try { return JSON.parse(localStorage.getItem(NKEY)) || []; } catch { return []; } };
  const saveNotes = (a) => { try { localStorage.setItem(NKEY, JSON.stringify(a)); } catch {} };
  let lastRange = "";
  function renderNotes() {
    const a = loadNotes();
    $("bidNotes").innerHTML = a.length ? a.map((n, i) => `<li>
        <div class="d-flex justify-content-between gap-2"><b>${esc(n.title || n.vin || "Lot")}</b><button type="button" class="btn btn-sm btn-link text-danger p-0" data-del="${i}" aria-label="Sil">✕</button></div>
        <div class="small text-muted">${esc([n.vin, n.range && `maks. ${n.range}`, n.date].filter(Boolean).join(" · "))}</div>
        ${n.text ? `<div class="small">${esc(n.text)}</div>` : ""}</li>`).join("")
      : `<li class="small text-muted">Hələ qeyd yoxdur.</li>`;
  }
  $("bidNoteForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const vin = $("bidVin").value.trim().toUpperCase(), text = $("bidNoteText").value.trim();
    const title = $("bidNoteTitle").value.trim() || (decoded && decoded.name) || "";
    if (!vin && !title && !text) return;
    const a = loadNotes();
    a.unshift({ vin, title, text, range: lastRange, date: new Date().toLocaleDateString("az-AZ") });
    saveNotes(a.slice(0, 50));
    $("bidNoteTitle").value = $("bidNoteText").value = "";
    renderNotes();
  });
  $("bidNotes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]"); if (!b) return;
    const a = loadNotes(); a.splice(+b.dataset.del, 1); saveNotes(a); renderNotes();
  });
  renderNotes();

  /* ---------- 5. Hansı maşını gətirmək sərfəlidir: variantlar yan-yana, 5 illik xalis xərc ---------- */
  const VAR = [
    { name: "Tesla Model 3", bid: 9000, year: 2020, fuel: "ev", cc: 0, market: 38000 },
    { name: "Toyota Camry", bid: 7000, year: 2020, fuel: "petrol", cc: 2500, market: 36000 },
    { name: "Hyundai Sonata", bid: 5000, year: 2020, fuel: "petrol", cc: 2000, market: 27000 },
  ];
  const fuelOpts = (v) => Object.entries(FUEL_LABEL).map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${n}</option>`).join("");
  const inp = (i, f, v, attr = 'type="number" min="0"') => `<input ${attr} class="form-control form-control-sm" data-i="${i}" data-f="${f}" value="${esc(v)}" aria-label="${f}">`;
  function drawVar() {
    $("cvRows").innerHTML = VAR.map((r, i) => `<tr data-i="${i}">
      <td>${inp(i, "name", r.name, 'type="text"')}</td><td>${inp(i, "bid", r.bid)}</td><td>${inp(i, "year", r.year)}</td>
      <td><select class="form-select form-select-sm" data-i="${i}" data-f="fuel" aria-label="fuel">${fuelOpts(r.fuel)}</select></td>
      <td>${inp(i, "cc", r.cc)}</td><td>${inp(i, "market", r.market)}</td>
      <td class="text-end cv-imp"></td><td class="text-end cv-run"></td><td class="text-end cv-res"></td><td class="text-end cv-net"></td>
      <td>${VAR.length > 1 ? `<button type="button" class="btn btn-sm btn-link text-danger p-0" data-rm="${i}" aria-label="Sil">✕</button>` : ""}</td></tr>`).join("");
    cvCalc();
  }
  function cvCalc() {
    if (!window.CarTotalOf || !window.CarOwn) return;
    const yrs = 5, km = num("cvKm");
    const res = VAR.map((r) => {
      const age = Math.max(0, new Date().getFullYear() - (r.year || 0));
      const imp = window.CarTotalOf({ bidUsd: r.bid, year: r.year, fuel: r.fuel, cc: r.cc });
      const run = window.CarOwn.yearCost(r.fuel, r.cc, age, km) * yrs;
      const resale = window.CarOwn.resale(r.market || imp, age, r.fuel, yrs)[yrs - 1];
      return { ...r, imp, run, resale, net: imp + run - resale, save: r.market - imp };
    });
    const best = res.reduce((a, b) => (b.net < a.net ? b : a));
    res.forEach((r, i) => {
      const tr = $("cvRows").querySelector(`tr[data-i="${i}"]`);
      tr.classList.toggle("fc-win", r === best);
      tr.querySelector(".cv-imp").innerHTML = `${money(r.imp)}<div class="small ${r.save >= 0 ? "text-success" : "text-danger"}">${r.save >= 0 ? "qənaət" : "baha"} ${money(Math.abs(r.save))}</div>`;
      tr.querySelector(".cv-run").textContent = money(r.run);
      tr.querySelector(".cv-res").textContent = money(r.resale);
      tr.querySelector(".cv-net").innerHTML = `<b>${money(r.net)}</b>`;
    });
    $("cvVerdict").innerHTML = `<div class="fc-best">🏆 5 il üçün ən sərfəli: <b>${esc(best.name)}</b> — xalis ${money(best.net)} (${money(best.net / 60)} / ay)</div>
      <details class="lim-note mt-2"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">Gətirmə xərci</span><code>udulma + fee + daşınma + rüsum + aksiz + ƏDV + qeydiyyat</code></li>
        <li><span class="lim-n-t">5 il saxlama</span><code>(yanacaq ${Math.round(km).toLocaleString("az-AZ")} km + sığorta + vergi + texniki baxış + servis) × 5</code></li>
        <li><span class="lim-n-t">5 il sonra dəyər</span><code>Bakı qiyməti × illik itki (yaşa görə)</code></li>
        <li><span class="lim-n-t">Xalis xərc</span><code>gətirmə + saxlama − satış dəyəri</code></li>
      </ol><div class="lim-n-src">Daşınma və rüsum qaydaları "Avtomobil gətirmək" tabından, saxlama xərcləri "Avtomobil xərci" tabından. Təmir daxil deyil. Hamısı təxminidir.</div></details>`;
  }
  $("cvForm").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.i != null) { const r = VAR[+t.dataset.i]; r[t.dataset.f] = t.dataset.f === "name" || t.dataset.f === "fuel" ? t.value : parseFloat(t.value) || 0; }
    cvCalc();
  });
  $("cvForm").addEventListener("change", (e) => { if (e.target.dataset.f === "fuel") { VAR[+e.target.dataset.i].fuel = e.target.value; cvCalc(); } });
  $("cvForm").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { VAR.splice(+rm.dataset.rm, 1); drawVar(); }
    if (e.target.closest("#cvAdd") && VAR.length < 5) {
      const d = decoded || {};
      VAR.push({ name: d.name || `Variant ${VAR.length + 1}`, bid: 5000, year: d.year || 2020, fuel: d.fuel || "petrol", cc: d.cc || 2000, market: 25000 });
      drawVar();
    }
  });
  $("cvForm").addEventListener("submit", (e) => e.preventDefault());
  document.addEventListener("car:calc", cvCalc);
  drawVar();

  ["input", "change"].forEach((ev) => $("bidForm").addEventListener(ev, calc));
  $("bidForm").addEventListener("submit", (e) => e.preventDefault());
  $("bidVinForm").addEventListener("submit", (e) => { e.preventDefault(); decodeVin(); });
  $("bidVin").addEventListener("input", () => links());
  document.addEventListener("car:calc", calc);
  calc();
})();
