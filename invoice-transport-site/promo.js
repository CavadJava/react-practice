(function () {
  "use strict";

  /* =========================================================
     REKLAM SLAYDLARI
       • Hero: başlıq karuseli — əsas başlıq + canlı rəqəmli təkliflər
         (mövsümdə Yeni il, dollar, kredit, avtomobil, müqayisə, HYS)
       • Geniş ekranda (≥1680px) sol və sağ kənarda panel:
         sol — "Bu gün ən sərfəli" (depozit, dollar, kredit), sağ — "Kalkulyatorlar"
     Slaydlar özü dəyişir (aktiv nöqtədə irəliləmə zolağı); siçan/fokus üstündə, tab gizli və ya hero görünməyəndə
     gözləyir; ⏸ düyməsi hamısını dayandırır (seçim yadda qalır); "azaldılmış hərəkət" seçilibsə özü dəyişmir.
     Barmaqla sürüşdürmək, oxlar və klaviatura (← →) ilə də keçmək olar.
     Rəqəmlər hero kartlarından (money-tools.js doldurur) götürülür; kartlar yenilənəndə slaydlar da yenilənir.
     ========================================================= */

  const root = document.documentElement;
  const heroBox = document.getElementById("heroPromo");
  if (!heroBox) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const ny = root.classList.contains("ny");
  // Dayanıb/işləyir — ümumi animasiya açarından (motion.js: site.json, Motion.set, ⏸, azaldılmış hərəkət)
  let stopped = window.Motion ? !window.Motion.on : reduce.matches;
  const sliders = [];

  const ICON = {
    pause: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="2.5" width="3.4" height="11" rx="1" fill="currentColor"/><rect x="9.6" y="2.5" width="3.4" height="11" rx="1" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4.5 2.6v10.8L13.4 8z" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M10 3 5 8l5 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m6 3 5 5-5 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* ---------- Slayd mühərriki ---------- */
  function makeSlider(box, { ms, vertical = false, arrows = false }) {
    const track = box.querySelector(".promo-track");
    const bar = document.createElement("div");
    bar.className = "promo-bar";
    bar.innerHTML = `<div class="promo-dots"></div>`
      + (arrows ? `<button type="button" class="promo-btn" data-promo="prev" aria-label="Əvvəlki slayd">${ICON.prev}</button>` : "")
      + `<button type="button" class="promo-btn" data-promo="stop"></button>`
      + (arrows ? `<button type="button" class="promo-btn" data-promo="next" aria-label="Növbəti slayd">${ICON.next}</button>` : "");
    box.appendChild(bar);
    box.style.setProperty("--promo-ms", `${ms}ms`);
    const dotsBox = bar.querySelector(".promo-dots");
    const stopBtn = bar.querySelector('[data-promo="stop"]');
    let slides = [], dots = [], i = 0, hover = false, focus = false, inView = true, lastHtml = "";

    function activate(k) {
      slides.forEach((s, n) => {
        const on = n === k;
        s.classList.toggle("is-active", on);
        s.inert = !on; // gizli slayddakı keçidlərə Tab ilə düşülməsin
        s.setAttribute("aria-label", `${n + 1} / ${slides.length}`);
        if (on) s.removeAttribute("aria-hidden"); else s.setAttribute("aria-hidden", "true");
      });
      dots.forEach((d, n) => {
        const on = n === k;
        d.classList.toggle("is-active", on);
        d.setAttribute("aria-current", on ? "true" : "false");
        if (on) { // irəliləmə zolağı yenidən başlasın; dolanda növbəti slayd
          const old = d.querySelector(".promo-fill");
          const f = document.createElement("span");
          f.className = "promo-fill";
          f.addEventListener("animationend", () => go(i + 1, 1, false), { once: true });
          old.replaceWith(f);
        }
      });
    }

    function go(n, dir, user) {
      const total = slides.length;
      if (total < 2) return;
      const next = ((n % total) + total) % total;
      if (next === i) { activate(i); return; }
      const cur = slides[i], nxt = slides[next], d = vertical ? 16 : 28;
      nxt.style.setProperty("--from", `${dir * d}px`);  // irəli: sağdan (aşağıdan) gəlir
      void nxt.offsetWidth;
      cur.style.setProperty("--from", `${-dir * d}px`); // çıxan slayd əks tərəfə gedir
      i = next;
      track.setAttribute("aria-live", user ? "polite" : "off");
      activate(i);
    }

    // Dinamik slaydları yenilə (birinci statik slayd qalır); məzmun dəyişməyibsə toxunma
    function setSlides(htmlList) {
      const html = htmlList.join("");
      if (html === lastHtml) return;
      lastHtml = html;
      track.querySelectorAll(".promo-slide:not([data-static])").forEach((s) => s.remove());
      track.insertAdjacentHTML("beforeend", html);
      slides = [...track.querySelectorAll(".promo-slide")];
      i = Math.min(i, slides.length - 1);
      dotsBox.innerHTML = slides.map((_, n) =>
        `<button type="button" class="promo-dot" aria-label="Slayd ${n + 1} / ${slides.length}"><span class="promo-pip"><span class="promo-fill"></span></span></button>`).join("");
      dots = [...dotsBox.querySelectorAll(".promo-dot")];
      dots.forEach((dot, n) => dot.addEventListener("click", () => go(n, n > i ? 1 : -1, true)));
      bar.hidden = slides.length < 2;
      activate(i);
    }

    function sync() {
      box.classList.toggle("is-stopped", stopped);
      box.classList.toggle("is-paused", hover || focus || !inView || document.hidden);
      stopBtn.innerHTML = stopped ? ICON.play : ICON.pause;
      const label = stopped ? "Animasiyanı davam etdir" : "Animasiyanı dayandır";
      stopBtn.setAttribute("aria-label", label);
      stopBtn.title = label;
    }

    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-promo]");
      if (!b) return;
      if (b.dataset.promo === "prev") go(i - 1, -1, true);
      else if (b.dataset.promo === "next") go(i + 1, 1, true);
      // ⏸ / ▶ — bütün hərəkəti (slaydlar, qar, Yeni il səhnəsi) birlikdə dayandırır/davam etdirir
      else if (window.Motion) window.Motion.user(stopped);
      else {
        stopped = !stopped;
        sliders.forEach((s) => s.sync());
      }
    });
    box.addEventListener("pointerenter", () => { hover = true; sync(); });
    box.addEventListener("pointerleave", () => { hover = false; sync(); });
    // Yalnız klaviatura fokusu saxlayır (siçanla nöqtəyə klikdən sonra slaydlar davam edir)
    box.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches(":focus-visible")) { focus = true; sync(); } });
    box.addEventListener("focusout", (e) => { if (!box.contains(e.relatedTarget)) { focus = false; sync(); } });
    box.addEventListener("keydown", (e) => {
      const back = vertical ? "ArrowUp" : "ArrowLeft", fwd = vertical ? "ArrowDown" : "ArrowRight";
      if (e.key === back) { e.preventDefault(); go(i - 1, -1, true); }
      else if (e.key === fwd) { e.preventDefault(); go(i + 1, 1, true); }
    });
    // Barmaqla sürüşdürmə (şaquli səhifə sürüşməsinə mane olmur)
    let sx = 0, sy = 0, down = false;
    track.addEventListener("pointerdown", (e) => { down = true; sx = e.clientX; sy = e.clientY; });
    track.addEventListener("pointerup", (e) => {
      if (!down) return;
      down = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) go(i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1, true);
    });
    track.addEventListener("pointercancel", () => { down = false; });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { inView = entries[0].isIntersecting; sync(); }).observe(box);
    }

    const s = { setSlides, sync };
    sliders.push(s);
    sync();
    return s;
  }

  /* ---------- Məzmun: hero kartlarındakı canlı rəqəmlər ---------- */
  const tile = (id) => {
    const e = document.getElementById(id);
    const t = e ? e.textContent.trim() : "";
    return t && t !== "—" ? t : "";
  };
  const data = () => ({
    usd: tile("heroUsd"), usdBank: tile("heroUsdBank"),
    dep: tile("heroDep"), depBank: tile("heroDepBank").split(" · ")[0],
    loan: tile("heroLoan"), loanBank: tile("heroLoanBank").split(" · ")[0],
  });
  const now = new Date();
  const year = now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1;
  const days = Math.round((new Date(year, 0, 1) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  const cta = (text, href, cmp) => `<a class="promo-cta" href="${href}"${cmp ? ` data-cmp-go="${cmp}"` : ""}>${esc(text)} <span aria-hidden="true">→</span></a>`;

  function heroSlides(d) {
    const rate = parseFloat(d.dep);
    const gain = rate > 0 ? Math.round(10000 * rate / 100).toLocaleString("az-AZ") : "";
    const list = [];
    if (ny) list.push({
      title: `Yeni ildə pulunuz <span class="hl">bərəkətli</span> olsun`,
      sub: d.dep && d.depBank
        ? `Ən yüksək manat depoziti — ${esc(d.depBank)}, illik ${esc(d.dep)}. 10 000 ₼ bir ildə təxminən +${gain} ₼ qazandırır.`
        : "Depozit, dollar və HYS — pulunuzu harada saxlamaq sərfəlidir, bir dəqiqədə görün.",
      cta: cta("Pulumu harada saxlayım?", "#save"),
    });
    list.push({
      title: `Dolları <span class="hl">ən ucuz</span> harada alım?`,
      sub: d.usd && d.usdBank
        ? `Bu gün ən sərfəli: ${esc(d.usdBank)} — 1 $ = ${esc(d.usd)}. Bankların nağd məzənnələri bir yerdə.`
        : "Bankların nağd məzənnələri bir yerdə — ən sərfəlisini seçin.",
      cta: cta("Valyuta çevirici", "#fx"),
    });
    list.push({
      title: d.loan ? `Kredit <span class="hl">${esc(d.loan)}</span>` : `Ən ucuz <span class="hl">kredit</span> hansı bankdadır?`,
      sub: `${d.loanBank ? `${esc(d.loanBank)} — ` : ""}aylıq ödənişi və ümumi faizi bir kliklə hesablayın.`,
      cta: cta("Kredit hesabla", "#loan"),
    });
    list.push({
      title: `Avtomobil <span class="hl">neçəyə</span> başa gələcək?`,
      sub: "Amerikadan gətirmə: udulma, daşınma və 2026 gömrük qaydaları — benzin, dizel, hibrid, elektrik.",
      cta: cta("Avtomobil gətirmək", "#car"),
    });
    list.push({
      title: `Bankları <span class="hl">yan-yana</span> müqayisə edin`,
      sub: "Kredit, depozit və valyuta — hansı bank sizə sərfəlidir, qısa nəticə bir baxışda.",
      cta: cta("Müqayisə et", "#compare", "banks"),
    });
    list.push({
      title: `HYS ilə <span class="hl">vergisiz</span> yığım`,
      sub: "PAŞA Həyat: maaşdan yığım, üstəlik işəgötürənin DSMF payı — 2026 qaydaları ilə hesablayın.",
      cta: cta("HYS hesabla", "#pasha"),
    });
    return list.map((s) => `<div class="promo-slide" role="group" aria-roledescription="slide">
        <p class="hero-title">${s.title}</p><p class="hero-sub">${s.sub}</p>${s.cta}</div>`);
  }

  const railSlide = (s) => `<div class="promo-slide" role="group" aria-roledescription="slide">
      <span class="promo-k"><span aria-hidden="true">${s.ico}</span> ${esc(s.k)}</span>
      ${s.big ? `<strong class="promo-big">${esc(s.big)}</strong>` : ""}${s.t ? `<strong class="promo-t">${esc(s.t)}</strong>` : ""}
      <span class="promo-s">${esc(s.s)}</span>${cta(s.cta, s.href, s.cmp)}</div>`;

  function leftSlides(d) {
    return [
      ny ? { ico: "🎄", k: "Yeni ilə", big: days <= 1 ? "Bu gecə!" : `${days} gün`, s: `${year} bərəkətli olsun!`, cta: "Yığım planı", href: "#save" } : null,
      d.dep ? { ico: "📈", k: "Ən yüksək depozit", big: d.dep, s: `${d.depBank} · 1 il, manat`, cta: "Depozit hesabla", href: "#deposit" } : null,
      d.usd ? { ico: "💵", k: "Dolları ən ucuz", big: d.usd, s: d.usdBank, cta: "Valyuta çevirici", href: "#fx" } : null,
      d.loan ? { ico: "💳", k: "Ən aşağı kredit faizi", big: d.loan, s: d.loanBank, cta: "Kredit hesabla", href: "#loan" } : null,
    ].filter(Boolean).map(railSlide);
  }
  const RIGHT = [
    { ico: "🚗", k: "Avtomobil gətirmək", t: "Gətirmək neçəyə başa gəlir?", s: "Udulma, daşınma və 2026 gömrük qaydaları ilə.", cta: "Hesabla", href: "#car" },
    { ico: "⚖️", k: "Bank vs bank", t: "Hansı bank sizə sərfəlidir?", s: "Kredit, depozit və valyuta — yan-yana.", cta: "Müqayisə et", href: "#compare", cmp: "banks" },
    { ico: "💼", k: "Əmək haqqı", t: "Əlinizə nə qədər çatır?", s: "Net ↔ Gross, 2026 vergi qaydaları ilə.", cta: "Hesabla", href: "#salary" },
    { ico: "🛡️", k: "PAŞA Həyat — HYS", t: "Vergisiz yığım", s: "Maaşdan yığım + işəgötürənin DSMF payı.", cta: "Hesabla", href: "#pasha" },
  ].map(railSlide);

  /* ---------- Yaradılış ---------- */
  const hero = makeSlider(heroBox, { ms: 6500, arrows: true });

  function rail(side, label) {
    const el = document.createElement("aside");
    el.className = `promo-rail promo-rail-${side}`;
    el.setAttribute("aria-label", label);
    el.innerHTML = `<div class="promo promo-v promo-rail-card" aria-roledescription="carousel" aria-label="${esc(label)}">
        <div class="promo-rail-head">${ny ? "🎄 " : ""}${esc(label)}</div>
        <div class="promo-track" aria-live="off"></div>
      </div>`;
    document.body.appendChild(el);
    return makeSlider(el.firstElementChild, { ms: 5200, vertical: true });
  }
  const left = rail("left", "Bu gün ən sərfəli");
  const right = rail("right", "Kalkulyatorlar");
  right.setSlides(RIGHT);

  function refresh() {
    const d = data();
    hero.setSlides(heroSlides(d));
    left.setSlides(leftSlides(d));
  }
  refresh();

  // Hero kartları dolanda / yenilənəndə slaydlardakı rəqəmlər də yenilənsin
  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(refresh, 150); };
  ["heroUsd", "heroUsdBank", "heroDep", "heroDepBank", "heroLoan", "heroLoanBank"].forEach((id) => {
    const e = document.getElementById(id);
    if (e) new MutationObserver(later).observe(e, { childList: true, characterData: true, subtree: true });
  });
  document.addEventListener("banks:ready", later);
  document.addEventListener("visibilitychange", () => sliders.forEach((s) => s.sync()));
  // Animasiya açarı dəyişdi (site.json, Motion.set(true|false) və ya ⏸)
  document.addEventListener("motion:change", (e) => {
    stopped = !e.detail.on;
    sliders.forEach((s) => s.sync());
  });
})();
