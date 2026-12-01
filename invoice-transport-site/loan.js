(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const money = (n) =>
    Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₼";

  // Ödəniş cədvəlini qurur
  // annuity: hər ay eyni ödəniş; diff: əsas borc bərabər, faiz qalığa görə
  function schedule(amount, months, yearRate, type) {
    const r = yearRate / 100 / 12;
    const rows = [];
    let balance = amount;

    if (type === "annuity") {
      const pay = r === 0 ? amount / months : (amount * r) / (1 - Math.pow(1 + r, -months));
      for (let m = 1; m <= months; m++) {
        const interest = balance * r;
        let principal = pay - interest;
        if (m === months) principal = balance; // yuvarlaqlaşdırma qalığını son ayda bağla
        balance -= principal;
        rows.push({ m, pay: principal + interest, principal, interest, balance: Math.max(0, balance) });
      }
    } else {
      const principal = amount / months;
      for (let m = 1; m <= months; m++) {
        const interest = balance * r;
        balance -= principal;
        rows.push({ m, pay: principal + interest, principal, interest, balance: Math.max(0, balance) });
      }
    }
    return rows;
  }

  function read() {
    const amount = parseFloat($("loanAmount").value);
    const months = parseInt($("loanMonths").value, 10);
    const rate = parseFloat($("loanRate").value);
    const type = document.querySelector('input[name="loanType"]:checked').value;
    if (!(amount > 0)) return { error: "Kredit məbləğini daxil edin." };
    if (!(months >= 1 && months <= 600)) return { error: "Müddət 1 ilə 600 ay arasında olmalıdır." };
    if (!(rate >= 0)) return { error: "Faiz dərəcəsi 0 və ya daha çox olmalıdır." };
    return { amount, months, rate, type };
  }

  function summarize(input, rows) {
    const total = rows.reduce((s, r) => s + r.pay, 0);
    const monthly = input.type === "annuity"
      ? money(rows[0].pay)
      : `${money(rows[0].pay)} → ${money(rows[rows.length - 1].pay)}`;
    return { total, interest: total - input.amount, monthly };
  }

  const rowsHtml = (rows) => rows.map((r) =>
    `<tr><td>${r.m}</td><td class="text-end">${money(r.pay)}</td><td class="text-end">${money(r.principal)}</td><td class="text-end">${money(r.interest)}</td><td class="text-end">${money(r.balance)}</td></tr>`
  ).join("");

  function renderInline(input, rows, s) {
    $("loanMonthly").textContent = s.monthly;
    $("loanMonthlyNote").textContent = input.type === "annuity"
      ? `Annuitet · ${input.months} ay · ${input.rate}% illik`
      : `Fərqli ödəniş (ilk → son ay) · ${input.months} ay · ${input.rate}% illik`;
    $("loanStatPrincipal").textContent = money(input.amount);
    $("loanStatInterest").textContent = money(s.interest);
    $("loanStatTotal").textContent = money(s.total);
    $("loanTable").innerHTML = rowsHtml(rows);

    // Ümumi faiz: əsas borc vs faiz nisbəti (vizual)
    const pPct = s.total > 0 ? (input.amount / s.total) * 100 : 100;
    const over = input.amount > 0 ? (s.interest / input.amount) * 100 : 0;
    $("loanInterestBar").innerHTML = `
      <div class="d-flex justify-content-between align-items-baseline mb-2">
        <span class="li-title">Banka ödəyəcəyiniz ümumi faiz</span>
        <strong class="li-value">${money(s.interest)}</strong>
      </div>
      <div class="li-bar"><span class="li-principal" style="width:${pPct.toFixed(1)}%"></span><span class="li-interest" style="width:${(100 - pPct).toFixed(1)}%"></span></div>
      <div class="d-flex justify-content-between small mt-2">
        <span><i class="li-dot principal"></i>Əsas borc ${money(input.amount)}</span>
        <span><i class="li-dot interest"></i>Faiz ${money(s.interest)} · <b>${over.toFixed(1)}%</b> artıq ödəniş</span>
      </div>`;
  }

  /* ---------- Banklar üzrə ümumi faiz müqayisəsi ---------- */
  let BANK_LOANS = [];
  const CONSUMER = (name) => !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt|kart/i.test(name);

  function renderBanks(input) {
    if (!BANK_LOANS.length || !input || input.error) { $("loanBanks").innerHTML = ""; return; }
    const all = BANK_LOANS.map((l) => {
      const rows = schedule(input.amount, input.months, l.rate, input.type);
      const s = summarize({ ...input }, rows);
      return { ...l, first: rows[0].pay, interest: s.interest, total: s.total, fits: l.max == null || input.amount <= l.max };
    });
    // Hər bank üçün bir sətir: məbləğə uyğun gələn ən ucuz təklif (yoxdursa ən ucuzu)
    const byBank = new Map();
    for (const l of all) {
      const cur = byBank.get(l.bank);
      const better = !cur || (l.fits && !cur.fits) || (l.fits === cur.fits && l.interest < cur.interest);
      if (better) byBank.set(l.bank, { ...l, offers: all.filter((x) => x.bank === l.bank).length });
    }
    const list = [...byBank.values()].sort((a, b) => (b.fits - a.fits) || (a.interest - b.interest));

    const best = list.find((x) => x.fits);
    const worst = [...list].reverse().find((x) => x.fits);
    $("loanBanksInfo").textContent = best && worst
      ? `${money(input.amount)} · ${input.months} ay — ən ucuzla ən baha arasında fərq ${money(worst.interest - best.interest)}`
      : "";

    // Kalkulyatorda hansı bankın faizi seçilibsə, o sətir işarələnir ("Seç" əvəzinə "✓ Seçilib")
    const isPicked = (l) => picked && l.bank === picked.bank && l.rate === picked.rate;
    $("loanBanks").innerHTML = list.map((l) => `
      <tr class="${l.fits ? "" : "row-muted"}${isPicked(l) ? " row-picked" : ""}">
        <td><strong>${esc(l.bank)}</strong>${l === best ? ' <span class="cat-badge best-badge">Ən az faiz</span>' : ""}
          <div class="small text-muted">${esc(l.name)}${l.max ? `<span> · maks. ${money(l.max)}</span>` : ""}${l.fits ? "" : "<span> · məbləğ limiti aşır</span>"}${l.offers > 1 ? `<span> · ${l.offers} təklifdən ən ucuzu</span>` : ""}</div>
          <div class="cmp-m d-md-none">${cmpBtn(l.bank)}</div></td>
        <td class="text-end fw-semibold">${l.rate}%</td>
        <td class="text-end">${money(l.first)}</td>
        <td class="text-end"><strong class="${l === best ? "best" : ""}">${money(l.interest)}</strong></td>
        <td class="text-end text-muted">${money(l.total)}</td>
        <td class="text-end"><div class="row-actions">${cmpBtn(l.bank, "d-none d-md-inline-flex")}${isPicked(l)
          ? '<span class="loan-picked-tag">✓ Seçilib</span>'
          : `<button type="button" class="btn-soft loan-pick" data-bank="${esc(l.bank)}" data-name="${esc(l.name)}" data-rate="${l.rate}" data-max="${l.max != null ? l.max : ""}">Seç <span class="arr">→</span></button>`}</div></td>
      </tr>`).join("");
  }

  /* ---------- Seçilmiş bank: hesab hansı bankın faizi ilə aparılır — panelin başında görünür ----------
     Bütün keçidlər (bu cədvəlin "Seç"i, Banklar tabı, Müqayisə, təkliflər, Yeni il hədiyyəsi) LoanCalc.pick() çağırır.
     Faiz sahəsi əl ilə dəyişən kimi seçim silinir — o rəqəm artıq həmin bankın deyil. */
  let picked = null; // { bank, name, rate, max }
  const shortBank = (n) => String(n).replace(/\s*\(.*\)\s*$/, "") || String(n);
  function pick(p) {
    const rate = Number(p && p.rate);
    picked = p && p.bank && isFinite(rate)
      ? { bank: String(p.bank), name: p.name ? String(p.name) : "", rate, max: Number(p.max) > 0 ? Number(p.max) : null }
      : null;
    if (picked) $("loanRate").value = picked.rate;
    run();
  }
  window.LoanCalc = { pick };

  function renderPicked(input) {
    const box = $("loanBank");
    box.hidden = !picked;
    if (!picked) { box.innerHTML = ""; return; }
    const over = picked.max != null && input.amount > picked.max;
    box.innerHTML = `<span class="loan-bank-chip" title="${esc(picked.bank)}${picked.name ? ` — ${esc(picked.name)}` : ""}">
        <span class="loan-bank-txt"><span aria-hidden="true">🏦</span> <b>${esc(shortBank(picked.bank))}</b>${picked.name ? ` · ${esc(picked.name)}` : ""}</span>
        <button type="button" class="loan-bank-x" aria-label="Bank seçimini ləğv et" title="Seçimi ləğv et">×</button>
      </span>${over ? `<span class="loan-bank-warn">Bu bank bu krediti maks. ${money(picked.max)}-dək verir</span>` : ""}`;
  }
  $("loanBank").addEventListener("click", (e) => {
    if (!e.target.closest(".loan-bank-x")) return;
    picked = null;
    run();
    $("loanRate").focus({ preventScroll: true }); // öz faizini yazmaq istəyənə hazır
  });

  // "＋ Müqayisə" düyməsi (compare.js); siyahı dəyişəndə cədvəl yenilənir
  const cmpBtn = (bank, cls) => (window.CompareUI ? window.CompareUI.button(bank, cls) : "");
  document.addEventListener("compare:change", () => renderBanks(read()));

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  $("loanBanks").addEventListener("click", (e) => {
    const btn = e.target.closest(".loan-pick");
    if (!btn) return;
    const d = btn.dataset;
    pick({ bank: d.bank, name: d.name, rate: d.rate, max: d.max });
    document.getElementById("loan").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  fetch("data/banks.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.loans) return;
      BANK_LOANS = Object.entries(d.loans).flatMap(([bank, list]) =>
        list.filter(([name, rate]) => rate != null && CONSUMER(name)).map(([name, rate, max]) => ({ bank, name, rate, max })));
      renderBanks(read());
    })
    .catch(() => {});

  function renderWindow(input, rows, s) {
    const w = window.open("", "_blank");
    if (!w) { $("loanError").textContent = "Brauzer yeni pəncərəni blokladı. Pop-up icazəsi verin."; return false; }
    w.document.write(`<!doctype html><html lang="az"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Kredit ödəniş cədvəli</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
      <style>body{background:#f5f7fb;font-family:system-ui,sans-serif}.box{background:#fff;border-radius:14px;padding:1.5rem;box-shadow:0 8px 24px rgba(15,23,42,.06)}</style>
      </head><body><div class="container py-4"><div class="box">
      <h1 class="h4 mb-3">Kredit ödəniş cədvəli${picked ? ` — ${esc(shortBank(picked.bank))}` : ""}</h1>
      <div class="row g-3 mb-3">
        <div class="col-6 col-md-3"><small class="text-muted d-block">Kredit</small><strong>${money(input.amount)}</strong></div>
        <div class="col-6 col-md-3"><small class="text-muted d-block">Aylıq ödəniş</small><strong>${s.monthly}</strong></div>
        <div class="col-6 col-md-3"><small class="text-muted d-block">Faiz cəmi</small><strong>${money(s.interest)}</strong></div>
        <div class="col-6 col-md-3"><small class="text-muted d-block">Ümumi ödəniş</small><strong>${money(s.total)}</strong></div>
      </div>
      <p class="text-muted small">${picked ? `${esc(picked.bank)}${picked.name ? ` — ${esc(picked.name)}` : ""} · ` : ""}${input.type === "annuity" ? "Annuitet" : "Fərqli"} ödənişlər · ${input.months} ay · ${input.rate}% illik</p>
      <div class="table-responsive"><table class="table table-sm table-striped">
      <thead><tr><th>Ay</th><th class="text-end">Ödəniş</th><th class="text-end">Əsas borc</th><th class="text-end">Faiz</th><th class="text-end">Qalıq</th></tr></thead>
      <tbody>${rowsHtml(rows)}</tbody></table></div>
      <button class="btn btn-primary" onclick="window.print()">Çap et</button>
      </div></div></body></html>`);
    w.document.close();
    return true;
  }

  function run(e) {
    if (e) e.preventDefault();
    $("loanError").textContent = "";
    const input = read();
    if (input.error) { $("loanError").textContent = input.error; return; }
    if (picked && input.rate !== picked.rate) picked = null; // faiz başqa yerdən / əl ilə dəyişib — bank adı artıq doğru deyil
    const rows = schedule(input.amount, input.months, input.rate, input.type);
    const s = summarize(input, rows);
    renderInline(input, rows, s);
    renderPicked(input);
    renderBanks(input);
    if (e && $("loanNewWin").checked) renderWindow(input, rows, s);
  }

  $("loanForm").addEventListener("submit", run);
  // Dəyər dəyişən kimi nəticə və bank müqayisəsi dərhal yenilənsin
  $("loanForm").addEventListener("input", (e) => { if (e.target.id !== "loanNewWin") run(); });
  run(); // ilk açılışda nümunə nəticə
})();
