(function () {
  "use strict";

  /* =========================================================
     Valyuta çevirici · Depozit kalkulyatoru · "Pulumu harada saxlayım?"
     Məlumat: data/banks.json (məzənnələr) və data/deposits.json (faizlər) – gündəlik job.
     ========================================================= */

  const $ = (id) => document.getElementById(id);
  if (!$("fxForm")) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n, cur = "₼", d = 2) =>
    Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d }) + " " + cur;
  const sym = { AZN: "₼", USD: "$", EUR: "€" };
  const num = (id) => Math.max(0, parseFloat($(id).value) || 0);
  const stat = (label, value, sub = "") =>
    `<div class="col-6 col-xl-3"><div class="stat-tile"><small>${label}</small><strong>${value}</strong>${sub ? `<span>${sub}</span>` : ""}</div></div>`;

  let FX = {};        // { bank: { USD:[alış, satış], EUR:[alış, satış] } }
  let DEPOSITS = [];  // [{ bank, cur, name, months, monthly, end, remark }]

  /* ---------- Depozit faizinə vergi ----------
     Faiz gəlirindən 10% vergi tutulur. Manat depozitləri (18 ayadək): hər bankda aylıq faiz
     gəlirinin 200 ₼-dək hissəsi azaddır; 18 ay və çox: tam azad (3 il müddətinə). */
  function depositTax(interestTotal, months, cur) {
    if (interestTotal <= 0) return 0;
    if (cur === "AZN") {
      if (months >= 18) return 0;
      const monthly = interestTotal / months;
      return Math.max(0, monthly - 200) * 0.10 * months;
    }
    return interestTotal * 0.10;
  }

  /* =================== 1. Valyuta çevirici =================== */
  // Bankın məzənnəsi ilə çevirmə: siz valyuta verirsiniz → bank alır (alış), siz valyuta alırsınız → bank satır (satış)
  function convert(amount, from, to, fx) {
    if (from === to) return { out: amount, rate: 1 };
    const buy = (c) => fx[c] && fx[c][0];
    const sell = (c) => fx[c] && fx[c][1];
    if (from === "AZN") { const s = sell(to); return s ? { out: amount / s, rate: s, label: `1 ${to} = ${s.toFixed(4)} ₼` } : null; }
    if (to === "AZN") { const b = buy(from); return b ? { out: amount * b, rate: b, label: `1 ${from} = ${b.toFixed(4)} ₼` } : null; }
    const b = buy(from), s = sell(to);
    return b && s ? { out: (amount * b) / s, rate: b / s, label: `1 ${from} = ${(b / s).toFixed(4)} ${to}` } : null;
  }

  function renderFx() {
    const amount = num("fxAmount");
    const from = $("fxFrom").value, to = $("fxTo").value;
    if (from === to) {
      $("fxBody").innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Fərqli valyutalar seçin.</td></tr>`;
      $("fxStats").innerHTML = "";
      return;
    }
    const rows = Object.entries(FX)
      .map(([bank, fx]) => ({ bank, r: convert(amount, from, to, fx) }))
      .filter((x) => x.r && isFinite(x.r.out))
      .sort((a, b) => b.r.out - a.r.out);
    if (!rows.length) {
      $("fxBody").innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Məzənnə məlumatı yoxdur.</td></tr>`;
      $("fxStats").innerHTML = "";
      return;
    }
    const best = rows[0], worst = rows[rows.length - 1];
    $("fxStats").innerHTML = [
      stat("Ən sərfəli bank", esc(best.bank), `${fmt(best.r.out, sym[to])} alırsınız`),
      stat("Ən az sərfəli", esc(worst.bank), fmt(worst.r.out, sym[to])),
      stat("Seçimlə qənaət", fmt(best.r.out - worst.r.out, sym[to]), "ən yaxşı vs ən pis bank"),
      stat("Bank sayı", String(rows.length), `${from} → ${to}`),
    ].join("");
    $("fxBody").innerHTML = rows.map((x, i) => `
      <tr>
        <td><strong>${esc(x.bank)}</strong>${i === 0 ? ' <span class="cat-badge best-badge">Ən sərfəli</span>' : ""}</td>
        <td class="text-end text-muted small">${x.r.label}</td>
        <td class="text-end"><strong class="${i === 0 ? "best" : ""}">${fmt(x.r.out, sym[to])}</strong></td>
        <td class="text-end text-muted">${i === 0 ? "—" : "−" + fmt(best.r.out - x.r.out, sym[to])}</td>
      </tr>`).join("");
  }

  $("fxForm").addEventListener("input", renderFx);
  $("fxSwap").addEventListener("click", () => {
    const f = $("fxFrom").value;
    $("fxFrom").value = $("fxTo").value;
    $("fxTo").value = f;
    renderFx();
  });

  /* =================== 2. Depozit kalkulyatoru =================== */
  function renderDeposit() {
    const amount = num("depAmount");
    const cur = $("depCur").value;
    const pay = document.querySelector('input[name="depPay"]:checked').value;
    const rows = DEPOSITS.filter((d) => d.cur === cur && d[pay] != null).map((d) => {
      const rate = d[pay];
      const months = d.months || 12;
      const interest = amount * rate / 100 * months / 12;
      const tax = depositTax(interest, months, cur);
      return { ...d, rate, months, interest, tax, net: interest - tax };
    }).sort((a, b) => b.net - a.net);

    const s = sym[cur];
    if (!rows.length) {
      $("depBody").innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">Bu seçim üzrə depozit məlumatı yoxdur.</td></tr>`;
      $("depStats").innerHTML = "";
      return;
    }
    const best = rows[0];
    const avgNet = rows.reduce((t, r) => t + r.net, 0) / rows.length;
    $("depStats").innerHTML = [
      stat("Ən çox qazanc", fmt(best.net, s), `${esc(best.bank)} · ${best.rate}%`),
      stat(pay === "monthly" ? "Hər ay əlinizə" : "Müddət sonunda", fmt(pay === "monthly" ? best.net / best.months : amount + best.net, s), esc(best.bank)),
      stat("Orta qazanc", fmt(avgNet, s), `${rows.length} bank`),
      stat("Ən yaxşı vs orta", "+" + fmt(best.net - avgNet, s), "düzgün seçimlə"),
    ].join("");
    $("depBody").innerHTML = rows.map((r, i) => `
      <tr>
        <td><strong>${esc(r.bank)}</strong>${i === 0 ? ' <span class="cat-badge best-badge">Ən sərfəli</span>' : ""}
          <div class="small text-muted">${esc(r.name)} · ${r.months} ay${r.remark ? " · " + esc(r.remark) : ""}</div>
          ${window.CompareUI ? `<div class="cmp-m d-md-none">${window.CompareUI.button(r.bank)}</div>` : ""}</td>
        <td class="text-end fw-semibold">${r.rate}%</td>
        <td class="text-end">${fmt(r.interest, s)}</td>
        <td class="text-end text-muted">${r.tax > 0 ? "−" + fmt(r.tax, s) : "0"}</td>
        <td class="text-end"><strong class="${i === 0 ? "best" : ""}">${fmt(r.net, s)}</strong>
          ${pay === "monthly" ? `<div class="small text-muted">ayda ${fmt(r.net / r.months, s)}</div>` : ""}</td>
        <td class="text-end d-none d-md-table-cell">${window.CompareUI ? window.CompareUI.button(r.bank) : ""}</td>
      </tr>`).join("");
  }

  $("depForm").addEventListener("input", renderDeposit);
  // Rəqəm sahəsi "input" ilə artıq yenilənir. "change" onda sahədən çıxanda (blur) gəlir və cədvəli yenidən çəkirdi —
  // məbləğ yazıb dərhal "＋ Müqayisə"yə basanda düymə siçan basılan anda əvəzlənir, klik itirdi. Yalnız seçim/radio üçün.
  $("depForm").addEventListener("change", (e) => { if (e.target.type !== "number" && e.target.type !== "text") renderDeposit(); });
  // Müqayisə siyahısı dəyişəndə "＋ Müqayisə" düymələri yenilənsin
  document.addEventListener("compare:change", renderDeposit);

  /* =================== 3. Pulumu harada saxlayım? =================== */
  // Hər ay "save" əlavə edilən, faizi aylıq kapitallaşan hesab; vergi aylıq faiz gəlirindən
  function accumulate(monthlyAdd, months, annualRate, cur) {
    const i = annualRate / 100 / 12;
    let bal = 0, interestSum = 0, taxSum = 0;
    for (let m = 0; m < months; m++) {
      bal += monthlyAdd;
      const interest = bal * i;
      const tax = cur === "AZN" ? Math.max(0, interest - 200) * 0.10 : interest * 0.10;
      bal += interest - tax;
      interestSum += interest;
      taxSum += tax;
    }
    return { total: bal, interest: interestSum, tax: taxSum };
  }

  function bestDeposit(cur) {
    return DEPOSITS.filter((d) => d.cur === cur && d.end != null).sort((a, b) => b.end - a.end)[0];
  }

  function bestFx(cur) {
    const list = Object.entries(FX).filter(([, f]) => f[cur] && f[cur][0] && f[cur][1]);
    if (!list.length) return null;
    const sellBest = list.reduce((a, b) => (b[1][cur][1] < a[1][cur][1] ? b : a));
    const buyBest = list.reduce((a, b) => (b[1][cur][0] > a[1][cur][0] ? b : a));
    return { sell: sellBest[1][cur][1], sellBank: sellBest[0], buy: buyBest[1][cur][0], buyBank: buyBest[0] };
  }

  function renderSave() {
    const save = num("saveAmount");
    const years = Math.max(1, Math.min(20, parseInt($("saveYears").value, 10) || 3));
    const months = years * 12;
    const put = save * months; // cəmi kənara qoyduğunuz
    const options = [];

    // 1) Nağd
    options.push({ key: "cash", icon: "💵", title: "Evdə saxlamaq",
      how: "Pulu evdə və ya kartda saxlayırsınız.",
      plus: "Pul artmır. Qiymətlər bahalaşdıqca bu pulla daha az şey ala biləcəksiniz.",
      total: put, details: [] });

    // 2) Manat depozit
    const da = bestDeposit("AZN");
    if (da) {
      const r = accumulate(save, months, da.end, "AZN");
      options.push({ key: "azn", icon: "🏦", title: "Bankda manat depoziti",
        how: `Hər ay ${fmt(save)} bankda depozitə qoyursunuz. Ən yaxşı faiz: <b>${esc(da.bank)}</b>, ildə ${da.end}%.`,
        plus: "Risk azdır, 100 000 ₼-dək əmanət dövlət tərəfindən sığortalanır.",
        total: r.total,
        details: [`Faiz gəliri: ${fmt(r.interest)}`, r.tax > 0 ? `Vergi: −${fmt(r.tax)}` : "Faiz gəlirindən vergi tutulmur (ayda 200 ₼-dək)", "Faiz hər ay əsas məbləğə əlavə olunur"] });
    }

    // 3) Dollar depozit
    const du = bestDeposit("USD");
    const fx = bestFx("USD");
    if (du && fx) {
      const r = accumulate(save / fx.sell, months, du.end, "USD");
      const spread = put - (put / fx.sell) * fx.buy;
      options.push({ key: "usd", icon: "💲", title: "Dollara çevirib depozitə qoymaq",
        how: `Hər ay ${fmt(save)}-ı dollara çevirib dollar depozitinə qoyursunuz. Ən yaxşı faiz: <b>${esc(du.bank)}</b>, ildə ${du.end}%.`,
        plus: "Dollar bahalaşsa qazanc artar, ucuzlaşsa azalar. Hesablama bugünkü məzənnə ilədir.",
        total: r.total * fx.buy,
        details: [`3 ildən sonra hesabınızda: ${fmt(r.total, "$")}`, `Dollar alıb-satarkən bank fərqinə itki: ${fmt(spread)}`, `Bugünkü məzənnə: alarkən ${fx.sell.toFixed(4)}, satarkən ${fx.buy.toFixed(4)}`] });
    }

    // 4) HYS
    let hysErr = "";
    if (window.HysCalc) {
      const h = window.HysCalc.simulate(num("saveNet"), $("saveSector").value, save, Math.max(3, years));
      if (h.ok && years >= 3) {
        options.push({ key: "hys", icon: "🛡️", title: "PAŞA Həyat — HYS (maaşdan yığım)",
          how: `Maaşınız ayda ${fmt(h.drop)} az gəlir, amma bu puldan vergi tutulmur və işəgötürən də üstünə əlavə edir — hesabınıza ayda <b>${fmt(h.monthlyIn)}</b> yığılır.`,
          plus: "Üstəlik həyatınız sığortalanır. Pulu 3 ildən tez götürsəniz, vergi güzəşti geri alınır.",
          total: h.total,
          details: [`Maaşdan HYS-ə yönləndirilən (gross): ${fmt(h.C)} / ay`, `İşəgötürənin əlavəsi: ${fmt(h.monthlyIn - h.C)} / ay`, "Rəsmi kalkulyator yaşa görə sığorta xərcini də çıxır, yekun bir qədər az ola bilər"] });
      } else {
        hysErr = years < 3 ? "HYS ən azı 3 illikdir — müddəti 3 il və ya çox seçin." : h.err;
      }
    }

    options.sort((a, b) => b.total - a.total);
    const max = options[0] ? options[0].total : 1;
    const winner = options[0];

    $("saveWinner").innerHTML = winner ? `
      <div class="save-summary">
        <div class="save-summary-row">
          <div><small>Siz ${years} ildə kənara qoyursunuz</small><strong>${fmt(put)}</strong><span>ayda ${fmt(save)} × ${months} ay</span></div>
          <div class="arrow">→</div>
          <div class="win"><small>Ən çox qazandıran: ${winner.title}</small><strong>${fmt(winner.total)}</strong><span>+${fmt(winner.total - put)} qazanc</span></div>
        </div>
      </div>` : "";

    $("saveList").innerHTML = options.map((o, i) => {
      const gain = o.total - put;
      const gainTxt = Math.abs(gain) < 0.005 ? "Qazanc yoxdur"
        : gain > 0 ? `+${fmt(gain)} qazanc` : `−${fmt(-gain)} itki`;
      return `
      <div class="save-card ${i === 0 ? "win" : ""}">
        <div class="save-head">
          <span class="save-rank">${i + 1}</span>
          <div class="flex-grow-1">
            <div class="save-title">${o.icon} ${o.title}${i === 0 ? ' <span class="cat-badge best-badge">Ən sərfəli</span>' : ""}</div>
            <p class="save-how">${o.how}</p>
          </div>
          <div class="save-result">
            <small>${years} ildən sonra əlinizdə</small>
            <strong>${fmt(o.total)}</strong>
            <span class="${gain > 0.005 ? "text-success" : gain < -0.005 ? "text-danger" : "text-muted"}">${gainTxt}</span>
          </div>
        </div>
        <div class="hys-bar my-2"><span style="width:${((o.total / max) * 100).toFixed(1)}%"></span></div>
        <div class="save-plus">ℹ️ ${o.plus}</div>
        <div class="card-actions">
          ${o.key === "hys" ? `<a href="#pasha" class="btn-soft">HYS-i ətraflı hesabla <span class="arr">→</span></a>` : ""}
          ${o.key === "azn" || o.key === "usd" ? `<a href="#deposit" class="btn-soft">Bütün bankları müqayisə et <span class="arr">→</span></a>` : ""}
          ${o.details.length ? `<details class="btn-details"><summary>Ətraflı</summary><ul>${o.details.map((d) => `<li>${d}</li>`).join("")}</ul></details>` : ""}
        </div>
        
        
      </div>`;
    }).join("") + (hysErr ? `<div class="small text-muted mt-2">🛡️ HYS: ${esc(hysErr)}</div>` : "");
  }

  $("saveForm").addEventListener("input", renderSave);
  $("saveForm").addEventListener("change", renderSave);

  /* =================== Məlumatı yüklə =================== */
  const load = (url) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const when = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleDateString("az-AZ", { year: "numeric", month: "2-digit", day: "2-digit" });
  };

  Promise.all([load("data/banks.json"), load("data/deposits.json")]).then(([b, d]) => {
    if (b && b.fx) {
      FX = b.fx;
      $("fxUpdated").textContent = `Məzənnələr: ${when(b.updated)} · banco.az`;
    }
    if (d && Array.isArray(d.items)) {
      DEPOSITS = d.items;
      $("depUpdated").textContent = `Faizlər: ${when(d.updated)} · banco.az`;
    }
    $("depNote").innerHTML = `1 illik əmanət faizləri (banco.az${d ? ", " + when(d.updated) : ""}). Vergi: faiz gəlirindən 10%; manat depozitlərində hər bankda aylıq faiz gəlirinin 200 ₼-dək hissəsi vergidən azaddır (18 ay və daha uzun manat depozitləri tam azad). Milli valyutada əmanətlər üzrə qorunan faizin yuxarı həddi 12%, xarici valyutada 2.5%-dir; 100 000 ₼-dək əmanətlər sığortalanır.`;
    renderFx();
    renderDeposit();
    renderSave();
    renderHero(b);
  });

  /* =================== Başlıqdakı canlı göstəricilər =================== */
  function renderHero(b) {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    const usd = bestFx("USD");
    if (usd) { set("heroUsd", `${usd.sell.toFixed(4)} ₼`); set("heroUsdBank", usd.sellBank); }
    const dep = bestDeposit("AZN");
    if (dep) { set("heroDep", `${dep.end}%`); set("heroDepBank", `${dep.bank} · 1 il`); }
    if (b && b.loans) {
      const all = Object.entries(b.loans).flatMap(([bank, list]) => list.map(([name, rate]) => ({ bank, name, rate })))
        // Adi müştəri üçün nağd/istehlak kreditləri: təminatlı, lombard və xüsusi proqramlar (AKİA) çıxılır
        .filter((l) => l.rate != null && !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt/i.test(l.name));
      const low = all.sort((x, y) => x.rate - y.rate)[0];
      if (low) { set("heroLoan", `${low.rate}%-dən`); set("heroLoanBank", `${low.bank} · ${low.name}`); }
    }
    if (b && b.updated) set("heroLive", `● Canlı · ${when(b.updated)}`);
  }

  renderFx();
  renderDeposit();
  renderSave();
})();
