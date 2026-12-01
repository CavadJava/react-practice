(function () {
  "use strict";

  /* =========================================================
     YENİ İL AB-HAVASI — yalnız mövsümdə: <html class="ny">
     (index.html-in <head> skripti qoyur: 15 noyabr – 15 yanvar; yoxlamaq üçün ?ny=1 / ?ny=0)
       1. Bayram nişanı: "Yeni ilə N gün qaldı" → "Bu gecə Yeni ildir!" → "Yeni iliniz mübarək!"
       2. Hero-nun yuxarısında yanıb-sönən çıraq zolağı (SVG)
       3. Hero-da qar (canvas); Qar Qız "qar yağdıranda" qar güclənir
       4. Səhnə (hero-nun aşağı zolağı): qar örtüyü, hədiyyəli yolka, Şaxta Baba və Qar Qız —
          soldan gəlib yolkanın yanında dayanırlar, növbə ilə danışırlar (bir ortaq bulud), sonra gedirlər.
          Canlılıq: addım və yırğalanma, nəfəs, göz qırpma, danışanda ağız, bir-birinə baxma, qarda ayaq izi,
          Qar Qızın sehrində parıltılar. Klikləyəndə danışırlar; Qar Qıza klik — qar yağdırır.
       5. Səhifənin açıq fonunda (kartların arxasında) yavaş qar: dənəciklər fırlanır, arabir külək əsir.
     Hamısı bir düymə ilə dayanır, seçim yadda qalır; sistemdə "azaldılmış hərəkət" seçilibsə özü başlamır.
     Hero görünməyəndə onun animasiyası, tab gizli olanda hamısı dayanır (batareya yemir).
     ========================================================= */

  const root = document.documentElement;
  const hero = document.querySelector(".hero");
  if (!root.classList.contains("ny") || !hero) return;

  const rnd = (a, b) => a + Math.random() * (b - a);
  const mq = (q) => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const reduce = mq("(prefers-reduced-motion: reduce)");
  // Açıq/bağlı — ümumi animasiya açarından (motion.js: site.json, Motion.set, ⏸, azaldılmış hərəkət)
  let animOn = window.Motion ? window.Motion.on : !reduce.matches;
  let inView = true;
  let hold = 0; // siçan personajın üstündədir və ya klikdən sonra danışır — gəzinti gözləyir
  const flyers = new Set(); // göydə uçan hədiyyələr (aşağıda) — { el, anim, hover }
  const live = () => animOn && inView && !document.hidden;

  /* ---------- 1. Bayram nişanı və idarə düyməsi ---------- */
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const january = now.getMonth() === 0;
  const year = january ? now.getFullYear() : now.getFullYear() + 1;
  const days = Math.round((new Date(year, 0, 1) - today) / 864e5);
  const wish = `<span class="ny-wish"> · ${year} bərəkətli olsun</span>`;
  const badge = january ? `🎉 Yeni iliniz mübarək!${wish}`
    : days <= 1 ? `🎆 Bu gecə Yeni ildir!${wish}`
    : `🎄 Yeni ilə <b>${days}</b> gün qaldı${wish}`;

  const row = document.createElement("div");
  row.className = "ny-row";
  row.innerHTML = `<span class="ny-badge">${badge}</span>`;
  // Nişan slayd karuselinin üstündə (slaydın içində olsa, slayd dəyişəndə gizlənərdi)
  const anchor = hero.querySelector(".hero-promo") || hero.querySelector(".hero-title");
  if (anchor) anchor.parentNode.insertBefore(row, anchor);
  else hero.prepend(row);

  /* ---------- 2. Çıraq zolağı ---------- */
  const COLORS = ["#e5654f", "#f2c94c", "#7fd1a0", "#8fd3f4", "#f29bc0"];
  const garland = document.createElement("div");
  garland.className = "ny-garland";
  garland.setAttribute("aria-hidden", "true");

  let garlandW = 0;
  function drawGarland() {
    const w = Math.round(hero.clientWidth);
    if (!w || w === garlandW) return;
    garlandW = w;
    const swoops = Math.max(2, Math.round(w / 220)); // məftil bir neçə qövslə sallanır
    const span = w / swoops, top = 2, cy = top + 28;  // qövsün ən aşağı nöqtəsi ≈ top + 14
    let path = `M0 ${top}`, bulbs = "", k = 0;
    for (let i = 0; i < swoops; i++) {
      const x0 = i * span, x1 = x0 + span, cx = x0 + span / 2;
      path += ` Q${cx.toFixed(1)} ${cy} ${x1.toFixed(1)} ${top}`;
      for (const t of [0.2, 0.4, 0.6, 0.8]) {
        const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) * (1 - t) * top + 2 * (1 - t) * t * cy + t * t * top;
        const c = COLORS[k % COLORS.length];
        bulbs += `<g class="ny-bulb" style="animation-delay:-${((k * 0.83) % 2.6).toFixed(2)}s">`
          + `<circle cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" r="7.5" fill="${c}" opacity=".22"/>`
          + `<rect x="${(x - 1.6).toFixed(1)}" y="${(y + 0.6).toFixed(1)}" width="3.2" height="3" rx=".8" fill="#cfc8b4"/>`
          + `<ellipse cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" rx="3.3" ry="4.4" fill="${c}"/></g>`;
        k++;
      }
    }
    garland.innerHTML = `<svg width="${w}" height="34" viewBox="0 0 ${w} 34">`
      + `<path d="${path}" fill="none" stroke="rgba(246,243,235,.45)" stroke-width="1.2"/>${bulbs}</svg>`;
  }

  /* ---------- 3. Hero-da qar ---------- */
  const canvas = document.createElement("canvas");
  canvas.className = "ny-snow";
  canvas.setAttribute("aria-hidden", "true");
  hero.prepend(garland);
  hero.prepend(canvas); // qar çırağın və səhnənin arxasında yağır
  const ctx = canvas.getContext("2d");

  let W = 0, H = 0, flakes = [], extra = 0, snowing = false, raf = 0, last = 0;
  const flake = (fromTop) => {
    const r = rnd(0.9, 3.1);
    return {
      x: rnd(0, W), y: fromTop ? rnd(-12, -3) : rnd(0, H), r,
      vy: 0.2 + r * 0.15,                                          // böyük dənələr bir az tez düşür
      a: rnd(0, 6.28), va: rnd(0.006, 0.02), amp: rnd(0.15, 0.5), // yüngül yellənmə
      o: rnd(0.5, 0.92),
    };
  };
  // Qar Qız qar yağdıranda: yuxarıdan əlavə, bir az iti dənələr (çovğun kimi); yerə çatanda yox olurlar
  function burst(n) {
    for (let i = 0; i < n; i++) {
      const f = flake(true);
      f.y = rnd(-H * 0.3, -4);
      f.vy *= 1.7;
      f.tmp = true;
      flakes.push(f);
    }
    extra += n;
    syncSnow();
  }
  function clearBurst() {
    flakes = flakes.filter((f) => !f.tmp);
    extra = 0;
  }

  function paint() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    for (const f of flakes) {
      ctx.globalAlpha = f.o;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Səmada: axan ulduz və yumşaq fişəng (hero məzmununun arxasında, arabir) ---------- */
  const FW = ["#f2c94c", "#e5654f", "#7fd1a0", "#8fd3f4", "#f29bc0", "#ffffff"];
  let sky = [], nextShoot = 0, nextBoom = 0;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function skyStep(t, dt) {
    if (!animOn) { sky = []; nextShoot = nextBoom = 0; return; }
    if (!nextShoot) { nextShoot = t + rnd(3000, 7000); nextBoom = t + rnd(4500, 8000); }
    if (t > nextShoot) { // axan ulduz — yuxarıda çəp, sürətli xətt
      const ltr = Math.random() < 0.5, sp = rnd(9, 13);
      sky.push({ k: "shoot", x: ltr ? rnd(-40, W * 0.45) : rnd(W * 0.55, W + 40), y: rnd(H * 0.04, H * 0.3),
        vx: (ltr ? 1 : -1) * sp, vy: sp * 0.36, life: 0, max: rnd(38, 56) });
      nextShoot = t + rnd(8000, 15000);
    }
    if (t > nextBoom) { // fişəng — əvvəl təpələrin arxasından raket qalxır, kartların arxasında yox, açıq səmada partlayır
      const [tx, ty] = burstSpot();
      sky.push({ k: "rocket", x: tx + rnd(-40, 40), y: H - 120, tx, ty, life: 0, max: rnd(42, 56), c: pick(FW) });
      nextBoom = t + rnd(9000, 16000);
    }
    for (let i = sky.length - 1; i >= 0; i--) {
      const p = sky[i];
      p.life += dt;
      if (p.k === "shoot") {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else if (p.k === "rocket") {
        const k = Math.min(1, p.life / p.max);
        p.cx = p.x + (p.tx - p.x) * k;
        p.cy = p.y + (p.ty - p.y) * (1 - (1 - k) * (1 - k)); // yuxarıda yavaşıyır
        if (k >= 1) { // partlayış: parıltı + dairəvi qığılcımlar, iki rəng, bəziləri sayrışır
          const n = 48, c2 = pick(FW);
          sky.push({ k: "flash", x: p.tx, y: p.ty, life: 0, max: 14, c: p.c });
          for (let j = 0; j < n; j++) {
            const a = (j / n) * 6.2832 + rnd(-0.07, 0.07), sp = rnd(1.8, 3.4);
            sky.push({ k: "spark", x: p.tx, y: p.ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rnd(60, 90),
              c: j % 3 ? p.c : c2, tw: Math.random() < 0.35 });
          }
          sky.splice(i, 1);
          continue;
        }
      } else if (p.k === "spark") { // qığılcım: cazibə və hava müqaviməti
        p.vy += 0.03 * dt;
        p.vx *= Math.pow(0.982, dt);
        p.vy *= Math.pow(0.982, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (p.life > p.max) sky.splice(i, 1);
    }
  }
  // Partlayış yeri: hero-nun açıq səması — kartların (kəsişmə + 40px) arxasında yox, səhnənin üstündə
  function burstSpot() {
    const hb = hero.getBoundingClientRect();
    const board = hero.querySelector(".hero-board");
    const br = board ? board.getBoundingClientRect() : null;
    const stageTop = H - (hero.querySelector(".ny-stage") || { offsetHeight: 150 }).offsetHeight;
    for (let i = 0; i < 12; i++) {
      const x = rnd(W * 0.06, W * 0.94), y = rnd(H * 0.08, Math.max(H * 0.2, stageTop - 30));
      const inBoard = br && x > br.left - hb.left - 40 && x < br.right - hb.left + 40
        && y > br.top - hb.top - 40 && y < br.bottom - hb.top + 40;
      if (!inBoard) return [x, y];
    }
    return [rnd(W * 0.1, W * 0.5), rnd(H * 0.1, H * 0.35)];
  }

  // İstənilən an çağırmaq olar (məs. bayram gecəsi): NYScene.firework(), NYScene.shootingStar()
  window.NYScene = {
    firework() { if (animOn) nextBoom = 1; },
    shootingStar() { if (animOn) nextShoot = 1; },
    balloon(kind) { launchBalloon(kind); },
    get particles() { return sky.length; },
    // Fondakı tutula bilən əşyalar (koordinat və növ) — yoxlama üçün
    get bgItems() { return pflakes.filter((f) => CATCH[f.kind]).map((f) => ({ x: Math.round(f.x), y: Math.round(f.y), kind: f.kind })); },
    get flying() { return flyers.size; },
  };
  function skyDraw() {
    for (const p of sky) {
      const a = Math.max(0, 1 - p.life / p.max);
      if (p.k === "shoot") { // parlaq baş + uzun, sönən quyruq
        const tx = p.x - p.vx * 9, ty = p.y - p.vy * 9;
        const g = ctx.createLinearGradient(p.x, p.y, tx, ty);
        g.addColorStop(0, `rgba(255,255,255,${(0.95 * a).toFixed(3)})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, 6.2832);
        ctx.fill();
      } else if (p.k === "rocket" && p.cx != null) { // qalxan raket və qığılcımlı izi
        ctx.fillStyle = p.c;
        for (let n = 0; n < 5; n++) {
          ctx.globalAlpha = 0.9 - n * 0.18;
          ctx.beginPath();
          ctx.arc(p.cx + rnd(-0.6, 0.6), p.cy + n * 5, 2 - n * 0.3, 0, 6.2832);
          ctx.fill();
        }
      } else if (p.k === "flash") { // partlayış anının parıltısı
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 34);
        g.addColorStop(0, "rgba(255,255,255,.9)");
        g.addColorStop(0.35, p.c);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 34, 0, 6.2832);
        ctx.fill();
      } else if (p.k === "spark") { // qığılcım: işıq halqası + qısa iz xətti; bəziləri sayrışır
        const al = p.tw ? a * (0.55 + 0.45 * Math.sin(p.life * 0.9)) : a;
        ctx.globalAlpha = al * 0.3;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, 6.2832);
        ctx.fill();
        ctx.globalAlpha = al;
        ctx.strokeStyle = p.c;
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 2.4, p.y - p.vy * 2.4);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(t) {
    const dt = Math.min(3, (t - last) / 16.7 || 1); // 60/120 Hz ekranlarda eyni sürət
    last = t;
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i];
      f.a += f.va * dt;
      f.y += f.vy * dt;
      f.x += Math.sin(f.a) * f.amp * dt;
      if (f.y - f.r > H) {
        if (f.tmp) { flakes.splice(i, 1); extra--; }
        else Object.assign(f, flake(true));
      } else if (f.x < -4) f.x = W + 4;
      else if (f.x > W + 4) f.x = -4;
    }
    skyStep(t, dt);
    paint();
    skyDraw();
    if (!animOn && extra <= 0) { snowing = false; canvas.hidden = true; return; } // əlavə qar bitdi
    raf = requestAnimationFrame(frame);
  }

  function syncSnow() {
    canvas.hidden = !(animOn || extra > 0);
    const run = (animOn || extra > 0) && inView && !document.hidden;
    if (run && !snowing) {
      snowing = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && snowing) {
      snowing = false;
      cancelAnimationFrame(raf);
    }
  }

  /* ---------- 4. Səhnə: personajlar (öz sadə SVG çəkilişimiz) ---------- */
  const SANTA = `<svg viewBox="0 0 80 100" aria-hidden="true" focusable="false">
    <defs><linearGradient id="nyCoatS" x1="0" x2="1"><stop offset="0" stop-color="#a82a22"/><stop offset=".5" stop-color="#d33c30"/><stop offset="1" stop-color="#a82a22"/></linearGradient></defs>
    <ellipse class="ny-shadow" cx="40" cy="97.5" rx="22" ry="3" fill="#16302a" opacity=".22"/>
    <g class="ny-fig">
      <g class="ny-leg ny-leg-l"><rect x="29" y="85" width="10" height="11" rx="3" fill="#2b1a16"/></g>
      <g class="ny-leg ny-leg-r"><rect x="41" y="85" width="10" height="11" rx="3" fill="#2b1a16"/></g>
      <g class="ny-bob">
        <path d="M10 37C4 47 6 63 18 65C28 66 31 55 28 45C26 37 16 32 10 37Z" fill="#8b5e3c"/>
        <path d="M15 45c2.5 6 2.5 11 .5 16" stroke="#6e4a2f" stroke-width="1.3" fill="none" stroke-linecap="round"/>
        <path d="M12 38C16 34 22 34 25 38" stroke="#e9c46a" stroke-width="2" fill="none" stroke-linecap="round"/>
        <line x1="64" y1="10" x2="62" y2="97" stroke="#e6dfcf" stroke-width="2.6" stroke-linecap="round"/>
        <g class="ny-staff-top"><circle cx="64" cy="9" r="6.5" fill="#f2c94c" opacity=".3"/><path d="M64 2.5l1.7 4.8 4.8 1.7-4.8 1.7-1.7 4.8-1.7-4.8-4.8-1.7 4.8-1.7z" fill="#f2c94c"/></g>
        <path d="M28 42Q40 36 52 42L60 88Q40 93 20 88Z" fill="url(#nyCoatS)"/>
        <path d="M19 85Q40 91 61 85L62 91Q40 97 18 91Z" fill="#fff"/>
        <path d="M19.4 88.6Q40 94.6 61.6 88.6" stroke="#dbe6e8" stroke-width="1.1" fill="none"/>
        <rect x="37.5" y="47" width="5" height="40" fill="#fff"/>
        <rect x="24.5" y="63" width="31" height="3.5" rx="1.5" fill="#e9c46a"/>
        <rect x="37.2" y="62" width="5.6" height="5.5" rx="1.2" fill="none" stroke="#b98a22" stroke-width="1.2"/>
        <path d="M52 46Q61 52 62 61" stroke="#bf3327" stroke-width="8" stroke-linecap="round" fill="none"/>
        <circle cx="62" cy="62" r="4.3" fill="#fff"/>
        <g class="ny-arm"><path d="M28 46Q19 52 18 61" stroke="#bf3327" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="18" cy="62" r="4.3" fill="#fff"/></g>
        <circle cx="40" cy="29" r="10" fill="#f6d2b6"/>
        <path d="M30 34C30 50 36 58 40 58C44 58 50 50 50 34C46 40 34 40 30 34Z" fill="#fff"/>
        <path d="M34 45c1.6 4.4 3.6 7.4 6 9M46 45c-1.6 4.4-3.6 7.4-6 9" stroke="#dfe8ea" stroke-width="1.1" fill="none" stroke-linecap="round"/>
        <ellipse class="ny-mouth" cx="40" cy="40.8" rx="2.3" ry="1.5" fill="#7a2b26"/>
        <path d="M29 26C29 12 51 12 51 26Z" fill="#c9372c"/>
        <rect x="28" y="23" width="24" height="5.5" rx="2.75" fill="#fff"/>
        <path d="M33.5 30q2.8-1.8 5.5 0M41 30q2.8-1.8 5.5 0" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>
        <g class="ny-look"><g class="ny-eyes"><ellipse cx="36.3" cy="32" rx="1.2" ry="1.5" fill="#2a2a2a"/><ellipse cx="43.7" cy="32" rx="1.2" ry="1.5" fill="#2a2a2a"/></g></g>
        <circle cx="33.6" cy="35" r="2" fill="#f2a3a0" opacity=".8"/><circle cx="46.4" cy="35" r="2" fill="#f2a3a0" opacity=".8"/>
        <circle cx="40" cy="35" r="2.2" fill="#e98f7f"/>
        <path d="M40 38c-2.6-2.4-6.6-2-8 .8c3 1.6 6 1.2 8-.8zM40 38c2.6-2.4 6.6-2 8 .8c-3 1.6-6 1.2-8-.8z" fill="#f4f4f4"/>
      </g>
    </g></svg>`;

  const braid = [41, 46.5, 52, 57.5, 63].map((y, i) =>
    `<ellipse cx="${(41.4 + i * 0.4).toFixed(1)}" cy="${y}" rx="3" ry="3.6" fill="#e9c46a" stroke="#cfa83f" stroke-width=".6"/>`).join("");
  const MAIDEN = `<svg viewBox="0 0 64 100" aria-hidden="true" focusable="false">
    <defs><linearGradient id="nyCoatM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe5f7"/><stop offset="1" stop-color="#8ecbea"/></linearGradient></defs>
    <ellipse class="ny-shadow" cx="32" cy="97.5" rx="18" ry="2.8" fill="#16302a" opacity=".2"/>
    <g class="ny-fig">
      <g class="ny-leg ny-leg-l"><rect x="24" y="86" width="8" height="10" rx="3" fill="#6fa8c9"/></g>
      <g class="ny-leg ny-leg-r"><rect x="33" y="86" width="8" height="10" rx="3" fill="#6fa8c9"/></g>
      <g class="ny-bob">
        <path d="M22 43Q32 37 42 43L50 89Q32 94 14 89Z" fill="url(#nyCoatM)"/>
        <path d="M13 86Q32 92 51 86L52 92Q32 98 12 92Z" fill="#fff"/>
        <path d="M13.4 89.6Q32 95.6 51.6 89.6" stroke="#dbe6e8" stroke-width="1" fill="none"/>
        <rect x="30.2" y="48" width="3.6" height="40" fill="#fff"/>
        <path d="M20 71.5v5M17.8 72.7l4.4 2.6M17.8 75.3l4.4-2.6M44 69.5v5M41.8 70.7l4.4 2.6M41.8 73.3l4.4-2.6M24 55v4M22.3 56l3.4 2M22.3 58l3.4-2M40.5 54v4M38.8 55l3.4 2M38.8 57l3.4-2" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
        <path d="M23 46Q17 57 25 64M41 46Q47 57 39 64" stroke="#a6d9f1" stroke-width="7" stroke-linecap="round" fill="none"/>
        <rect x="23" y="61" width="18" height="9" rx="4.5" fill="#fff"/>
        <path d="M25.5 66.5h13" stroke="#dbe6e8" stroke-width="1" stroke-linecap="round"/>
        <circle cx="32" cy="31" r="9" fill="#f6d2b6"/>
        <path d="M23 32C22.5 20 41.5 20 41 32C39.5 26 35 24 32 24C29 24 24.5 26 23 32Z" fill="#e9c46a"/>
        <path d="M21 27C21 11 43 11 43 27C40 21 24 21 21 27Z" fill="#6fbfe4"/>
        <path d="M21 27C21 11 43 11 43 27" stroke="#fff" stroke-width="1.6" fill="none"/>
        <circle cx="25.5" cy="18" r="1.3" fill="#fff"/><circle cx="32" cy="14.6" r="1.5" fill="#fff"/><circle cx="38.5" cy="18" r="1.3" fill="#fff"/>
        <g class="ny-look"><g class="ny-eyes"><ellipse cx="28.8" cy="32" rx="1.1" ry="1.4" fill="#2a2a2a"/><ellipse cx="35.2" cy="32" rx="1.1" ry="1.4" fill="#2a2a2a"/></g></g>
        <circle cx="26.6" cy="35" r="1.8" fill="#f2a3a0" opacity=".8"/><circle cx="37.4" cy="35" r="1.8" fill="#f2a3a0" opacity=".8"/>
        <path class="ny-smile" d="M30 36.2q2 1.8 4 0" stroke="#c94f5a" stroke-width="1.2" fill="none" stroke-linecap="round"/>
        <ellipse class="ny-mouth" cx="32" cy="36.9" rx="1.6" ry="1.3" fill="#b6404d"/>
        <g class="ny-braid">${braid}<path d="M39 67.5l3.6 2-3.6 2zM46.6 67.5l-3.6 2 3.6 2z" fill="#6fbfe4"/><circle cx="42.8" cy="69.5" r="1.3" fill="#fff"/></g>
      </g>
    </g></svg>`;

  const ORN = [[35, 36, 0], [45, 40, 3], [40, 26, 1], [28, 62, 1], [50, 60, 4], [40, 66, 0], [33, 50, 3],
    [22, 90, 3], [36, 84, 1], [52, 88, 0], [61, 93, 4], [46, 76, 1], [30, 76, 4]];
  const TREE = `<svg viewBox="0 0 80 112" aria-hidden="true" focusable="false">
    <ellipse cx="40" cy="109.5" rx="32" ry="2.6" fill="#16302a" opacity=".2"/>
    <rect x="35" y="96" width="10" height="13" rx="2" fill="#6b4a33"/>
    <path d="M40 50L73 98H7Z" fill="#2a8a57"/>
    <path d="M40 30L66 72H14Z" fill="#30975f"/>
    <path d="M40 12L58 46H22Z" fill="#39a56a"/>
    <path d="M22 46q4.5-3.5 9 0t9 0t9 0t9 0M14 72q6.5-4 13 0t13 0t13 0t13 0M7 98q5.5-4 11 0t11 0t11 0t11 0t11 0t11 0" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".92"/>
    ${ORN.map(([x, y, c], i) => `<circle class="ny-orn" style="animation-delay:-${(i * 0.61 % 2.2).toFixed(2)}s" cx="${x}" cy="${y}" r="2.6" fill="${COLORS[c]}"/>`).join("")}
    <g class="ny-star"><circle cx="40" cy="12" r="8" fill="#f2c94c" opacity=".25"/><path d="M40 3l2.6 6.4 6.9.5-5.3 4.4 1.7 6.7L40 17.3 34.1 21l1.7-6.7-5.3-4.4 6.9-.5z" fill="#f2c94c"/></g>
    <rect x="9" y="99" width="16" height="11" rx="1.5" fill="#d8453a"/><rect x="15.7" y="99" width="2.6" height="11" fill="#f2c94c"/><rect x="9" y="103.3" width="16" height="2.4" fill="#f2c94c"/>
    <path d="M17 99c-3.2-4.2-7.4-2.2-4 0zM17 99c3.2-4.2 7.4-2.2 4 0z" fill="#f2c94c"/>
    <rect x="55" y="101.5" width="14" height="8.5" rx="1.5" fill="#5aa9d6"/><rect x="60.7" y="101.5" width="2.6" height="8.5" fill="#fff"/><rect x="55" y="104.6" width="14" height="2.2" fill="#fff"/>
    <path d="M62 101.5c-2.6-3.4-6-1.8-3.4 0zM62 101.5c2.6-3.4 6-1.8 3.4 0z" fill="#fff"/>
  </svg>`;

  // Qar adam: səhnənin solunda, arabir əl edir və göz qırpır
  const SNOWMAN = `<svg viewBox="0 0 60 82" aria-hidden="true" focusable="false">
    <ellipse cx="30" cy="79.5" rx="21" ry="2.6" fill="#16302a" opacity=".2"/>
    <circle cx="30" cy="61" r="18" fill="#f4f8f9"/>
    <path d="M12.6 66a18 18 0 0 0 34.8 0" fill="#dfe9ed"/>
    <path d="M19 38L5 29M9.4 31.6L5.5 35" stroke="#6b4a33" stroke-width="2" stroke-linecap="round" fill="none"/>
    <g class="ny-sm-arm"><path d="M41 38L55 28M50.6 30.8L55 34" stroke="#6b4a33" stroke-width="2" stroke-linecap="round" fill="none"/></g>
    <circle cx="30" cy="37" r="13" fill="#f7fafb"/>
    <path d="M18.5 41a13 13 0 0 0 23 0" fill="#e3ecef"/>
    <circle cx="30" cy="33" r="1.4" fill="#2a2a2a"/><circle cx="30" cy="39" r="1.4" fill="#2a2a2a"/>
    <circle cx="30" cy="56" r="1.6" fill="#2a2a2a"/><circle cx="30" cy="63" r="1.6" fill="#2a2a2a"/>
    <circle cx="30" cy="17" r="10" fill="#fbfdfd"/>
    <path d="M20.5 25.5q9.5 4.5 19 0l.6 3.6q-10 4.4-20.2 0z" fill="#d8453a"/>
    <path d="M33 27.5l2.5 10 4-1.2-2.4-9.6z" fill="#c23a30"/>
    <g class="ny-eyes"><circle cx="26.6" cy="15.5" r="1.2" fill="#2a2a2a"/><circle cx="33.4" cy="15.5" r="1.2" fill="#2a2a2a"/></g>
    <path d="M30 18.2l8.5 1.6-8.5 1.6z" fill="#f08a3c"/>
    <path d="M26 22.4q4 2.4 8 0" stroke="#2a2a2a" stroke-width="1.2" stroke-dasharray=".1 2" stroke-linecap="round" fill="none"/>
    <rect x="21" y="8.2" width="18" height="2.4" rx="1" fill="#2b2b2b"/>
    <rect x="23.5" y=".5" width="13" height="8.5" rx="1.2" fill="#2b2b2b"/>
    <rect x="23.5" y="6.2" width="13" height="2" fill="#d8453a"/>
  </svg>`;

  const stage = document.createElement("div");
  stage.className = "ny-stage";
  stage.innerHTML = `<svg class="ny-scenery" aria-hidden="true" focusable="false"></svg>
    <svg class="ny-ground" aria-hidden="true" focusable="false"></svg>
    <div class="ny-tree" aria-hidden="true">${TREE}</div>
    <div class="ny-snowman" aria-hidden="true">${SNOWMAN}</div>
    <button type="button" class="ny-walker ny-maiden" aria-label="Qar Qız — qar yağdırsın" title="Qar Qız — klikləyin">${MAIDEN}</button>
    <button type="button" class="ny-walker ny-santa" aria-label="Şaxta Baba — təbrik etsin" title="Şaxta Baba — klikləyin">${SANTA}</button>
    <div class="ny-say" aria-hidden="true"></div>
    <p class="visually-hidden" aria-live="polite"></p>`;
  hero.appendChild(stage);
  const ground = stage.querySelector(".ny-ground");
  const tree = stage.querySelector(".ny-tree");
  const santa = stage.querySelector(".ny-santa");
  const maiden = stage.querySelector(".ny-maiden");
  const bubble = stage.querySelector(".ny-say");
  const sr = stage.querySelector("[aria-live]");
  const walkers = [santa, maiden];

  let SW = 0;
  const rest = { santa: 0, maiden: 0 };
  function layoutStage() {
    const prev = SW;
    SW = stage.clientWidth;
    rest.santa = tree.offsetLeft - santa.offsetWidth - 2;  // Şaxta Baba yolkanın yanında
    rest.maiden = rest.santa - maiden.offsetWidth - 4;     // Qar Qız onun yanında
    // Qar örtüyü: yumşaq təpəciklər + ayaq izləri üçün qat
    const h = 30, n = Math.max(3, Math.round(SW / 160));
    let d = `M0 ${h}L0 12`;
    for (let i = 0; i < n; i++) {
      const x0 = (i * SW) / n, x1 = ((i + 1) * SW) / n;
      d += `Q${((x0 + x1) / 2).toFixed(1)} ${i % 2 ? 6 : 16} ${x1.toFixed(1)} 12`;
    }
    d += `L${SW} ${h}Z`;
    ground.setAttribute("width", SW);
    ground.setAttribute("height", h);
    ground.setAttribute("viewBox", `0 0 ${SW} ${h}`);
    ground.innerHTML = `<path d="${d}" fill="#eef5f4"/><path d="${d}" fill="none" stroke="#cfe2e6" stroke-width="1.5"/><g class="ny-prints"></g>`;
    drawScenery();
    return Math.abs(SW - prev) > 40;
  }

  /* ---------- Arxa plan: qarlı təpələr, şam ağacları, pəncərəsində işıq yanan evlər ---------- */
  const scenery = stage.querySelector(".ny-scenery");
  const prand = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); }; // hər dəfə eyni mənzərə
  function drawScenery() {
    const w = SW, k = SW < 576 ? 0.72 : 1, h = Math.round(96 * k);
    const hill = (seed, base, amp, step) => { // yumşaq təpə xətti (orta nöqtələrdən keçən əyri)
      const n = Math.max(3, Math.round(w / step));
      const pts = Array.from({ length: n + 1 }, (_, i) => [(i * w) / n, (base - prand(seed + i) * amp) * k]);
      let d = `M0 ${h}L0 ${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < n; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        d += `Q${x0.toFixed(1)} ${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)}`;
      }
      return { d: `${d}L${w} ${pts[n][1].toFixed(1)}L${w} ${h}Z`, y: (x) => pts[Math.min(n, Math.round((x / w) * n))][1] };
    };
    const back = hill(1, 60, 26, 220), front = hill(7, 76, 16, 160);
    const treeZone = w - (w > 500 ? 170 : 90); // yolkanın ətrafı boş qalsın
    let pines = "";
    const count = Math.floor(w / 70);
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * (w / count) + (prand(30 + i) - 0.5) * 30;
      if (x > treeZone || prand(90 + i) < 0.25) continue;
      const s = (9 + prand(60 + i) * 9) * k, y = back.y(x) + 4 * k;
      pines += `<path d="M${x.toFixed(1)} ${(y - s).toFixed(1)}l${(s * 0.36).toFixed(1)} ${(s * 0.62).toFixed(1)}h${(-s * 0.72).toFixed(1)}z`
        + `M${x.toFixed(1)} ${(y - s * 0.6).toFixed(1)}l${(s * 0.5).toFixed(1)} ${(s * 0.6).toFixed(1)}h${(-s).toFixed(1)}z" fill="rgba(8,28,20,.45)"/>`
        + `<path d="M${x.toFixed(1)} ${(y - s).toFixed(1)}l${(s * 0.13).toFixed(1)} ${(s * 0.22).toFixed(1)}h${(-s * 0.26).toFixed(1)}z" fill="rgba(255,255,255,.55)"/>`;
    }
    let houses = "";
    const spots = w < 520 ? [0.32] : w < 1100 ? [0.16, 0.46] : [0.14, 0.4, 0.66];
    spots.forEach((p, i) => {
      const x = w * p;
      if (x > treeZone - 30) return;
      const y = back.y(x) + 3 * k, f = (n) => (n * k).toFixed(1);
      houses += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">`
        + `<rect x="${f(-11)}" y="${f(-13)}" width="${f(22)}" height="${f(13)}" fill="rgba(8,28,20,.55)"/>`
        + `<rect x="${f(5)}" y="${f(-24)}" width="${f(3)}" height="${f(7)}" fill="rgba(8,28,20,.6)"/>`
        + `<path d="M${f(-14)} ${f(-12)}L0 ${f(-22)}L${f(14)} ${f(-12)}Z" fill="rgba(8,28,20,.62)"/>`
        + `<path d="M${f(-14)} ${f(-12)}L0 ${f(-22)}L${f(14)} ${f(-12)}" stroke="rgba(255,255,255,.6)" stroke-width="1.6" fill="none" stroke-linejoin="round"/>`
        + `<circle cx="${f(-4)}" cy="${f(-7)}" r="${f(5)}" fill="#f2c94c" opacity=".16"/><circle cx="${f(4)}" cy="${f(-7)}" r="${f(5)}" fill="#f2c94c" opacity=".16"/>`
        + `<rect class="ny-window" style="animation-delay:-${(i * 1.7).toFixed(1)}s" x="${f(-6)}" y="${f(-9)}" width="${f(4)}" height="${f(4)}" fill="#f2c94c"/>`
        + `<rect class="ny-window" style="animation-delay:-${(i * 1.7 + 2.3).toFixed(1)}s" x="${f(2)}" y="${f(-9)}" width="${f(4)}" height="${f(4)}" fill="#f2c94c"/></g>`;
    });
    scenery.setAttribute("width", w);
    scenery.setAttribute("height", h);
    scenery.setAttribute("viewBox", `0 0 ${w} ${h}`);
    scenery.innerHTML = `<path d="${back.d}" fill="rgba(255,255,255,.045)"/>${pines}${houses}`
      + `<path d="${front.d}" fill="rgba(255,255,255,.075)"/><path d="${front.d}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="1.2"/>`;
  }

  /* ---------- Gəzinti (Web Animations API — dayandırmaq və davam etdirmək asandır) ---------- */
  const anims = new Set();
  let gen = 0; // hər yenidən başlamada artır; köhnə ardıcıllıq özü dayanır
  const speed = () => Math.max(40, santa.offsetHeight * 0.7); // px/s — personajın boyuna görə sakit addım
  const xOf = (el) => {
    const m = getComputedStyle(el).transform;
    return m && m !== "none" ? new DOMMatrixReadOnly(m).m41 : 0;
  };
  const setX = (el, x) => { el.style.transform = `translateX(${Math.round(x)}px)`; };

  function syncWalk() {
    const go = live() && !hold;
    anims.forEach((a) => (go ? a.play() : a.pause()));
    // Uçan hədiyyə: hero görünməyəndə və ya tab gizlidirsə gözləyir (siçan üstündədirsə də)
    flyers.forEach((fl) => { if (fl.anim) (live() && !fl.hover ? fl.anim.play() : fl.anim.pause()); });
    stage.classList.toggle("hold", !go && animOn); // CSS addım animasiyaları da gözləsin
  }

  function walk(el, to, g) {
    if (g !== gen) return Promise.resolve(false);
    const from = xOf(el);
    setX(el, to); // son vəziyyət əvvəlcədən — animasiya bitəndə sıçrayış olmur
    el.classList.add("walking");
    const a = el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${Math.round(to)}px)` }],
      { duration: Math.max(400, (Math.abs(to - from) / speed()) * 1000), easing: "linear" });
    anims.add(a);
    if (!live() || hold) a.pause();
    return a.finished.then(() => true, () => false).then((ok) => {
      anims.delete(a);
      el.classList.remove("walking");
      return ok && g === gen;
    });
  }

  // Dayandırıla bilən gözləmə: animasiya dayananda vaxt da dayanır
  function wait(ms, g) {
    return new Promise((res) => {
      let left = ms, prev = performance.now();
      const tick = (t) => {
        if (g !== gen) return res(false);
        if (live() && !hold) left -= t - prev;
        prev = t;
        if (left <= 0) res(true);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  /* ---------- Qarda ayaq izləri (yavaş-yavaş itir) ---------- */
  let foot = 0;
  // Addım izi: sol və sağ ayaq növbə ilə, bir az əyik və qısa müddətli — arxalarında təzə, qısa iz qalır
  function addPrint(el) {
    const g = ground.querySelector(".ny-prints");
    const leftFoot = foot++ % 2 === 0;
    const x = xOf(el) + el.offsetWidth / 2 + (leftFoot ? -3.5 : 3.5);
    if (!g || x < 0 || x > SW) return;
    const y = leftFoot ? 24.6 : 26.2, big = el === santa;
    const e = document.createElementNS("http://www.w3.org/2000/svg", "ellipse");
    e.setAttribute("class", "ny-print");
    e.setAttribute("cx", x.toFixed(1));
    e.setAttribute("cy", y);
    e.setAttribute("rx", big ? "2.4" : "1.9");
    e.setAttribute("ry", big ? "1.2" : "1");
    e.setAttribute("transform", `rotate(${leftFoot ? -12 : 12} ${x.toFixed(1)} ${y})`);
    g.appendChild(e);
    setTimeout(() => e.remove(), 2800);
  }
  setInterval(() => {
    if (!live() || hold) return;
    for (const el of walkers) if (el.classList.contains("walking")) addPrint(el);
    // Şaxta Baba yolkaya gələrkən hər ~3 saniyədən bir kisəsindən hədiyyə düşür
    if (entering && santa.classList.contains("walking") && (dropAt += 250) >= 3000) {
      dropAt = 0;
      dropGift();
    }
  }, 250);

  /* ---------- Qar Qızın sehri: parıltılar ---------- */
  function sparkle(el) {
    if (!animOn) return;
    const st = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
    const cx = er.left - st.left + er.width / 2, by = st.bottom - er.top - er.height * 0.25;
    for (let i = 0; i < 12; i++) {
      const s = document.createElement("span");
      s.className = "ny-spark";
      s.setAttribute("aria-hidden", "true");
      s.textContent = i % 3 ? "✦" : "❄";
      s.style.cssText = `left:${cx.toFixed(0)}px;bottom:${by.toFixed(0)}px;color:${["#f2c94c", "#ffffff", "#8fd3f4"][i % 3]};`
        + `--sx:${rnd(-48, 48).toFixed(0)}px;--sy:${rnd(20, 70).toFixed(0)}px;--d:${rnd(0, 0.25).toFixed(2)}s`;
      stage.appendChild(s);
      setTimeout(() => s.remove(), 1600);
    }
  }

  /* ---------- Danışıq: bir ortaq bulud — eyni anda yalnız biri danışır ---------- */
  const tileTxt = (id) => {
    const e = document.getElementById(id);
    const t = e ? e.textContent.trim() : "";
    return t && t !== "—" ? t : "";
  };
  // Mesaj: t — əsas cümlə, v — qalın dəyər (ayrıca sətirdə), s — kiçik izah
  function santaLines() {
    const dep = tileTxt("heroDep"), depBank = tileTxt("heroDepBank").split(" · ")[0];
    const usd = tileTxt("heroUsd"), usdBank = tileTxt("heroUsdBank");
    return [
      { t: "Yeni iliniz mübarək! 🎁" },
      dep && depBank ? { t: "Hədiyyəm — ən yüksək depozit:", v: `${depBank}, illik ${dep}` } : null,
      { t: `${year}-də pulunuz bərəkətli olsun!` },
      usd && usdBank ? { t: "Dolları ən ucuz satan bank:", v: `${usdBank} — 1 $ = ${usd}` } : null,
      { t: "Kreditdən əvvəl bankları müqayisə edin 😉" },
    ].filter(Boolean);
  }
  const MAIDEN_LINES = [
    { t: "Qar yağdırım? ❄", snow: true },
    { t: "Bayramınız mübarək! ✨" },
    { t: "Hədiyyəyə pul yığırsınız? 🎄", s: "Baxın: “Pulumu harada saxlayım?”" },
  ];
  const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plain = (m) => [m.t, m.v, m.s].filter(Boolean).join(" ");
  let si = 0, mi = 0;
  const nextSanta = () => { const l = santaLines(); return l[si++ % l.length]; };
  const nextMaiden = () => MAIDEN_LINES[mi++ % MAIDEN_LINES.length];

  let sayTok = null;
  const MOODS = ["talking", "waving", "happy", "look-l", "look-r"];
  // Buludu elementin üstünə qoy; hero-nun kənarına yaxın olanda içəri sürüşür, quyruq elementdə qalır
  function place(el, msg) {
    bubble.innerHTML = `<span class="ny-say-t">${escH(msg.t)}</span>`
      + (msg.v ? `<b class="ny-say-v">${escH(msg.v)}</b>` : "")
      + (msg.s ? `<span class="ny-say-s">${escH(msg.s)}</span>` : "");
    const st = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
    const cx = er.left - st.left + er.width / 2, bw = bubble.offsetWidth;
    const left = Math.min(Math.max(8, cx - bw / 2), SW - bw - 8);
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.bottom = `${Math.round(st.bottom - er.top + 8)}px`;
    bubble.style.setProperty("--tail", `${Math.round(Math.min(bw - 18, Math.max(18, cx - left)))}px`);
    bubble.classList.remove("show");
    void bubble.offsetWidth;
    bubble.classList.add("show");
    return cx;
  }
  function show(el, msg) {
    const other = el === santa ? maiden : santa;
    walkers.forEach((w) => w.classList.remove(...MOODS));
    void el.getBoundingClientRect(); // atılma və əl etmə animasiyası yenidən başlasın
    const tok = {};
    sayTok = tok;
    const text = plain(msg);
    place(el, msg);
    el.classList.add("talking", el === santa ? "waving" : "happy");
    other.classList.add(xOf(other) < xOf(el) ? "look-r" : "look-l"); // digəri danışana baxır
    // Ağız cümlə boyu tərpənir, sonra susur (bulud qalır)
    const quiet = setTimeout(() => { if (sayTok === tok) el.classList.remove("talking"); }, Math.min(2600, 500 + text.length * 45));
    return () => {
      clearTimeout(quiet);
      if (sayTok !== tok) return;
      sayTok = null;
      bubble.classList.remove("show");
      walkers.forEach((w) => w.classList.remove(...MOODS));
    };
  }
  async function say(el, msg, ms, g) {
    const hide = show(el, msg);
    const ok = await wait(ms, g);
    hide();
    return ok;
  }
  // Klikdə: danışarkən gəzinti gözləyir ki, bulud rahat oxunsun
  function sayNow(el, msg) {
    const hide = show(el, msg);
    sr.textContent = plain(msg);
    hold++;
    syncWalk();
    setTimeout(() => {
      hide();
      hold = Math.max(0, hold - 1);
      syncWalk();
    }, 4000);
  }
  function hush() {
    sayTok = null;
    bubble.classList.remove("show");
    walkers.forEach((w) => w.classList.remove(...MOODS));
  }

  /* ---------- Şaxta Babanın hədiyyələri: gələrkən kisəsindən qarın üstünə düşür; klikləyəndə açılır —
     konfeti və sürpriz (təbrik və ya saytın canlı məlumatından "bonus") ---------- */
  const GIFT_COLORS = [["#d8453a", "#f2c94c"], ["#5aa9d6", "#ffffff"], ["#3aa36c", "#f2c94c"], ["#f29bc0", "#ffffff"], ["#f2c94c", "#d8453a"]];
  const giftSvg = ([body, rib]) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <ellipse cx="12" cy="22.6" rx="10" ry="1.4" fill="#16302a" opacity=".2"/>
      <rect x="3" y="10" width="18" height="12" rx="1.6" fill="${body}"/>
      <rect x="10.7" y="10" width="2.6" height="12" fill="${rib}"/>
      <g class="ny-lid"><rect x="2" y="6.8" width="20" height="4.6" rx="1.3" fill="${body}"/>
        <rect x="2" y="6.8" width="20" height="4.6" rx="1.3" fill="#000" opacity=".12"/>
        <rect x="10.7" y="6.8" width="2.6" height="4.6" fill="${rib}"/>
        <path d="M12 6.8c-2.4-4-7-3.6-5.4-.6.8 1.2 3.4 1 5.4.6zM12 6.8c2.4-4 7-3.6 5.4-.6-.8 1.2-3.4 1-5.4.6z" fill="${rib}"/></g>
    </svg>`;
  function surprises() {
    const dep = tileTxt("heroDep"), depBank = tileTxt("heroDepBank").split(" · ")[0];
    const usd = tileTxt("heroUsd"), usdBank = tileTxt("heroUsdBank");
    return [
      { t: "🎉 Yeni iliniz mübarək!", s: "Şaxta Babadan sizə" },
      dep && depBank ? { t: "💰 Bonus:", v: `${depBank} — depozit illik ${dep}` } : null,
      { t: "🍊 Naringi, şirniyyat, bərəkət!", s: `${year} sizə sevinc gətirsin` },
      usd && usdBank ? { t: "💵 Bonus:", v: `Dollar ən ucuz ${usdBank}-da — ${usd}` } : null,
      { t: "✨ Arzularınız çin olsun!" },
      { t: "🧮 Kiçik məsləhət:", s: "Kredit götürməzdən əvvəl bankları müqayisə edin" },
    ].filter(Boolean);
  }
  let gi = 0, opened = 0, hinted = false, dropAt = 0, entering = false;
  const nextSurprise = () => { const l = surprises(); return l[gi++ % l.length]; };
  const gifts = new Set();

  function dropGift() {
    if (!animOn || gifts.size >= 4) return;
    const x = xOf(santa) + santa.offsetWidth * 0.18; // kisə Şaxta Babanın solundadır
    if (x < 12 || x > rest.maiden - 40) return;      // kənarda və personajların dayanacağında yox
    const g = document.createElement("button");
    g.type = "button";
    g.className = "ny-gift";
    g.setAttribute("aria-label", "Hədiyyəni aç — içində sərfəli təklif var");
    g.title = "Açın — içində sərfəli təklif var!";
    g.innerHTML = giftSvg(pick(GIFT_COLORS));
    g.style.left = `${Math.round(x)}px`;
    stage.insertBefore(g, maiden); // personajlar hədiyyələrin önündən keçir
    gifts.add(g);
    g.addEventListener("click", (e) => openGift(g, e), { once: true });
    setTimeout(() => removeGift(g), 30000); // açılmasa yavaş-yavaş itir
    if (!hinted) { // ilk hədiyyədə Qar Qız pıçıldayır
      hinted = true;
      // İstifadəçi hədiyyəni artıq açıbsa və ya kart açıqdırsa ipucu lazım deyil
      setTimeout(() => {
        if (animOn && gifts.has(g) && !opened && card.hidden) sayNow(maiden, { t: "Psst! Hədiyyələrə klikləyin 🎁", s: "İçində sərfəli təkliflər var" });
      }, 1500);
    }
  }
  function removeGift(g) {
    if (!gifts.has(g)) return;
    gifts.delete(g);
    g.classList.add("gone");
    setTimeout(() => g.remove(), 450);
  }
  function clearGifts() {
    gifts.forEach((g) => g.remove());
    gifts.clear();
  }
  function confetti(el) {
    const st = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
    const cx = er.left - st.left + er.width / 2, by = st.bottom - er.top - 4;
    for (let i = 0; i < 26; i++) {
      const p = document.createElement("span");
      p.className = "ny-confetti";
      p.setAttribute("aria-hidden", "true");
      p.style.cssText = `left:${cx.toFixed(0)}px;bottom:${by.toFixed(0)}px;background:${COLORS[i % COLORS.length]};`
        + `--dx:${rnd(-70, 70).toFixed(0)}px;--dy:${rnd(40, 105).toFixed(0)}px;--r:${rnd(-360, 360).toFixed(0)}deg;--d:${rnd(0, 0.12).toFixed(2)}s`;
      stage.appendChild(p);
      setTimeout(() => p.remove(), 1600);
    }
  }
  /* ---------- Hədiyyə kartı: hər hədiyyədən saytın canlı məlumatı ilə hesablanmış SƏRFƏLİ təklif çıxır ---------- */
  const CONSUMER = (n) => !/əmanət|zəmanət|girov|təminat(?!sız)|lombard|qızıl|ak[iİı]a|daşınmaz|limit|xətt|kart/i.test(n);
  const bankName = (n) => n.replace(/\s*\(.*\)\s*$/, "") || n;
  const num0 = (v) => Math.round(v).toLocaleString("az-AZ");
  const num2 = (v) => v.toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const loanInterest = (P, n, rate) => { // annuitet: bütün müddətdə ödənilən faiz
    const r = rate / 1200;
    return (r ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n) * n - P;
  };
  // Formu doldurmaq: dəyər yaz, radio seç, sahədə "input" hadisəsi göndər (kalkulyator özü yenidən hesablayır)
  const setVal = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  const check = (id) => { const e = document.getElementById(id); if (e) e.checked = true; };
  const fire = (id) => { const e = document.getElementById(id); if (e) e.dispatchEvent(new Event("input", { bubbles: true })); };
  const firstRow = (tbody) => () => document.querySelector(`#${tbody} tr`);
  const summaryOf = (id) => () => { const e = document.getElementById(id); return e && e.closest(".summary"); };

  // İnvestisiya təklifi (Ticarət tabı, data/trade.json → window.TradeOffers): PAŞA Bank, Kapital Bank, ABB linkləri ilə bir kart
  const investDeal = () => {
    const rows = window.TradeOffers || [];
    return rows.length ? { ico: "🚀", t: "Səhmə yatırım — hara müraciət?", big: "1 $-dan başlayın", s: "ABŞ səhmlərini (Apple, Tesla və s.) bankın investisiya tətbiqindən ala bilərsiniz:",
      rows, cta: "Hamısını müqayisə et", href: "#trade", fill: () => window.TradeOpenPlatforms && window.TradeOpenPlatforms(),
      focus: () => document.getElementById("tradePlatforms") } : null;
  };

  function deals() {
    const B = (window.BankData && window.BankData.banks) || [];
    const list = [];
    // Depozit (manat, 1 il): ən yüksək faiz — 10 000 ₼ nə qazandırır, orta bankdan nə qədər çox
    const dep = B.map((b) => {
      const r = (b.deposits || []).filter((d) => d.cur === "AZN").map((d) => (d.end != null ? d.end : d.monthly)).filter((v) => v != null);
      return r.length ? { bank: b.name, rate: Math.max(...r) } : null;
    }).filter(Boolean);
    if (dep.length > 1) {
      const top = dep.reduce((a, b) => (b.rate > a.rate ? b : a));
      const extra = 100 * (top.rate - avg(dep.map((d) => d.rate)));
      list.push({ ico: "💰", t: "Ən sərfəli depozit", big: `${top.rate}% illik`,
        s: `${bankName(top.bank)}: 10 000 ₼ bir ildə +${num0(100 * top.rate)} ₼ qazandırır — orta bankdan ${num0(extra)} ₼ çox.`,
        cta: "Depozit hesabla", href: "#deposit",
        fill: () => { setVal("depAmount", 10000); setVal("depCur", "AZN"); check("depEnd"); fire("depAmount"); },
        focus: firstRow("depBody") });
    }
    // Kredit (10 000 ₼, 24 ay): ən aşağı faiz — orta faizə görə nə qədər az faiz
    const ln = B.map((b) => {
      const r = (b.loans || []).filter(([n, rate, max]) => rate != null && CONSUMER(n) && (max == null || max >= 10000));
      if (!r.length) return null;
      const [name, rate, max] = r.reduce((a, c) => (c[1] < a[1] ? c : a)); // bankın ən ucuz uyğun krediti
      return { bank: b.name, name, rate, max };
    }).filter(Boolean);
    if (ln.length > 1) {
      const top = ln.reduce((a, b) => (b.rate < a.rate ? b : a));
      const save = loanInterest(10000, 24, avg(ln.map((l) => l.rate))) - loanInterest(10000, 24, top.rate);
      list.push({ ico: "💳", t: "Ən ucuz kredit", big: `${top.rate}% illik`,
        s: `${bankName(top.bank)}: 10 000 ₼, 24 ay — orta faizə görə ${num0(save)} ₼ az faiz ödəyərsiniz.`,
        cta: "Kredit hesabla", href: "#loan",
        fill: () => {
          setVal("loanAmount", 10000); setVal("loanMonths", 24); check("loanAnnuity");
          if (window.LoanCalc) window.LoanCalc.pick({ bank: top.bank, name: top.name, rate: top.rate, max: top.max }); // bank adı da görünsün
          else setVal("loanRate", top.rate);
          fire("loanAmount");
        },
        focus: summaryOf("loanMonthly") });
    }
    // HYS: maaşdan ayda ~100 ₼ ayıranda hesaba nə qədər yığılır (vergi güzəşti + işəgötürənin payı)
    try {
      const h = window.HysCalc && window.HysCalc.simulate(1500, "private", 100, 1);
      if (h && h.ok && h.monthlyIn > h.drop) {
        list.push({ ico: "🛡️", t: "Vergisiz yığım — HYS", big: `+${num0((h.monthlyIn - h.drop) * 12)} ₼ ildə`,
          s: `Maaşdan ayda ${num0(h.drop)} ₼ ayırsanız, hesabınıza ${num0(h.monthlyIn)} ₼ yığılır — vergi güzəşti və işəgötürənin payı hesabına.`,
          cta: "HYS hesabla", href: "#pasha",
          fill: () => { check("hysCurAzn"); setVal("hysNet", 1500); setVal("hysSector", "private"); setVal("hysSave", 100); fire("hysSave"); },
          focus: summaryOf("hysTotal") });
      }
    } catch (e) { /* HYS hesabı yoxdursa keç */ }
    // Avro: ən ucuz satan bank — 1 000 € alanda ən baha bankla müqayisədə qənaət (dollarda fərq çox kiçikdir)
    const eur = B.map((b) => (b.fx && b.fx.EUR && b.fx.EUR[1] ? { bank: b.name, sell: b.fx.EUR[1] } : null)).filter(Boolean);
    if (eur.length > 1) {
      const lo = eur.reduce((a, b) => (b.sell < a.sell ? b : a)), hi = eur.reduce((a, b) => (b.sell > a.sell ? b : a));
      const save = (hi.sell - lo.sell) * 1000;
      if (save >= 5) list.push({ ico: "💶", t: "Avronu ən ucuz alın", big: `1 € = ${lo.sell.toFixed(4)} ₼`,
        s: `${bankName(lo.bank)}: 1 000 € alanda ən baha bankla müqayisədə ${num0(save)} ₼ qənaət.`,
        cta: "Valyuta çevirici", href: "#fx",
        fill: () => { setVal("fxFrom", "AZN"); setVal("fxTo", "EUR"); setVal("fxAmount", Math.round(1000 * lo.sell)); fire("fxAmount"); },
        focus: firstRow("fxBody") });
    }
    // Dollar depoziti: ən yüksək faiz — 10 000 $ bir ildə vergidən sonra nə qazandırır
    const usdDep = B.map((b) => {
      const r = (b.deposits || []).filter((d) => d.cur === "USD").map((d) => (d.end != null ? d.end : d.monthly)).filter((v) => v != null);
      return r.length ? { bank: b.name, rate: Math.max(...r) } : null;
    }).filter(Boolean);
    if (usdDep.length > 1) {
      const top = usdDep.reduce((a, b) => (b.rate > a.rate ? b : a));
      list.push({ ico: "💵", t: "Ən sərfəli dollar depoziti", big: `${top.rate}% illik`,
        s: `${bankName(top.bank)}: 10 000 $ bir ildə vergidən sonra +${num0(100 * top.rate * 0.9)} $ qazandırır.`,
        cta: "Depozit hesabla", href: "#deposit",
        fill: () => { setVal("depAmount", 10000); setVal("depCur", "USD"); check("depEnd"); fire("depAmount"); },
        focus: firstRow("depBody") });
    }
    // Hədiyyəyə hər ikinci klikdə investisiya təklifi çıxır (list[di++ % length] ilə növbələşir)
    const inv = investDeal();
    return inv ? list.flatMap((d) => [inv, d]) : list;
  }

  const card = document.createElement("div");
  card.className = "ny-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Hədiyyəniz — sərfəli təklif");
  card.hidden = true;
  stage.appendChild(card);
  let di = 0, cardTimer = 0, praise = false, cardDeal = null;
  const cardHtml = (deal, head, extra, compact) => `<button type="button" class="ny-card-x" aria-label="Bağla">×</button>
      <span class="ny-card-k">${escH(head || "🎁 Hədiyyəniz — sərfəli təklif")}</span>
      <strong class="ny-card-t"><span aria-hidden="true">${deal.ico}</span> ${escH(deal.t)}</strong>
      <span class="ny-card-big">${escH(deal.big)}</span>
      <span class="ny-card-s">${escH(deal.s)}</span>${deal.rows ? `<span class="ny-card-rows${compact ? " compact" : ""}">${deal.rows.map((r) => `<a class="ny-card-row" href="${escH(r.url)}" target="_blank" rel="noopener nofollow"><b>${escH(r.name)}</b><span>${escH(r.short || "")}</span><i aria-hidden="true">↗</i></a>`).join("")}</span>` : ""}
      <a class="ny-card-cta" href="${deal.href}">${escH(deal.cta)} <span aria-hidden="true">→</span></a>${extra || ""}`;
  // İki kart eyni anda açılmasın: yenisi açılanda köhnə yavaş-yavaş (~1.4 san) solub bağlanır
  function slowClose(el, onStart) {
    if (el.hidden || el._closing) return;
    el._closing = true;
    if (onStart) onStart();
    el.style.transition = "opacity 1.4s ease, transform 1.4s ease";
    el.classList.remove("show");
    clearTimeout(el._slow);
    el._slow = setTimeout(() => { el.hidden = true; el.style.transition = ""; el._closing = false; }, 1500);
  }
  const reviveCard = (el) => { clearTimeout(el._slow); el._closing = false; el.style.transition = ""; };

  function showCard(g, deal, viaKeyboard, head) {
    hush();
    reviveCard(card);
    if (!pcard.hidden) slowClose(pcard, () => clearTimeout(pTimer));
    cardDeal = deal;
    card.innerHTML = cardHtml(deal, head, "", true); // hero daxilində yığcam (banklar qısa düymələr)
    card.hidden = false;
    // Hədiyyənin üstündə (yuxarıda yer çatmırsa — altında); hero-nun kənarına yaxın olanda içəri sürüşür
    const st = stage.getBoundingClientRect(), er = g.getBoundingClientRect(), hb = hero.getBoundingClientRect();
    const cx = er.left - st.left + er.width / 2, cw = card.offsetWidth, ch = card.offsetHeight;
    const left = Math.min(Math.max(8, cx - cw / 2), SW - cw - 8);
    const below = er.top - hb.top < ch + 24;
    card.classList.toggle("below", below);
    card.style.left = `${Math.round(left)}px`;
    card.style.bottom = `${Math.round(below ? st.bottom - er.bottom - 12 - ch : st.bottom - er.top + 12)}px`;
    card.style.setProperty("--tail", `${Math.round(Math.min(cw - 22, Math.max(22, cx - left)))}px`);
    card.classList.remove("show");
    void card.offsetWidth;
    card.classList.add("show");
    sr.textContent = `Hədiyyəniz: ${deal.t} — ${deal.big}. ${deal.s}`;
    if (viaKeyboard) card.querySelector(".ny-card-cta").focus();
    clearTimeout(cardTimer);
    cardTimer = setTimeout(hideCard, 15000);
  }
  function hideCard() {
    clearTimeout(cardTimer);
    if (card.hidden) return;
    card.classList.remove("show");
    setTimeout(() => { if (!card.classList.contains("show")) card.hidden = true; }, 260);
    if (praise) { // 3 hədiyyə açılıb — kart bağlananda Şaxta Baba təşəkkür edir
      praise = false;
      setTimeout(() => { if (animOn) sayNow(santa, { t: "Afərin! 🎅", s: "Siz mənim ən yaxşı köməkçimsiniz" }); }, 500);
    }
  }
  card.addEventListener("click", (e) => {
    if (e.target.closest(".ny-card-cta") && cardDeal) { e.preventDefault(); goToDeal(cardDeal); return; }
    if (e.target.closest(".ny-card-x")) hideCard();
  });

  // Hədiyyədəki təklifə keçid: tab açılır, kalkulyator təklifin rəqəmləri ilə dolur,
  // səhifə nəticəyə (ən sərfəli sətir / xülasə) sürüşür, fokus oraya keçir və qısa müddət qızılı işıqla vurğulanır
  function goToDeal(deal) {
    hideCard();
    hidePageCard();
    if (location.hash !== deal.href) location.hash = deal.href; // tabs.js tabı göstərir
    setTimeout(() => {
      try { if (deal.fill) deal.fill(); } catch (err) { /* forma tapılmasa — yalnız bölməyə keç */ }
      requestAnimationFrame(() => {
        const t = (deal.focus && deal.focus()) || document.querySelector(deal.href);
        if (!t) return;
        // Kiçik hədəf ekranın ortasına; hündür hədəfin (məs. HYS xülasəsi) isə başı ekranın yuxarısına — əsas rəqəm görünsün
        const behavior = reduce.matches ? "auto" : "smooth", tr = t.getBoundingClientRect();
        if (tr.height > window.innerHeight * 0.7) window.scrollTo({ top: window.scrollY + tr.top - 16, behavior });
        else t.scrollIntoView({ behavior, block: "center" });
        if (!t.hasAttribute("tabindex")) t.setAttribute("tabindex", "-1");
        t.focus({ preventScroll: true });
        t.classList.remove("ny-flash");
        void t.offsetWidth;
        t.classList.add("ny-flash");
        setTimeout(() => t.classList.remove("ny-flash"), 2800);
        sr.textContent = `${deal.t}: ${deal.big}. Bölmə açıldı, rəqəmlər dolduruldu.`;
      });
    }, 80);
  }
  card.addEventListener("pointerenter", () => clearTimeout(cardTimer)); // oxuyarkən bağlanmasın
  card.addEventListener("pointerleave", () => { clearTimeout(cardTimer); cardTimer = setTimeout(hideCard, 6000); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hideCard(); hidePageCard(); } });

  /* ---------- Göydə uçan hədiyyə: arabir şara bağlı hədiyyə səmadan keçir — tapıb klikləyən sərfəli təklif qazanır ---------- */
  const BALLOON = (ball, [body, rib]) => `<svg viewBox="0 0 40 78" aria-hidden="true" focusable="false">
      <g class="ny-fly-ball"><ellipse cx="20" cy="16" rx="13" ry="15.5" fill="${ball}"/>
        <ellipse cx="15.5" cy="10" rx="3.4" ry="5" fill="#fff" opacity=".38"/><path d="M17.6 31.2l2.4 2.8 2.4-2.8z" fill="${ball}"/></g>
      <path class="ny-fly-str" d="M20 34c-2.6 5 2.6 8 0 12.5s2.6 7.5 0 11.5" stroke="#e6dfcf" stroke-width="1" fill="none"/>
      <g class="ny-fly-gift"><rect x="9" y="62" width="22" height="15" rx="1.6" fill="${body}"/><rect x="18.7" y="62" width="2.6" height="15" fill="${rib}"/>
        <g class="ny-lid"><rect x="8" y="58" width="24" height="5" rx="1.3" fill="${body}"/><rect x="8" y="58" width="24" height="5" rx="1.3" fill="#000" opacity=".12"/>
          <rect x="18.7" y="58" width="2.6" height="5" fill="${rib}"/>
          <path d="M20 58c-2.4-4-7-3.6-5.4-.6.8 1.2 3.4 1 5.4.6zM20 58c2.4-4 7-3.6 5.4-.6-.8 1.2-3.4 1-5.4.6z" fill="${rib}"/></g></g>
    </svg>`;
  const BALLS = ["#e5654f", "#f29bc0", "#5aa9d6", "#f2c94c", "#7fd1a0"];
  // Göydə eyni anda bir neçə hədiyyə: bəziləri təpələrin arxasından yuxarı qalxır, bəziləri yuxarıdan yanlara keçir
  let found = 0, flyHinted = false;
  let nextFly = performance.now() + rnd(2000, 4000);
  const maxFly = () => (SW < 576 ? 3 : 5);

  function launchBalloon(kind) {
    if (!animOn || flyers.size >= maxFly()) return;
    kind = kind || (Math.random() < 0.6 ? "rise" : "cross");
    const gift = pick(GIFT_COLORS), ball = pick(BALLS.filter((c) => c !== gift[0]));
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ny-fly";
    el.setAttribute("aria-label", "Uçan hədiyyəni tut — içində sərfəli təklif var");
    el.title = "Tutun! İçində sərfəli təklif var";
    el.innerHTML = `<span class="ny-fly-in" style="animation-delay:-${rnd(0, 2.6).toFixed(2)}s">${BALLOON(ball, gift)}</span>`;
    stage.appendChild(el);
    const elH = el.offsetHeight, w = el.offsetWidth;
    let kf, dur;
    if (kind === "cross") { // yuxarıdan, hero kartlarının üstündən yanlara keçir
      const hb = hero.getBoundingClientRect(), board = hero.querySelector(".hero-board");
      const topFree = board ? board.getBoundingClientRect().top - hb.top : H * 0.3;
      const y = Math.max(26, Math.min(rnd(28, Math.max(36, topFree * 0.3)), topFree - elH + 8));
      el.style.bottom = `${Math.round(H - y - elH)}px`;
      const fromLeft = Math.random() < 0.5, from = fromLeft ? -w - 10 : SW + 10, to = fromLeft ? SW + 10 : -w - 10;
      kf = [{ transform: `translate(${from}px, 0)` }, { transform: `translate(${to}px, 0)` }];
      dur = Math.max(12000, (Math.abs(to - from) / rnd(40, 55)) * 1000);
    } else { // təpələrin arxasından qalxıb yellənə-yellənə göyə uçur
      const x0 = rnd(SW * 0.03, Math.max(SW * 0.1, SW - 160 - w)), drift = rnd(16, 38), ph = rnd(0, 6.28);
      const dist = H + 10;
      el.style.bottom = "18px";
      kf = Array.from({ length: 9 }, (_, i) => {
        const q = i / 8;
        return { transform: `translate(${(x0 + Math.sin(ph + q * 6.283) * drift).toFixed(1)}px, ${(-q * dist).toFixed(1)}px)`, opacity: q < 0.07 ? q / 0.07 : 1 };
      });
      dur = (dist / rnd(30, 44)) * 1000;
    }
    const fl = { el, anim: el.animate(kf, { duration: dur, easing: "linear", fill: "forwards" }), hover: false };
    flyers.add(fl);
    if (!live()) fl.anim.pause();
    fl.anim.finished.then(() => dropFlyer(fl), () => {});
    // Siçan, fokus və ya barmaq üstündə — dayanır ki, tutmaq asan olsun
    const pauseFly = (v) => { fl.hover = v; if (fl.anim) (v || !live() ? fl.anim.pause() : fl.anim.play()); };
    el.addEventListener("pointerenter", () => pauseFly(true));
    el.addEventListener("pointerleave", () => pauseFly(false));
    el.addEventListener("pointerdown", () => pauseFly(true));
    el.addEventListener("focus", () => pauseFly(true));
    el.addEventListener("blur", () => pauseFly(false));
    el.addEventListener("click", (e) => catchBalloon(fl, e), { once: true });
    if (!flyHinted && !found) { // ilk dəfə: Qar Qız göyə işarə edir
      flyHinted = true;
      setTimeout(() => {
        if (flyers.has(fl) && animOn && card.hidden) sayNow(maiden, { t: "Göyə baxın! 🎈", s: "Uçan hədiyyələri tutun — içində sərfəli təklif var" });
      }, 2500);
    }
  }
  function dropFlyer(fl) {
    if (!flyers.has(fl)) return;
    flyers.delete(fl);
    fl.el.remove();
  }
  function clearFlyers() {
    flyers.forEach((fl) => fl.el.remove());
    flyers.clear();
  }
  // Şarın partlaması: ağ halqa yayılır, şarın rəngində qırıntılar səpilir
  function popBurst(fl) {
    const ballG = fl.el.querySelector(".ny-fly-ball") || fl.el, ball = ballG.querySelector("ellipse");
    const col = ball ? ball.getAttribute("fill") : "#e5654f";
    const st = stage.getBoundingClientRect(), br = ballG.getBoundingClientRect();
    const cx = br.left - st.left + br.width / 2, cy = st.bottom - (br.top + br.height / 2);
    const ring = document.createElement("span");
    ring.className = "ny-pop-ring";
    ring.setAttribute("aria-hidden", "true");
    ring.style.cssText = `left:${cx.toFixed(0)}px;bottom:${cy.toFixed(0)}px`;
    stage.appendChild(ring);
    setTimeout(() => ring.remove(), 600);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283 + rnd(-0.2, 0.2), d = rnd(22, 48);
      const b = document.createElement("span");
      b.className = "ny-pop-bit";
      b.setAttribute("aria-hidden", "true");
      b.style.cssText = `left:${cx.toFixed(0)}px;bottom:${cy.toFixed(0)}px;background:${i % 3 ? col : "#ffffff"};`
        + `--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px;--r:${rnd(-200, 200).toFixed(0)}deg`;
      stage.appendChild(b);
      setTimeout(() => b.remove(), 800);
    }
  }
  function catchBalloon(fl, e) {
    if (!flyers.has(fl) || !fl.anim) return;
    const at = getComputedStyle(fl.el).transform; // olduğu yerdə dayansın, sonra yavaşca sönsün
    fl.anim.cancel();
    fl.anim = null;
    fl.el.style.transform = at;
    popBurst(fl); // əvvəlcə partlama görünsün
    fl.el.classList.add("open"); // şar partlayır, qutunun qapağı açılır
    const box = fl.el.querySelector(".ny-fly-gift");
    confetti(box);
    found += 1;
    const list = deals();
    const head = found > 1 ? `🎈 Yenə tapdınız! (${found}) — sərfəli təklif` : "🎈 Uçan hədiyyəni tapdınız! — sərfəli təklif";
    // Kart bütün şarın (şar + ip + qutu) üstündə açılır — partlama kartın altında görünür; yuxarıda yer yoxdursa şarın altında.
    // Bir az gecikmə ilə: əvvəl partlama, sonra kart
    const anchor = fl.el.querySelector("svg") || box, kb = e && e.detail === 0;
    if (list.length) {
      const deal = list[di++ % list.length];
      setTimeout(() => showCard(anchor, deal, kb, head), 280);
    }
    setTimeout(() => {
      fl.el.classList.add("gone");
      setTimeout(() => dropFlyer(fl), 400);
    }, 1400);
  }
  setInterval(() => { // hər 3.5–6.5 saniyədən bir yeni hədiyyə (eyni anda ən çox 5, mobildə 3)
    if (!live() || performance.now() < nextFly) return;
    launchBalloon();
    nextFly = performance.now() + rnd(3500, 6500);
  }, 500);

  function openGift(g, e) {
    g.classList.add("open");
    confetti(g);
    const er = g.getBoundingClientRect(), gx = er.left - stage.getBoundingClientRect().left + er.width / 2;
    walkers.forEach((w) => w.classList.remove(...MOODS));
    walkers.forEach((w) => w.classList.add(xOf(w) + w.offsetWidth / 2 < gx ? "look-r" : "look-l")); // hamı hədiyyəyə baxır
    setTimeout(() => walkers.forEach((w) => w.classList.remove("look-l", "look-r")), 4000);
    const list = deals();
    if (list.length) { // əvvəl konfeti, sonra kart; klaviatura ilə açılıbsa fokus karta
      const deal = list[di++ % list.length], kb = e && e.detail === 0;
      setTimeout(() => showCard(g, deal, kb), 260);
    }
    else { // məlumat hələ yüklənməyibsə — təbrik
      const tok = {};
      sayTok = tok;
      const msg = nextSurprise();
      place(g, msg);
      sr.textContent = plain(msg);
      setTimeout(() => { if (sayTok === tok) hush(); }, 4200);
    }
    setTimeout(() => removeGift(g), 1500);
    if (++opened === 3) praise = true;
  }

  /* ---------- Ardıcıllıq: gəlir → növbə ilə danışır → gedir → bir az sonra yenə ---------- */
  async function loop() {
    const g = ++gen;
    while (g === gen) {
      setX(santa, -santa.offsetWidth - 30);
      setX(maiden, -maiden.offsetWidth - 110);
      if (!(await wait(900, g))) return;
      entering = true; // gələrkən hədiyyə qoyur
      dropAt = 0;
      const came = await Promise.all([walk(santa, rest.santa, g), walk(maiden, rest.maiden, g)]);
      entering = false;
      if (came.includes(false) || !(await wait(600, g))) return;
      if (!(await say(santa, nextSanta(), 4800, g)) || !(await wait(400, g))) return;
      const line = nextMaiden();
      if (line.snow) wait(1100, g).then((go) => { if (go) { sparkle(maiden); burst(70); } });
      if (!(await say(maiden, line, 4200, g)) || !(await wait(1500, g))) return;
      const went = await Promise.all([walk(santa, SW + 30, g), walk(maiden, SW + 30, g)]);
      if (went.includes(false) || !(await wait(7000, g))) return;
    }
  }

  // Dayandırılıb: personajlar yolkanın yanında sakit dayanır
  function placeStill() {
    gen++;
    anims.forEach((a) => a.cancel());
    anims.clear();
    walkers.forEach((w) => w.classList.remove("walking"));
    setX(santa, rest.santa);
    setX(maiden, rest.maiden);
  }

  /* ---------- 5. Səhifə fonunda qar (kartların arxasında) ---------- */
  const page = document.createElement("canvas");
  page.className = "ny-page-snow";
  page.setAttribute("aria-hidden", "true");
  document.body.prepend(page);
  const pctx = page.getContext("2d");
  const darkMq = mq("(prefers-color-scheme: dark)");
  const isDark = () => root.dataset.theme === "dark" || (root.dataset.theme !== "light" && darkMq.matches);
  let PW = 0, PH = 0, pflakes = [], pRunning = false, pRaf = 0, pLast = 0;
  let wind = 0, windTo = 0, gustAt = 0, sprites = [], dotColor = "#749eb0";

  // Altıqollu qar dənəciyi — bir dəfə kiçik kətana çəkilir, sonra fırladılaraq köçürülür (sürətli)
  function makeSprites() {
    const dark = isDark();
    dotColor = dark ? "#ffffff" : "#749eb0";
    const col = dark ? "rgba(255,255,255,.8)" : "rgba(104,148,168,.75)";
    sprites = [10, 15, 21].map((s) => {
      const c = document.createElement("canvas");
      c.width = c.height = s * 2;
      const x = c.getContext("2d");
      x.scale(2, 2);
      x.translate(s / 2, s / 2);
      x.strokeStyle = col;
      x.lineWidth = Math.max(1, s / 14);
      x.lineCap = "round";
      const R = s / 2 - 1;
      for (let i = 0; i < 6; i++) {
        x.beginPath();
        x.moveTo(0, 0); x.lineTo(0, -R);
        x.moveTo(0, -R * 0.55); x.lineTo(-R * 0.26, -R * 0.8);
        x.moveTo(0, -R * 0.55); x.lineTo(R * 0.26, -R * 0.8);
        x.stroke();
        x.rotate(Math.PI / 3);
      }
      return { c, s };
    });
  }
  /* Bayram əşyaları (rəngi temadan asılı deyil): ₼ sikkə ("pul yağışı"), hədiyyə, ulduz, yolka oyuncağı, naringi */
  const sprite = (s, draw) => {
    const c = document.createElement("canvas");
    c.width = c.height = s * 2;
    const x = c.getContext("2d");
    x.scale(2, 2);
    draw(x, s);
    return { c, s };
  };
  function drawCoin(x, s) {
    const c = s / 2, r = s / 2 - 0.8;
    const g = x.createRadialGradient(c - r * 0.35, c - r * 0.35, 1, c, c, r);
    g.addColorStop(0, "#fff1b8"); g.addColorStop(0.55, "#f2c94c"); g.addColorStop(1, "#c4952b");
    x.fillStyle = g;
    x.beginPath(); x.arc(c, c, r, 0, 6.2832); x.fill();
    x.strokeStyle = "rgba(150,105,20,.6)"; x.lineWidth = 0.8;
    x.beginPath(); x.arc(c, c, r - 1.8, 0, 6.2832); x.stroke();
    x.fillStyle = "#8a5d10"; x.font = `700 ${Math.round(s * 0.56)}px Onest, system-ui, sans-serif`;
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("₼", c, c + 0.6);
  }
  function drawGift(x, s, [body, rib]) {
    x.fillStyle = body; x.fillRect(2, s * 0.42, s - 4, s * 0.55);
    x.fillRect(1, s * 0.3, s - 2, s * 0.16);
    x.fillStyle = "rgba(0,0,0,.12)"; x.fillRect(1, s * 0.3, s - 2, s * 0.16);
    x.fillStyle = rib; x.fillRect(s / 2 - 1.1, s * 0.3, 2.2, s * 0.67);
    [[-2.3, -0.5], [2.3, 0.5]].forEach(([dx, a]) => { x.beginPath(); x.ellipse(s / 2 + dx, s * 0.24, 2.4, 1.5, a, 0, 6.2832); x.fill(); });
  }
  function drawStar(x, s) {
    const c = s / 2, R = s / 2 - 1.5, r = R * 0.45;
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r : R;
      x.lineTo(c + Math.cos(a) * d, c + Math.sin(a) * d);
    }
    x.closePath();
    x.shadowColor = "rgba(242,201,76,.85)"; x.shadowBlur = 3;
    x.fillStyle = "#f2c94c"; x.fill();
  }
  function drawBall(x, s, col) {
    const c = s / 2, r = s / 2 - 2.4, cy = c + 1.4;
    x.strokeStyle = "#9aa39d"; x.lineWidth = 0.8;
    x.beginPath(); x.moveTo(c, 0); x.lineTo(c, cy - r - 1.6); x.stroke();
    x.fillStyle = "#c9c2ad"; x.fillRect(c - 1.6, cy - r - 2.1, 3.2, 2.3);
    const g = x.createRadialGradient(c - r * 0.35, cy - r * 0.35, 0.5, c, cy, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.28, col); g.addColorStop(1, col);
    x.fillStyle = g;
    x.beginPath(); x.arc(c, cy, r, 0, 6.2832); x.fill();
    x.fillStyle = "rgba(0,0,0,.14)";
    x.beginPath(); x.arc(c, cy, r, 0.25, Math.PI - 0.25); x.fill();
  }
  function drawMandarin(x, s) {
    const c = s / 2, r = s / 2 - 1.8, cy = c + 0.8;
    const g = x.createRadialGradient(c - r * 0.35, cy - r * 0.35, 0.5, c, cy, r);
    g.addColorStop(0, "#ffd08a"); g.addColorStop(0.5, "#f59a2f"); g.addColorStop(1, "#d9761c");
    x.fillStyle = g;
    x.beginPath(); x.ellipse(c, cy, r, r * 0.92, 0, 0, 6.2832); x.fill();
    x.fillStyle = "#3aa36c";
    x.beginPath(); x.ellipse(c + 2.5, cy - r + 0.5, 2.7, 1.2, -0.5, 0, 6.2832); x.fill();
    x.fillStyle = "#6b4a33";
    x.beginPath(); x.arc(c, cy - r + 0.8, 0.9, 0, 6.2832); x.fill();
  }
  const coins = () => [sprite(18, drawCoin), sprite(14, drawCoin)];
  const FESTIVE = {
    coin: coins(),
    gift: GIFT_COLORS.slice(0, 4).map((col) => sprite(17, (x, s) => drawGift(x, s, col))),
    star: [sprite(16, drawStar), sprite(12, drawStar)],
    ball: ["#e5654f", "#5aa9d6", "#f2c94c", "#f29bc0"].map((col) => sprite(16, (x, s) => drawBall(x, s, col))),
    mandarin: [sprite(17, drawMandarin)],
  };
  // ₼ işarəsi saytın şrifti yükləndikdən sonra yenidən çəkilsin
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      FESTIVE.coin = coins();
      for (const f of pflakes) if (f.kind === "coin") f.sp = pick(FESTIVE.coin);
    });
  }

  // Fon: əsasən qar, arabir bayram əşyaları (cəmi ~23%)
  const KINDS = [["flake", 0.2], ["coin", 0.08], ["gift", 0.1], ["star", 0.04], ["ball", 0.04], ["mandarin", 0.03]];
  const kindOf = () => {
    let r = Math.random();
    for (const [k, p] of KINDS) if ((r -= p) < 0) return k;
    return "dot";
  };
  const pflake = (fromTop) => {
    const kind = kindOf(), festive = kind !== "dot" && kind !== "flake";
    return {
      kind,
      x: rnd(0, PW), y: fromTop ? rnd(-30, -5) : rnd(0, PH),
      sp: kind === "flake" ? pick(sprites) : festive ? pick(FESTIVE[kind]) : null,
      r: rnd(1, 2.6),
      vy: festive ? rnd(0.45, 0.8) : kind === "flake" ? rnd(0.35, 0.7) : rnd(0.25, 0.6),
      a: rnd(0, 6.28), va: rnd(0.004, 0.015), amp: rnd(0.2, 0.6),
      rot: festive ? rnd(-0.4, 0.4) : rnd(0, 6.28), vr: kind === "ball" ? 0 : rnd(-0.012, 0.012),
      ph: rnd(0, 6.28), vp: kind === "coin" ? rnd(0.05, 0.09) : rnd(0.03, 0.06), // sikkə fırlanır, ulduz parıldayır, oyuncaq yellənir
      o: festive ? rnd(0.8, 1) : rnd(0.45, 0.9),
    };
  };
  function pdraw() {
    pctx.clearRect(0, 0, PW, PH);
    pctx.fillStyle = dotColor;
    for (const f of pflakes) {
      if (f.kind === "dot") {
        pctx.globalAlpha = f.o;
        pctx.beginPath();
        pctx.arc(f.x, f.y, f.r, 0, 6.2832);
        pctx.fill();
        continue;
      }
      const s = f.sp.s;
      pctx.globalAlpha = f.kind === "star" ? f.o * (0.55 + 0.45 * Math.sin(f.ph)) : f.o;
      pctx.save();
      pctx.translate(f.x, f.y);
      if (f.kind === "ball") { // ipindən asılıb yellənir
        pctx.translate(0, -s / 2);
        pctx.rotate(0.35 * Math.sin(f.ph));
        pctx.translate(0, s / 2);
      } else pctx.rotate(f.rot);
      if (f.kind === "coin") pctx.scale(Math.max(0.12, Math.abs(Math.cos(f.ph))), 1); // fırlanan sikkə
      pctx.drawImage(f.sp.c, -s / 2, -s / 2, s, s);
      pctx.restore();
    }
    pctx.globalAlpha = 1;
  }
  function pframe(t) {
    const dt = Math.min(3, (t - pLast) / 16.7 || 1);
    pLast = t;
    if (t > gustAt) { // arabir yüngül külək, sonra yenə sakit
      windTo = Math.random() < 0.45 ? rnd(-0.9, 0.9) : rnd(-0.1, 0.2);
      gustAt = t + rnd(5000, 12000);
    }
    wind += (windTo - wind) * 0.01 * dt;
    for (const f of pflakes) {
      f.a += f.va * dt;
      f.y += f.vy * dt;
      f.x += (Math.sin(f.a) * f.amp + wind) * dt;
      f.rot += f.vr * dt;
      f.ph += f.vp * dt;
      if (f.y > PH + 20) Object.assign(f, pflake(true));
      if (f.x < -20) f.x = PW + 20;
      else if (f.x > PW + 20) f.x = -20;
    }
    pdraw();
    pRaf = requestAnimationFrame(pframe);
  }
  function presize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    PW = window.innerWidth;
    PH = window.innerHeight;
    page.width = Math.round(PW * dpr);
    page.height = Math.round(PH * dpr);
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = Math.max(28, Math.min(100, Math.round((PW * PH) / 13000)));
    while (pflakes.length < want) pflakes.push(pflake(false));
    pflakes.length = want;
    pdraw();
  }
  function syncPage() {
    page.hidden = !animOn;
    const run = animOn && !document.hidden;
    if (run && !pRunning) {
      pRunning = true;
      pLast = performance.now();
      pRaf = requestAnimationFrame(pframe);
    } else if (!run && pRunning) {
      pRunning = false;
      cancelAnimationFrame(pRaf);
    }
  }
  function retheme() { // tema dəyişəndə qarın rəngi
    makeSprites();
    for (const f of pflakes) if (f.kind === "flake") f.sp = pick(sprites);
    pdraw();
  }
  makeSprites();
  presize();
  window.addEventListener("resize", presize);
  if (darkMq.addEventListener) darkMq.addEventListener("change", retheme);
  new MutationObserver(retheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---------- Fondakı bayram əşyalarını tutmaq: boş sahədə görünən hədiyyə, sikkə, ulduz, oyuncaq və ya naringiyə klik —
     konfeti və sərfəli təklif kartı. Kartların, panellərin, keçid və düymələrin üstündə klik adi qaydada işləyir ---------- */
  const CATCH = { gift: "🎁 Hədiyyəni tutdunuz!", coin: "🪙 Sikkəni tutdunuz!", star: "⭐ Ulduzu tutdunuz!", ball: "🎄 Oyuncağı tutdunuz!", mandarin: "🍊 Naringini tutdunuz!" };
  const clearBg = (c) => !c || c === "transparent" || /rgba?\([^)]*,\s*0(\.0+)?\)$/.test(c);
  // Klik yeri boşdursa (fon görünür): hədəf və valideynləri şəffafdır və interaktiv element deyil
  function openSpot(target) {
    for (let el = target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.matches("a, button, input, select, textarea, label, summary, [role='button'], [contenteditable]")) return false;
      const cs = getComputedStyle(el);
      if (cs.backgroundImage !== "none" || !clearBg(cs.backgroundColor)) return false;
    }
    return true;
  }
  function bgItemAt(x, y) {
    let best = null, bd = 24 * 24;
    for (const f of pflakes) {
      if (!CATCH[f.kind]) continue;
      const d = (f.x - x) ** 2 + (f.y - y) ** 2;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }
  const fxl = document.createElement("div"); // səhifə səviyyəsində konfeti qatı
  fxl.className = "ny-fxl";
  fxl.setAttribute("aria-hidden", "true");
  document.body.appendChild(fxl);
  function confettiAt(x, y) {
    for (let i = 0; i < 26; i++) {
      const p = document.createElement("span");
      p.className = "ny-confetti";
      p.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;background:${COLORS[i % COLORS.length]};`
        + `--dx:${rnd(-70, 70).toFixed(0)}px;--dy:${rnd(40, 105).toFixed(0)}px;--r:${rnd(-360, 360).toFixed(0)}deg;--d:${rnd(0, 0.12).toFixed(2)}s`;
      fxl.appendChild(p);
      setTimeout(() => p.remove(), 1600);
    }
  }
  const pcard = document.createElement("div"); // fondakı hədiyyənin kartı — klik edilən yerin yanında
  pcard.className = "ny-card ny-card-page";
  pcard.setAttribute("role", "dialog");
  pcard.setAttribute("aria-label", "Hədiyyəniz — sərfəli təklif");
  pcard.hidden = true;
  document.body.appendChild(pcard);
  let pDeal = null, pTimer = 0, pScrollY = 0;
  function showPageCard(x, y, deal, head, extra) {
    reviveCard(pcard);
    if (!card.hidden) slowClose(card, () => clearTimeout(cardTimer));
    pDeal = deal;
    pcard.innerHTML = cardHtml(deal, head, extra);
    pcard.hidden = false;
    const cw = pcard.offsetWidth, ch = pcard.offsetHeight;
    const left = Math.min(Math.max(8, x - cw / 2), window.innerWidth - cw - 8);
    const below = y - ch - 18 < 8; // yuxarıda yer yoxdursa — altında
    pcard.classList.toggle("below", below);
    pcard.style.left = `${Math.round(left)}px`;
    pcard.style.top = `${Math.round(below ? y + 18 : y - ch - 18)}px`;
    pcard.style.setProperty("--tail", `${Math.round(Math.min(cw - 22, Math.max(22, x - left)))}px`);
    pcard.classList.remove("show");
    void pcard.offsetWidth;
    pcard.classList.add("show");
    sr.textContent = `Hədiyyəniz: ${deal.t} — ${deal.big}. ${deal.s}`;
    pScrollY = window.scrollY;
    clearTimeout(pTimer);
    pTimer = setTimeout(hidePageCard, 15000);
  }
  function hidePageCard() {
    clearTimeout(pTimer);
    if (pcard.hidden) return;
    pcard.classList.remove("show");
    setTimeout(() => { if (!pcard.classList.contains("show")) pcard.hidden = true; }, 260);
  }
  pcard.addEventListener("click", (e) => {
    if (e.target.closest(".ny-card-cta") && pDeal) { e.preventDefault(); goToDeal(pDeal); return; }
    if (e.target.closest(".ny-card-off")) { try { localStorage.setItem("nyOfferOff", "1"); } catch (err) { /* yaddaş bağlıdır */ } hidePageCard(); return; }
    if (e.target.closest(".ny-card-x")) hidePageCard();
  });
  pcard.addEventListener("pointerenter", () => clearTimeout(pTimer));
  pcard.addEventListener("pointerleave", () => { clearTimeout(pTimer); pTimer = setTimeout(hidePageCard, 6000); });
  window.addEventListener("scroll", () => { if (!pcard.hidden && Math.abs(window.scrollY - pScrollY) > 120) hidePageCard(); }, { passive: true });

  document.addEventListener("click", (e) => {
    if (!animOn || page.hidden) return;
    const f = bgItemAt(e.clientX, e.clientY);
    if (!f || !openSpot(e.target)) return;
    const head = `${CATCH[f.kind]} — sərfəli təklif`;
    Object.assign(f, pflake(true)); // tutuldu — yuxarıdan yenisi düşür
    confettiAt(e.clientX, e.clientY);
    found += 1;
    const list = deals();
    if (list.length) showPageCard(e.clientX, e.clientY, list[di++ % list.length], head);
  });
  // Tutula bilən əşyanın üstündə kursor əl işarəsinə çevrilir. Əşyanın üstündə ~0.5 san dayansanız (siçanlı cihazlarda),
  // investisiya platforması təklifi hədiyyə kimi özü açılır: 25 saniyədə bir dəfədən çox yox, kartda "Bir daha göstərmə" var
  const canHover = window.matchMedia("(hover: hover)").matches;
  const offerOff = () => { try { return localStorage.getItem("nyOfferOff") === "1"; } catch (e) { return false; } };
  let hov = 0, dwell = 0, dwellItem = null, lastOffer = 0, offerIdx = 0, mx = -1, my = -1;
  /* Böyük şar: siçan fondakı əşyaya yaxınlaşanda aşağıdan yavaş-yavaş qalxır (siçan üstünə gələndə dayanır); tutanda partlayır və investisiya təklifi açılır */
  let pBalloon = null;
  function clearPBalloon() { if (pBalloon) { try { pBalloon.anim.cancel(); } catch (e) { /* artıq bitib */ } pBalloon.el.remove(); pBalloon = null; } }
  function pageBalloon(x, y) {
    const deal = investDeal();
    if (!deal || pBalloon) return;
    const gift = pick(GIFT_COLORS), ball = pick(BALLS.filter((c) => c !== gift[0]));
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ny-fly ny-pballoon";
    el.setAttribute("aria-label", "Səhmə yatırım təklifi — tutun");
    el.title = "Sizin üçün təklif — tutun";
    el.innerHTML = `<span class="ny-fly-in">${BALLOON(ball, gift)}</span>`;
    document.body.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    const x0 = Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8);
    const y0 = Math.min(y + 240, window.innerHeight + 20); // siçanın altından başlayır, ekranın aşağısından çox kənarda deyil
    const y1 = -h - 40, dur = ((y0 - y1) / 42) * 1000; // ~42 px/san — yavaş
    const anim = el.animate([
      { transform: `translate(${x0}px, ${y0}px)`, opacity: 0 }, { transform: `translate(${x0 + rnd(-24, 24)}px, ${y0 - 60}px)`, opacity: 1, offset: 0.06 },
      { transform: `translate(${x0 + rnd(-40, 40)}px, ${y1}px)`, opacity: 1 }], { duration: dur, easing: "linear", fill: "forwards" });
    const me = { el, anim };
    pBalloon = me;
    anim.finished.then(() => { if (pBalloon === me) clearPBalloon(); }, () => {});
    el.addEventListener("pointerenter", () => anim.pause());
    el.addEventListener("pointerleave", () => { if (animOn) anim.play(); });
    el.addEventListener("focus", () => anim.pause());
    el.addEventListener("click", (e) => {
      const r = el.querySelector("svg").getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 3;
      clearPBalloon();
      popPage(cx, cy);
      confettiAt(cx, cy);
      showPageCard(cx, cy + 10, deal, "🎈 Sizin üçün təklif — səhmə yatırım", '<button type="button" class="ny-card-off">Bir daha göstərmə</button>');
    }, { once: true });
  }
  function popPage(cx, cy) { // partlama: ağ halqa və qırıntılar (səhifə səviyyəsində)
    const ring = document.createElement("span");
    ring.className = "ny-pop-ring ny-pop-page";
    ring.style.cssText = `left:${cx.toFixed(0)}px;top:${cy.toFixed(0)}px`;
    fxl.appendChild(ring);
    setTimeout(() => ring.remove(), 600);
  }
  function offerAt(f, x, y) {
    dwell = 0; dwellItem = null;
    if ((f.x - mx) ** 2 + (f.y - my) ** 2 > 80 * 80) return; // kursor əşyadan ayrılıb (yavaş düşən əşya hələ yaxın sayılır)
    if (!animOn || page.hidden || !pcard.hidden || !card.hidden || pBalloon || offerOff() || Date.now() - lastOffer < 25000) return;
    if (!investDeal()) return;
    lastOffer = Date.now();
    pageBalloon(x, y);
  }
  document.addEventListener("mousemove", (e) => {
    if (hov) return;
    const { clientX: x, clientY: y, target } = e;
    mx = x; my = y;
    hov = requestAnimationFrame(() => {
      hov = 0;
      const f = animOn && !page.hidden && openSpot(target) ? bgItemAt(x, y) : null;
      document.body.classList.toggle("ny-grab", !!f);
      if (!canHover) return;
      if (!f) { clearTimeout(dwell); dwell = 0; dwellItem = null; return; }
      if (dwellItem !== f) { clearTimeout(dwell); dwellItem = f; dwell = setTimeout(() => offerAt(f, x, y), 500); }
    });
  }, { passive: true });

  /* ---------- İdarə və hadisələr ---------- */
  function sync() {
    root.classList.toggle("ny-still", !animOn);
    syncSnow();
    syncWalk();
    syncPage();
  }

  // Animasiya açarı dəyişdi (site.json, Motion.set(true|false) və ya ⏸) — dərhal tətbiq et
  document.addEventListener("motion:change", (e) => {
    if (e.detail.on === animOn) return;
    animOn = e.detail.on;
    if (animOn) loop();
    else { placeStill(); clearBurst(); hush(); clearGifts(); hideCard(); hidePageCard(); clearTimeout(dwell); dwell = 0; dwellItem = null; clearPBalloon(); document.body.classList.remove("ny-grab"); clearFlyers(); sky = []; entering = false; } // bağlı — hər şey dərhal dayanır
    sync();
  });

  santa.addEventListener("click", () => sayNow(santa, nextSanta()));
  maiden.addEventListener("click", () => { sayNow(maiden, { t: "Qar yağsın! ❄" }); sparkle(maiden); burst(90); });
  walkers.forEach((el) => {
    const on = () => { hold++; syncWalk(); };
    const off = () => { hold = Math.max(0, hold - 1); syncWalk(); };
    el.addEventListener("pointerenter", on);
    el.addEventListener("pointerleave", off);
    el.addEventListener("focus", on);
    el.addEventListener("blur", off);
  });

  document.addEventListener("visibilitychange", () => { syncSnow(); syncWalk(); syncPage(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      root.classList.toggle("ny-off", !inView);
      syncSnow();
      syncWalk();
    }).observe(hero);
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = hero.clientWidth;
    H = hero.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Sahəyə görə qar: telefonda az, masaüstündə çox
    const want = Math.max(18, Math.min(90, Math.round((W * H) / 8000)));
    const base = flakes.filter((f) => !f.tmp);
    while (base.length < want) base.push(flake(false));
    base.length = want;
    flakes = base.concat(flakes.filter((f) => f.tmp));
    for (const f of flakes) {
      if (f.x > W) f.x = rnd(0, W);
      if (f.y > H) f.y = rnd(0, H);
    }
    drawGarland();
    paint();
    if (layoutStage()) { // en xeyli dəyişdi (məs. telefon çevrildi) — səhnə yenidən başlasın
      hush();
      if (animOn) loop();
      else placeStill();
    }
  }

  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(hero);
  else window.addEventListener("resize", resize);
  resize();
  sync();
})();
