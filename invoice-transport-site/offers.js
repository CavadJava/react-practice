(function () {
  "use strict";

  /* =========================================================
     Maaşa uyğun fərdi imkanlar (Əmək haqqı tabı)
     Müştəri maaşını yazanda gəlir səviyyəsinə və sektora görə
     HYS, ehtiyat fondu (depozit), kredit imkanı və vergi pilləsi
     üzrə konkret rəqəmlərlə təkliflər göstərir.
     Məlumat: SalaryCalc (2026 vergi), HysCalc (hys.az məntiqi),
              data/deposits.json və data/banks.json (gündəlik job).
     ========================================================= */

  const $ = (id) => document.getElementById(id);
  if (!$("salOffers") || !window.SalaryCalc) return;

  const money = (n) => Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " ₼";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const round10 = (n) => Math.max(10, Math.round(n / 10) * 10);

  let DEPOSITS = [], LOANS = [];
  const CONSUMER = (name) => !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt|kart/i.test(name);

  // Gəlir səviyyəsi (net) — təkliflərin sırası və tonu buna görə dəyişir
  function tierOf(net) {
    if (net < 700) return { key: "start", label: "Başlanğıc gəlir", ico: "🌱", note: "Kiçik, amma müntəzəm addımlarla başlamaq ən vacibidir." };
    if (net < 2000) return { key: "mid", label: "Orta gəlir", ico: "📊", note: "Ehtiyat fondu yaratmaq və vergi güzəştindən istifadə etmək üçün yaxşı səviyyə." };
    if (net < 5000) return { key: "high", label: "Yüksək gəlir", ico: "🚀", note: "Bu gəlirlə vergi güzəşti və faizlər real qazanc verir — boş qalan pul itirir." };
    return { key: "premium", label: "Premium gəlir", ico: "💎", note: "Yüksək vergi pilləsindəsiniz — hər güzəşt böyük məbləğ deməkdir." };
  }

  // Marjinal gəlir vergisi pilləsi (2026)
  function taxBand(gross, sector, year) {
    if (sector === "state") return gross <= 2500 ? 14 : 25;
    const base = { 2026: 3, 2027: 5, 2028: 7 }[year] || 3;
    return gross <= 2500 ? base : gross <= 8000 ? 10 : 14;
  }

  // Annuitet: aylıq ödəniş P olduqda götürülə bilən kredit məbləği
  const loanForPayment = (pay, annualRate, months) => {
    const i = annualRate / 100 / 12;
    return i === 0 ? pay * months : pay * (1 - Math.pow(1 + i, -months)) / i;
  };

  function opts() {
    return {
      mode: document.querySelector('input[name="salMode"]:checked').value,
      amount: parseFloat($("salAmount").value) || 0,
      sector: document.querySelector('input[name="salSector"]:checked').value,
      year: Number($("salYear").value),
      main: $("salMain").checked,
    };
  }

  function card({ ico, title, value, sub, body, cta, href, action, tone = "" }) {
    return `
      <div class="offer-card ${tone}">
        <div class="offer-top">
          <span class="offer-ico">${ico}</span>
          <div class="flex-grow-1">
            <strong class="offer-title">${title}</strong>
            ${value ? `<div class="offer-value">${value}</div>` : ""}
            ${sub ? `<div class="offer-sub">${sub}</div>` : ""}
          </div>
        </div>
        <p class="offer-body">${body}</p>
        ${cta ? `<a href="${href}" class="btn-soft offer-cta" ${action ? `data-action='${esc(JSON.stringify(action))}'` : ""}>${cta} <span class="arr">→</span></a>` : ""}
      </div>`;
  }

  function render() {
    const o = opts();
    const so = { sector: o.sector, year: o.year, main: o.main };
    if (o.amount <= 0) { $("salOffers").innerHTML = ""; return; }
    const r = o.mode === "gross" ? window.SalaryCalc.fromGross(o.amount, so) : window.SalaryCalc.fromNet(o.amount, so);
    const net = r.net, gross = r.gross;
    const tier = tierOf(net);
    const band = taxBand(gross, o.sector, o.year);
    const cards = [];

    /* 1) HYS — maaşdan vergisiz yığım */
    let hysCard = null;
    if (window.HysCalc) {
      const share = tier.key === "start" ? 0.05 : tier.key === "mid" ? 0.08 : tier.key === "high" ? 0.12 : 0.15;
      const save = round10(net * share);
      const h = window.HysCalc.simulate(net, o.sector, save, 3);
      if (h.ok) {
        const gain = h.total - h.drop * h.months;
        hysCard = card({
          ico: "🛡️", tone: "accent",
          title: "Maaşdan vergisiz yığım — PAŞA Həyat HYS",
          value: `+${money(gain)}`, sub: `3 ildə əlavə qazanc · ayda ${money(h.drop)} ayırsanız`,
          body: `Maaşınızın ~${Math.round(share * 100)}%-ni HYS-ə yönləndirsəniz, hesabınıza ayda <b>${money(h.monthlyIn)}</b> yığılır (siz cəmi ${money(h.drop)} az alırsınız). Sizin gəlir vergisi pilləniz <b>${band}%</b> — bu məbləğdən vergi tutulmur, işəgötürənin DSMF payı da hesabınıza köçür.`,
          cta: "HYS-i hesabla", href: "#pasha", action: { type: "hys", net: Math.round(net), save: Math.round(h.drop), sector: o.sector },
        });
      }
    }

    /* 2) Ehtiyat fondu — depozitdə */
    const months = tier.key === "start" ? 3 : 6;
    const target = net * months;
    const bestDep = DEPOSITS.filter((d) => d.cur === "AZN" && d.end != null).sort((a, b) => b.end - a.end)[0];
    const monthlySave = round10(net * (tier.key === "start" ? 0.1 : 0.2));
    const fillMonths = Math.ceil(target / monthlySave);
    const yearInterest = bestDep ? target * bestDep.end / 100 : 0;
    const fundCard = card({
      ico: "🏦", tone: "success",
      title: `Ehtiyat fondu — ${months} aylıq maaş`,
      value: money(target),
      sub: bestDep ? `${esc(bestDep.bank)} depozitində ildə +${money(yearInterest)} faiz` : "bankda depozitdə",
      body: `Gözlənilməz xərclər (iş itkisi, xəstəlik, təmir) üçün ${months} aylıq maaş qədər ehtiyat tövsiyə olunur. Ayda <b>${money(monthlySave)}</b> ayırsanız, təxminən <b>${fillMonths} aya</b> toplanır.${bestDep ? ` Ən yüksək manat depozit faizi hazırda <b>${bestDep.end}%</b>-dir.` : ""}`,
      cta: "Depozitləri müqayisə et", href: "#deposit", action: { type: "deposit", amount: Math.round(target) },
    });

    /* 3) Kredit imkanı — maaşa görə təhlükəsiz hədd */
    const safePay = net * 0.35;
    const cheapest = LOANS.filter((l) => l.rate != null).sort((a, b) => a.rate - b.rate)[0];
    let loanCard = "";
    if (cheapest) {
      const term = 36;
      let amount = loanForPayment(safePay, cheapest.rate, term);
      const capped = cheapest.max && amount > cheapest.max;
      if (capped) amount = cheapest.max;
      amount = Math.floor(amount / 500) * 500;
      // Aylıq ödənişi göstərilən (lazım gələrsə limitə endirilmiş) məbləğdən hesabla
      const i = cheapest.rate / 100 / 12;
      const pay = i === 0 ? amount / term : (amount * i) / (1 - Math.pow(1 + i, -term));
      loanCard = card({
        ico: "💳",
        title: "Kredit imkanınız (təhlükəsiz hədd)",
        value: `${money(amount)}-dək`,
        sub: `${term} ay · ${cheapest.rate}%-dən · ayda ~${money(pay)}`,
        body: `Aylıq kredit ödənişinin maaşın <b>~35%</b>-ni (sizin üçün ~${money(safePay)}) keçməməsi maliyyə baxımından təhlükəsiz sayılır. Ən aşağı faizli nağd kreditlə (${esc(cheapest.bank)}) təxminən bu məbləği götürə bilərsiniz${capped ? ` — bu, bankın bu kredit üzrə maksimum limitidir` : ""}. Bankın təsdiqi kredit tarixçənizdən asılıdır.`,
        cta: "Kreditləri müqayisə et", href: "#loan",
        action: { type: "loan", amount, months: term, rate: cheapest.rate, bank: cheapest.bank, name: cheapest.name, max: cheapest.max },
      });
    }

    /* 4) Gəlir səviyyəsinə görə xüsusi məsləhət */
    let tip;
    if (tier.key === "start") {
      tip = card({ ico: "🌱", title: "Kiçikdən başlayın", value: "ayda 50 ₼",
        body: "Hətta kiçik məbləğ də vərdiş yaradır. HYS-ə minimum qoşulma gross 50 ₼-dır; manat depozitində isə faiz gəlirinin ayda 200 ₼-dək hissəsi vergidən azaddır.",
        cta: "Pulumu harada saxlayım?", href: "#save", action: { type: "save", amount: 50, net: Math.round(net) } });
    } else if (band >= 10 && o.sector === "private") {
      tip = card({ ico: "📉", title: `Siz ${band}% vergi pilləsindəsiniz`, value: `ayda ${money(r.employee[0][1])} vergi`,
        body: `Gross maaşınız ${money(gross)} olduğu üçün ${band >= 14 ? "8000" : "2500"} ₼-dan yuxarı hissəyə ${band}% gəlir vergisi tutulur. HYS-ə yönləndirilən hissə bu vergidən azad olduğu üçün sizin üçün xüsusilə sərfəlidir.`,
        cta: "Pulumu harada saxlayım?", href: "#save", action: { type: "save", amount: round10(net * 0.15), net: Math.round(net) } });
    } else {
      tip = card({ ico: "🎯", title: "Bütün variantları müqayisə edin", value: "Depozit · Dollar · HYS",
        body: "Eyni aylıq məbləği nağd, depozit, dollar və HYS-də saxlasanız 3 ildən sonra nə qədər olacağını yan-yana görün.",
        cta: "Müqayisə et", href: "#save", action: { type: "save", amount: round10(net * 0.15), net: Math.round(net) } });
    }

    // Gəlir səviyyəsinə görə sıralama
    if (tier.key === "start") cards.push(fundCard, tip, hysCard, loanCard);
    else if (tier.key === "mid") cards.push(fundCard, hysCard, loanCard, tip);
    else cards.push(hysCard, tip, fundCard, loanCard);

    $("salOffers").innerHTML = `
      <div class="offers-head">
        <span class="offers-tier">${tier.ico} ${tier.label}</span>
        <h3 class="panel-title mb-1">Maaşınıza uyğun imkanlar</h3>
        <p class="text-muted small mb-0">Net ${money(net)} / gross ${money(gross)} üçün. ${tier.note}</p>
      </div>
      <div class="offers-grid">${cards.filter(Boolean).join("")}</div>
      <p class="disclaimer mb-0">Təkliflər təxminidir və maliyyə məsləhəti deyil. Rəqəmlər bankların elan etdiyi faizlərə, hys.az qaydalarına və 2026 vergi dərəcələrinə əsaslanır.</p>`;
  }

  // CTA: hədəf tabı müştərinin rəqəmləri ilə doldur
  $("salOffers").addEventListener("click", (e) => {
    const a = e.target.closest(".offer-cta");
    if (!a || !a.dataset.action) return;
    const act = JSON.parse(a.dataset.action);
    const set = (id, v) => { const el = $(id); if (el) { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); } };
    if (act.type === "hys") {
      // Təklif rəqəmləri manatladır — HYS-də USD seçilibsə əvvəlcə AZN-ə qaytar
      const az = $("hysCurAzn");
      if (az && !az.checked) { az.checked = true; az.dispatchEvent(new Event("input", { bubbles: true })); }
      set("hysSector", act.sector); $("hysSector").dispatchEvent(new Event("change", { bubbles: true })); set("hysNet", act.net); set("hysSave", act.save); }
    if (act.type === "deposit") set("depAmount", act.amount);
    if (act.type === "loan") {
      $("loanAmount").value = act.amount; $("loanMonths").value = act.months;
      if (window.LoanCalc && act.bank) window.LoanCalc.pick({ bank: act.bank, name: act.name, rate: act.rate, max: act.max }); // bank adı da görünsün
      else set("loanRate", act.rate);
    }
    if (act.type === "save") { set("saveNet", act.net); set("saveAmount", act.amount); }
  });

  $("salForm").addEventListener("input", render);
  $("salForm").addEventListener("change", render);

  const load = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([load("data/deposits.json"), load("data/banks.json")]).then(([d, b]) => {
    if (d && Array.isArray(d.items)) DEPOSITS = d.items;
    if (b && b.loans) {
      LOANS = Object.entries(b.loans).flatMap(([bank, list]) =>
        list.filter(([name, rate]) => rate != null && CONSUMER(name)).map(([name, rate, max]) => ({ bank, name, rate, max })));
    }
    render();
  });
  render();
})();
