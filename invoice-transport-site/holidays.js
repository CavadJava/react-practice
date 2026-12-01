(function () {
  "use strict";

  /* =========================================================
     AYIN TARİXİ — hero-da növbəti bayram / anım günü.
       - Bayram: "🌱 Novruz bayramı · 23 gün qaldı" → "sabahdır" → "Bu gün: … · bayramınız mübarək!"
       - Günün özündə: hero bayramın rənginə keçir (arxada böyük ikon) + məlumat kartı:
         nə qeyd olunur (qısa tarix), təbrik, lazım olanda saytın uyğun bölməsinə keçid.
       - Anım günləri: geri sayım, təbrik və keçid yoxdur — sakit boz ton, "rəhmətlə anırıq".
       - Yeni il mövsümündə (html.ny, 15 noyabr – 15 yanvar) nişan newyear.js-indir;
         amma həmin günlərə düşən tarixlərin (17 noyabr, 31 dekabr) kartı günün özündə yenə göstərilir.
     TEST PANELİ (TEST_PANEL): sol-aşağı küncdə bütün tarixlər; klikləyəndə səhifə həmin günə keçir
       (?ny=0&hd=YYYY-MM-DD; Yeni il üçün ?ny=1). Canlıda gizlətmək üçün TEST_PANEL = false.
     Dini bayramlar ay təqvimi ilə hər il dəyişir — tarixlər TƏXMİNİDİR, hər il rəsmi qərarla yeniləyin (RELIGIOUS).
     Mətnlər ayrı element/span-larda yazılır ki, i18n.js (EN/RU) hər hissəni lüğətdən tərcümə edə bilsin.
     ========================================================= */

  const TEST_PANEL = true;

  const root = document.documentElement;
  const hero = document.querySelector(".hero");
  if (!hero) return;

  const MUBAREK = "Bayramınız mübarək!";
  const RAHMET = "Şəhidlərimizi rəhmətlə anırıq. Allah rəhmət eləsin.";

  // Hər il təkrarlanan tarixlər. tone: spring | women | victory | nation | faith | anim (anım günü)
  const FIXED = [
    { key: "yanvar20", m: 1, d: 20, ico: "🕯️", tone: "anim", name: "Ümumxalq Hüzn Günü (20 Yanvar faciəsi)",
      info: "1990-cı il 20 yanvar gecəsi Bakıya sovet qoşunlarının yeridilməsi nəticəsində dinc sakinlər həlak olub." },
    { key: "xocali", m: 2, d: 26, ico: "🕯️", tone: "anim", name: "Xocalı soyqırımı Anım Günü",
      info: "1992-ci il 26 fevralda Xocalı şəhərində dinc əhaliyə qarşı soyqırımı törədilib." },
    { key: "qadin", m: 3, d: 8, ico: "💐", tone: "women", name: "Qadınlar Günü",
      info: "Beynəlxalq Qadınlar Günü — analarımızı, bacılarımızı və bütün xanımları təbrik edirik.",
      wish: "Bayramınız mübarək! Həyatınız gül-çiçək olsun.",
      cta: ["🎁 Hədiyyə büdcəsini planlaşdırın", "#save"] },
    { key: "novruz", m: 3, d: 20, ico: "🌱", tone: "spring", name: "Novruz bayramı",
      info: "Baharın gəlişi və təbiətin oyanışı bayramı: səməni, tonqal, bayram süfrəsi.",
      wish: "Novruz bayramınız mübarək! Süfrəniz bol, ocağınız isti olsun.",
      cta: ["🎯 Bayram xərcləri üçün yığım planı", "#save"] },
    { key: "qelebe", m: 5, d: 9, ico: "🎖️", tone: "victory", name: "Faşizm üzərində Qələbə Günü",
      info: "1945-ci ildə faşizm üzərində qələbə qazanılıb. Müharibədə həlak olanları ehtiramla anırıq." },
    { key: "musteqillik", m: 5, d: 28, ico: "🇦🇿", tone: "nation", name: "Müstəqillik Günü",
      info: "1918-ci il 28 mayda Azərbaycan Xalq Cümhuriyyəti — Şərqdə ilk demokratik respublika elan olunub." },
    { key: "qurtulus", m: 6, d: 15, ico: "🇦🇿", tone: "nation", name: "Milli Qurtuluş Günü",
      info: "1993-cü il 15 iyunda Heydər Əliyev xalqın tələbi ilə yenidən hakimiyyətə qayıdıb." },
    { key: "ordu", m: 6, d: 26, ico: "🎖️", tone: "victory", name: "Silahlı Qüvvələr Günü",
      info: "1918-ci il 26 iyunda Azərbaycanın milli ordusu yaradılıb." },
    { key: "anim27", m: 9, d: 27, ico: "🕯️", tone: "anim", name: "Anım Günü",
      info: "2020-ci il 27 sentyabrda Vətən müharibəsi başlayıb. Torpaqlarımız uğrunda canını qurban verən şəhidlərimizi anırıq." },
    { key: "azad", label: "Cəbrayıl", m: 10, d: 4, ico: "🎖️", tone: "victory", name: "Cəbrayılın azad edilməsi günü",
      info: "2020-ci il 4 oktyabrda Cəbrayıl şəhəri işğaldan azad edilib. Araz üzərindəki tarixi Xudafərin körpüləri də yenidən bizimdir.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Hadrut", m: 10, d: 9, ico: "🎖️", tone: "victory", name: "Hadrutun azad edilməsi günü",
      info: "2020-ci il 9 oktyabrda Hadrut qəsəbəsi azad edilib — meşəli dağlarda keçən ən ağır döyüşlərdən biri.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Xankəndi", m: 10, d: 15, ico: "🇦🇿", tone: "victory", name: "Xankəndidə bayrağın qaldırılması günü",
      info: "2023-cü il 15 oktyabrda Xankəndidə Azərbaycan bayrağı qaldırılıb — suverenlik tam bərpa olunub.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Füzuli", m: 10, d: 17, ico: "🎖️", tone: "victory", name: "Füzulinin azad edilməsi günü",
      info: "2020-ci il 17 oktyabrda Füzuli şəhəri azad edilib. 2021-ci ildə burada Qarabağın ilk beynəlxalq hava limanı açılıb.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Zəngilan", m: 10, d: 20, ico: "🎖️", tone: "victory", name: "Zəngilanın azad edilməsi günü",
      info: "2020-ci il 20 oktyabrda Zəngilan şəhəri azad edilib. Bəsitçay qoruğunun nadir çinar meşəsi bölgənin simvoludur.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Qubadlı", m: 10, d: 25, ico: "🎖️", tone: "victory", name: "Qubadlının azad edilməsi günü",
      info: "2020-ci il 25 oktyabrda Qubadlı şəhəri azad edilib. Həkəri çayının vadisi bölgənin təbiət incisidir.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Ağdam", m: 11, d: 20, ico: "🇦🇿", tone: "victory", name: "Ağdamın qaytarılması günü",
      info: "2020-ci il 20 noyabrda Ağdam bir güllə atılmadan qaytarılıb. Şəhərin Cümə məscidi işğaldan sağ çıxan nadir tikililərdəndir.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Kəlbəcər", m: 11, d: 25, ico: "🇦🇿", tone: "victory", name: "Kəlbəcərin qaytarılması günü",
      info: "2020-ci il 25 noyabrda Kəlbəcər qaytarılıb. Murovdağın qarlı zirvələri və İstisu bulaqları bölgənin simvoludur.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "azad", label: "Laçın", m: 12, d: 1, ico: "🇦🇿", tone: "victory", name: "Laçının qaytarılması günü",
      info: "2020-ci il 1 dekabrda Laçın rayonu qaytarılıb; Laçın şəhəri isə 2022-ci il 26 avqustda.",
      wish: "Şəhidlərimizə rəhmət, qazilərimizə can sağlığı! Qarabağ Azərbaycandır!" },
    { key: "berpa", m: 10, d: 18, ico: "🇦🇿", tone: "nation", name: "Müstəqilliyin Bərpası Günü",
      info: "1991-ci il 18 oktyabrda dövlət müstəqilliyi haqqında Konstitusiya Aktı qəbul olunub." },
    { key: "zefer", m: 11, d: 8, ico: "🏆", tone: "victory", name: "Zəfər Günü",
      info: "2020-ci il 8 noyabrda Şuşa azad edilib — 44 günlük Vətən müharibəsində qələbə qazanılıb." },
    { key: "bayraq", m: 11, d: 9, ico: "🇦🇿", tone: "nation", name: "Dövlət Bayrağı Günü",
      info: "1918-ci il 9 noyabrda üçrəngli bayraq dövlət bayrağı kimi qəbul olunub." },
    { key: "konstitusiya", m: 11, d: 12, ico: "📜", tone: "nation", name: "Konstitusiya Günü",
      info: "1995-ci il 12 noyabrda müstəqil Azərbaycanın Konstitusiyası ümumxalq səsverməsi ilə qəbul olunub." },
    { key: "dircelis", m: 11, d: 17, ico: "🇦🇿", tone: "nation", name: "Milli Dirçəliş Günü",
      info: "1988-ci il 17 noyabrda Azadlıq meydanında başlayan xalq hərəkatı müstəqilliyə gedən yolun başlanğıcı oldu.",
      wish: "Bayramınız mübarək! Birliyimiz əbədi olsun." },
    { key: "hemreylik", m: 12, d: 31, ico: "🤝", tone: "nation", name: "Dünya Azərbaycanlılarının Həmrəyliyi Günü",
      info: "Dünyanın hər yerində yaşayan azərbaycanlıların birlik və həmrəylik günü.",
      wish: "Bayramınız mübarək! Birliyimiz əbədi olsun." },
  ];
  // Dini bayramlar (təxmini, hər il yeniləyin): "YYYY-MM-DD"
  const RAMAZAN = { key: "ramazan", ico: "🌙", tone: "faith", name: "Ramazan bayramı", approx: true,
    info: "Oruc ayının başa çatması bayramı.", wish: "Ramazan bayramınız mübarək! Dualarınız qəbul olsun." };
  const QURBAN = { key: "qurban", ico: "🐑", tone: "faith", name: "Qurban bayramı", approx: true,
    info: "Mərhəmət və paylaşmaq bayramı.", wish: "Qurban bayramınız mübarək! Süfrəniz bərəkətli olsun." };
  const RELIGIOUS = [["2026-03-20", RAMAZAN], ["2026-05-27", QURBAN], ["2027-03-10", RAMAZAN], ["2027-05-16", QURBAN]];
  const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];

  // "Bu gün" (yoxlama üçün ?hd=YYYY-MM-DD)
  const q = /[?&]hd=(\d{4})-(\d{2})-(\d{2})/.exec(location.search);
  const now = q ? new Date(+q[1], +q[2] - 1, +q[3]) : new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // Bu il və gələn ilin bütün tarixləri
  const all = [];
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    for (const e of FIXED) all.push({ ...e, date: new Date(y, e.m - 1, e.d), anim: e.tone === "anim" });
  }
  for (const [s, e] of RELIGIOUS) {
    const [y, m, d] = s.split("-").map(Number);
    all.push({ ...e, date: new Date(y, m - 1, d) });
  }
  const upcoming = all.filter((e) => e.date >= today).sort((a, b) => a.date - b.date);

  const anchor = hero.querySelector(".hero-promo") || hero.querySelector(".hero-title");
  const insert = (el) => (anchor ? anchor.parentNode.insertBefore(el, anchor) : hero.prepend(el));
  const days = (e) => Math.round((e.date - today) / 864e5);
  const dateText = (e) => `${e.date.getDate()} ${MONTHS[e.date.getMonth()]}`;
  const approx = (e) => (e.approx ? ` <span class="hd-approx">(təxmini)</span>` : "");

  if (TEST_PANEL) testPanel();
  if (!upcoming.length) return;

  const main = upcoming[0];
  const isToday = days(main) === 0;
  const nySeason = root.classList.contains("ny");

  // Yeni il mövsümündə nişan newyear.js-indir; yalnız bu gün bayramdırsa kartı göstər
  if (!nySeason) {
    const list = upcoming.slice(1, 6);
    const row = document.createElement("div");
    row.className = "ny-row hd-row";
    row.innerHTML = `
      <span class="ny-badge hd-badge${main.anim ? " hd-anim" : ""}">${badgeHtml(main)}</span>
      <details class="hd-more">
        <summary><span>Yaxın tarixlər</span></summary>
        <ul>${list.map((e) => `<li><span class="hd-date">${e.ico} <span>${dateText(e)}</span></span><span class="hd-name"><span>${e.name}</span>${approx(e)}</span></li>`).join("")}</ul>
      </details>`;
    insert(row);
    const more = row.querySelector(".hd-more");
    document.addEventListener("click", (ev) => { if (more.open && !more.contains(ev.target)) more.open = false; });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && more.open) { more.open = false; more.querySelector("summary").focus(); } });
  }

  if (isToday) {
    // Yeni il mövsümündə hero newyear.js-in səhnəsidir — rəngi dəyişmirik, yalnız kart
    if (!nySeason) {
      hero.classList.add("hd-theme", `hd-t-${main.tone}`);
      hero.setAttribute("data-hd-ico", main.ico);
      hero.setAttribute("data-hd-key", main.key); if (main.label) hero.setAttribute("data-hd-label", main.label); // holiday-fx.js bu açara görə səhnəni seçir
    }
    insert(todayCard(main));
  }

  function badgeHtml(e) {
    const n = days(e);
    const name = `<span>${e.name}</span>`;
    if (e.anim) {
      return n === 0
        ? `${e.ico} <span>Bu gün</span>: ${name}`
        : `${e.ico} <span>${dateText(e)}</span> — ${name}`;
    }
    if (n === 0) return `${e.ico} <span>Bu gün</span>: ${name} · <span class="hd-soft">bayramınız mübarək!</span>`;
    if (n === 1) return `${e.ico} ${name} · <span>sabahdır</span>${approx(e)}`;
    return `${e.ico} ${name} · <b>${n}</b> <span>gün qaldı</span>${approx(e)}`;
  }

  // Günün kartı: nə qeyd olunur + təbrik/anım + (varsa) uyğun bölməyə keçid
  function todayCard(e) {
    const card = document.createElement("div");
    card.className = `hd-card hd-card-${e.tone}`;
    card.setAttribute("role", "note");
    const wish = e.anim ? RAHMET : e.wish || MUBAREK;
    card.innerHTML = `
      <div class="hd-card-ico" aria-hidden="true">${e.ico}</div>
      <div class="hd-card-body">
        <strong>${e.name}</strong>
        <p>${e.info}</p>
        <p class="hd-card-wish">${wish}</p>
        ${e.cta && !e.anim ? `<a class="btn btn-sm hd-card-cta" href="${e.cta[1]}">${e.cta[0]}</a>` : ""}
      </div>`;
    return card;
  }

  /* ---------- Test paneli: bütün tarixlər, klikləyəndə ekran həmin günə keçir ---------- */
  function testPanel() {
    const seen = new Set();
    const items = [];
    const real = new Date(); real.setHours(0, 0, 0, 0);
    for (const e of all.filter((x) => x.date >= real).sort((a, b) => a.date - b.date)) {
      if (seen.has(e.name)) continue;
      seen.add(e.name);
      // Yeni il mövsümünə düşən tarixlər real həyatdakı kimi göstərilsin (ny=1 + kart); qalanları ny=0
      const over = ["10-17", "10-20", "10-25", "11-1"].includes(`${e.date.getMonth()}-${e.date.getDate()}`); // bayram Yeni il bəzəyini üstələyir
      const inNy = !over && ((e.date.getMonth() === 10 && e.date.getDate() >= 15) || e.date.getMonth() === 11 || (e.date.getMonth() === 0 && e.date.getDate() <= 15));
      items.push({ ...e, url: `?ny=${inNy ? 1 : 0}&hd=${iso(e.date)}` });
    }
    const nyYear = real.getMonth() === 0 ? real.getFullYear() : real.getFullYear() + 1;
    items.push({ date: new Date(nyYear, 0, 1), name: "Yeni il", ico: "🎄", url: "?ny=1" });
    items.sort((a, b) => a.date - b.date);

    const cur = location.search;
    const testing = /[?&](hd|ny)=/.test(cur);
    const isCur = (u) => (u === "?ny=1" ? cur === "?ny=1" : cur.includes(u.slice(1)));
    const box = document.createElement("details");
    box.className = "hd-test";
    box.open = testing;
    box.innerHTML = `
      <summary><span class="hd-test-tag">TEST</span> <span>Bayram ekranları</span></summary>
      <ul>
        <li><a href="${location.pathname}${location.hash}" class="${testing ? "" : "on"}">📅 <span>Bu gün (real tarix)</span></a></li>
        ${items.map((e) => `<li><a href="${location.pathname}${e.url}${location.hash}" class="${isCur(e.url) ? "on" : ""}">${e.ico} <span class="hd-date">${e.date.getDate()} ${MONTHS[e.date.getMonth()]}</span> <span>${e.name}</span></a></li>`).join("")}
      </ul>`;
    document.body.appendChild(box);
  }
})();
