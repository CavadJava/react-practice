(function () {
  "use strict";

  /* ---------- Ticarət (trade): səhm və istiqraz alqı-satqısı — komissiya, mənfəət, zərərsiz satış qiyməti ----------
     Platformalar data/trade.json-dan oxunur (ABB və digər banklar əlavə olunduqca kartları və seçimi avtomatik görünür):
       { "name": "...", "bank": "...", "url": "https://...", "commissionPct": 0.25, "minCommission": 1,
         "currency": "USD", "markets": ["..."], "minDeposit": 100, "note": "..." }
     Komissiya hər əməliyyatda: max(məbləğ × faiz, minimum). */
  const USD_AZN = 1.70; // sayt üzrə sabit məzənnə
  const SYM = { USD: "$", AZN: "₼" };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n, sym, d = 2) =>
    Number(n || 0).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d }) + " " + sym;
  const r2 = (n) => Math.round(Number(((Number(n) || 0) * 100).toFixed(6))) / 100;
  const val = (id) => { const v = parseFloat($(id).value); return isFinite(v) && v > 0 ? v : 0; };
  const signed = (v, sym) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), sym);

  let PLATFORMS = [];

  function blank(msg) {
    $("tradeNet").textContent = "—";
    $("tradeNetNote").textContent = "";
    $("tradeEven").innerHTML = `<p class="imp-warn mb-0">${esc(msg)}</p>`;
    $("tradeTable").innerHTML = "";
    $("tradeFoot").textContent = "";
  }

  function calc() {
    const cur = $("tradeCur").value, sym = SYM[cur] || "$";
    document.querySelectorAll("#trade .trade-sym").forEach((s) => { s.textContent = sym; });
    const pct = val("tradeComm") / 100, min = val("tradeMin"), fee = val("tradeFee");
    const buy = val("tradeBuy"), sell = val("tradeSell"), qty = Math.floor(val("tradeQty")), tax = val("tradeTax");

    if (!(buy > 0) || !(sell > 0) || !(qty >= 1)) return blank("Alış və satış qiymətini, sayı (ən azı 1) yazın.");
    if (pct >= 1) return blank("Komissiya 100%-dən az olmalıdır.");
    if (tax > 100) return blank("Vergi 100%-dən çox ola bilməz.");

    const comm = (amount) => r2(Math.max(amount * pct, min));
    const buyAmt = r2(buy * qty), buyComm = comm(buyAmt);
    const cost = r2(buyAmt + buyComm + fee);
    const sellAmt = r2(sell * qty), sellComm = comm(sellAmt);
    const proceeds = r2(sellAmt - sellComm);
    const profit = r2(proceeds - cost);
    const taxAmt = profit > 0 ? r2(profit * tax / 100) : 0;
    const net = r2(profit - taxAmt);
    const ret = cost > 0 ? (net / cost) * 100 : 0;

    // Zərərsiz satış qiyməti: satışdan qalan (komissiyadan sonra) qoyuluşu tam qaytarır
    let even = cost / (qty * (1 - pct));
    if (even * qty * pct < min) even = (cost + min) / qty;
    even = Math.ceil(even * 100 - 1e-6) / 100; // sentə yuxarı — bu qiymətdən aşağı zərərdir

    $("tradeNet").textContent = signed(net, sym);
    $("tradeNetNote").textContent = `Gəlirlilik: ${ret >= 0 ? "+" : "−"}${Math.abs(ret).toFixed(2)}%`
      + (cur === "USD" ? ` · ≈ ${signed(r2(net * USD_AZN), "₼")}` : "");

    const move = ((even - buy) / buy) * 100;
    $("tradeEven").innerHTML = `
      <div class="imp-sale-row">
        <span class="imp-sale-label">Zərərsiz satış qiyməti</span>
        <strong class="imp-sale-price">${fmt(even, sym)}</strong>
      </div>
      <div class="imp-sale-sub">Komissiyalar çıxandan sonra pulunuz bu qiymətdə tam qayıdır — alışdan ${move >= 0 ? "+" : "−"}${Math.abs(move).toFixed(2)}% hərəkət lazımdır.</div>
      <div class="imp-sale-sub">Komissiyalar cəmi: <b>${fmt(r2(buyComm + sellComm), sym)}</b></div>`;

    const row = (label, amount, detail = "", cls = "") =>
      `<tr class="${cls}"><td class="small">${label}${detail ? `<div class="imp-detail">${detail}</div>` : ""}</td><td class="text-end">${amount}</td></tr>`;
    const commNote = (amount) => (amount * pct < min ? `minimum ${fmt(min, sym)}` : `${(pct * 100).toFixed(2)}%`);
    $("tradeTable").innerHTML = [
      row("Alış", fmt(buyAmt, sym), `${qty} ədəd × ${fmt(buy, sym)}`),
      row("Alış komissiyası", fmt(buyComm, sym), commNote(buyAmt)),
      fee ? row("Digər xərclər", fmt(fee, sym)) : "",
      row("Qoyuluş — cəmi", fmt(cost, sym), "", "imp-sub"),
      row("Satış", fmt(sellAmt, sym), `${qty} ədəd × ${fmt(sell, sym)}`),
      row("Satış komissiyası", "−" + fmt(sellComm, sym), commNote(sellAmt)),
      row("Satışdan daxil olan", fmt(proceeds, sym), "", "imp-sub"),
      row("Mənfəət (vergidən əvvəl)", signed(profit, sym)),
      tax ? row(`Vergi (${tax}%)`, (taxAmt ? "−" : "") + fmt(taxAmt, sym), profit > 0 ? "mənfəətdən" : "zərərdə vergi yoxdur") : "",
      row("Xalis mənfəət", signed(net, sym), "", "imp-sub"),
    ].join("");

    const p = PLATFORMS[Number($("tradePlatform").value) - 1];
    $("tradeCommSum").textContent = `${p ? p.name + " · " : ""}${$("tradeComm").value || 0}%, min. ${$("tradeMin").value || 0} ${sym}`;
    $("tradeFoot").textContent = (p ? (p.commissionPct != null ? `${p.name}: ${p.commissionPct}%, minimum ${fmt(p.minCommission || 0, SYM[p.currency] || sym)} · ` : `${p.name}: komissiya məlum deyil — öz rəqəminizi yazın · `) : "")
      + (cur === "USD" ? "1 $ = 1.70 ₼" : "Manatla hesab");
  }

  // Platforma seçiləndə komissiyası və valyutası forma yazılır
  function usePlatform(i) {
    const p = PLATFORMS[i - 1];
    $("tradePlatform").value = p ? String(i) : "";
    if (p) {
      if (p.commissionPct != null) $("tradeComm").value = p.commissionPct; // bilinmirsə mövcud rəqəmə toxunmuruq
      if (p.minCommission != null) $("tradeMin").value = p.minCommission;
      if (SYM[p.currency]) $("tradeCur").value = p.currency;
    }
    calc();
  }

  // Platformalar: standart gizli; "Harada alım?" düyməsi ilə açılır. Hər platforma bir sətir: ad, qısa xülasə, keçid
  let UPDATED = "";
  const platBox = $("tradePlatforms"), platBtn = $("tradePlatBtn");
  function setPlats(open) {
    platBox.hidden = !open;
    platBtn.setAttribute("aria-expanded", String(open));
    platBtn.classList.toggle("on", open);
  }
  window.TradeOpenPlatforms = () => setPlats(true); // bayram təklif kartı (newyear.js) bölməni açıb fokuslayır
  platBtn.addEventListener("click", () => setPlats(platBox.hidden));

  let OFFERS = [];
  function renderPlatforms() {
    if (!OFFERS.length) { platBtn.hidden = true; platBox.hidden = true; return; }
    platBtn.hidden = false;
    platBox.innerHTML = OFFERS.map((o) => `
      <div class="trade-plat" tabindex="-1">
        <div class="trade-plat-id"><strong>${esc(o.name)}</strong></div>
        <div class="trade-plat-short">${esc(o.short || "")}</div>
        <div class="trade-plat-act"><a class="trade-cta" href="${esc(o.url)}" target="_blank" rel="noopener nofollow">Keç <span aria-hidden="true">↗</span></a></div>
      </div>`).join("")
      + `<p class="trade-plats-note">Rəsmi saytlara keçid. Komissiya açıq mənbələrdə yoxdur — platformada yoxlayın; səhm, yoxsa CFD aldığınızı da dəqiqləşdirin.${UPDATED ? ` · Yenilənib: ${esc(UPDATED)}` : ""}</p>`;
  }

  $("tradePlatforms").addEventListener("click", (e) => {
    const b = e.target.closest(".trade-use");
    if (!b) return;
    usePlatform(Number(b.dataset.i));
    $("tradeForm").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("tradePlatform").addEventListener("change", (e) => { e.stopPropagation(); usePlatform(Number(e.target.value)); });
  // Komissiyanı əl ilə dəyişəndə platforma seçimi silinir — rəqəm artıq o platformanın deyil
  ["tradeComm", "tradeMin"].forEach((id) => $(id).addEventListener("input", () => { $("tradePlatform").value = ""; }));

  /* ---------- Canlı qiymət: öz serverimizin /api/quote endpoint-i (Yahoo Finance, gecikmiş ola bilər) ---------- */
  async function loadQuote(sym) {
    sym = String(sym || "").trim().toUpperCase();
    const out = $("tradeQuote");
    if (!/^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(sym)) { out.textContent = "Simvol düzgün deyil (məs. AAPL)."; return; }
    document.querySelectorAll(".trade-chip").forEach((c) => c.classList.toggle("on", c.dataset.sym === sym));
    out.textContent = `${sym} yüklənir…`;
    try {
      const r = await fetch(`api/quote?symbols=${encodeURIComponent(sym)}`, { cache: "no-store" });
      const q = (await r.json()).quotes?.[sym];
      if (!q) throw new Error("tapılmadı");
      if (q.currency !== "USD") { out.textContent = `${sym}: valyuta ${q.currency} — yalnız dollar qiymətləri dəstəklənir.`; return; }
      $("tradeCur").value = "USD";
      $("tradeBuy").value = q.price.toFixed(2);
      if (!(val("tradeSell") > 0)) $("tradeSell").value = q.price.toFixed(2);
      const ch = q.changePct, when = q.time ? new Date(q.time).toLocaleDateString("az-AZ") : "";
      out.innerHTML = `<b>${esc(q.name)}</b> (${esc(q.symbol)}): <b>${fmt(q.price, "$")}</b>`
        + (ch == null ? "" : ` <span class="${ch >= 0 ? "trade-up" : "trade-down"}">${ch >= 0 ? "+" : "−"}${Math.abs(ch).toFixed(2)}%</span>`)
        + ` · son bağlanış ${esc(when)} · alış qiymətinə yazıldı`;
      calc();
    } catch (e) {
      out.textContent = `${sym} üçün qiymət alınmadı — qiyməti əl ilə yaza bilərsiniz.`;
    }
  }
  $("tradeChips").addEventListener("click", (e) => { const c = e.target.closest(".trade-chip"); if (c) loadQuote(c.dataset.sym); });
  $("tradeSym").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadQuote(e.target.value); } });
  $("tradeSym").addEventListener("change", (e) => { if (e.target.value.trim()) loadQuote(e.target.value); });

  /* ---------- Canlı bazar cədvəli: hər 1 saniyədən bir /api/quote; sətirlər yerində yenilənir ----------
     Server hər simvolu Yahoo-dan ən çox 5 saniyədən bir çəkir; bazar bağlıdırsa qiymət dəyişmir. */
  const BASE = ["AAPL", "TSLA", "NVDA", "MSFT", "AMZN", "GOOGL", "META", "NFLX", "AMD", "AVGO", "JPM", "KO"];
  const MAX_EXTRA = 4; // server bir sorğuda ən çox 16 simvol qəbul edir
  const market = $("tradeMarket"), lastPx = new Map();
  let extras = [];
  try { extras = (JSON.parse(localStorage.getItem("tradeExtra") || "[]") || []).filter((s) => /^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(s) && !BASE.includes(s)).slice(0, MAX_EXTRA); } catch (e) { /* yaddaş bağlıdır */ }
  const WATCH = () => [...BASE, ...extras];
  const saveExtras = () => { try { localStorage.setItem("tradeExtra", JSON.stringify(extras)); } catch (e) { /* yaddaş bağlıdır */ } };
  const rowHtml = (s, extra) => `<tr data-sym="${s}" tabindex="0" aria-label="${s}: qrafiki aç">
      <td><span class="trade-sym-name">${s}${extra ? ' <button type="button" class="trade-rm" aria-label="' + s + ' siyahıdan çıxar" title="Siyahıdan çıxar">×</button>' : ""}</span><span class="trade-sym-sub">yüklənir…</span></td>
      <td class="text-end"><span class="trade-px">—</span></td><td class="text-end"><span class="trade-chg flat">—</span></td>
      <td class="trade-col-chart"></td>
      <td class="text-end"><span class="btn-soft trade-go">Hesabla <span class="arr">→</span></span></td></tr>`;
  const renderRows = () => { market.innerHTML = BASE.map((s) => rowHtml(s, false)).join("") + extras.map((s) => rowHtml(s, true)).join(""); };
  renderRows();

  function spark(arr, prev, dir) {
    if (!arr || arr.length < 2) return "";
    const W = 120, H = 36, P = 3;
    const lo = Math.min(...arr, prev || Infinity), hi = Math.max(...arr, prev || -Infinity), span = hi - lo || 1;
    const x = (i) => (i / (arr.length - 1)) * W, y = (v) => P + (1 - (v - lo) / span) * (H - 2 * P);
    const d = arr.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    return `<svg class="trade-spark ${dir}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`
      + (prev ? `<line class="base" x1="0" x2="${W}" y1="${y(prev).toFixed(1)}" y2="${y(prev).toFixed(1)}"/>` : "")
      + `<path class="fill" d="${d}L${W} ${H}L0 ${H}Z"/><path class="line" d="${d}"/></svg>`;
  }

  function paint(q) {
    const tr = market.querySelector(`tr[data-sym="${q.symbol}"]`);
    if (!tr) return;
    const ch = q.changePct, dir = ch == null || Math.abs(ch) < 0.005 ? "flat" : ch > 0 ? "up" : "down";
    const old = lastPx.get(q.symbol);
    tr.querySelector(".trade-sym-sub").textContent = q.name;
    const px = tr.querySelector(".trade-px");
    px.textContent = fmt(q.price, "$");
    if (old != null && old !== q.price) {
      px.classList.remove("tick-up", "tick-down"); void px.offsetWidth;
      px.classList.add(q.price > old ? "tick-up" : "tick-down");
    }
    lastPx.set(q.symbol, q.price);
    const chg = tr.querySelector(".trade-chg");
    chg.className = `trade-chg ${dir}`;
    chg.textContent = ch == null ? "—" : `${dir === "up" ? "▲" : dir === "down" ? "▼" : "•"} ${Math.abs(ch).toFixed(2)}%`;
    chg.setAttribute("aria-label", ch == null ? "" : `${ch >= 0 ? "qalxıb" : "düşüb"} ${Math.abs(ch).toFixed(2)} faiz`);
    tr.querySelector(".trade-col-chart").innerHTML = spark(q.spark, q.prevClose, dir);
  }

  let pollTimer = 0, failures = 0, liveQuotes = {};
  const setLive = (on, txt) => { $("tradeLive").className = `trade-live ${on ? "on" : "off"}`; $("tradeLiveTxt").textContent = txt; };
  const visible = () => !document.hidden && !$("trade").classList.contains("d-none");

  async function poll() {
    clearTimeout(pollTimer);
    if (!visible()) { pollTimer = setTimeout(poll, 1000); return; }
    try {
      const r = await fetch(`api/quote?symbols=${WATCH().join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      const d = await r.json();
      const list = Object.values(d.quotes || {});
      if (!list.length) throw new Error("boş");
      list.forEach((q) => { liveQuotes[q.symbol] = q; paint(q); });
      const all = Object.values(liveQuotes), up = all.filter((q) => q.changePct > 0.005).length, down = all.filter((q) => q.changePct < -0.005).length;
      $("tradeSummary").textContent = `▲ ${up} qalxır · ▼ ${down} düşür`;
      failures = 0;
      setLive(true, `canlı · ${new Date().toLocaleTimeString("az-AZ")}`);
    } catch (e) {
      failures++;
      setLive(false, failures > 2 ? "bağlantı yoxdur — son qiymətlər göstərilir" : "yenilənir…");
    }
    pollTimer = setTimeout(poll, failures > 5 ? 5000 : 1000);
  }
  document.addEventListener("tab:show", (e) => { if (e.detail === "trade") poll(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

  // Sətirə klik → şam qrafiki (candles.js); "Hesabla" düyməsi və qrafikdəki "Kalkulyatora götür" → kalkulyator
  function markRow(sym) {
    market.querySelectorAll("tr.sel").forEach((x) => x.classList.remove("sel"));
    const tr = market.querySelector(`tr[data-sym="${sym}"]`);
    if (tr) tr.classList.add("sel");
  }
  function toCalc(sym) {
    markRow(sym);
    loadQuote(sym);
    $("tradeForm").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function pickRow(tr, viaCalc) {
    const sym = tr.dataset.sym;
    if (viaCalc || !window.TradeChart) return toCalc(sym);
    markRow(sym);
    window.TradeChart.open(sym);
  }
  market.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-sym]");
    if (!tr) return;
    if (e.target.closest(".trade-rm")) { extras = extras.filter((s) => s !== tr.dataset.sym); saveExtras(); delete liveQuotes[tr.dataset.sym]; lastPx.delete(tr.dataset.sym); tr.remove(); return; }
    pickRow(tr, !!e.target.closest(".trade-go"));
  });
  market.addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-sym]"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickRow(tr, false); } });
  document.addEventListener("trade:calc", (e) => toCalc(e.detail));
  // Şam qrafikindən: seçilmiş şamın bağlanış qiyməti alış və ya satış qiyməti kimi yazılır
  document.addEventListener("trade:price", (e) => {
    const { sym, price, side } = e.detail || {};
    if (!(price > 0)) return;
    markRow(sym);
    $("tradeCur").value = "USD";
    $(side === "sell" ? "tradeSell" : "tradeBuy").value = price.toFixed(2);
    $("tradeQuote").textContent = `${sym}: ${price.toFixed(2)} $ ${side === "sell" ? "satış" : "alış"} qiyməti kimi yazıldı (seçilmiş şamın bağlanışı).`;
    calc();
    $("tradeForm").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  /* ---------- Axtarış: ad və ya simvol (Tesla → TSLA); nəticəyə klik cədvələ əlavə edir və qrafiki açır ---------- */
  const sIn = $("tradeSearch"), sList = $("tradeSearchList");
  let sTimer = 0, sTok = 0, sItems = [], sAct = -1;
  const sClose = () => { sList.hidden = true; sIn.setAttribute("aria-expanded", "false"); sAct = -1; };
  function sRender(items, msg) {
    sItems = items; sAct = -1;
    sList.innerHTML = items.length
      ? items.map((x, i) => `<li role="option" id="tsr${i}" data-i="${i}"><b>${esc(x.symbol)}</b><span>${esc(x.name)}</span><small>${esc(x.exchange)}${x.type === "ETF" ? " · ETF" : ""}</small></li>`).join("")
      : `<li class="trade-search-msg" role="presentation">${esc(msg || "Heç nə tapılmadı")}</li>`;
    sList.hidden = false; sIn.setAttribute("aria-expanded", "true");
  }
  function addSymbol(x) {
    const sym = x.symbol;
    sClose(); sIn.value = "";
    if (!WATCH().includes(sym)) {
      if (extras.length >= MAX_EXTRA) extras.shift(); // ən köhnə əlavə olunan çıxır
      extras.push(sym); saveExtras(); renderRows();
      Object.values(liveQuotes).forEach(paint);
    }
    const tr = market.querySelector(`tr[data-sym="${sym}"]`);
    if (tr) { const sub = tr.querySelector(".trade-sym-sub"); if (!liveQuotes[sym]) sub.textContent = x.name; markRow(sym); }
    if (window.TradeChart) window.TradeChart.open(sym);
    poll();
  }
  async function sSearch(q) {
    const my = ++sTok;
    try {
      const r = await fetch(`api/search?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: AbortSignal.timeout(7000) });
      const d = await r.json();
      if (my !== sTok) return;
      sRender(d.results || [], d.error ? "Axtarış alınmadı" : "");
    } catch (e) { if (my === sTok) sRender([], "Axtarış alınmadı — bir az sonra yoxlayın"); }
  }
  sIn.addEventListener("input", () => {
    clearTimeout(sTimer);
    const q = sIn.value.trim();
    if (!q) { sTok++; sClose(); return; }
    sTimer = setTimeout(() => sSearch(q), 250);
  });
  sIn.addEventListener("keydown", (e) => {
    const n = sItems.length;
    if (e.key === "Escape") { sClose(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (sList.hidden || !n) return;
      e.preventDefault();
      sAct = (sAct + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      sList.querySelectorAll("li").forEach((li, i) => { li.classList.toggle("act", i === sAct); li.setAttribute("aria-selected", i === sAct); });
      sIn.setAttribute("aria-activedescendant", "tsr" + sAct);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const q = sIn.value.trim().toUpperCase();
      if (sAct >= 0 && sItems[sAct]) addSymbol(sItems[sAct]);
      else if (sItems.length) addSymbol(sItems[0]);
      else if (/^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(q)) addSymbol({ symbol: q, name: q });
    }
  });
  sList.addEventListener("click", (e) => { const li = e.target.closest("li[data-i]"); if (li) addSymbol(sItems[Number(li.dataset.i)]); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".trade-search")) sClose(); });
  poll();

  fetch("data/trade.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      PLATFORMS = (d && Array.isArray(d.platforms) ? d.platforms : []).filter((p) => p && p.name);
      OFFERS = (d && Array.isArray(d.offers) ? d.offers : []).filter((o) => o && o.name && /^https:\/\//.test(o.url || ""));
      window.TradeOffers = OFFERS; // bayram hədiyyə təklifləri (newyear.js) də buradan oxuyur
      $("tradePlatform").insertAdjacentHTML("beforeend",
        PLATFORMS.map((p, k) => `<option value="${k + 1}">${esc(p.name)}${p.bank ? ` — ${esc(p.bank)}` : ""}</option>`).join(""));
      UPDATED = (d && d.updated) || "";
      renderPlatforms();
      calc();
    })
    .catch(() => {});

  $("tradeForm").addEventListener("input", calc);
  $("tradeForm").addEventListener("change", calc);
  $("tradeForm").addEventListener("submit", (e) => e.preventDefault());
  renderPlatforms();
  calc();
})();
