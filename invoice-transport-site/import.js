(function () {
  "use strict";

  /* ---------- Ticarət: xaricdən mal gətirmək — anbara çatanda tam dəyər və satış qiyməti ----------
     CIF (gömrük dəyəri) = malın dəyəri + daşınma + sığorta
     Gömrük rüsumu      = CIF × rüsum %
     İdxal ƏDV-si       = (CIF + rüsum) × 18%  — ƏDV ödəyicisi bunu əvəzləşdirir, maya dəyərinə daxil olmur
     Tam dəyər          = CIF + rüsum + ƏDV (əvəzləşdirilmirsə) + digər xərclər
     Satış qiyməti      = 1 ədədin tam dəyəri ÷ (1 − marja) */
  const USD_AZN = 1.70; // sayt üzrə sabit məzənnə (car.js ilə eyni)
  const VAT = 18;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n, sym = "₼", d = 2) =>
    Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d }) + " " + sym;
  // Qəpiyə yuvarlaqlaşdırma (yarım qəpik yuxarı); hər sətir bir dəfə yuvarlanır, cəm onlardan toplanır
  const r2 = (n) => Math.round(Number(((Number(n) || 0) * 100).toFixed(6))) / 100;
  const val = (id) => { const v = parseFloat($(id).value); return isFinite(v) && v > 0 ? v : 0; };
  const SYM = { USD: "$", EUR: "€", AZN: "₼" };

  const eurRate = () => val("impEur");
  const rateOf = (cur) => (cur === "USD" ? USD_AZN : cur === "EUR" ? eurRate() : 1);

  function blank(msg) {
    $("impUnit").textContent = "—";
    $("impUnitNote").textContent = "";
    $("impSale").innerHTML = `<p class="imp-warn mb-0">${esc(msg)}</p>`;
    $("impTable").innerHTML = "";
    $("impFoot").textContent = "";
  }

  function calc() {
    const cur = $("impPriceCur").value, fcur = $("impFreightCur").value;
    const useEur = cur === "EUR" || fcur === "EUR";
    $("impEurBox").hidden = !useEur;

    const name = $("impName").value.trim();
    const price = val("impPrice"), qty = Math.floor(val("impQty"));
    const freight = val("impFreight"), ins = val("impIns"), duty = val("impDuty"), other = val("impOther");
    const margin = val("impMargin");
    const vatBack = $("impVat").value === "back"; // ƏDV ödəyicisi: idxal ƏDV-si əvəzləşdirilir

    $("impHeadLabel").textContent = name ? `Anbara çatanda · 1 ədəd ${name}` : "Anbara çatanda · 1 ədəd";
    if (!(price > 0) || !(qty >= 1)) return blank("Alış qiymətini və miqdarı (ən azı 1 ədəd) yazın.");
    if (useEur && !eurRate()) return blank("Avro məzənnəsini yazın (1 € neçə manatdır).");
    if (margin >= 100) return blank("Marja 100%-dən az olmalıdır — satış qiymətinin bir hissəsidir.");

    // Bütün məbləğlər manatla; hər sətir qəpiyə yuvarlanır
    const goods = r2(price * qty * rateOf(cur));
    const fr = r2(freight * rateOf(fcur));
    const insAmt = r2(goods * ins / 100);
    const cif = r2(goods + fr + insAmt);
    const dutyAmt = r2(cif * duty / 100);
    const vatAmt = r2((cif + dutyAmt) * VAT / 100);
    const total = r2(cif + dutyAmt + (vatBack ? 0 : vatAmt) + other);
    const unit = total / qty;

    const sale = r2(unit / (1 - margin / 100));
    const profit = r2(sale * qty - total);
    const markup = unit > 0 ? ((sale - unit) / unit) * 100 : 0;

    $("impUnit").textContent = fmt(unit);
    $("impUnitNote").textContent = `≈ ${fmt(unit / USD_AZN, "$")} · ${qty.toLocaleString("az-AZ")} ədəd: ${fmt(total)}`;

    $("impSale").innerHTML = `
      <div class="imp-sale-row">
        <span class="imp-sale-label">Satış qiyməti · marja ${margin}%</span>
        <strong class="imp-sale-price">${fmt(sale)}</strong>
      </div>
      ${vatBack ? `<div class="imp-sale-sub">Alıcıya ƏDV ilə: <b>${fmt(r2(sale * (1 + VAT / 100)))}</b></div>` : ""}
      <div class="imp-sale-sub">Mənfəət: <b>${fmt(profit)}</b> bütün partiyadan · ${fmt(r2(profit / qty))} / ədəd</div>
      <div class="imp-sale-sub">Alış dəyərinə görə artım (markup): ${markup.toFixed(1)}%</div>`;

    const row = (label, amount, detail = "", cls = "") =>
      `<tr class="${cls}"><td class="small">${label}${detail ? `<div class="imp-detail">${detail}</div>` : ""}</td><td class="text-end">${fmt(amount)}</td></tr>`;
    const inCur = (v, c) => (c === "AZN" ? "" : ` (${fmt(v, SYM[c])})`);
    $("impTable").innerHTML = [
      row("Malın dəyəri", goods, `${qty.toLocaleString("az-AZ")} ədəd × ${fmt(price, SYM[cur])}${inCur(price * qty, cur)}`),
      fr ? row("Daşınma", fr, `bütün partiya${inCur(freight, fcur)}`) : "",
      insAmt ? row(`Sığorta (${ins}%)`, insAmt, "malın dəyərindən") : "",
      row("Gömrük dəyəri (CIF)", cif, "mal + daşınma + sığorta", "imp-sub"),
      row(`Gömrük rüsumu (${duty}%)`, dutyAmt, duty ? "CIF-dən" : "bu mal üçün rüsum yazılmayıb"),
      vatBack
        ? row(`İdxal ƏDV-si (${VAT}%)`, vatAmt, "gömrükdə ödənilir, sonra əvəzləşdirilir — cəmə daxil deyil", "imp-off")
        : row(`İdxal ƏDV-si (${VAT}%)`, vatAmt, "(CIF + rüsum) × 18%"),
      other ? row("Broker, aformit və digər", other, "bütün partiya") : "",
      row("Cəmi — anbara çatanda", total, `1 ədəd: ${fmt(unit)}`, "imp-sub"),
    ].join("");

    const nb = (s) => s.replace(/ /g, " "); // "1 $ = 1.70 ₼" sətir sonunda bölünməsin
    const rates = [nb(`1 $ = ${USD_AZN.toFixed(2)} ₼`)];
    if (useEur) rates.push(nb(`1 € = ${eurRate()} ₼`));
    $("impFoot").textContent = `Gömrükdə ödəniş (rüsum + ƏDV): ${fmt(r2(dutyAmt + vatAmt))} · Məzənnə: ${rates.join(", ")}`;
  }

  // Avro məzənnəsi: banklardakı orta satış məzənnəsi (gündəlik job-un data/banks.json-u); əl ilə yazılıbsa toxunulmur
  let eurTouched = false;
  $("impEur").addEventListener("input", () => { eurTouched = true; });
  fetch("data/banks.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const sells = Object.values((d && d.fx) || {}).map((f) => f && f.EUR && f.EUR[1]).filter((v) => v > 0);
      if (!sells.length || eurTouched || $("impEur").value) return;
      $("impEur").value = (sells.reduce((s, v) => s + v, 0) / sells.length).toFixed(4);
      $("impEurHint").textContent = `${sells.length} bankın orta satış məzənnəsi — dəyişə bilərsiniz`;
      calc();
    })
    .catch(() => {});

  $("impForm").addEventListener("input", calc);
  $("impForm").addEventListener("change", calc);
  $("impForm").addEventListener("submit", (e) => e.preventDefault());
  calc();
})();
