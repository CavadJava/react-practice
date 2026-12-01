(function () {
  "use strict";

  /* ---------- Dil seçimi (devscallix.com məntiqi): dil URL-dən gəlir — "/" Azərbaycanca (standart), "/en", "/ru" ----------
     Cookie/yaddaş yoxdur. Səhifə Azərbaycanca yazılıb; EN/RU-da mətnlər i18n-dict.js lüğəti ilə yerində dəyişdirilir,
     sonradan JS-in yaratdığı mətnlər də (MutationObserver) tərcümə olunur. Lüğətdə olmayan mətn Azərbaycanca qalır. */
  const LANGS = [
    { code: "az", path: "/", label: "Azərbaycanca", flag: "🇦🇿" },
    { code: "en", path: "/en", label: "English", flag: "🇬🇧" },
    { code: "ru", path: "/ru", label: "Русский", flag: "🇷🇺" },
  ];
  const m = /^\/(en|ru)(?:\/|$)/.exec(location.pathname);
  const lang = m ? m[1] : "az";
  const cur = LANGS.find((l) => l.code === lang);
  window.SiteLang = lang;
  document.documentElement.lang = lang;

  /* ---------- Dil menyusu ---------- */
  const UI = {
    az: { menu: "Dil seçimi", sel: "seçilib" },
    en: { menu: "Language", sel: "selected" },
    ru: { menu: "Выбор языка", sel: "выбрано" },
  }[lang];
  const btn = document.getElementById("langBtn"), menu = document.getElementById("langMenu");
  if (btn && menu) {
    btn.setAttribute("aria-label", `${UI.menu}: ${cur.label}`);
    btn.querySelector(".lang-flag").textContent = cur.flag;
    const curEl = btn.querySelector(".lang-cur");
    curEl.textContent = cur.label;
    curEl.setAttribute("lang", lang);
    menu.querySelector("ul").setAttribute("aria-label", UI.menu);
    const links = [...menu.querySelectorAll("a[data-lang]")];
    links.forEach((a) => {
      const on = a.dataset.lang === lang;
      if (on) {
        a.setAttribute("aria-current", "true");
        const s = document.createElement("span");
        s.className = "visually-hidden";
        s.textContent = ` (${UI.sel})`;
        a.appendChild(s);
      }
      // Dil dəyişəndə açıq tab (#loan, #cargo …) saxlanılır
      a.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        location.href = a.getAttribute("href") + location.hash;
      });
    });
    const open = (v, focusItem) => {
      menu.hidden = !v;
      btn.setAttribute("aria-expanded", String(v));
      if (v && focusItem) (links.find((a) => a.dataset.lang === lang) || links[0]).focus();
    };
    btn.addEventListener("click", () => open(menu.hidden, true));
    btn.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); open(true, true); } });
    menu.addEventListener("keydown", (e) => {
      const i = links.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); links[(i + (e.key === "ArrowDown" ? 1 : links.length - 1)) % links.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); links[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); links[links.length - 1].focus(); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { open(false); btn.focus(); } });
    document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest("#langSwitch")) open(false); });
    menu.addEventListener("focusout", (e) => { if (!e.relatedTarget || !e.relatedTarget.closest("#langSwitch")) open(false); });
  }

  if (lang === "az") return; // Azərbaycanca — orijinal mətn

  /* ---------- Tərcümə ---------- */
  const idx = lang === "en" ? 0 : 1;
  const D = window.I18N_DICT || {}, P = window.I18N_PATTERNS || [];
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  function tr(s) {
    const k = norm(s);
    if (!k) return null;
    const v = D[k];
    if (v && v[idx] !== undefined) return v[idx];
    // Qaydanın dəyişən hissələri ($1, $2 …) də lüğətdə varsa tərcümə olunur (məs. "🇹🇷 Türkiyə" → "🇹🇷 Turkey")
    const one = (g) => {
      const k2 = norm(g);
      if (D[k2] && D[k2][idx] !== undefined) return D[k2][idx];
      const q = P.find((p) => p[0].test(k2));
      return q ? k2.replace(q[0], q[1 + idx]) : g;
    };
    // Siyahı da ola bilər: "kredit, depozit və USD almaq" → hər hissə ayrıca
    const sub = (g) => {
      if (!g) return g;
      const whole = one(g);
      if (whole !== g) return whole; // tam cümlə lüğətdədirsə, hissələrə bölmə
      const parts = norm(g).replace(/(\S+) almaq və satmaq/, "$1 almaq-satmaq").split(/, | və /);
      if (parts.length < 2) { const t1 = one(parts[0]); return t1 === parts[0] ? g : t1; }
      const tt = parts.map(one), and = idx ? " и " : " and ";
      return /, /.test(g) && !/ və /.test(g) ? tt.join(", ") : tt.slice(0, -1).join(", ") + and + tt[tt.length - 1];
    };
    for (const p of P) {
      const mm = p[0].exec(k);
      if (mm) return p[1 + idx].replace(/\$(\d)/g, (_, n) => sub(mm[Number(n)] || ""));
    }
    // Əvvəlində emoji/simvol varsa ("ℹ️ …", "💵 …"): onu saxla, qalanını tərcümə et
    // ("ℹ" Unicode-da hərf sayılır, ona görə ilk "söz"ə baxılır: içində latın/AZ hərfi yoxdursa — simvoldur)
    const em = /^(\S{1,4}\s+)(\p{L}.*)$/u.exec(k);
    if (em && !/[\p{Script=Latin}\p{Script=Cyrillic}\p{N}]/u.test(em[1])) { const t = tr(em[2]); if (t !== null) return em[1] + t; }
    return null;
  }
  function doText(n) {
    const t = tr(n.nodeValue);
    if (t === null || t === norm(n.nodeValue)) return;
    const lead = /^\s*/.exec(n.nodeValue)[0], trail = /\s*$/.exec(n.nodeValue)[0];
    n.nodeValue = lead + t + (t ? trail : "");
  }
  const ATTR = ["placeholder", "aria-label", "title"];
  function doEl(el) {
    for (const a of ATTR) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const t = tr(v);
      if (t !== null && t !== v) el.setAttribute(a, t);
    }
  }
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|CODE)$/;
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || SKIP.test(root.tagName) || root.closest("#langSwitch")) return;
    doEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && (SKIP.test(n.tagName) || n.id === "langSwitch") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n; (n = w.nextNode()); ) (n.nodeType === 3 ? doText(n) : doEl(n));
  }

  const META = {
    en: ["Muqayise.az — financial calculators", "Car import, loan, deposit, currency, salary and HYS calculators — with Azerbaijani banks and 2026 tax rules."],
    ru: ["Muqayise.az — финансовые калькуляторы", "Калькуляторы ввоза авто, кредитов, депозитов, валюты, зарплаты и HYS — по банкам Азербайджана и налоговым правилам 2026 года."],
  }[lang];
  document.title = META[0];
  const md = document.querySelector('meta[name="description"]');
  if (md) md.setAttribute("content", META[1]);

  walk(document.body);
  new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === "childList") r.addedNodes.forEach(walk);
      else if (r.type === "characterData") doText(r.target);
      else if (r.type === "attributes" && r.target.nodeType === 1) doEl(r.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
})();
