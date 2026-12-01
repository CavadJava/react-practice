(function () {
  "use strict";

  /* =========================================================
     MÜQAYİSƏ
       1. Bank vs bank — qısa nəticə, hər iş üçün sıralı kart (kredit, depozit, valyuta), ətraflı cədvəl
       2. Maaş — eyni gross ilə: özəl sektor 2026 / 2027 / 2028 və dövlət sektoru
       3. Avtomobil — Amerikadan gətirmək (Avtomobil tabının hesabı) vs Bakıda almaq
     Məlumat: window.BankData (banks.js), window.SalaryCalc (salary.js), window.CarCalc (car.js)
     ========================================================= */

  const $ = (id) => document.getElementById(id);
  if (!$("compare")) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n, sym = "₼", d = 2) =>
    Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d }) + " " + sym;
  const num = (id) => Math.max(0, parseFloat($(id).value) || 0);
  const SYM = { AZN: "₼", USD: "$", EUR: "€" };
  const EPS = 0.005; // qəpikdən kiçik fərqlər bərabər sayılır
  // Başlıq və kartlarda qısa ad: "ABB (Azərbaycan Beynəlxalq Bankı)" → "ABB"
  const short = (n) => n.replace(/\s*\(.*\)\s*$/, "") || n;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* yaddaş bağlıdırsa da işləsin */ } },
  };
  const stat = (label, value, sub = "") =>
    `<div class="col-6 col-xl-3"><div class="stat-tile"><small>${label}</small><strong>${value}</strong>${sub ? `<span>${sub}</span>` : ""}</div></div>`;

  /* =================== Alt görünüşlər =================== */
  const VIEWS = { banks: "cmpBanksView", salary: "cmpSalaryView", car: "cmpCarView" };
  let view = "banks";

  function setView(v) {
    if (!VIEWS[v]) v = "banks";
    view = v;
    document.querySelectorAll("#cmpPills .nav-link").forEach((b) => {
      const on = b.dataset.cmp === v;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    Object.entries(VIEWS).forEach(([k, id]) => $(id).classList.toggle("d-none", k !== v));
    if (v === "banks") renderBanks();
    else if (v === "salary") renderSalary();
    else renderCar();
  }

  /* =================== 1. Bank vs bank =================== */
  // Adi müştəri üçün nağd/istehlak kreditləri (təminatlı, lombard, AKİA və s. çıxılır; "təminatsız" qalır)
  const CONSUMER = (name) => !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt|kart/i.test(name);
  const DEFAULT_PICKS = ["Bank of Baku", "ABB (Azərbaycan Beynəlxalq Bankı)", "Bank Respublika"];
  const SLOTS = ["cmpB1", "cmpB2", "cmpB3"];
  const banks = () => (window.BankData ? window.BankData.banks : []);

  let picks = (() => {
    try {
      const v = JSON.parse(store.get("cmpBanks"));
      if (Array.isArray(v) && v.filter(Boolean).length) return [0, 1, 2].map((i) => (typeof v[i] === "string" ? v[i] : ""));
    } catch (e) { /* standart seçim */ }
    return DEFAULT_PICKS.slice();
  })();

  // custom: siyahını istifadəçi özü qurub (burada, Kredit və ya Depozit tabında); əks halda standart 3 bank göstərilir
  let custom = store.get("cmpCustom") === "1";
  let dataReady = false; // job məlumatı yüklənənədək siyahıda olmayan bankları silmə

  // Təkrarları və (məlumat yükləndikdən sonra) siyahıda olmayan bankları çıxar; boş qalsa standart seçimə qayıt
  function normalizePicks() {
    const names = new Set(banks().map((b) => b.name));
    picks = picks.map((p, i) => (p && (!dataReady || names.has(p)) && picks.indexOf(p) === i ? p : ""));
    if (!picks.some(Boolean)) {
      custom = false;
      picks = DEFAULT_PICKS.map((p) => (names.has(p) ? p : ""));
    }
  }

  // Depozit faizinə vergi (money-tools.js ilə eyni qayda): 10%; manatda aylıq 200 ₼-dək faiz gəliri azad
  function depositTax(interest, months, cur) {
    if (interest <= 0) return 0;
    if (cur === "AZN") {
      if (months >= 18) return 0;
      return Math.max(0, interest / months - 200) * 0.10 * months;
    }
    return interest * 0.10;
  }

  function annuity(P, months, rate) {
    const r = rate / 100 / 12;
    const pay = r === 0 ? P / months : (P * r) / (1 - Math.pow(1 + r, -months));
    return { pay, total: pay * months, interest: pay * months - P };
  }

  function metrics(b, inp) {
    const cons = (b.loans || []).filter(([n, r]) => r != null && CONSUMER(n))
      .map(([name, rate, max]) => ({ name, rate, max, fits: max == null || inp.loan <= max }));
    const fit = cons.filter((l) => l.fits).sort((x, y) => x.rate - y.rate)[0];
    const loan = fit ? { ...fit, ...annuity(inp.loan, inp.months, fit.rate) } : null;
    const maxes = cons.map((l) => l.max).filter((v) => v != null);
    const loanNa = fit ? "" : cons.length
      ? `Məbləğ limiti aşır${maxes.length ? ` (maks. ${fmt(Math.max(...maxes), "₼", 0)})` : ""}`
      : "Nağd kredit məlumatı yoxdur";

    const dep = (b.deposits || []).filter((d) => d.cur === inp.depCur).map((d) => {
      const rate = d.end != null ? d.end : d.monthly;
      if (rate == null) return null;
      const months = d.months || 12;
      const interest = (inp.dep * rate / 100) * months / 12;
      const tax = depositTax(interest, months, inp.depCur);
      return { name: d.name, rate, months, payout: d.end != null ? "end" : "monthly", interest, tax, net: interest - tax };
    }).filter(Boolean).sort((x, y) => y.net - x.net)[0] || null;

    // Siz valyuta alırsınız → bankın satış məzənnəsi; satırsınız → alış məzənnəsi
    const pair = b.fx && b.fx[inp.fxCur];
    const buyRate = pair && pair[0] ? pair[0] : null;
    const sellRate = pair && pair[1] ? pair[1] : null;
    return {
      loan, loanNa, dep, buyRate, sellRate,
      loanRate: loan ? loan.rate : null,
      loanPay: loan ? loan.pay : null,
      loanInterest: loan ? loan.interest : null,
      depRate: dep ? dep.rate : null,
      depNet: dep ? dep.net : null,
      fxBuy: sellRate ? inp.fx * sellRate : null,
      fxSell: buyRate ? inp.fx * buyRate : null,
    };
  }

  // Hansı istiqamət yaxşıdır: min = az olsun, max = çox olsun
  const DIR = { loanRate: "min", loanPay: "min", loanInterest: "min", depRate: "max", depNet: "max", fxBuy: "min", fxSell: "max" };
  const better = (key, a, b) => (DIR[key] === "min" ? a < b - EPS : a > b + EPS);
  const withValue = (list, key) => list.filter((x) => x.m[key] != null);

  function bestOf(list, key) {
    return withValue(list, key).reduce((best, x) => (!best || better(key, x.m[key], best.m[key]) ? x : best), null);
  }
  function worstOf(list, key) {
    return withValue(list, key).reduce((w, x) => (!w || better(key, w.m[key], x.m[key]) ? x : w), null);
  }
  // Seçilmiş banklar arasında qaliblər (bərabərlik olarsa ən yaxşılar hamısı).
  // Yalnız bir bank bunu təklif edirsə (məs. digərinin limiti çatmır) — o qalibdir; hamısı bərabərdirsə heç kim.
  function winnersOf(list, key) {
    const vals = withValue(list, key);
    if (list.length < 2 || !vals.length) return new Set();
    const best = bestOf(vals, key), worst = worstOf(vals, key);
    if (vals.length >= 2 && !better(key, best.m[key], worst.m[key])) return new Set();
    return new Set(vals.filter((x) => !better(key, best.m[key], x.m[key])));
  }
  function rankOf(all, key, v) {
    const vals = withValue(all, key).map((x) => x.m[key]);
    return { r: 1 + vals.filter((x) => better(key, x, v)).length, n: vals.length };
  }

  function readInp() {
    return {
      loan: num("cmpLoan"),
      months: Math.max(1, Math.min(120, parseInt($("cmpMonths").value, 10) || 24)),
      dep: num("cmpCarDep"), depCur: $("cmpDepCur").value,
      fx: num("cmpFx"), fxCur: $("cmpFxCur").value,
    };
  }

  function renderSelects() {
    normalizePicks();
    // Siyahıda qısa ad: "ABB (Azərbaycan Beynəlxalq Bankı)" seçim qutusunda kəsilirdi
    const names = banks().map((b) => b.name).sort((a, b) => short(a).localeCompare(short(b), "az"));
    SLOTS.forEach((id, i) => {
      const others = picks.filter((p, j) => j !== i && p);
      $(id).innerHTML = `<option value="">— Bank seçin —</option>` + names.map((n) =>
        `<option value="${esc(n)}"${n === picks[i] ? " selected" : ""}${others.includes(n) ? " disabled" : ""}>${esc(short(n))}</option>`).join("");
    });
  }

  // Kartlarda sakit rəqəmlər: 10-dan böyük məbləğlər qəpiksiz ("1 064 ₼"); dəqiq rəqəmlər ətraflı cədvəldədir
  const calm = (n, sym = "₼") => fmt(n, sym, Math.abs(n) < 10 ? 2 : 0);

  /* ---------- Hər iş: hansı göstərici müqayisə olunur və sətirdə necə yazılır ---------- */
  function usesFor(inp) {
    const dsym = SYM[inp.depCur], fxAmt = fmt(inp.fx, SYM[inp.fxCur], 0);
    return [
      {
        key: "loanInterest", out: "cmpLoanOut", label: "kredit", amount: inp.loan,
        head: `Faiz xərci, ${inp.months} ay`,
        val: (m) => calm(m.loanInterest),
        sub: (m) => `${m.loan.rate}% · ayda ${calm(m.loanPay)}`,
        tip: (m) => `${m.loan.name}${m.loan.max ? ` · maks. ${fmt(m.loan.max, "₼", 0)}` : ""} · cəmi ödəniş ${fmt(m.loan.total)}`,
        na: (m) => m.loanNa,
        diff: (d) => `+${calm(d)}`,
        gain: (d) => `${calm(d)} az faiz`,
        go: "loan", cta: "Ödəniş cədvəli",
      },
      {
        key: "depNet", out: "cmpDepOut", label: "depozit", amount: inp.dep,
        head: "Xalis qazanc, 1 il",
        val: (m) => "+" + calm(m.depNet, dsym),
        sub: (m) => `${m.dep.rate}% · ${m.dep.name}`,
        tip: (m) => `${m.dep.payout === "end" ? "Faiz müddət sonunda" : "Faiz hər ay"} · ${m.dep.tax > EPS ? `vergi −${fmt(m.dep.tax, dsym)}` : "vergi tutulmur"}`,
        na: () => `${inp.depCur} depoziti yoxdur`,
        diff: (d) => `−${calm(d, dsym)}`,
        gain: (d) => `${calm(d, dsym)} çox qazanc`,
        go: "deposit", cta: "Depozit hesabı",
      },
      {
        key: "fxBuy", out: "cmpFxBuyOut", label: `${inp.fxCur} almaq`, amount: inp.fx,
        title: `${fxAmt} alırsınız`, head: "Ödəyəcəyiniz",
        val: (m) => fmt(m.fxBuy),
        sub: (m) => `1 ${inp.fxCur} = ${m.sellRate.toFixed(4)} ₼`,
        na: () => "Məzənnə məlumatı yoxdur",
        diff: (d) => `+${fmt(d)}`,
        gain: (d) => `${fmt(d)} ucuz`,
        go: "fxbuy", cta: "Bütün banklar",
      },
      {
        key: "fxSell", out: "cmpFxSellOut", label: `${inp.fxCur} satmaq`, amount: inp.fx,
        title: `${fxAmt} satırsınız`, head: "Alacağınız",
        val: (m) => fmt(m.fxSell),
        sub: (m) => `1 ${inp.fxCur} = ${m.buyRate.toFixed(4)} ₼`,
        na: () => "Məzənnə məlumatı yoxdur",
        diff: (d) => `−${fmt(d)}`,
        gain: (d) => `${fmt(d)} çox`,
        go: "fxsell", cta: "Bütün banklar",
      },
    ];
  }

  const sortBest = (key) => (a, b) => (better(key, a.m[key], b.m[key]) ? -1 : better(key, b.m[key], a.m[key]) ? 1 : 0);
  const cap = (s) => s.charAt(0).toLocaleUpperCase("az") + s.slice(1);

  // Hər seçilmiş bank neçə işdə ən sərfəlidir (renderBanks hər dəfə yeniləyir)
  let winCount = new Map();

  // "＋" düyməsi bankı hara qoysun: boş yerə; siyahı doludursa ən az işdə qalib gələn bankın yerinə
  // (bərabərdirsə — bu işdə nəticəsi olmayan, sonra bu işdə ən zəif, sonra sonuncu seçilən)
  function slotFor(sel, key) {
    const empty = picks.indexOf("");
    if (empty >= 0) return empty;
    const w = (x) => winCount.get(x) || 0;
    const has = (x) => (x.m[key] == null ? 0 : 1);
    const target = sel.slice().sort((a, b) => w(a) - w(b) || has(a) - has(b)
      || (has(a) && has(b) ? sortBest(key)(b, a) : 0)
      || picks.indexOf(b.b.name) - picks.indexOf(a.b.name))[0];
    const i = target ? picks.indexOf(target.b.name) : -1;
    return i >= 0 ? i : SLOTS.length - 1;
  }
  // Siyahı doludursa düymə hansı bankın çıxacağını açıq deyir
  function addBtn(name, sel, key, label = "＋ Müqayisəyə əlavə et") {
    const slot = slotFor(sel, key);
    const repl = picks[slot];
    return `<button type="button" class="cmp-add" data-add="${esc(name)}" data-slot="${slot}">${repl ? `＋ ${esc(short(repl))} yerinə qoy` : label}</button>`;
  }

  // Bir iş üçün sıralı siyahı: ən sərfəli yuxarıda (yüngül fon), digərlərində ondan fərq — boz, sakit
  function listHtml(u, sel, all) {
    const title = u.title ? `<h4 class="cmp-list-title">${u.title}</h4>` : "";
    if (!(u.amount > 0)) return `${title}<p class="cmp-list-empty">Məbləği yazın — nəticə burada görünəcək.</p>`;
    const vals = withValue(sel, u.key).sort(sortBest(u.key));
    const best = vals[0] || null;
    const win = winnersOf(sel, u.key);
    const many = sel.length >= 2;
    const same = many && vals.length >= 2 && !win.size; // hamısı bərabərdir

    const rows = vals.map((x) => {
      const w = win.has(x);
      const tag = !many ? ""
        : w ? `<span class="cmp-row-tag win">✓ ${vals.length < 2 ? "Yeganə təklif" : "Ən sərfəli"}</span>`
        : same ? `<span class="cmp-row-tag">Bərabər</span>`
        : `<span class="cmp-row-tag">${u.diff(Math.abs(x.m[u.key] - best.m[u.key]))}</span>`;
      return `<li class="cmp-row${w ? " win" : ""}">
          <span class="cmp-row-name" title="${esc(x.b.name)}">${esc(short(x.b.name))}</span>
          <span class="cmp-row-val">${u.val(x.m)}</span>
          <span class="cmp-row-sub"${u.tip ? ` title="${esc(u.tip(x.m))}"` : ""}>${esc(u.sub(x.m))}</span>${tag}
        </li>`;
    });
    sel.filter((x) => x.m[u.key] == null).forEach((x) => rows.push(`<li class="cmp-row na">
          <span class="cmp-row-name" title="${esc(x.b.name)}">${esc(short(x.b.name))}</span>
          <span class="cmp-row-val">—</span>
          <span class="cmp-row-sub">${esc(u.na(x.m))}</span>
        </li>`));

    // Bütün banklar arasında seçdiklərinizdən daha sərfəlisi varmı? — bir cümlə və mətn keçidi
    const mkt = bestOf(all, u.key);
    const n = withValue(all, u.key).length;
    let foot = "";
    if (mkt && (!best || better(u.key, mkt.m[u.key], best.m[u.key]))) {
      foot = `<p class="cmp-list-foot">${best ? "Bazarda daha sərfəlisi" : "Bazarda ən sərfəlisi"}: <b>${esc(short(mkt.b.name))}</b> — ${best
        ? u.gain(Math.abs(mkt.m[u.key] - best.m[u.key])) : u.val(mkt.m)}.${picks.includes(mkt.b.name) ? "" : " " + addBtn(mkt.b.name, sel, u.key)}</p>`;
    } else if (best && n > 1) {
      foot = `<p class="cmp-list-foot ok">✓ Bazardakı ${n} bank arasında da ən sərfəlisi budur.</p>`;
    }
    return `${title}
      <div class="cmp-list-head"><span>Bank</span><span>${u.head}</span></div>
      <ol class="cmp-rows">${rows.join("")}</ol>
      ${foot}
      ${best ? `<div class="cmp-cta"><button type="button" class="cmp-link" data-go="${u.go}" data-bank="${esc(best.b.name)}">${u.cta} →</button></div>` : ""}`;
  }

  // Qısa nəticə: hansı bank hansı iş üçün ən sərfəlidir + bazarda daha yaxşısı varmı
  function summaryHtml(sel, all, U, inp) {
    if (!sel.length) return `<div class="cmp-empty">⚖️ Müqayisə üçün yuxarıdan ən azı 2 bank seçin.</div>`;
    if (sel.length < 2) return `<div class="cmp-empty">Daha bir bank seçin — onda hansı bankın hansı iş üçün sərfəli olduğunu göstərəcəyik.</div>`;
    const active = U.filter((u) => u.amount > 0 && withValue(sel, u.key).length);
    const none = U.filter((u) => u.amount > 0 && !withValue(sel, u.key).length); // seçilmiş banklarda təklif yoxdur
    if (!active.length && !none.length) return `<div class="cmp-empty">Aşağıdakı kartlarda məbləğləri yazın — nəticə burada görünəcək.</div>`;

    const wins = new Map(sel.map((x) => [x, []]));
    const same = [];
    active.forEach((u) => {
      const w = winnersOf(sel, u.key);
      if (w.size) w.forEach((x) => wins.get(x).push(u));
      else same.push(u);
    });
    // "kredit, depozit, USD almaq və satmaq"
    const tasks = (list) => {
      const fx = list.some((u) => u.key === "fxBuy") && list.some((u) => u.key === "fxSell");
      const words = list.filter((u) => !(fx && u.key.startsWith("fx"))).map((u) => u.label);
      if (fx) words.push(`${inp.fxCur} almaq və satmaq`);
      if (words.length < 2) return words.join("");
      return fx ? words.join(", ") : `${words.slice(0, -1).join(", ")} və ${words[words.length - 1]}`;
    };
    const lines = [...wins].filter(([, l]) => l.length).sort((a, b) => b[1].length - a[1].length).map(([x, l]) => {
      const name = `<b>${esc(short(x.b.name))}</b>`;
      return l.length === active.length && active.length > 1
        ? `<li>${name} hər ${l.length} sahədə ən sərfəlidir: ${tasks(l)}.</li>`
        : `<li>${name} — ${tasks(l)} üçün ən sərfəlidir.</li>`;
    });
    if (same.length) lines.push(`<li>${cap(tasks(same))} üçün seçdiyiniz banklar arasında fərq yoxdur.</li>`);
    if (none.length) lines.push(`<li>${cap(tasks(none))} üçün seçdiyiniz banklarda uyğun təklif yoxdur.</li>`);

    const mkt = U.filter((u) => u.amount > 0).map((u) => {
      const b = bestOf(sel, u.key), m = bestOf(all, u.key);
      return m && (!b || better(u.key, m.m[u.key], b.m[u.key])) ? `${u.label} üçün <b>${esc(short(m.b.name))}</b>` : "";
    }).filter(Boolean);
    const foot = mkt.length
      ? `Bazarda daha sərfəlisi də var: ${mkt.join(", ")}.`
      : "✓ Hər sahədə bazarın ən sərfəli bankı artıq seçdikləriniz arasındadır.";
    return `<div class="cmp-summary"><span class="cmp-summary-label">Qısa nəticə</span><ul>${lines.join("")}</ul><p class="cmp-summary-mkt">${foot}</p></div>`;
  }

  function renderBanks() {
    const inp = readInp();
    const all = banks().map((b) => ({ b, m: metrics(b, inp) }));
    const sel = picks.filter(Boolean).map((n) => all.find((x) => x.b.name === n)).filter(Boolean);

    const D = window.BankData;
    $("cmpUpdated").textContent = D ? `Kredit və məzənnə: ${D.updated}${D.depUpdated ? ` · Depozit: ${D.depUpdated}` : ""} · banco.az` : "";

    const U = usesFor(inp);
    winCount = new Map(sel.map((x) => [x, 0]));
    if (sel.length >= 2) U.forEach((u) => { if (u.amount > 0) winnersOf(sel, u.key).forEach((x) => winCount.set(x, winCount.get(x) + 1)); });
    $("cmpSummary").innerHTML = summaryHtml(sel, all, U, inp);
    $("cmpGrid").classList.toggle("d-none", !sel.length);
    $("cmpDetails").classList.toggle("d-none", !sel.length);
    if (!sel.length) return;
    U.forEach((u) => { $(u.out).innerHTML = listHtml(u, sel, all); });
    renderTable(inp, sel, all);
  }

  /* ---------- Ətraflı cədvəl: bütün göstəricilər yan-yana (açılan blokda) ---------- */
  function renderTable(inp, sel, all) {
    const dsym = SYM[inp.depCur], fxAmt = fmt(inp.fx, SYM[inp.fxCur], 0);
    const selSet = new Set(sel);
    $("cmpSwipe").classList.toggle("d-none", sel.length < 2);

    $("cmpHead").innerHTML = `<tr>
      <th class="cmp-label" scope="col">Göstərici</th>
      ${sel.map((x) => `<th scope="col"><div class="cmp-head-bank" title="${esc(x.b.name)}">${esc(short(x.b.name))}</div></th>`).join("")}
      <th class="cmp-market" scope="col">Bazarda ən yaxşı<span class="cmp-sub">${all.length} bank arasında</span></th>
    </tr>`;

    const cols = sel.length + 1;
    const group = (t) => `<tr class="cmp-group"><th class="cmp-label" scope="rowgroup">${t}</th><td colspan="${cols}"></td></tr>`;
    const na = (t) => `<span class="cmp-na">${t}</span>`;

    // Göstərici sətri: seçilmiş banklar + bazarın ən yaxşısı
    const metricRow = (label, key, show, opts = {}) => {
      const win = winnersOf(sel, key);
      const mkt = bestOf(all, key);
      const cells = sel.map((x) => {
        if (x.m[key] == null) return `<td>${na(opts.na ? opts.na(x) : "Məlumat yoxdur")}</td>`;
        const rk = opts.rank ? rankOf(all, key, x.m[key]) : null;
        return `<td><span class="cmp-val${win.has(x) ? " best" : ""}">${show(x.m[key], x)}</span>${opts.sub ? opts.sub(x) : ""}${rk ? `<span class="cmp-rank">Bütün banklarda: <span class="nw">${rk.r} / ${rk.n}</span></span>` : ""}</td>`;
      }).join("");
      const mcell = mkt
        ? `<strong>${show(mkt.m[key], mkt)}</strong><span class="cmp-sub">${esc(short(mkt.b.name))}${selSet.has(mkt) ? " ✓ seçilib" : ""}</span>`
          + (selSet.has(mkt) || !opts.add ? "" : addBtn(mkt.b.name, sel, key, "＋ Əlavə et"))
        : na("—");
      return `<tr><th class="cmp-label" scope="row">${label}</th>${cells}<td class="cmp-market">${mcell}</td></tr>`;
    };

    const loanNa = (x) => esc(x.m.loanNa);
    const depNa = () => `${inp.depCur} depoziti yoxdur`;
    const fxNa = () => "Məzənnə məlumatı yoxdur";

    $("cmpBody").innerHTML = [
      group(`Kredit — ${fmt(inp.loan, "₼", 0)} · ${inp.months} ay`),
      metricRow("Faiz (illik, minimal)", "loanRate", (v) => `${v}%`, {
        na: loanNa, sub: (x) => `<span class="cmp-sub">${esc(x.m.loan.name)}${x.m.loan.max ? ` · maks. ${fmt(x.m.loan.max, "₼", 0)}` : ""}</span>` }),
      metricRow("Aylıq ödəniş", "loanPay", (v) => fmt(v), { na: loanNa }),
      metricRow("Ümumi faiz <span class=\"cmp-sub\">banka artıq ödəyəcəyiniz</span>", "loanInterest", (v) => fmt(v), {
        na: loanNa, rank: true, add: true, sub: (x) => `<span class="cmp-sub">cəmi ödəniş ${fmt(x.m.loan.total)}</span>` }),

      group(`Depozit — ${fmt(inp.dep, dsym, 0)} · 1 il`),
      metricRow("İllik faiz", "depRate", (v) => `${v}%`, {
        na: depNa, sub: (x) => `<span class="cmp-sub">${esc(x.m.dep.name)} · ${x.m.dep.payout === "end" ? "faiz müddət sonunda" : "faiz hər ay"}</span>` }),
      metricRow("Xalis qazanc <span class=\"cmp-sub\">vergidən sonra</span>", "depNet", (v) => "+" + fmt(v, dsym), {
        na: depNa, rank: true, add: true, sub: (x) => `<span class="cmp-sub">${x.m.dep.tax > EPS ? `vergi −${fmt(x.m.dep.tax, dsym)}` : "vergi tutulmur"}</span>` }),

      group(`Valyuta — ${fxAmt}`),
      metricRow(`${fxAmt} almaq üçün ödəyəcəyiniz`, "fxBuy", (v) => fmt(v), {
        na: fxNa, rank: true, add: true, sub: (x) => `<span class="cmp-sub">1 ${inp.fxCur} = ${x.m.sellRate.toFixed(4)} ₼</span>` }),
      metricRow(`${fxAmt} satanda alacağınız`, "fxSell", (v) => fmt(v), {
        na: fxNa, rank: true, add: true, sub: (x) => `<span class="cmp-sub">1 ${inp.fxCur} = ${x.m.buyRate.toFixed(4)} ₼</span>` }),

      group("Bank"),
      `<tr><th class="cmp-label" scope="row">Rəsmi sayt</th>${sel.map((x) => `<td>${x.b.site
        ? `<a class="btn-soft" href="${esc(x.b.site)}" target="_blank" rel="noopener">Sayta keç <span class="arr">↗</span></a>`
        : na("Sayt göstərilməyib")}</td>`).join("")}<td class="cmp-market"></td></tr>`,
    ].join("");
  }

  /* ---------- Müqayisə siyahısı: əlavə et / çıxar (Kredit və Depozit tabları da istifadə edir) ---------- */
  function changed() {
    store.set("cmpBanks", JSON.stringify(picks));
    store.set("cmpCustom", custom ? "1" : "");
    // Siyahı dəyişdi — köhnə xəbərdarlıq ("siyahı doludur") artıq keçərli deyil
    clearTimeout(msgTimer);
    msgTimer = 0;
    renderSelects();
    renderBanks();
    renderTray();
    document.dispatchEvent(new Event("compare:change")); // Kredit/Depozit cədvəlləri düymələri yeniləyir
  }

  // Bu tabdakı seçim qutuları və "＋ Əlavə et"
  function setPick(i, name) {
    picks[i] = name;
    custom = true;
    changed();
  }

  // Başqa tabdan əlavə: ilk dəfə standart 3 bankın yerinə yeni siyahı başlayır.
  // Siyahı doludursa ən köhnə bank çıxır — əvvəl klik heç nə etmirdi və düymə "işləmir" kimi görünürdü.
  let lastDropped = "";
  function addPick(name) {
    lastDropped = "";
    if (custom && picks.includes(name)) return "exists";
    if (!custom) {
      picks = SLOTS.map((s, i) => (i === 0 ? name : ""));
      custom = true;
    } else {
      const i = picks.indexOf("");
      if (i >= 0) picks[i] = name;
      else { lastDropped = picks[0]; picks = [...picks.slice(1), name]; }
    }
    changed();
    return lastDropped ? "replaced" : "added";
  }

  function removePick(name) {
    picks = picks.filter((p) => p && p !== name);
    while (picks.length < SLOTS.length) picks.push("");
    if (!picks.some(Boolean)) { custom = false; picks = DEFAULT_PICKS.slice(); }
    changed();
  }

  function clearPicks() {
    custom = false;
    picks = DEFAULT_PICKS.slice();
    changed();
  }

  const isOn = (name) => custom && picks.includes(name);
  window.CompareUI = {
    has: isOn,
    add: addPick,
    remove: removePick,
    // Cədvəl sətri üçün düymə: "＋ Müqayisə" ↔ "✓ Müqayisədə" (cls: məs. yalnız mobil / yalnız masaüstü)
    button(name, cls = "") {
      const on = isOn(name);
      return `<button type="button" class="cmp-toggle${on ? " on" : ""}${cls ? " " + cls : ""}" data-cmp-toggle="${esc(name)}" aria-pressed="${on}"
        title="${on ? "Müqayisədən çıxar" : "Müqayisəyə əlavə et"}">${on ? "✓ Müqayisədə" : "＋ Müqayisə"}<span class="visually-hidden">: ${esc(name)}</span></button>`;
    },
  };

  $("cmpForm").addEventListener("change", (e) => {
    const i = SLOTS.indexOf(e.target.id);
    if (i >= 0) setPick(i, e.target.value);
  });
  $("cmpForm").addEventListener("input", (e) => { if (!SLOTS.includes(e.target.id)) renderBanks(); });
  $("cmpForm").addEventListener("submit", (e) => e.preventDefault());

  // Digər tablara hazır rəqəmlərlə keçid
  function go(action, bankName) {
    const inp = readInp();
    const b = banks().find((x) => x.name === bankName);
    const m = b ? metrics(b, inp) : null;
    const fire = (formId) => $(formId).dispatchEvent(new Event("input", { bubbles: true }));
    if (action === "loan") {
      $("loanAmount").value = inp.loan;
      $("loanMonths").value = inp.months;
      if (m && m.loan) { // bankın adı da ötürülür — kalkulyatorda hansı bank olduğu görünür
        if (window.LoanCalc) window.LoanCalc.pick({ bank: b.name, name: m.loan.name, rate: m.loan.rate, max: m.loan.max });
        else $("loanRate").value = m.loan.rate;
      }
      fire("loanForm");
      location.hash = "loan";
    } else if (action === "deposit") {
      $("depAmount").value = inp.dep;
      $("depCur").value = inp.depCur;
      fire("depForm");
      location.hash = "deposit";
    } else if (action === "fxsell" || action === "fxbuy") {
      const sell = action === "fxsell";
      $("fxFrom").value = sell ? inp.fxCur : "AZN";
      $("fxTo").value = sell ? "AZN" : inp.fxCur;
      // Almaq: həmin məbləğ manatla nə qədər edir (seçilmiş bankın məzənnəsi ilə)
      $("fxAmount").value = sell ? inp.fx : Math.round(m && m.fxBuy ? m.fxBuy : inp.fx);
      fire("fxForm");
      location.hash = "fx";
    }
  }

  $("cmpBanksView").addEventListener("click", (e) => {
    const add = e.target.closest(".cmp-add");
    if (add) {
      const name = add.dataset.add;
      if (picks.includes(name)) return;
      const slot = Number(add.dataset.slot);
      setPick(Number.isInteger(slot) && slot >= 0 && slot < SLOTS.length ? slot : SLOTS.length - 1, name);
      return;
    }
    const btn = e.target.closest("[data-go]");
    if (btn) go(btn.dataset.go, btn.dataset.bank);
  });

  /* =================== 2. Maaş: sektor və illər =================== */
  function renderSalary() {
    const S = window.SalaryCalc;
    if (!S) return;
    const mode = (document.querySelector('input[name="cmpSalMode"]:checked') || {}).value || "net";
    $("cmpSalLabel").textContent = mode === "net" ? "Bu il (2026) əlinizə çatan maaş" : "Müqavilədəki (gross) maaş";
    const amount = num("cmpSal");
    const sector = $("cmpSalSector").value;
    const main = $("cmpSalMain").checked;
    const base = { sector, year: 2026, main };
    const G = (mode === "net" ? S.fromNet(amount, base) : S.fromGross(amount, base)).gross;

    if (!(G > 0)) {
      $("cmpSalStats").innerHTML = "";
      $("cmpSalBody").innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">Maaşınızı daxil edin.</td></tr>`;
      return;
    }

    const pick = (list, name) => (list.find(([n]) => n === name) || [, 0])[1];
    const SC = [
      { label: "Özəl sektor · 2026", note: "gəlir vergisi 3% (2 500 ₼-dək hissə)", o: { sector: "private", year: 2026, main } },
      { label: "Özəl sektor · 2027", note: "gəlir vergisi 5% (2 500 ₼-dək hissə)", o: { sector: "private", year: 2027, main } },
      { label: "Özəl sektor · 2028", note: "gəlir vergisi 7% (2 500 ₼-dək hissə)", o: { sector: "private", year: 2028, main } },
      { label: "Dövlət və neft-qaz sektoru", note: "gəlir vergisi 14%, 2 500 ₼-dən yuxarı 25%", o: { sector: "state", year: 2026, main } },
    ].map((s) => {
      const r = S.fromGross(G, s.o);
      return { ...s, r, net: r.net, tax: pick(r.employee, "Gəlir vergisi"),
        pension: pick(r.employee, "DSMF (sosial sığorta)") + pick(r.employer, "DSMF (sosial sığorta)") };
    });
    const [p26, p27, p28, st] = SC;
    const ref = sector === "state" ? st : p26;

    const signed = (d, sym = "₼") => (Math.abs(d) < EPS ? "0" : (d > 0 ? "+" : "−") + fmt(Math.abs(d), sym));
    const diffHtml = (d) => (Math.abs(d) < EPS ? `<span class="text-muted">—</span>`
      : `<span class="${d > 0 ? "cmp-pos" : "cmp-neg"}">${signed(d)}</span>`);

    const loss2y = ((p26.net - p27.net) + (p26.net - p28.net)) * 12;
    $("cmpSalStats").innerHTML = [
      stat("Gross (müqavilə)", fmt(G), "illər üzrə eyni qalır"),
      stat("Özəl: 2028-də əlinizə", fmt(p28.net), `${signed(p28.net - p26.net)} / ay, 2026-ya görə`),
      stat("Özəl: 2027–2028 itki", signed(-loss2y), "2 ildə cəmi, vergi artımı"),
      stat("Dövlət sektorunda", fmt(st.net), `${signed(st.net - p26.net)} / ay, özəl 2026-ya görə`),
    ].join("");

    $("cmpSalBody").innerHTML = SC.map((s) => `
      <tr class="${s === ref ? "cmp-ref" : ""}">
        <td><strong>${s.label}</strong>${s === ref ? ' <span class="cat-badge best-badge">Sizin indiki</span>' : ""}<span class="cmp-sub">${s.note}</span></td>
        <td class="text-end"><strong>${fmt(s.net)}</strong>
          <div class="hys-bar cmp-net-bar" title="Gross-un ${((s.net / G) * 100).toFixed(1)}%-i"><span style="width:${((s.net / G) * 100).toFixed(1)}%"></span></div></td>
        <td class="text-end">${fmt(s.tax)}</td>
        <td class="text-end">${fmt(s.pension)}</td>
        <td class="text-end">${diffHtml(s.net - ref.net)}</td>
        <td class="text-end">${diffHtml((s.net - ref.net) * 12)}</td>
      </tr>`).join("");
  }

  $("cmpSalForm").addEventListener("input", renderSalary);
  $("cmpSalForm").addEventListener("change", renderSalary);
  $("cmpSalForm").addEventListener("submit", (e) => e.preventDefault());

  /* =================== 3. Avtomobil: gətirmək vs Bakıda almaq =================== */
  function renderCar() {
    const c = window.CarCalc;
    const out = $("cmpCarOut");
    if (!c) { out.innerHTML = `<div class="cmp-empty">Avtomobil hesabı yüklənmədi.</div>`; return; }
    const rate = c.usdAzn || 1.70;
    const localRaw = num("cmpLocal");
    const local = $("cmpLocalCur").value === "USD" ? localRaw * rate : localRaw;
    const repair = num("cmpRepair");
    // Gizli xərclər: gözləmədə dondurulan pulun itən faizi, qəzalı tarixçəyə görə gələcək satışda itki, təmirin baha çıxma riski
    const waitCost = (c.total + repair) * (num("cmpCarDep") / 100 / 12) * num("cmpWait");
    const resaleLoss = (local > 0 ? local : c.total + repair) * num("cmpResale") / 100;
    const riskExtra = (repair > 0 ? repair : c.total * 0.1) * num("cmpRisk") / 100;
    const hidden = waitCost + resaleLoss;
    const imp = c.total + repair + hidden;          // yaxşı hal
    const impWorst = imp + riskExtra;               // pis hal
    const diff = local - imp; // > 0 → gətirmək ucuzdur
    const pct = local > 0 ? (Math.abs(diff) / Math.max(local, imp)) * 100 : 0;
    const win = local <= 0 || Math.abs(diff) < 1 ? "" : diff > 0 ? "import" : "local";
    const usd = (v) => fmt(v / rate, "$", 0);
    const badge = (k) => (win === k ? '<span class="cat-badge best-badge">Ucuzdur</span>' : "");

    let banner;
    const sureImport = local > 0 && impWorst < local, depends = local > 0 && imp < local && impWorst >= local;
    if (depends) {
      banner = `<div class="cmp-banner warn">Riskə bağlıdır: yaxşı halda gətirmək <b>${fmt(local - imp)}</b> ucuzdur, amma təmir baha çıxsa <b>${fmt(impWorst - local)}</b> baha başa gələ bilər.</div>`;
    } else if (local <= 0) {
      banner = `<div class="cmp-banner warn">Bakıda eyni maşının qiymətini yazın — nəticə burada görünəcək.</div>`;
    } else if (win === "import") {
      banner = `<div class="cmp-banner">Amerikadan gətirmək <b>${fmt(diff)}</b> (${pct.toFixed(1)}%) ucuz başa gəlir${sureImport ? " — hətta pis halda da" : ""}.</div>`;
    } else if (win === "local") {
      banner = `<div class="cmp-banner neutral">Bakıda almaq <b>${fmt(-diff)}</b> (${pct.toFixed(1)}%) ucuzdur — bu halda gətirməyə dəyməz.</div>`;
    } else {
      banner = `<div class="cmp-banner neutral">Qiymətlər təxminən eynidir — gözləmə və risk nəzərə alınsa, Bakıda almaq daha rahatdır.</div>`;
    }

    // Əvvəlcə cavab (banner), sonra iki tərəfin xərcləri
    out.innerHTML = `
      ${banner}
      <div class="cmp-duel">
        <div class="cmp-side${win === "import" ? " win" : ""}">
          <div class="cmp-side-head"><span>🇺🇸 Amerikadan gətirmək</span>${badge("import")}</div>
          <strong class="cmp-side-total">${fmt(imp)}</strong><span class="cmp-sub">≈ ${usd(imp)} · pis halda ${fmt(impWorst)}</span>
          <ul>
            <li>Avtomobil tabındakı hesab: <b>${fmt(c.total)}</b></li>
            ${repair > 0 ? `<li>Təmir ehtiyatı: <b>${fmt(repair)}</b></li>` : ""}
            ${waitCost > 0 ? `<li>Gözləmədə itən depozit gəliri (${num("cmpWait")} ay): <b>${fmt(waitCost)}</b></li>` : ""}
            ${resaleLoss > 0 ? `<li>Satışda endirim (qəzalı tarixçə, ${num("cmpResale")}%): <b>${fmt(resaleLoss)}</b></li>` : ""}
            ${riskExtra > 0 ? `<li>Pis halda əlavə təmir (+${num("cmpRisk")}%): <b>${fmt(riskExtra)}</b>${repair > 0 ? "" : " — təmir yazılmayıb, gətirmə xərcinin 10%-i götürülüb"}</li>` : ""}
            <li>Udulma ${fmt(c.bidUsd, "$", 0)}${c.year ? ` · ${c.year} il` : ""} · ${esc(c.fuelLabel || "")}${c.engine ? `, ${(c.engine / 1000).toFixed(1)} L` : ""}</li>
            ${c.taxes != null ? `<li>Gömrük ödənişləri (rüsum, aksiz, ƏDV, utilizasiya): <b>${fmt(c.taxes)}</b></li>` : ""}
            <li>Gözləmə: ABŞ limanından Poti-yə 1–3 ay (şərq sahilindən daha tez), üstəgəl Poti → Bakı və gömrük — mənbələr aşağıda</li>
          </ul>
          <a href="#car" class="btn-soft mt-2">Hesabı dəyiş <span class="arr">→</span></a>
        </div>
        <div class="cmp-vs" aria-hidden="true">vs</div>
        <div class="cmp-side${win === "local" ? " win" : ""}">
          <div class="cmp-side-head"><span>🇦🇿 Bakıda almaq</span>${badge("local")}</div>
          <strong class="cmp-side-total">${local > 0 ? fmt(local) : "—"}</strong><span class="cmp-sub">${local > 0 ? "≈ " + usd(local) : "qiyməti yuxarıda yazın"}</span>
          <ul>
            <li>Maşını görüb, sınayıb alırsınız</li>
            <li>Gözləmə yoxdur, qiyməti satıcı ilə razılaşmaq olar</li>
            <li>Eyni il, mühərrik və yürüşlü elanları müqayisə edin</li>
          </ul>
        </div>
      </div>
      <p class="cmp-breakeven">Bərabər nöqtə: Bakıda qiymət <b>${fmt(imp)}</b>-dan bahadırsa, gətirmək sərfəlidir; <b>${fmt(impWorst)}</b>-dan bahadırsa — risk nəzərə alınsa belə.</p>
      <details class="lim-note mb-3"><summary>📝 Hesablama necə aparıldı</summary><ol>
        <li><span class="lim-n-t">Gözləmə itkisi</span><code>${fmt(c.total + repair)} × ${num("cmpCarDep")}%/12 × ${num("cmpWait")} ay</code><b>= ${fmt(waitCost)}</b></li>
        <li><span class="lim-n-t">Satışda endirim</span><code>${fmt(local > 0 ? local : c.total + repair)} × ${num("cmpResale")}%</code><b>= ${fmt(resaleLoss)}</b></li>
        <li><span class="lim-n-t">Yaxşı hal</span><code>gətirmə + təmir + gözləmə itkisi + satış endirimi</code><b>= ${fmt(imp)}</b></li>
        <li><span class="lim-n-t">Pis hal</span><code>yaxşı hal + ${repair > 0 ? "təmir" : "gətirmənin 10%-i"} × ${num("cmpRisk")}%</code><b>= ${fmt(impWorst)}</b></li>
      </ol></details>
      <div class="panel cmp-tips">
        <h3 class="panel-title">Qərar verməzdən əvvəl</h3>
        <ul>
          <li>Copart və IAAI-də satılan maşınlar çox vaxt qəzalı olur və təmir tələb edir — təmir xərcini “Təmir ehtiyatı” sahəsinə yazın.</li>
          <li>Gömrük ödənişləri yanacaq növündən, mühərrik həcmindən və yaşdan asılıdır. 7 ildən köhnə benzinli və dizel maşınlarda aksiz 1.5–2 dəfə artır; 2026-dan hibrid və elektromobillərə də ƏDV tutulur.</li>
          <li><b>Gözləmə</b> (daşıyıcı şirkətlərin öz təxminləri): ABŞ limanında gömrük və konteynerə yükləmə 1–2 həftə, paylaşılan konteynerdə daha 1 həftə; okean yolu Poti-yə şərq sahilindən (New Jersey, Florida) 25–45 gün, Kaliforniyadan 45–70 gün. Auksiondan limana daşınma, Poti → Bakı yolu və gömrük rəsmiləşdirməsi bunun üstünə gəlir — bu mənbələr onların müddətini göstərmir.
            Mənbələr: <a href="https://www.wcshipping.com/ship-car-to-azerbaijan-from-usa-west-coast-shipping" target="_blank" rel="noopener nofollow">West Coast Shipping (Azərbaycan)</a>,
            <a href="https://www.wcshipping.com/blog/ship-cars-to-georgia-complete-guide" target="_blank" rel="noopener nofollow">West Coast Shipping (Gürcüstan)</a>,
            <a href="https://dniprollc.com/en/georgia/shipping-a-car-to-georgia-from-usa/" target="_blank" rel="noopener nofollow">Dnipro LLC</a>.</li>
          <li>Rəqəmlər təxminidir; dəqiq məbləğ üçün auksion, daşıma şirkəti və gömrük xidməti ilə dəqiqləşdirin.</li>
        </ul>
      </div>`;
  }

  $("cmpCarForm").addEventListener("input", renderCar);
  $("cmpCarForm").addEventListener("change", renderCar);
  $("cmpCarForm").addEventListener("submit", (e) => e.preventDefault());
  document.addEventListener("car:calc", () => { if (view === "car") renderCar(); });

  /* =================== Hadisələr və ilk açılış =================== */
  document.querySelectorAll("#cmpPills .nav-link").forEach((b) =>
    b.addEventListener("click", () => setView(b.dataset.cmp)));

  // Başqa tablardan birbaşa alt görünüşə keçid: <a href="#compare" data-cmp-go="car">
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-cmp-go]");
    if (a) setView(a.dataset.cmpGo);
  });

  document.addEventListener("banks:ready", () => {
    dataReady = true;
    renderSelects();
    if (view === "banks") renderBanks();
    renderTray();
  });

  /* =================== Aşağı panel: müqayisə siyahısı (Kredit və Depozit tablarında) =================== */
  const TRAY_TABS = ["loan", "deposit"];
  let currentTab = "";
  let msgTimer = 0;

  function ensureTray() {
    let t = $("cmpTray");
    if (t) return t;
    t = document.createElement("div");
    t.id = "cmpTray";
    t.className = "cmp-tray";
    t.hidden = true;
    t.setAttribute("role", "region");
    t.setAttribute("aria-label", "Müqayisə siyahısı");
    t.innerHTML = `
      <div class="container cmp-tray-inner">
        <span class="cmp-tray-title">⚖️ Müqayisə <b id="cmpTrayCount"></b></span>
        <div class="cmp-tray-chips" id="cmpTrayChips"></div>
        <span class="cmp-tray-msg" id="cmpTrayMsg" aria-live="polite"></span>
        <button type="button" class="cmp-tray-clear" id="cmpTrayClear">Təmizlə</button>
        <a href="#compare" class="btn btn-primary btn-sm cmp-tray-go" id="cmpTrayGo" data-cmp-go="banks">Müqayisə et <span aria-hidden="true">→</span></a>
      </div>`;
    document.body.appendChild(t);
    t.addEventListener("click", (e) => {
      const rm = e.target.closest("[data-cmp-remove]");
      if (rm) {
        removePick(rm.dataset.cmpRemove);
        if (!t.hidden) (t.querySelector("[data-cmp-remove]") || $("cmpTrayGo")).focus();
        return;
      }
      if (e.target.closest("#cmpTrayClear")) { clearPicks(); return; }
      if (e.target.closest("#cmpTrayGo")) carryInputs();
    });
    return t;
  }

  function setMsg(text, warn = false, ms = 0) {
    const m = $("cmpTrayMsg");
    m.textContent = text;
    m.classList.toggle("warn", warn);
    clearTimeout(msgTimer);
    msgTimer = ms ? setTimeout(() => { msgTimer = 0; renderTray(); }, ms) : 0;
  }

  function renderTray() {
    const t = ensureTray();
    const list = picks.filter(Boolean);
    const show = custom && list.length > 0 && TRAY_TABS.includes(currentTab);
    t.hidden = !show;
    document.body.classList.toggle("has-cmp-tray", show);
    if (!show) return;
    $("cmpTrayCount").textContent = `${list.length} / ${SLOTS.length}`;
    $("cmpTrayChips").innerHTML = list.map((n) => `<span class="cmp-chip" title="${esc(n)}">${esc(short(n))}
      <button type="button" data-cmp-remove="${esc(n)}" aria-label="${esc(short(n))} — siyahıdan çıxar">×</button></span>`).join("");
    if (!msgTimer) setMsg(list.length < 2 ? "Daha bir bank əlavə edin" : "");
  }

  // "Müqayisə et": baxdığınız kredit / depozit məbləği müqayisəyə keçsin
  function carryInputs() {
    if (currentTab === "loan") {
      const a = parseFloat($("loanAmount").value), m = parseInt($("loanMonths").value, 10);
      if (a > 0) $("cmpLoan").value = a;
      if (m >= 1) $("cmpMonths").value = Math.min(120, m);
    } else if (currentTab === "deposit") {
      const a = parseFloat($("depAmount").value);
      if (a > 0) $("cmpDep").value = a;
      $("cmpDepCur").value = $("depCur").value;
    }
  }

  // Kredit və Depozit cədvəllərindəki "＋ Müqayisə" düymələri
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cmp-toggle]");
    if (!btn) return;
    const name = btn.dataset.cmpToggle;
    const box = btn.closest("[id]");
    const hadFocus = document.activeElement === btn;
    if (isOn(name)) removePick(name);
    else if (addPick(name) === "replaced") {
      setMsg(`${short(lastDropped)} çıxarıldı — maks. ${SLOTS.length} bank`, true, 6000);
    }
    // Cədvəl yenidən çəkilir — fokus eyni bankın yeni düyməsinə qayıtsın
    if (hadFocus && box) {
      const again = [...box.querySelectorAll("[data-cmp-toggle]")]
        .find((b) => b.dataset.cmpToggle === name && b.getClientRects().length); // görünən (mobil və ya masaüstü) düymə
      if (again) again.focus();
    }
  });

  // tabs.js hər tab dəyişəndə göndərir
  document.addEventListener("tab:show", (e) => {
    currentTab = e.detail;
    renderTray();
  });

  renderSelects();
  setView("banks");
  renderTray();
})();
