(function () {
  "use strict";

  /* =========================================================
     BAYRAM SƏHNƏLƏRİ — Yeni il səhnəsi kimi, HƏR BAYRAMIN ÖZ MƏNASINA uyğun.
     holidays.js bayram günü hero-ya "hd-theme hd-t-<ton>" və data-hd-key="<açar>" verir; bu fayl açara görə:
       yanvar20     Ümumxalq Hüzn Günü   — şam, qərənfil yığını, yavaş düşən qırmızı ləçəklər (xalq qərənfil düzdü)
       xocali       Xocalı               — sıra ilə bir-bir yanan anım şamları, qərənfil
       anim27       Anım Günü            — əbədi məşəl (Şəhidlər xiyabanı), qərənfillər
       qadin        8 Mart               — lalə buketi, düşən ləçəklər, qalxan ürəklər
       novruz       Novruz               — xonça, səməni, tonqal (qığılcımlar), ləçək və yarpaqlar
       qelebe       9 May (1945)         — dəfnə çələngli "1945" lövhəsi, qərənfillər, sakit salyut
       musteqillik  28 May (1918)        — dalğalanan bayraq, "1918" lenti, üçrəngli konfetti
       qurtulus     15 İyun              — üfüqdən çıxan günəş, fırlanan şüalar, uçan quşlar
       ordu         26 İyun              — bayraq, üçrəngli tüstü izi ilə təyyarə paradı
       berpa        18 Oktyabr           — bayraq dirəyə qaldırılır (müstəqilliyin bərpası), sonra konfetti
       zefer        8 Noyabr             — Şuşa dağları, zirvədə bayraq, Xarıbülbül çiçəkləri, qızılı salyut
       bayraq       9 Noyabr             — böyük bayraq, üçrəngli bayraqcıq girlyandı, konfetti
       konstitusiya 12 Noyabr (1995)     — açıq kitab, vərəqlənən səhifə, qızılı parıltılar
       ramazan      Ramazan bayramı      — yellənən fənərlər, hilal, parıldayan ulduzlar
       qurban       Qurban bayramı       — otlayan quzu, təpələr, hilal
     (dircelis və hemreylik Yeni il mövsümünə düşür — həmin günlər hero Yeni il səhnəsidir, yalnız kart göstərilir.)
     Anım günlərində salyut, konfetti, ürək yoxdur. Bütün çəkilişlər öz sadə SVG-mizdir.
     Ümumi animasiya açarına tabedir (motion.js: Motion.on, "motion:change"), hero görünməyəndə və tab gizli olanda dayanır.
     ========================================================= */

  const hero = document.querySelector(".hero");
  if (!hero || !hero.classList.contains("hd-theme")) return;
  const key = hero.getAttribute("data-hd-key");
  const tone = (/\bhd-t-(\w+)/.exec(hero.className) || [])[1];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  let animOn = window.Motion ? window.Motion.on : !reduce.matches;
  let inView = true;
  let uid = 0;

  /* ---------- Ortaq çəkiliş parçaları ---------- */
  const TRI = ["#00b5e2", "#ef3340", "#509e2f"];

  function star8(cx, cy, R, r) {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i - Math.PI / 2, rr = i % 2 ? r : R;
      pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
    }
    return pts.join(" ");
  }

  // Əsgər aktyoru (sağa baxır, ayaqları (x, y)-dədir). march: soldan addımlayıb gəlir, sonra salam verir;
  // march=false: dərhal salam verir. flag: əlində bayraq.
  function soldier(x, y, s = 1, { march = true, flag = true, delay = 0 } = {}) {
    const n = ++uid, C = `url(#hdC${n})`, SH = `url(#hdS${n})`, SKIN = "#d9a77f";
    const leg = (cls, dark) => `<g class="hd-leg ${cls}">
        <path d="M-4.2 -29 h7.6 l-.8 23.5 h-5.8z" fill="${C}"/><path d="M-4.2 -29 h7.6 l-.8 23.5 h-5.8z" fill="#000" opacity="${dark ? .28 : .06}"/>
        <path d="M-3.8 -6.5 h6.6 l.5 3 h4.6 q1.9 .3 1.9 2.3 v1.2 h-13.6z" fill="#2a241c"/><path d="M-3.8 -.6 h13.6" stroke="#14110d" stroke-width="1.2"/>
      </g>`;
    const arm = (cls, dark, patch) => `<g class="${cls}">
        <path d="M-1 -47.5 h5.6 l-.5 15.5 h-4.7z" fill="${C}"/><path d="M-1 -47.5 h5.6 l-.5 15.5 h-4.7z" fill="#000" opacity="${dark ? .28 : 0}"/>
        <rect x="-.8" y="-33" width="5" height="2" fill="#3a4420"/><circle cx="1.6" cy="-29.6" r="2.3" fill="${SKIN}"/>
        ${patch ? `<g transform="translate(.2 -45.5)"><rect width="3.6" height="1.6" fill="${TRI[0]}"/><rect y="1.6" width="3.6" height="1.6" fill="${TRI[1]}"/><rect y="3.2" width="3.6" height="1.6" fill="${TRI[2]}"/></g>` : ""}
      </g>`;
    const st = delay ? ` style="--d:${delay}s"` : "";
    return `<g transform="translate(${x} ${y}) scale(${s})"><defs>
        <pattern id="hdC${n}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#5d6b34"/><path d="M1 2 q3 -2 5 1 q-2 3 -5 1z" fill="#3e4a22"/><path d="M7 7 q3 -1 4 2 q-3 2 -5 0z" fill="#7d8448"/><path d="M2 8 q2 -1 3.5 1 q-1 2 -3.5 0z" fill="#2e381b"/><path d="M8 1 q2 0 2.5 2 q-2 1 -3 -.5z" fill="#8a7a4a"/></pattern>
        <linearGradient id="hdS${n}" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".3"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient>
      </defs><g class="hd-sol${march ? " hd-march" : " now"}"${st}>
      <ellipse class="hd-shadow" cx="2" cy="0" rx="12" ry="2.6" fill="#000" opacity=".2"/>
      <g class="hd-body">
      ${leg("b", 1)}
      ${flag ? `<path d="M-7 -20 V-90" stroke="#5a4a30" stroke-width="2.2"/><circle cx="-7" cy="-91" r="2" fill="#d4a634"/>${flagCloth(-6, -89, 32, 19)}`
             : `<g transform="rotate(-28 -4 -40)"><rect x="-6" y="-66" width="2.4" height="36" rx="1" fill="#26261f"/><rect x="-6.6" y="-42" width="3.6" height="13" rx="1.2" fill="#5a3f26"/><rect x="-6.2" y="-54" width="3" height="5" fill="#26261f"/></g>`}
      ${arm(flag ? "" : "hd-barm", 1)}
      <path d="M-7.2 -49.5 q7.2 -3 14 0 l1.4 21.5 h-16.6z" fill="${C}"/><path d="M-7.2 -49.5 q7.2 -3 14 0 l1.4 21.5 h-16.6z" fill="${SH}"/>
      <path d="M1.5 -44 h4.4 v5 h-4.4z" fill="#000" opacity=".18"/><path d="M1.3 -44.6 h4.8 l-.4 1.8 h-4z" fill="#3a4420"/>
      <rect x="-7.6" y="-31.5" width="16.4" height="3.4" fill="#3b3020"/><rect x="-.6" y="-31.5" width="3.4" height="3.4" fill="#b8962e"/>
      ${leg("a", 0)}
      <rect x="-1.2" y="-52" width="4.4" height="4" fill="${SKIN}"/><rect x="-1.2" y="-52" width="4.4" height="4" fill="#000" opacity=".15"/>
      <path d="M-3.8 -55.5 a5.6 5.8 0 0 1 10.2 -2.6 l1.4 3 l-1.3 .4 l.4 1.6 q-.3 2.6 -3.4 3.4 h-3.6 q-3.7 -1 -3.7 -5.8z" fill="${SKIN}"/>
      <circle cx="3.9" cy="-56.6" r=".65" fill="#2a1d14"/><path d="M2.4 -58.2 h2.6" stroke="#5a3d28" stroke-width=".6"/>
      <ellipse cx="-.6" cy="-55.6" rx="1.3" ry="1.8" fill="#c08f69"/>
      <path d="M-6 -57 a7.4 7 0 0 1 14.6 -.6 l2.2 1 l-.4 1.5 h-16.6z" fill="${C}"/><path d="M-6 -57 a7.4 7 0 0 1 14.6 -.6 l2.2 1 l-.4 1.5 h-16.6z" fill="${SH}"/>
      <path d="M-6.4 -55.1 h17" stroke="#2e381b" stroke-width="1"/><path d="M-1.8 -55 q.6 4.4 3.4 5" stroke="#2e2a20" stroke-width=".6" fill="none"/>
      ${arm("hd-arm", 0, true)}
    </g></g></g>`;
  }

  // Dalğalanan bayraq parçası: (x, y) sol-yuxarı, w × h; dirək ayrıca
  function flagCloth(x, y, w, h) {
    const id = "hdM" + ++uid, s = h / 3, q = w / 4, d = Math.max(3, h * 0.09);
    const stripe = (yy, c) => {
      const a = `M${x} ${yy} Q${x + q} ${yy - d} ${x + 2 * q} ${yy} T${x + w} ${yy} V${yy + s} Q${x + 3 * q} ${yy + s + d} ${x + 2 * q} ${yy + s} T${x} ${yy + s} Z`;
      const b = `M${x} ${yy} Q${x + q} ${yy + d} ${x + 2 * q} ${yy} T${x + w} ${yy} V${yy + s} Q${x + 3 * q} ${yy + s - d} ${x + 2 * q} ${yy + s} T${x} ${yy + s} Z`;
      return `<path fill="${c}"><animate attributeName="d" dur="2.6s" repeatCount="indefinite" values="${a};${b};${a}"/></path>`;
    };
    const cx = x + w * 0.45, cy = y + h / 2, R = s * 0.36;
    return `<g>${stripe(y, TRI[0])}${stripe(y + s, TRI[1])}${stripe(y + 2 * s, TRI[2])}
      <g><animateTransform attributeName="transform" type="translate" dur="2.6s" repeatCount="indefinite" values="0 -1;0 2;0 -1"/>
        <mask id="${id}"><rect x="${x}" y="${y + s}" width="${w}" height="${s}" fill="#fff"/><circle cx="${cx + R * 0.35}" cy="${cy}" r="${R * 0.8}" fill="#000"/></mask>
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="#fff" mask="url(#${id})"/>
        <polygon fill="#fff" points="${star8(cx + R * 1.55, cy, R * 0.62, R * 0.29)}"/>
      </g></g>`;
  }
  const pole = (x, top, bottom) => `<rect x="${x - 2}" y="${top}" width="4" height="${bottom - top}" rx="2" fill="#8b9198"/><circle cx="${x}" cy="${top - 1}" r="4.5" fill="#d4a634"/>`;

  function laurel(cx, cy, R) {
    const leaf = (deg, c) => {
      const a = (deg * Math.PI) / 180, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(R * 0.27).toFixed(1)}" ry="${(R * 0.12).toFixed(1)}" fill="${c}" transform="rotate(${deg + 90} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    };
    let out = "";
    for (let d = 112; d <= 250; d += 23) out += leaf(d, "#c9a227");
    for (let d = 68; d >= -70; d -= 23) out += leaf(d, "#d9b33a");
    return out;
  }

  // Qərənfil (x, y — çiçəyin mərkəzi, a — saplağın bucağı)
  const carnation = (x, y, a, len = 46) => `
    <g transform="rotate(${a} ${x} ${y})">
      <path d="M${x} ${y} L${x + len} ${y}" stroke="#4f7a3a" stroke-width="2.4"/>
      <path d="M${x + len * 0.45} ${y} q4 -6 10 -6" stroke="#4f7a3a" stroke-width="2" fill="none"/>
      <circle cx="${x}" cy="${y}" r="7" fill="#b3202a"/><circle cx="${x - 3}" cy="${y - 3}" r="4.5" fill="#d23a42"/>
      <circle cx="${x + 3}" cy="${y - 2}" r="4" fill="#c42b35"/><circle cx="${x}" cy="${y + 3}" r="4" fill="#9e1b25"/>
    </g>`;

  const candle = (x, base, h, w = 12, cls = "") => `
    <g class="hd-candle ${cls}">
      <rect x="${x - w / 2}" y="${base - h}" width="${w}" height="${h}" rx="2" fill="#f3ede0"/>
      <path d="M${x} ${base - h} v-4" stroke="#3a3a3a" stroke-width="1.3"/>
      <g class="hd-cf">
        <ellipse cx="${x}" cy="${base - h - 9}" rx="${w * 0.9}" ry="${w * 0.9}" fill="#fde68a" opacity=".28"/>
        <path class="hd-cflame" d="M${x} ${base - h - 18} C${x + 5} ${base - h - 11} ${x + 5} ${base - h - 6} ${x} ${base - h - 3} C${x - 5} ${base - h - 6} ${x - 5} ${base - h - 11} ${x} ${base - h - 18} Z" fill="#f29b38"/>
        <path class="hd-cflame d2" d="M${x} ${base - h - 13} C${x + 2.5} ${base - h - 9} ${x + 2.5} ${base - h - 6} ${x} ${base - h - 4} C${x - 2.5} ${base - h - 6} ${x - 2.5} ${base - h - 9} ${x} ${base - h - 13} Z" fill="#fde68a"/>
      </g>
    </g>`;

  /* ---------- Səhnələr: { svg, top?, fall?, hearts?, sparks?, fire?, stars? } ---------- */
  // Qarabağ şəhərləri: hər birinin tanınan simvolu (sadə siluet)
  const WATER = (x, w) => `<rect x="${x}" y="134" width="${w}" height="9" rx="4" fill="#6fb3d6"/><path class="hd-flow" d="M${x + 4} 138 h${w - 8}" stroke="#d6efff" stroke-width="1.6" stroke-dasharray="6 9" fill="none"/>`;
  // Çoxqatlı şam: sol tərəf kölgədə, sağ tərəf işıqda
  const PINE = (x, y, h, d, far) => {
    const D = far ? "#6f8f7c" : "#2c5a37", L = far ? "#86a491" : "#437f4c", T = far ? "#7a6a58" : "#5a3d26";
    let t = `<rect x="${x - h * .035}" y="${y - h * .14}" width="${h * .07}" height="${h * .14}" fill="${T}"/>`;
    for (let i = 0; i < 4; i++) {
      const ty = y - h + i * h * .19, by = ty + h * .36, w = h * (.13 + i * .055);
      t += `<path d="M${x} ${ty} L${x - w} ${by} Q${x - w * .4} ${by - 2} ${x} ${by + 1.2}Z" fill="${D}"/><path d="M${x} ${ty} L${x + w} ${by} Q${x + w * .4} ${by - 2} ${x} ${by + 1.2}Z" fill="${L}"/>`;
    }
    return far ? t : `<g class="hd-sway" style="animation-delay:${d}s">${t}</g>`;
  };
  const LANDMARK = {
    // Xudafərin körpüsü — Araz üzərində daş tağlı körpü
    "Cəbrayıl": { front: `${WATER(180, 160)}<path d="M180 120 H340 V136 H326 a13 13 0 0 0 -26 0 H290 a13 13 0 0 0 -26 0 H254 a13 13 0 0 0 -26 0 H218 a13 13 0 0 0 -26 0 H180Z" fill="#b08a5a"/><path d="M180 120 H340" stroke="#8f6c42" stroke-width="2"/>`, signX: 150 },
    // Meşəli dağlar
    "Hadrut": { back: [...Array(14)].map((_, i) => PINE(176 + i * 12 + (i % 3) * 3, 124 - (i % 2) * 4, 18 + (i * 7 % 9), 0, true)).join(""),
      front: [[196, 136, 40, 0], [214, 132, 52, -.6], [236, 138, 36, -1.2], [258, 131, 56, -.3], [280, 137, 42, -.9], [300, 133, 50, -1.5], [322, 138, 40, -.4]].map(([x, y, h, d]) => PINE(x, y, h, d)).join(""), signX: 150 },
    // Bayraq dirəyinə qalxır, əsgər salam verir
    "Xankəndi": { front: `<rect x="206" y="138" width="40" height="6" rx="2" fill="#8b9198"/>${pole(226, 20, 140)}<g class="hd-hoist">${flagCloth(228, 24, 68, 40)}</g>`, signX: 160, solo: true, soldierX: 96 },
    // Beynəlxalq hava limanı — eniş zolağı, uçuş qülləsi, enən təyyarə
    "Füzuli": { front: `<rect x="170" y="136" width="170" height="8" fill="#5b6168"/><path d="M178 140 H336" stroke="#fff" stroke-width="1.4" stroke-dasharray="10 8"/>
        <rect x="316" y="96" width="8" height="40" fill="#cfd5da"/><rect x="310" y="88" width="20" height="10" rx="2" fill="#7fb8d8"/>
        <g class="hd-land"><path d="M0 0 l-22 -2 l-6 -6 l-3 0 l2 7 l-10 0 l-4 -3 l-2 0 l1 4 l-1 4 l2 0 l4 -3 l10 0 l-2 7 l3 0 l6 -6 l22 -2z" fill="#eef2f5" stroke="#8b9198" stroke-width=".8"/></g>`, signX: 230 },
    // Bəsitçay çinar meşəsi
    "Zəngilan": { front: `${WATER(170, 170)}${[[210, 70, 0], [262, 60, -.8], [312, 66, -1.6]].map(([x, h, d]) => `<g class="hd-sway" style="animation-delay:${d}s"><rect x="${x - 3}" y="${136 - h * .5}" width="6" height="${h * .5}" fill="#8a6a48"/><circle cx="${x}" cy="${136 - h * .6}" r="${h * .28}" fill="#5f9a4a"/><circle cx="${x - h * .18}" cy="${136 - h * .5}" r="${h * .2}" fill="#6aa84f"/><circle cx="${x + h * .18}" cy="${136 - h * .52}" r="${h * .21}" fill="#4f8a37"/></g>`).join("")}`, signX: 150 },
    // Həkəri çayı vadisi
    "Qubadlı": { back: `<path d="M180 150 Q220 120 260 96 T340 70 V150Z" fill="#8fb36a"/>`, front: `<path class="hd-flow" d="M340 92 C300 104 290 120 250 126 S190 136 170 146" stroke="#6fb3d6" stroke-width="9" fill="none" stroke-linecap="round" style="animation:none"/><path class="hd-flow" d="M340 92 C300 104 290 120 250 126 S190 136 170 146" stroke="#d6efff" stroke-width="1.6" stroke-dasharray="6 10" fill="none"/>`, signX: 300 },
    // Cümə məscidi — iki minarəli
    "Ağdam": { front: `<g fill="#e9dcc3" stroke="#bfa98a" stroke-width="1">
        <rect x="222" y="96" width="76" height="42"/><path d="M236 96 a24 18 0 0 1 48 0Z"/>
        <rect x="208" y="58" width="9" height="80"/><path d="M206 58 h13 l-6.5 -14z"/><rect x="303" y="58" width="9" height="80"/><path d="M301 58 h13 l-6.5 -14z"/>
        <rect x="206" y="78" width="13" height="3"/><rect x="301" y="78" width="13" height="3"/></g>
        <g fill="#8fb4c7">${[0, 1, 2].map((i) => `<path d="M${238 + i * 18} 136 v-16 a5 5 0 0 1 10 0 v16z"/>`).join("")}</g>`, signX: 150 },
    // Qarlı Murov zirvəsi və İstisu bulağının buxarı
    "Kəlbəcər": { back: `<path d="M180 150 L250 46 L320 150Z" fill="#7f8f9a"/><path d="M233 72 L250 46 L267 72 L258 66 L250 74 L242 66Z" fill="#fff"/>`, front: `<ellipse cx="300" cy="138" rx="26" ry="6" fill="#7fc4d8"/>${[0, 1, 2].map((i) => `<path class="hd-steam" style="animation-delay:${i * 0.9}s" d="M${290 + i * 10} 132 q-5 -8 0 -16 q5 -8 0 -16" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join("")}`, signX: 200 },
    // Dağ yolu və qartal
    "Laçın": { back: `<path d="M180 150 L230 70 L270 104 L300 60 L340 100 V150Z" fill="#8c9aa3"/>`, front: `<path d="M340 104 C300 112 320 122 270 126 S220 136 180 146" stroke="#6d6a64" stroke-width="7" fill="none"/><path d="M340 104 C300 112 320 122 270 126 S220 136 180 146" stroke="#f2e6b8" stroke-width="1" stroke-dasharray="5 6" fill="none"/>
        <g class="hd-soar"><path d="M0 0 q-10 -8 -22 -4 q10 0 14 6 q-4 2 -10 6 q10 -2 18 -6 q8 4 18 6 q-6 -4 -10 -6 q4 -6 14 -6 q-12 -4 -22 4z" fill="#4a3b2c"/></g>`, signX: 150 },
    default: { signX: 300 },
  };

  const S = {
    yanvar20: {
      svg: `<svg class="hd-scene" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
        ${candle(120, 140, 70, 22)}
        <rect x="102" y="138" width="36" height="6" rx="3" fill="#c9c1b0"/>
        ${carnation(48, 138, -16)}${carnation(66, 143, -6)}${carnation(84, 146, 4, 40)}${carnation(176, 140, 12)}${carnation(192, 146, 22, 38)}
      </svg>`,
      fall: { colors: ["#b3202a", "#d23a42", "#9e1b25"], shape: "petal", n: 9, speed: [0.18, 0.35] },
    },
    xocali: {
      svg: `<svg class="hd-scene" viewBox="0 0 300 150" aria-hidden="true" focusable="false">
        <rect x="20" y="138" width="260" height="6" rx="3" fill="#c9c1b0"/>
        ${[...Array(9)].map((_, i) => candle(36 + i * 28, 138, 34 + (i % 3) * 8, 10, "hd-seq").replace('class="hd-cf"', `class="hd-cf" style="animation-delay:${(i * 0.7).toFixed(1)}s"`)).join("")}
        ${carnation(150, 146, -4, 50)}
      </svg>`,
    },
    anim27: {
      svg: `<svg class="hd-scene" viewBox="0 0 260 150" aria-hidden="true" focusable="false">
        <defs><radialGradient id="hdEg"><stop offset="0" stop-color="#fde68a" stop-opacity=".8"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient></defs>
        <circle class="hd-glow" cx="130" cy="58" r="46" fill="url(#hdEg)"/>
        <polygon points="${star8(130, 112, 46, 34)}" fill="#8a8f96"/>
        <polygon points="${star8(130, 108, 38, 28)}" fill="#a3a8ae"/>
        <ellipse cx="130" cy="100" rx="20" ry="6" fill="#5d6268"/>
        <g class="hd-eternal">
          <path class="hd-f1" d="M130 34 C148 56 152 76 142 98 L118 98 C108 76 112 56 130 34 Z" fill="#e5654f"/>
          <path class="hd-f2" d="M130 52 C141 66 143 82 137 98 L123 98 C117 82 119 66 130 52 Z" fill="#f29b38"/>
          <path class="hd-f3" d="M130 68 C135 76 136 88 133 98 L127 98 C124 88 125 76 130 68 Z" fill="#fde68a"/>
        </g>
        ${carnation(40, 140, -14)}${carnation(58, 146, -4, 40)}${carnation(206, 142, 14, 40)}${carnation(222, 146, 24, 34)}
      </svg>`,
    },
    qadin: {
      svg: `<svg class="hd-scene" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
        <g class="hd-bouquet">
          ${[[-26, "#d8453a"], [-13, "#f29bc0"], [0, "#e5654f"], [13, "#f2c94c"], [26, "#b46cc8"]].map(([a, c], i) => `
            <g transform="rotate(${a} 110 140)">
              <path d="M110 140 L110 ${54 + Math.abs(a) * 0.4}" stroke="#4f8a37" stroke-width="3"/>
              <path d="M110 ${112 - i} q-14 -8 -12 -22 q8 8 12 22z" fill="#6aa84f"/>
              <path d="M101 ${50 + Math.abs(a) * 0.4} q9 -20 18 0 q2 14 -9 16 q-11 -2 -9 -16z M106 ${46 + Math.abs(a) * 0.4} l4 -8 l4 8" fill="${c}"/>
            </g>`).join("")}
          <path d="M84 100 L136 100 L118 148 L102 148 Z" fill="#f6dbe6"/>
          <path d="M84 100 L110 112 L136 100" stroke="#e8b4c8" fill="none"/>
          <path d="M98 118 q12 8 24 0 M110 120 l-10 12 M110 120 l10 12" stroke="#d8453a" stroke-width="3" fill="none" stroke-linecap="round"/>
        </g>
      </svg>`,
      fall: { colors: ["#f29bc0", "#e5654f", "#fbd3e0", "#d8453a"], shape: "petal", n: 40 },
      hearts: true,
    },
    novruz: {
      svg: `<svg class="hd-scene" viewBox="0 0 360 150" aria-hidden="true" focusable="false">
        <g transform="translate(0 30)">
          <ellipse cx="70" cy="106" rx="56" ry="9" fill="#a8841f"/>
          <ellipse cx="70" cy="103" rx="56" ry="9" fill="#d4a634"/>
          <ellipse cx="70" cy="102" rx="47" ry="6" fill="#e8c35a"/>
          <path d="M38 100 a10 10 0 0 1 20 0 Z" fill="#c7843d"/><path d="M41 99 h14" stroke="#9a5f24" stroke-dasharray="2 2"/>
          <polygon points="64,94 70,88 76,94 70,100" fill="#b5651d"/><polygon points="76,98 82,92 88,98 82,104" fill="#c27a2c"/>
          <ellipse cx="96" cy="97" rx="5" ry="6.5" fill="#d8453a"/><ellipse cx="104" cy="99" rx="4.5" ry="6" fill="#5aa9d6"/>
          <ellipse cx="52" cy="96" rx="4.5" ry="6" fill="#f2c94c"/>
          ${candle(62, 92, 18, 5)}${candle(76, 92, 20, 5)}
          <ellipse cx="190" cy="104" rx="38" ry="8" fill="#5aa9d6"/>
          <ellipse cx="190" cy="100" rx="34" ry="6" fill="#e8f1f7"/>
          <g class="hd-sway">
            ${[...Array(19)].map((_, i) => { const x = 162 + i * 3.1, h = 46 + Math.sin(i * 1.7) * 7; return `<path d="M${x.toFixed(1)} 98 Q${(x + Math.sin(i) * 4).toFixed(1)} ${(98 - h / 2).toFixed(1)} ${(x + (i - 9) * 0.9).toFixed(1)} ${(98 - h).toFixed(1)}" stroke="${i % 3 ? "#6aa84f" : "#4f8a37"}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`; }).join("")}
            <rect x="160" y="86" width="60" height="6" rx="2" fill="#d8453a"/>
            <path d="M190 89 l-8 10 M190 89 l8 10" stroke="#d8453a" stroke-width="3" stroke-linecap="round"/>
          </g>
          <rect x="268" y="98" width="64" height="9" rx="4" fill="#6b4226" transform="rotate(-12 300 102)"/>
          <rect x="268" y="98" width="64" height="9" rx="4" fill="#7d4e2c" transform="rotate(12 300 102)"/>
          <path class="hd-f1" d="M300 40 C318 62 326 78 316 96 L284 96 C274 78 284 60 300 40 Z" fill="#e5654f"/>
          <path class="hd-f2" d="M300 56 C312 70 316 82 309 96 L291 96 C284 82 290 70 300 56 Z" fill="#f29b38"/>
          <path class="hd-f3" d="M300 70 C306 78 308 88 304 96 L296 96 C292 88 294 78 300 70 Z" fill="#fde68a"/>
        </g>
        <g class="hd-seq">${[
          `<path d="M0 -9 C5 -2 6 2 6 4 A6 6 0 0 1 -6 4 C-6 2 -5 -2 0 -9Z" fill="#4aa3df"/>`,
          `<path d="M0 -10 C6 -3 7 2 4 7 L-4 7 C-7 2 -6 -3 0 -10Z" fill="#e5654f"/><path d="M0 -3 C3 0 3 4 1.5 7 L-1.5 7 C-3 4 -3 0 0 -3Z" fill="#fde68a"/>`,
          `<path d="M-8 -4 h10 a3 3 0 1 0 -3 -3 M-8 1 h14 a3 3 0 1 1 -3 3 M-8 6 h8" stroke="#7fa6b8" stroke-width="2" fill="none" stroke-linecap="round"/>`,
          `<path d="M-8 7 Q-6 -2 0 -1 Q6 -2 8 7Z" fill="#8a5a33"/><path d="M0 -1 v-7 M0 -5 q4 -3 6 -1 M0 -6 q-4 -3 -6 -1" stroke="#6aa84f" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
        ].map((ic, i) => `<g class="hd-cf" style="animation-delay:${(0.6 + i * 0.9).toFixed(1)}s" transform="translate(${130 + i * 34} 18)"><circle r="12" fill="#fff" opacity=".85"/>${ic}</g>`).join("")}</g>
      </svg>`,
      fall: { colors: ["#f8c8d8", "#ffffff", "#f6e7a8"], shape: "petal", leaves: true, n: 38 },
      sparks: ".hd-f1",
    },
    qelebe: {
      svg: `<svg class="hd-scene" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
        <rect x="62" y="34" width="116" height="100" rx="6" fill="#9aa0a6"/>
        <rect x="68" y="40" width="104" height="88" rx="4" fill="#b8bdc2"/>
        <g transform="translate(0 -6)">${laurel(120, 86, 34)}</g>
        <text x="120" y="88" text-anchor="middle" font-size="22" font-weight="800" fill="#7a3b1e" font-family="system-ui, sans-serif">1945</text>
        <rect x="52" y="134" width="136" height="8" rx="3" fill="#8a8f96"/>
        ${carnation(70, 142, -20, 40)}${carnation(88, 146, -8, 36)}${carnation(160, 144, 12, 38)}${carnation(176, 146, 24, 32)}
      </svg>`,
      fire: { colors: ["#f2c94c", "#ef3340", "#ffffff"], gap: [1800, 3200] },
    },
    musteqillik: {
      svg: `<svg class="hd-scene" viewBox="0 0 280 150" aria-hidden="true" focusable="false">
        ${pole(40, 16, 146)}${flagCloth(42, 20, 150, 90)}
        <g class="hd-ribbon">
          <path d="M150 122 h96 l-10 9 l10 9 h-96 l10 -9z" fill="#a3321e"/>
          <text x="198" y="136" text-anchor="middle" font-size="15" font-weight="800" fill="#fff" font-family="system-ui, sans-serif">1918</text>
        </g>
      </svg>`,
      fall: { colors: [...TRI, "#ffffff"], shape: "confetti", n: 44 },
    },
    qurtulus: {
      svg: `<svg class="hd-scene" viewBox="0 0 320 150" style="overflow:hidden" aria-hidden="true" focusable="false">
        <g class="hd-rise">
          <g class="hd-rays">${[...Array(12)].map((_, i) => `<path d="M200 96 L${(200 + Math.cos(i * Math.PI / 6) * 92).toFixed(1)} ${(96 + Math.sin(i * Math.PI / 6) * 92).toFixed(1)}" stroke="#f2c94c" stroke-width="7" stroke-linecap="round" opacity=".35"/>`).join("")}</g>
          <circle cx="200" cy="96" r="34" fill="#f6b73c"/><circle cx="200" cy="96" r="26" fill="#fbd16a"/>
        </g>
        <path d="M0 150 Q60 100 120 116 T240 108 T320 150 Z" fill="#8fbf6a"/>
        ${pole(70, 46, 124)}${flagCloth(72, 50, 64, 38)}
      </svg>`,
      top: `<svg class="hd-top" viewBox="0 0 1000 120" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
        <g class="hd-birds">${[[0, 40], [36, 26], [36, 58], [72, 14], [72, 70]].map(([x, y], i) => `<path class="hd-bird" style="animation-delay:${-i * 0.15}s" d="M${x} ${y} q8 -8 16 0 q8 -8 16 0" stroke="#3d4a52" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join("")}</g>
      </svg>`,
    },
    ordu: {
      svg: `<svg class="hd-scene" viewBox="0 0 330 150" aria-hidden="true" focusable="false">
        ${pole(40, 16, 146)}${flagCloth(42, 20, 150, 90)}
        ${[0, 1, 2].map((i) => soldier(312 - i * 34, 146, 1, { flag: false, delay: i * 0.35 })).join("")}
      </svg>`,
      top: `<svg class="hd-top" viewBox="0 0 1000 120" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
        <g class="hd-jets">${[[0, 40], [-40, 66], [-80, 92]].map(([dx, y], i) => `
          <g transform="translate(${dx} ${y - 40})">
            <rect x="-260" y="38" width="250" height="3.2" fill="${TRI[i]}" opacity=".75"/>
            <rect x="-260" y="38" width="250" height="3.2" fill="url(#hdTrail)"/>
            <path d="M0 40 l-16 -3 l-6 -8 l-4 0 l2 9 l-12 0 l-4 -4 l-3 0 l1 6 l-1 6 l3 0 l4 -4 l12 0 l-2 9 l4 0 l6 -8 l16 -3z" fill="#5f6b75"/>
          </g>`).join("")}</g>
        <defs><linearGradient id="hdTrail"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      </svg>`,
    },
    berpa: {
      svg: `<svg class="hd-scene" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
        ${pole(40, 10, 146)}
        <g class="hd-hoist">${flagCloth(42, 14, 140, 84)}</g>
        <rect x="24" y="142" width="34" height="6" rx="2" fill="#8b9198"/>
      </svg>`,
      fall: { colors: [...TRI, "#ffffff"], shape: "confetti", n: 34, delay: 4200 },
    },
    azad: {
      svg: (() => {
        const label = (hero.getAttribute("data-hd-label") || "Qarabağ").replace(/[<&>"]/g, "");
        const mark = LANDMARK[label] || LANDMARK.default;
        const n = ++uid;
        return `<svg class="hd-scene" viewBox="0 0 340 150" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="hdFar${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#aeb9c2"/><stop offset="1" stop-color="#d7d9d2"/></linearGradient>
          <linearGradient id="hdMid${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7f8f86"/><stop offset="1" stop-color="#a5ae95"/></linearGradient>
          <linearGradient id="hdGr${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a7c27a"/><stop offset="1" stop-color="#7c9c55"/></linearGradient>
          <linearGradient id="hdEd${n}"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".1" stop-color="#fff"/><stop offset=".9" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
          <mask id="hdMk${n}"><rect width="340" height="150" fill="url(#hdEd${n})"/></mask>
          <linearGradient id="hdSg${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23804d"/><stop offset="1" stop-color="#17603a"/></linearGradient>
        </defs>
        <g mask="url(#hdMk${n})">
          <path d="M0 150 L30 112 L62 104 L104 72 L138 92 L178 60 L214 84 L252 58 L300 92 L340 80 V150 Z" fill="url(#hdFar${n})" opacity=".8"/>
          <path d="M176 64 L178 60 L182 66 Z M250 61 L252 58 L256 63 Z" fill="#fff" opacity=".7"/>
          <path d="M0 150 L48 120 L96 110 L140 92 L190 112 L240 96 L292 114 L340 104 V150 Z" fill="url(#hdMid${n})"/>
          ${mark.back || ""}
          <path d="M0 150 Q90 124 170 129 T340 131 V150 Z" fill="url(#hdGr${n})"/>
          <g fill="#6f8f4a" opacity=".5">${[...Array(22)].map((_, i) => `<path d="M${12 + i * 15} ${142 - (i % 3)} l1.2 -4 l1.2 4z"/>`).join("")}</g>
          ${mark.front || ""}
        </g>
        <g class="hd-sign" transform="translate(${mark.signX || 300} 141)">
          <ellipse cx="0" cy="0" rx="12" ry="2" fill="#000" opacity=".15"/>
          <path d="M-20 0 V-34 M20 0 V-34" stroke="#7d848a" stroke-width="2.4"/>
          <rect x="-31" y="-52" width="62" height="20" rx="2.5" fill="url(#hdSg${n})" stroke="#f4f4f0" stroke-width="1.4"/>
          <rect x="-31" y="-52" width="62" height="20" rx="2.5" fill="none" stroke="#000" stroke-opacity=".2" stroke-width=".6" transform="translate(.6 .8)"/>
          <text x="0" y="-38.4" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" letter-spacing=".3" font-family="system-ui, sans-serif">${label}</text>
        </g>
        ${mark.solo ? soldier(mark.soldierX || 66, 144, 1.1, { march: true, flag: false }) : soldier(mark.soldierX || 66, 144, 1.1)}
      </svg>`;
      })(),
      fall: { colors: [...TRI, "#ffffff", "#f2c94c"], shape: "confetti", n: 40, delay: 5200 },
    },
    dircelis: {
      svg: `<svg class="hd-scene" viewBox="0 0 360 150" aria-hidden="true" focusable="false">
        <path d="M20 150 V92 h40 v-8 h60 v8 h40 V150Z" fill="#c9b79a" opacity=".8"/>
        <g fill="#b39e7c" opacity=".8">${[...Array(7)].map((_, i) => `<rect x="${30 + i * 18}" y="100" width="6" height="40"/>`).join("")}</g>
        ${[...Array(15)].map((_, i) => {
          const x = 10 + i * 24 + (i % 2) * 6, y = 150 - (i % 3) * 3, c = ["#4a5568", "#5a4a3a", "#3d4a52"][i % 3];
          const fl = i % 3 === 1;
          return `<g class="hd-crowd" style="animation-delay:${(-i * 0.27).toFixed(2)}s">
            <path d="M${x - 10} ${y} q0 -20 10 -22 q10 2 10 22z" fill="${c}"/><circle cx="${x}" cy="${y - 27}" r="6" fill="#d8b08c"/>
            ${fl ? `<path d="M${x + 6} ${y - 18} L${x + 12} ${y - 58}" stroke="#6b5a3a" stroke-width="1.6"/><g class="hd-wave" style="transform-origin:${x + 12}px ${y - 58}px">${flagCloth(x + 12, y - 59, 22, 13)}</g>` : ""}
          </g>`;
        }).join("")}
      </svg>`,
      fall: { colors: [...TRI, "#ffffff"], shape: "confetti", n: 30, delay: 1500 },
    },
    zefer: {
      svg: `<svg class="hd-scene" viewBox="0 0 420 150" aria-hidden="true" focusable="false">
        <path d="M0 150 L60 108 L104 92 L170 30 L230 84 L282 52 L350 98 L420 150 Z" fill="#7f8f9a"/>
        <path d="M150 48 L170 30 L190 48 L178 44 L170 52 L162 44 Z" fill="#e9eef1"/>
        <g fill="#5d6a73">
          <path d="M224 110 V96 h4 v-3 h3 v3 h4 v-3 h3 v3 h4 V84 h3 v-3 h3 v3 h3 v-3 h3 v3 h3 V96 h18 v-3 h3 v3 h4 v-3 h3 v3 h4 V86 h3 v-3 h3 v3 h3 v-3 h3 v3 h3 V110 Z"/>
          <path d="M240 110 v-6 a4 4 0 0 1 8 0 v6 Z" fill="#3e474e"/>
        </g>
        <path d="M0 150 Q80 112 160 122 T320 116 T420 150 Z" fill="#9db86f"/>
        ${pole(170, 2, 32)}${flagCloth(171, 4, 34, 20)}
        ${soldier(56, 146, 1, { march: false, flag: false })}
        ${[[300, 146, 0], [328, 148, 1], [356, 145, 2], [108, 148, 3]].map(([x, y, i]) => `
          <g class="hd-sway" style="animation-delay:${-i * 0.8}s">
            <path d="M${x} ${y} Q${x - 4} ${y - 30} ${x} ${y - 56}" stroke="#4f7a3a" stroke-width="2.4" fill="none"/>
            <path d="M${x} ${y - 4} q-12 -6 -10 -22 q8 8 10 22z" fill="#6aa84f"/>
            ${[0, 1, 2].map((k) => { const fy = y - 30 - k * 12, fx = x + (k % 2 ? 7 : -7); return `
              <g transform="translate(${fx} ${fy})">
                <ellipse cx="0" cy="-7" rx="2.6" ry="6" fill="#f4c3d3"/><ellipse cx="-6.5" cy="-2" rx="6" ry="2.4" fill="#f4c3d3" transform="rotate(-30 -6.5 -2)"/><ellipse cx="6.5" cy="-2" rx="6" ry="2.4" fill="#f4c3d3" transform="rotate(30 6.5 -2)"/>
                <path d="M-1.5 -3 l-3 -2 M1.5 -3 l3 -2" stroke="#a7c46a" stroke-width="1.4" stroke-linecap="round"/>
                <path d="M0 -2 C4.5 -2 5 3 4 6 C3 9 1 10 0 10 C-1 10 -3 9 -4 6 C-5 3 -4.5 -2 0 -2Z" fill="#4a2230"/>
                <path d="M-2 2 Q0 0.5 2 2 Q1.5 4.5 0 5 Q-1.5 4.5 -2 2Z" fill="#7aa3c9"/><circle cx="0" cy="-1" r="1.1" fill="#d9c25a"/>
              </g>`; }).join("")}
          </g>`).join("")}
      </svg>`,
      fire: { colors: ["#f2c94c", "#ffd87a", "#ffffff", "#ef3340"], gap: [800, 1600] },
    },
    bayraq: {
      svg: `<svg class="hd-scene" viewBox="0 0 260 150" aria-hidden="true" focusable="false">
        ${pole(36, 6, 146)}${flagCloth(38, 10, 210, 126)}
      </svg>`,
      top: `<svg class="hd-top" viewBox="0 0 1000 120" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
        <path d="M0 6 Q250 40 500 10 T1000 8" stroke="#8b9198" stroke-width="2" fill="none"/>
        ${[...Array(26)].map((_, i) => { const x = 20 + i * 38, y = 6 + Math.sin((x / 1000) * Math.PI * 2) * -12 + 14 * Math.sin((x / 500) * Math.PI) ; return `<path class="hd-pennant" style="transform-origin:${x}px ${y.toFixed(0)}px;animation-delay:${(-i * 0.23).toFixed(2)}s" d="M${x - 12} ${y.toFixed(1)} L${x + 12} ${y.toFixed(1)} L${x} ${(y + 26).toFixed(1)} Z" fill="${TRI[i % 3]}"/>`; }).join("")}
      </svg>`,
      fall: { colors: [...TRI, "#ffffff"], shape: "confetti", n: 30 },
    },
    konstitusiya: {
      svg: `<svg class="hd-scene" viewBox="0 0 260 150" aria-hidden="true" focusable="false">
        <path d="M30 136 L130 126 L230 136 L230 140 L130 132 L30 140 Z" fill="#7a2b22"/>
        <path d="M34 132 L130 122 L130 46 Q82 40 40 52 Z" fill="#f8f4ea"/>
        <path d="M226 132 L130 122 L130 46 Q178 40 220 52 Z" fill="#f3eee2"/>
        ${[...Array(6)].map((_, i) => `<path d="M${50} ${66 + i * 10} Q90 ${60 + i * 10} 120 ${62 + i * 10}" stroke="#cfc7b4" stroke-width="2"/><path d="M${140} ${62 + i * 10} Q170 ${60 + i * 10} 210 ${66 + i * 10}" stroke="#cfc7b4" stroke-width="2"/>`).join("")}
        <path class="hd-page" d="M130 122 L130 46 Q178 40 220 52 L226 132 Z" fill="#fbf8f0" stroke="#e2dccb"/>
        <text x="174" y="98" text-anchor="middle" font-size="18" font-weight="800" fill="#a3321e" font-family="system-ui, sans-serif" class="hd-page">1995</text>
        <path d="M130 46 V122" stroke="#d8cfba" stroke-width="2"/>
      </svg>`,
      stars: "#d4a634",
    },
    ramazan: {
      svg: `<svg class="hd-scene" viewBox="0 0 160 150" aria-hidden="true" focusable="false">
        <mask id="hdCres"><rect width="160" height="150" fill="#fff"/><circle cx="96" cy="62" r="32" fill="#000"/></mask>
        <circle class="hd-moon" cx="80" cy="72" r="36" fill="#f2c94c" mask="url(#hdCres)"/>
        <polygon class="hd-glint" fill="#f2c94c" points="${star8(120, 92, 7, 3)}"/>
      </svg>`,
      top: `<svg class="hd-top" viewBox="0 0 1000 120" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
        <path d="M540 4 Q700 30 840 12 T1000 8" stroke="#b5945a" stroke-width="2" fill="none"/>
        ${[[600, 16, 58, "#e5654f"], [715, 14, 78, "#3aa38c"], [830, 12, 62, "#d4a634"], [945, 10, 80, "#5aa9d6"]].map(([x, y, l, c], i) => `
          <g class="hd-lantern" style="transform-origin:${x}px ${y}px;animation-delay:${-i * 0.9}s">
            <path d="M${x} ${y} V${y + l - 20}" stroke="#b5945a" stroke-width="1.5"/>
            <path d="M${x - 8} ${y + l - 20} h16 l6 8 v18 l-6 8 h-16 l-6 -8 v-18 z" fill="${c}"/>
            <path d="M${x - 4} ${y + l - 12} h8 v18 h-8z" fill="#fde68a" class="hd-lglow"/>
            <path d="M${x - 6} ${y + l + 14} h12 l-6 8z" fill="${c}"/>
          </g>`).join("")}
      </svg>`,
      stars: "#d4a634",
    },
    qurban: {
      svg: `<svg class="hd-scene" viewBox="0 0 300 150" aria-hidden="true" focusable="false">
        <mask id="hdCres2"><rect width="300" height="150" fill="#fff"/><circle cx="262" cy="26" r="16" fill="#000"/></mask>
        <circle class="hd-moon" cx="252" cy="32" r="18" fill="#f2c94c" mask="url(#hdCres2)"/>
        <path d="M0 150 Q70 100 150 112 T300 150 Z" fill="#9db86f"/>
        ${[[60, 132], [96, 140], [210, 136]].map(([x, y]) => `<path d="M${x} ${y} l-4 -10 M${x} ${y} l0 -12 M${x} ${y} l4 -10" stroke="#6a9a48" stroke-width="2" stroke-linecap="round"/>`).join("")}
        <g class="hd-lamb">
          <rect x="132" y="114" width="6" height="20" rx="2" fill="#4a4a4a"/><rect x="146" y="116" width="6" height="18" rx="2" fill="#4a4a4a"/>
          <rect x="166" y="116" width="6" height="18" rx="2" fill="#4a4a4a"/><rect x="180" y="114" width="6" height="20" rx="2" fill="#4a4a4a"/>
          ${[[140, 100], [156, 94], [172, 98], [186, 104], [134, 112], [150, 112], [168, 114], [184, 114], [160, 106]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="#fbfaf5"/>`).join("")}
          <g class="hd-lamb-head">
            <ellipse cx="122" cy="108" rx="11" ry="9" fill="#4a4a4a"/>
            <ellipse cx="130" cy="100" rx="6" ry="3" fill="#3a3a3a" transform="rotate(-30 130 100)"/>
            <circle cx="118" cy="105" r="1.6" fill="#fff"/>
          </g>
        </g>
      </svg>`,
    },
  };

  const cfg = S[key];
  if (!cfg) return; // məs. hemreylik (31 dekabr Yeni il gecəsidir) — yalnız kart

  const GROUND = { spring: "#a5cf86", women: "#f3c6d6", nation: "#9fd3e6", victory: "#e7cf86", faith: "#a9d6c8", anim: "#c9ccd0" };

  /* ---------- Səhnəni qur ---------- */
  hero.classList.add("hd-fx", `hd-k-${key}`);
  const stage = document.createElement("div");
  stage.className = "hd-stage";
  stage.setAttribute("aria-hidden", "true");
  stage.innerHTML = `
    <svg class="hd-ground" viewBox="0 0 1200 40" preserveAspectRatio="none" focusable="false">
      <path d="M0 22 Q150 8 300 18 T600 16 T900 20 T1200 14 V40 H0 Z" fill="${GROUND[tone] || "#c9ccd0"}"/>
    </svg>
    ${cfg.svg}`;
  hero.appendChild(stage);
  let topEl = null;
  if (cfg.top) {
    hero.insertAdjacentHTML("beforeend", cfg.top);
    topEl = hero.lastElementChild;
  }

  /* ---------- Hissəciklər (canvas) ---------- */
  const needCanvas = cfg.fall || cfg.hearts || cfg.sparks || cfg.fire || cfg.stars;
  const canvas = document.createElement("canvas");
  canvas.className = "hd-canvas";
  canvas.setAttribute("aria-hidden", "true");
  let ctx = null, W = 0, H = 0;
  const parts = [], fw = [], stars = [];
  let raf = 0, running = false, last = 0, nextBurst = 0, t0 = performance.now();

  if (needCanvas) {
    hero.prepend(canvas);
    ctx = canvas.getContext("2d");
    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(hero);
  }

  function resize() {
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }

  function fallP(init) {
    const f = cfg.fall, leaf = f.leaves && Math.random() < 0.35, sp = f.speed || [0.35, 0.9];
    const shape = leaf ? "leaf" : f.shape;
    return {
      k: "fall", shape, x: rnd(0, W), y: init ? rnd(-H, H) : rnd(-40, -8),
      vy: rnd(sp[0], sp[1]), a: rnd(0, 6.3), va: rnd(0.01, 0.03), amp: rnd(0.3, 0.9),
      r: shape === "confetti" ? rnd(3, 5.5) : rnd(4, 7), rot: rnd(0, 6.3), vr: rnd(-0.04, 0.04), flip: rnd(0, 6.3),
      c: leaf ? pick(["#7fb85c", "#6aa84f", "#9ccc7a"]) : pick(f.colors),
    };
  }

  function seed() {
    parts.length = 0; stars.length = 0;
    if (cfg.fall) {
      const n = Math.round(Math.min(cfg.fall.n, W / 22));
      for (let i = 0; i < n; i++) parts.push(fallP(true));
    }
    if (cfg.stars) for (let i = 0; i < Math.min(60, W / 16); i++) stars.push({ x: rnd(0, W), y: rnd(0, H * 0.7), s: rnd(1.5, 3.4), p: rnd(0, 6.3), v: rnd(0.02, 0.05) });
  }

  function point(sel) {
    const f = stage.querySelector(sel);
    if (!f) return null;
    const a = f.getBoundingClientRect(), h = hero.getBoundingClientRect();
    return { x: a.left - h.left + a.width / 2, y: a.top - h.top + a.height * 0.25 };
  }

  function burst() {
    const x = rnd(W * 0.08, W * 0.92), y = rnd(H * 0.08, H * 0.42), c = pick(cfg.fire.colors), n = 34;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + rnd(-0.08, 0.08), s = rnd(1.2, 3.1);
      fw.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(55, 80), max: 80, c: Math.random() < 0.2 ? "#ffffff" : c });
    }
  }

  function heart(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s, y, x - s, y + s * 0.35);
    ctx.bezierCurveTo(x - s, y + s * 0.8, x, y + s * 1.05, x, y + s * 1.3);
    ctx.bezierCurveTo(x, y + s * 1.05, x + s, y + s * 0.8, x + s, y + s * 0.35);
    ctx.bezierCurveTo(x + s, y, x, y, x, y + s * 0.3);
    ctx.fill();
  }

  function frame(t) {
    const dt = Math.min(3, (t - last) / 16.7 || 1);
    last = t;
    ctx.clearRect(0, 0, W, H);

    for (const s of stars) {
      s.p += s.v * dt;
      const al = 0.35 + 0.65 * Math.abs(Math.sin(s.p)), r = s.s * al;
      ctx.globalAlpha = al; ctx.fillStyle = cfg.stars;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - r * 2); ctx.lineTo(s.x + r * 0.5, s.y); ctx.lineTo(s.x, s.y + r * 2); ctx.lineTo(s.x - r * 0.5, s.y); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s.x - r * 2, s.y); ctx.lineTo(s.x, s.y + r * 0.5); ctx.lineTo(s.x + r * 2, s.y); ctx.lineTo(s.x, s.y - r * 0.5); ctx.closePath(); ctx.fill();
    }

    if (cfg.sparks && Math.random() < 0.35 * dt) {
      const fp = point(cfg.sparks);
      if (fp) parts.push({ k: "spark", x: fp.x + rnd(-8, 8), y: fp.y, vx: rnd(-0.35, 0.35), vy: rnd(-1.6, -0.8), life: rnd(50, 95), max: 95, c: pick(["#f29b38", "#fde68a", "#e5654f"]) });
    }
    if (cfg.hearts && Math.random() < 0.025 * dt) parts.push({ k: "heart", x: rnd(W * 0.05, W * 0.95), y: H + 10, vy: rnd(-0.7, -0.4), a: rnd(0, 6.3), s: rnd(5, 9), life: 400, max: 400, c: pick(["#e5654f", "#f29bc0", "#d8453a"]) });

    const fallOn = !cfg.fall || !cfg.fall.delay || t - t0 > cfg.fall.delay; // məs. bayraq qaldırılandan sonra konfetti
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.k === "fall") {
        if (!fallOn) continue;
        p.a += p.va * dt; p.y += p.vy * dt; p.x += Math.sin(p.a) * p.amp * dt; p.rot += p.vr * dt; p.flip += 0.05 * dt;
        if (p.y - 10 > H) Object.assign(p, fallP(false));
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = 0.9; ctx.fillStyle = p.c;
        if (p.shape === "confetti") { ctx.scale(1, Math.cos(p.flip)); ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9); }
        else { ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * (p.shape === "leaf" ? 0.42 : 0.6), 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      } else {
        p.life -= dt;
        if (p.life <= 0 || p.y < -20) { parts.splice(i, 1); continue; }
        if (p.k === "spark") {
          p.x += p.vx * dt + Math.sin(p.life * 0.15) * 0.3; p.y += p.vy * dt; p.vy *= 0.995;
          ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.c;
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2); ctx.fill();
        } else {
          p.a += 0.03 * dt; p.y += p.vy * dt; p.x += Math.sin(p.a) * 0.5 * dt;
          ctx.globalAlpha = Math.min(0.85, p.y / H + 0.15); ctx.fillStyle = p.c;
          heart(p.x, p.y, p.s);
        }
      }
    }

    if (cfg.fire) {
      if (t > nextBurst) { burst(); nextBurst = t + rnd(cfg.fire.gap[0], cfg.fire.gap[1]); }
      for (let i = fw.length - 1; i >= 0; i--) {
        const f = fw[i];
        f.life -= dt; if (f.life <= 0) { fw.splice(i, 1); continue; }
        f.vx *= 0.985; f.vy = f.vy * 0.985 + 0.025 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
        ctx.globalAlpha = Math.max(0, f.life / f.max); ctx.fillStyle = f.c;
        ctx.beginPath(); ctx.arc(f.x, f.y, 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }

  /* ---------- Bayram hədiyyəsi: hər bayramın öz "daşıyıcısı" (Yeni ildə şar) ----------
     Anım günlərində hədiyyə yoxdur. Klikləyəndə qutu açılır: təbrik, fakt və ya faydalı keçid. */
  const BOX = (c1, c2) => `<g class="hd-gbox"><rect x="-11" y="-2" width="22" height="18" rx="2" fill="${c1}"/><rect x="-13" y="-7" width="26" height="6" rx="1.5" fill="${c1}"/><rect x="-13" y="-7" width="26" height="6" rx="1.5" fill="#000" opacity=".12"/><rect x="-2" y="-7" width="4" height="23" fill="${c2}"/><path d="M0 -7 q-9 -9 -10 -2 q2 3 10 2 q8 1 10 -2 q-1 -7 -10 2" fill="none" stroke="${c2}" stroke-width="2.4"/></g>`;
  const CARRY = {
    butterfly: `<g class="hd-gc-fly">${[-1, 1].map((k) => `<g class="hd-wing" style="transform-origin:0 -26px;${k < 0 ? "transform:scaleX(-1)" : ""}"><path d="M0 -26 q14 -16 22 -8 q4 10 -12 12z" fill="#f28ab2"/><path d="M0 -24 q10 4 12 14 q-8 4 -12 -8z" fill="#f6b6cf"/><circle cx="12" cy="-28" r="2.4" fill="#fff" opacity=".7"/></g>`).join("")}<rect x="-1.2" y="-36" width="2.4" height="16" rx="1.2" fill="#3a2a2a"/><path d="M0 -20 V-9" stroke="#c77" stroke-width="1"/></g>${BOX("#f6a7c1", "#fff")}`,
    wind: `<g class="hd-gc-sway">${[0, 1, 2, 3].map((i) => `<path d="M${-22 + i * 12} ${-30 + (i % 2) * 6} q4 -6 9 -2" stroke="#6aa84f" stroke-width="2" fill="none" stroke-linecap="round"/>`).join("")}<path d="M-26 -16 q14 -10 30 -4 t26 -2" stroke="#fff" stroke-width="1.6" fill="none" opacity=".8" stroke-dasharray="4 5"/></g>${BOX("#d4a634", "#d8453a")}`,
    lantern: `<path d="M0 -60 V-34" stroke="#8b6b2c" stroke-width="1.2"/><g class="hd-glow"><path d="M-8 -34 h16 l3 6 v14 l-3 6 h-16 l-3 -6 v-14z" fill="#f2b84b"/><path d="M-8 -34 h16 l3 6 v14 l-3 6 h-16 l-3 -6 v-14z" fill="none" stroke="#8b6b2c" stroke-width="1.4"/><path d="M-4 -30 v18 M4 -30 v18" stroke="#8b6b2c" stroke-width=".8"/></g><path d="M0 -8 V-7" stroke="#8b6b2c"/>${BOX("#2f7d6a", "#f2c94c")}`,
    dove: `<g class="hd-gc-fly"><path d="M-14 -22 q8 -6 16 -3 q6 -2 10 2 l5 -1 l-4 4 q-6 6 -16 4 q-8 1 -11 -6z" fill="#fff" stroke="#c9d3da" stroke-width=".8"/><g class="hd-wing" style="transform-origin:-2px -24px"><path d="M-2 -24 q-6 -18 8 -22 q2 12 -8 22z" fill="#eef3f6" stroke="#c9d3da" stroke-width=".8"/></g><circle cx="8" cy="-23" r=".9" fill="#333"/><path d="M14 -21 l3 1" stroke="#e0a030" stroke-width="1.6"/><path d="M4 -16 V-8" stroke="#a88" stroke-width="1"/></g>${BOX("#a9d6c8", "#fff")}`,
    balloons: `${[["#00b5e2", -12, -50], ["#ef3340", 0, -58], ["#509e2f", 12, -50]].map(([c, x, y], i) => `<path d="M${x} ${y + 12} Q${x / 2} ${y + 30} 0 -8" stroke="#888" stroke-width=".8" fill="none"/><g class="hd-gc-bob" style="animation-delay:${-i * .5}s"><ellipse cx="${x}" cy="${y}" rx="9" ry="11" fill="${c}"/><ellipse cx="${x - 3}" cy="${y - 4}" rx="2.4" ry="3.4" fill="#fff" opacity=".45"/></g>`).join("")}${BOX("#ffffff", "#ef3340")}`,
    swallow: `<g class="hd-gc-fly"><path d="M-16 -28 q10 2 16 -2 q6 4 16 2 l-10 6 l6 8 l-10 -5 l-4 4 l-4 -4 l-10 5 l6 -8z" fill="#2c3e50"/><path d="M-2 -26 q2 3 4 0" fill="#e85a4f"/><path d="M0 -20 V-10" stroke="#888" stroke-width="1"/></g><g class="hd-gbox"><rect x="-14" y="-6" width="28" height="18" rx="2" fill="#fdf6e3" stroke="#c9b77a"/><path d="M-14 -6 l14 10 l14 -10" fill="none" stroke="#c9b77a"/><circle cx="0" cy="4" r="3" fill="#ef3340"/></g>`,
    parachute: `<path d="M-26 -44 q26 -26 52 0 q-6 -4 -13 0 q-6 -4 -13 0 q-6 -4 -13 0 q-7 -4 -13 0z" fill="#ef3340"/><path d="M-26 -44 q8 -18 17 -22 q-6 10 -4 22 q-6 -4 -13 0z" fill="#00b5e2"/><path d="M26 -44 q-8 -18 -17 -22 q6 10 4 22 q6 -4 13 0z" fill="#509e2f"/><path d="M-26 -44 L-10 -7 M-9 -44 L-4 -7 M9 -44 L4 -7 M26 -44 L10 -7" stroke="#666" stroke-width=".7"/>${BOX("#5d6b34", "#d4a634")}`,
    scroll: `<g class="hd-gc-sway"><rect x="-18" y="-14" width="36" height="24" rx="2" fill="#f8f1dc" stroke="#cdbb8a"/><rect x="-21" y="-17" width="6" height="30" rx="3" fill="#b5884a"/><rect x="15" y="-17" width="6" height="30" rx="3" fill="#b5884a"/>${[0, 1, 2].map((i) => `<path d="M-11 ${-7 + i * 6} h22" stroke="#cdbb8a" stroke-width="1.2"/>`).join("")}<circle cx="0" cy="12" r="4" fill="#ef3340"/></g>`,
  };
  const label = hero.getAttribute("data-hd-label") || "";
  // Hər bayram: [daşıyıcı, [ [başlıq, mətn, cta?], ... ]] — hər element ayrıca hədiyyədir
  const GIFT = {
    qadin: ["butterfly", [
      ["Sizə bahar buketi 💐", "Bu gün sevdiklərinizi sevindirin. Hədiyyə büdcəsini əvvəlcədən planlaşdırsanız, bayram cibinizə ağır gəlməz.", ["Yığım planı qurun", "#save"]],
      ["Bilirdinizmi? 💐", "Beynəlxalq Qadınlar Günü ideyası 1910-cu ildə Kopenhagendə keçirilən konfransda irəli sürülüb."],
      ["Kiçik sürpriz 🎁", "Ən dəyərli hədiyyə diqqətdir: bu gün analarınıza, bacılarınıza və həyat yoldaşınıza zəng edin."]]],
    novruz: ["wind", [
      ["Novruz xonçası 🌱", "Gələn ilin bayram süfrəsi üçün yığıma bu gündən başlayın — kiçik aylıq məbləğ bol süfrə olur.", ["Yığım planı qurun", "#save"]],
      ["Dörd çərşənbə 🔥", "Novruzdan əvvəlki dörd çərşənbə — Su, Od, Yel və Torpaq — təbiətin oyanışının mərhələlərini simvolizə edir."],
      ["Bilirdinizmi? 🌱", "Novruz bayramı 2009-cu ildən UNESCO-nun Bəşəriyyətin Qeyri-Maddi Mədəni İrs siyahısındadır."]]],
    ramazan: ["lantern", [
      ["Bərəkət fənəri 🌙", "Paylaşmaq bərəkət gətirir. Gəlirinizin kiçik bir hissəsini xeyriyyə üçün ayırmağı planlaşdırın."],
      ["Bayram süfrəsi 🍽️", "Bayram xərclərini əvvəlcədən hesablasanız, ay sonu büdcəniz rahat olar.", ["Yığım planı qurun", "#save"]],
      ["Fitrə 🤲", "Ramazan bayramında fitrə sədəqəsi vermək ənənədir — ehtiyacı olanları sevindirin."]]],
    qurban: ["dove", [
      ["Mərhəmət göyərçini 🕊️", "Qurban bayramı paylaşmaq bayramıdır. Süfrənizi yaxınlarınız və ehtiyacı olanlarla bölüşün."],
      ["Paylaşmaq 🍲", "Qurban ətinin bir hissəsini qohum-qonşuya, bir hissəsini ehtiyacı olanlara paylamaq ənənədir."],
      ["Bərəkət 🐑", "Bayram xərclərini planlaşdırın — paylaşmaq sevinci büdcə narahatlığına qalib gəlsin.", ["Yığım planı qurun", "#save"]]]],
    qelebe: ["dove", [
      ["Sülh göyərçini 🕊️", "Müharibədə həlak olanların xatirəsi qarşısında baş əyirik. Sülh ən böyük hədiyyədir."],
      ["Bilirdinizmi? 🎖️", "İkinci Dünya müharibəsində yüz minlərlə azərbaycanlı cəbhədə vuruşub."],
      ["Xatirə 🌸", "Bu gün müharibə veteranlarını ziyarət edin, onlara diqqət göstərin."]]],
    musteqillik: ["balloons", [
      ["Bilirdinizmi? 🇦🇿", "Azərbaycan Xalq Cümhuriyyəti qadınlara seçki hüququ verən ilk müsəlman ölkələrindən biri olub."],
      ["Bilirdinizmi? 🏛️", "Azərbaycan Xalq Cümhuriyyəti cəmi 23 ay yaşayıb, amma Şərqdə ilk parlamentli respublika kimi tarixə düşüb."],
      ["Müstəqillik bizimdir 🇦🇿", "Bayramınız mübarək! Müstəqilliyimiz əbədi olsun."]]],
    bayraq: ["balloons", [
      ["Bilirdinizmi? 🇦🇿", "Bayrağımızda mavi rəng türkçülüyü, qırmızı müasirliyi, yaşıl isə islam mədəniyyətini təmsil edir."],
      ["Bilirdinizmi? 🌟", "Bayrağımızdakı səkkizguşəli ulduz çox vaxt \"Azərbaycan\" sözünün ərəb əlifbasındakı səkkiz hərfi ilə izah olunur."],
      ["Bayraq Meydanı 🏳️", "Bakıdakı Dövlət Bayrağı Meydanı 2010-cu ildə açılıb."]]],
    berpa: ["balloons", [
      ["Bilirdinizmi? 🇦🇿", "1991-ci il 18 oktyabrda qəbul edilən Konstitusiya Aktı müstəqilliyimizin hüquqi əsasını qoydu."],
      ["Bilirdinizmi? 🗳️", "1991-ci il dekabrın 29-da keçirilən referendumda xalq müstəqilliyə səs verib."],
      ["Bayramınız mübarək! 🇦🇿", "Müstəqilliyimiz əbədi olsun!"]]],
    dircelis: ["balloons", [
      ["Birlik şarları 🇦🇿", "1988-ci ilin noyabrında Azadlıq meydanında başlayan mitinqlər günlərlə davam edib və milli oyanışın simvoluna çevrilib."],
      ["Birlik 🤝", "Milli Dirçəliş Günü birliyimizin gücünü xatırladır. Bayramınız mübarək!"],
      ["Gələcəyə 🌱", "Bu gün gələcəyiniz üçün kiçik bir addım atın — ilk yığım hədəfinizi qoyun.", ["Yığım planı qurun", "#save"]]]],
    qurtulus: ["swallow", [
      ["Yeni səhər məktubu ✉️", "Hər yeni başlanğıc kiçik bir addımla başlayır. Maliyyə hədəfinizi bu gün qoyun.", ["Hədəf qoyun", "#save"]],
      ["Bilirdinizmi? ☀️", "Milli Qurtuluş Günü 1997-ci ildən rəsmi bayram kimi qeyd olunur."],
      ["Bayramınız mübarək! 🇦🇿", "Birliyimiz və sabitliyimiz əbədi olsun!"]]],
    ordu: ["parachute", [
      ["Ordumuza eşq olsun! 🎖️", "Vətənimizi qoruyan hər bir əsgərimizə minnətdarıq. Bayramınız mübarək!"],
      ["Bilirdinizmi? 🎖️", "Milli ordumuz 1918-ci il 26 iyunda Azərbaycan Xalq Cümhuriyyətinin qərarı ilə yaradılıb."],
      ["Qazilərimizə 💐", "Bu gün tanıdığınız qazilərə və hərbçilərə təşəkkür edin."]]],
    zefer: ["parachute", [
      ["Zəfər hədiyyəsi 🏆", "44 günlük Vətən müharibəsində qazanılan Zəfər hər birimizindir. Şəhidlərimizə rəhmət, qazilərimizə can sağlığı!"],
      ["Bilirdinizmi? 🏰", "Şuşa 2021-ci ildə Azərbaycanın mədəniyyət paytaxtı elan edilib."],
      ["Xarıbülbül 🌸", "Xarıbülbül çiçəyi Şuşanın və Qarabağın simvoludur."]]],
    azad: ["parachute", [
      [`<span>${label.replace(/[<&>"]/g, "")}</span> 🇦🇿`, "Qarabağ Azərbaycandır!"],
      ["Böyük Qayıdış 🏡", "Azad edilən torpaqlarda Böyük Qayıdış davam edir — şəhər və kəndlər yenidən qurulur."],
      ["Şəhidlərimizə rəhmət 🌹", "Torpaqlarımızın azadlığı uğrunda canından keçənləri ehtiramla anırıq."]]],
    konstitusiya: ["scroll", [
      ["Bilirdinizmi? 📜", "1995-ci il Konstitusiyası ümumxalq səsverməsi (referendum) ilə qəbul olunub."],
      ["Bilirdinizmi? ⚖️", "Konstitusiya dövlətin əsas qanunudur — bütün digər qanunlar ona uyğun olmalıdır."],
      ["Bayramınız mübarək! 📜", "Hüquqlarınızı bilin — bu, gündəlik maliyyə qərarlarında da sizi qoruyur."]]],
  };
  const g = GIFT[key];
  if (g && tone !== "anim") {
    const [carrier, items] = g;
    const pop = document.createElement("div");
    pop.className = "hd-gift-pop";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Bayram hədiyyəsi");
    hero.append(pop);
    let opener = null;
    const close = () => { pop.hidden = true; if (opener) opener.focus(); };
    pop.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    items.forEach(([title, text, cta], i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `hd-gift hd-gift-${carrier} hd-slot${i}`;
      btn.setAttribute("aria-label", `Bayram hədiyyəsini açın (${i + 1}/${items.length})`);
      btn.innerHTML = `<svg viewBox="-34 -72 68 92" aria-hidden="true" focusable="false"><g class="hd-gift-in">${CARRY[carrier]}</g></svg>`;
      hero.append(btn);
      btn.addEventListener("click", () => {
        opener = btn;
        btn.classList.add("opened");
        pop.innerHTML = `<button type="button" class="hd-gift-x" aria-label="Bağla">×</button>
          <div class="hd-gift-count">${hero.querySelectorAll(".hd-gift.opened").length}/${items.length}</div>
          <div class="hd-gift-title">${title}</div><p>${text}</p>${cta ? `<a class="hd-gift-cta" href="${cta[1]}">${cta[0]} →</a>` : ""}`;
        pop.hidden = false;
        pop.style.animation = "none"; void pop.offsetWidth; pop.style.animation = "";
        pop.querySelector(".hd-gift-x").addEventListener("click", close);
        const c2 = pop.querySelector(".hd-gift-cta");
        if (c2) c2.addEventListener("click", () => { pop.hidden = true; });
        if (animOn) {
          const b = btn.getBoundingClientRect(), h = hero.getBoundingClientRect();
          for (let k = 0; k < 18; k++) {
            const c = document.createElement("i");
            c.className = "hd-gift-cf";
            c.style.cssText = `left:${b.left - h.left + b.width / 2}px;top:${b.top - h.top + b.height * .7}px;background:${pick([...TRI, "#f2c94c", "#fff"])};--x:${rnd(-70, 70).toFixed(0)}px;--y:${rnd(-80, -20).toFixed(0)}px;--r:${rnd(-360, 360).toFixed(0)}deg`;
            hero.appendChild(c);
            setTimeout(() => c.remove(), 1100);
          }
        }
        pop.querySelector(".hd-gift-x").focus();
      });
    });
  }

  /* ---------- İdarə: animasiya açarı, görünmə, gizli tab ---------- */
  function sync() {
    const run = animOn && inView && !document.hidden;
    hero.classList.toggle("hd-paused", !run);
    [...stage.querySelectorAll("svg"), topEl].forEach((s) => {
      if (!s || !s.pauseAnimations) return;
      run ? s.unpauseAnimations() : s.pauseAnimations();
    });
    if (!ctx) return;
    canvas.hidden = !animOn;
    if (run && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
    else if (!run && running) { running = false; cancelAnimationFrame(raf); }
  }
  document.addEventListener("motion:change", (e) => { animOn = !!(e.detail && e.detail.on); sync(); });
  document.addEventListener("visibilitychange", sync);
  if (window.IntersectionObserver) new IntersectionObserver((en) => { inView = en[0].isIntersecting; sync(); }).observe(hero);
  sync();
})();
