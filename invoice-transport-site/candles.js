(function () {
  "use strict";

  /* ---------- Şam (candlestick) qrafiki: kitabxanasız canvas; məlumat /api/candles (Yahoo, gecikmiş ola bilər) ----------
     window.TradeChart.open("AAPL") — Ticarət tabında səhmə klikləyəndə çağırılır. Hər 5 saniyədən bir yenilənir. */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (v, d = 2) => Number(v).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d });
  const vol = (v) => (v >= 1e9 ? nf(v / 1e9) + " mlrd" : v >= 1e6 ? nf(v / 1e6) + " mln" : v >= 1e3 ? nf(v / 1e3, 1) + " min" : String(Math.round(v)));
  const C = { bg: "#131722", grid: "#232a3a", text: "#8b93a7", up: "#26a69a", down: "#ef5350", cross: "#5d667b", ink: "#d6dbe8" };

  const wrap = $("tradeChart"), cv = $("tradeCanvas");
  if (!wrap || !cv) return;
  const ctx = cv.getContext("2d");
  let sym = "", range = "1d", data = null, hover = -1, timer = 0, token = 0;
  // Görünən pəncərə: count şam, sağ kənardan right şam kənardadır. Sıxıb sürüşdürəndə right, təkərlə count dəyişir
  let view = { count: 0, right: 0 }, drag = null, pinT = 0;
  function win() {
    const n = data ? data.candles.length : 0;
    let count = view.count || Math.min(n, Math.max(40, Math.round(n * 0.65)));
    count = Math.max(Math.min(20, n), Math.min(n, count));
    view.right = Math.max(0, Math.min(n - count, view.right));
    const end = n - view.right;
    return [end - count, end];
  }

  const MON = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avq", "sen", "okt", "noy", "dek"];
  // Birja saat qurşağında vaxt: "23 noy 16:00" (Intl-in az-AZ ay adları "M11" verdiyi üçün özümüz yığırıq)
  const fmtTime = (t, withDate) => {
    let p = {};
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: (data && data.tz) || "America/New_York", year: "2-digit", month: "numeric", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
        .formatToParts(new Date(t)).forEach((x) => { p[x.type] = x.value; });
    } catch (e) { const d = new Date(t); p = { day: String(d.getDate()), month: String(d.getMonth() + 1), year: String(d.getFullYear()).slice(2), hour: String(d.getHours()).padStart(2, "0"), minute: String(d.getMinutes()).padStart(2, "0") }; }
    const date = `${Number(p.day)} ${MON[Number(p.month) - 1]}`;
    if (data && data.interval === "1d") return `${date} ${p.year}`;
    const hm = `${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
    return withDate || range !== "1d" ? `${date} ${hm}` : hm;
  };

  function size() {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [w, h];
  }

  function draw() {
    const [W, H] = size();
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (!data) return;
    const all = data.candles, [ws, we] = win(), cs = all.slice(ws, we), n = cs.length;
    const padL = 8, padR = 64, padT = 10, padB = 22, volH = Math.round((H - padT - padB) * 0.18), gap = 8;
    const pw = W - padL - padR, ph = H - padT - padB - volH - gap;
    let lo = Math.min(...cs.map((c) => c.l)), hi = Math.max(...cs.map((c) => c.h));
    const pad = (hi - lo || hi * 0.01) * 0.06; lo -= pad; hi += pad;
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * ph;
    const step = pw / n, x = (i) => padL + step * (i + 0.5);
    const vmax = Math.max(...cs.map((c) => c.v), 1), vy = (v) => padT + ph + gap + volH * (1 - v / vmax);

    ctx.font = "11px system-ui, sans-serif"; ctx.textBaseline = "middle";
    // Qiymət şəbəkəsi və sağ ox
    const ticks = 6;
    for (let i = 0; i <= ticks; i++) {
      const v = lo + ((hi - lo) * i) / ticks, yy = y(v);
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padL, yy + 0.5); ctx.lineTo(padL + pw, yy + 0.5); ctx.stroke();
      ctx.fillStyle = C.text; ctx.textAlign = "left"; ctx.fillText(nf(v), padL + pw + 6, yy);
    }
    // Vaxt oxu: ~6 etiket
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const every = Math.max(1, Math.round(n / Math.max(2, Math.floor(pw / 110))));
    for (let i = 0; i < n; i += every) {
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(x(i) + 0.5, padT); ctx.lineTo(x(i) + 0.5, padT + ph + gap + volH); ctx.stroke();
      ctx.fillStyle = C.text; ctx.fillText(fmtTime(cs[i].t), Math.min(Math.max(x(i), 34), padL + pw - 34), H - 6);
    }
    // Dünənki bağlanış (1 gün): zəif xətt
    if (range === "1d" && data.prevClose > lo && data.prevClose < hi) {
      ctx.setLineDash([2, 4]); ctx.strokeStyle = C.cross; ctx.beginPath(); ctx.moveTo(padL, y(data.prevClose) + 0.5); ctx.lineTo(padL + pw, y(data.prevClose) + 0.5); ctx.stroke(); ctx.setLineDash([]);
    }
    // Şamlar və həcm
    const bw = Math.max(1, Math.min(14, step * 0.7));
    cs.forEach((c, i) => {
      const up = c.c >= c.o, col = up ? C.up : C.down, cx = Math.round(x(i)) + 0.5;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, y(c.h)); ctx.lineTo(cx, y(c.l)); ctx.stroke();
      const top = y(Math.max(c.o, c.c)), hh = Math.max(1, Math.abs(y(c.o) - y(c.c)));
      ctx.fillRect(Math.round(cx - bw / 2), Math.round(top), Math.max(1, Math.round(bw)), Math.round(hh));
      ctx.globalAlpha = 0.45; ctx.fillRect(Math.round(cx - bw / 2), vy(c.v), Math.max(1, Math.round(bw)), padT + ph + gap + volH - vy(c.v)); ctx.globalAlpha = 1;
    });
    // Cari qiymət: nöqtəli xətt və sağda etiket
    const last = all[all.length - 1], base0 = range === "1d" && data.prevClose > 0 ? data.prevClose : all[0].o, lc = last.c >= base0 ? C.up : C.down, ly = y(last.c);
    if (ly >= padT && ly <= padT + ph) {
    ctx.setLineDash([3, 3]); ctx.strokeStyle = lc; ctx.beginPath(); ctx.moveTo(padL, ly + 0.5); ctx.lineTo(padL + pw, ly + 0.5); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = lc; ctx.fillRect(padL + pw + 2, ly - 9, padR - 4, 18);
    ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = "bold 11px system-ui, sans-serif"; ctx.fillText(nf(last.c), padL + pw + 6, ly);
    }
    // Seçilmiş (klik edilmiş) şam: işıqlı zolaq
    const pi = pinT ? cs.findIndex((c) => c.t === pinT) : -1;
    if (pi >= 0) { ctx.fillStyle = "rgba(255,255,255,.10)"; ctx.fillRect(Math.round(x(pi) - step / 2), padT, Math.max(2, Math.round(step)), ph + gap + volH); }
    // Siçan/barmaq xətti
    if (hover >= 0 && hover < n) {
      const hx = Math.round(x(hover)) + 0.5;
      ctx.strokeStyle = C.cross; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, padT + ph + gap + volH); ctx.stroke(); ctx.setLineDash([]);
    }
    cv._geo = { padL, pw, n };
  }

  function legend(i) {
    const [ws, we] = win(), cs = data.candles.slice(ws, we), c = cs[i >= 0 && i < cs.length ? i : cs.length - 1], up = c.c >= c.o, d = c.c - c.o, pct = (d / c.o) * 100;
    const cell = (label, value, hint, cls) => `<div class="tc-cell" title="${esc(hint)}"><small>${label}</small><b class="${cls || ""}">${value}</b></div>`;
    $("tradeChartLegend").innerHTML =
      cell("Şamın vaxtı", esc(fmtTime(c.t, true)), "Bu şamın başladığı vaxt (birja vaxtı ilə)", "tc-time")
      + cell("Açılış", nf(c.o), "Şamın əvvəlində qiymət")
      + cell("Ən yüksək", nf(c.h), "Şam ərzində çatılan ən yüksək qiymət")
      + cell("Ən aşağı", nf(c.l), "Şam ərzində düşülən ən aşağı qiymət")
      + cell("Bağlanış", nf(c.c), "Şamın sonunda qiymət", up ? "tc-up" : "tc-down")
      + cell("Şam üzrə dəyişmə", `${d >= 0 ? "+" : "−"}${nf(Math.abs(d))} (${d >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(2)}%)`, "Bağlanış minus açılış", up ? "tc-up" : "tc-down")
      + cell("Həcm", vol(c.v), "Şam ərzində alınıb-satılan səhm sayı");
  }

  function renderPick() {
    const box = $("tradeChartPick");
    const all = data && data.candles, c = pinT && all ? all.find((k) => k.t === pinT) : null;
    if (!c) { box.hidden = true; box.innerHTML = ""; return; }
    const i = all.indexOf(c), n = all.length;
    const d = c.c - c.o, pct = (d / c.o) * 100, up = d >= 0, rng = c.h - c.l, body = Math.abs(d);
    const up_w = c.h - Math.max(c.o, c.c), lo_w = Math.min(c.o, c.c) - c.l;
    const hi = Math.max(...all.map((k) => k.h)), lo = Math.min(...all.map((k) => k.l));
    const avgV = all.reduce((s, k) => s + k.v, 0) / n, vr = avgV > 0 ? c.v / avgV : 0;
    const sgn = (v) => (v >= 0 ? "+" : "−") + nf(Math.abs(v));
    const IV = { "5m": "5 dəqiqəlik", "15m": "15 dəqiqəlik", "1h": "1 saatlıq", "1d": "1 günlük" }[data.interval] || "";
    const RG = { "1d": "bu gün", "5d": "son 5 gün", "1mo": "son 1 ay", "6mo": "son 6 ay", "1y": "son 1 il" }[range] || "bu dövr";
    const usd = data.currency === "USD", cur = usd ? " $" : "";
    const notes = [];
    const flat = rng > 0 && body / rng < 0.1;
    if (flat) notes.push("Qiymət demək olar ki dəyişmədi — alıcılar və satıcılar bərabər idi.");
    else notes.push(up ? "Bu müddətdə alıcılar çox idi — qiymət qalxdı." : "Bu müddətdə satıcılar çox idi — qiymət düşdü.");
    if (!flat && rng > 0 && up_w / rng > 0.55) notes.push("Qiymət əvvəl xeyli qalxdı, sonra geri düşdü.");
    if (!flat && rng > 0 && lo_w / rng > 0.55) notes.push("Qiymət əvvəl xeyli düşdü, sonra geri qalxdı.");
    if (vr >= 2) notes.push(`Adi vaxtdan ${nf(vr, 1)} dəfə çox adam alıb-satdı — bu anda səhmə maraq artmışdı.`);
    else if (vr > 0 && vr <= 0.4) notes.push("Adi vaxtdan xeyli az adam alıb-satdı.");
    const cell = (l, v, sub, cls) => `<div class="tc-cell"><small>${l}</small><b class="${cls || ""}">${v}</b><span>${sub}</span></div>`;
    const volTxt = vr ? (vr >= 1.15 ? `orta şamdan ${nf(vr, 1)} dəfə çox` : vr <= 0.85 ? `orta şamdan ${nf(1 / vr, 1)} dəfə az` : "orta səviyyədədir") : "";
    box.innerHTML = `<div class="tc-pick-head"><strong>${esc(fmtTime(c.t, true))}</strong><span class="${up ? "tc-up" : "tc-down"}">${up ? "▲ Qalxdı" : "▼ Düşdü"}</span>`
      + `<button type="button" class="tc-pick-x" aria-label="Seçimi bağla">×</button></div>`
      + `<p class="tc-pick-lead">Seçdiyiniz ${IV} dövrdə <b>${esc(data.symbol)}</b> səhmi <b>${nf(c.c)}${cur}</b> ilə bağlandı: əvvəlinə görə <b class="${up ? "tc-up" : "tc-down"}">${sgn(d)}${cur} (${up ? "+" : "−"}${Math.abs(pct).toFixed(2)}%)</b> ${up ? "bahalaşdı" : "ucuzlaşdı"}.</p>`
      + `<div class="tc-pick-grid">`
      + cell("Bu dövrdə qiymət hərəkəti", `${nf(rng)}${cur}`, `ən aşağı ilə ən yüksək qiymət arasında fərq (${nf((rng / c.o) * 100)}%)`)
      + cell(`${RG[0].toUpperCase() + RG.slice(1)} ən yüksək qiymətə görə`, `${sgn(((c.c - hi) / hi) * 100)}%`, `${nf(hi)}${cur} zirvəsindən ${c.c >= hi ? "yuxarıdadır" : "aşağıdadır"}`)
      + cell(`${RG[0].toUpperCase() + RG.slice(1)} ən aşağı qiymətə görə`, `${sgn(((c.c - lo) / lo) * 100)}%`, `${nf(lo)}${cur} dibindən ${c.c >= lo ? "yuxarıdadır" : "aşağıdadır"}`)
      + cell("Alınıb-satılan səhm", `${vol(c.v)}`, volTxt)
      + `</div>`
      + `<ul class="tc-pick-notes">${notes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
      + (usd ? `<div class="tc-pick-act"><span class="tc-pick-q">Bu qiymətlə hesablamaq istəyirsiniz?</span><button type="button" class="trade-chart-btn" data-side="buy">${nf(c.c)} $ — alış qiyməti kimi yaz</button><button type="button" class="trade-chart-btn" data-side="sell">satış qiyməti kimi yaz</button></div>` : "")
      + `<p class="tc-pick-note">Keçmiş qiymətlər gələcəyi göstərmir. Məlumat məqsədlidir, investisiya məsləhəti deyil.</p>`;
    box.hidden = false;
  }

  function header() {
    const cs = data.candles, first = cs[0], last = cs[cs.length - 1];
    const base = range === "1d" && data.prevClose > 0 ? data.prevClose : first.o, ch = ((last.c - base) / base) * 100, up = ch >= 0;
    $("tradeChartSym").textContent = `${data.symbol} · ${data.name}`;
    $("tradeChartPx").innerHTML = `${nf(last.c)} $ <span class="trade-chg ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(ch).toFixed(2)}%</span>`;
    $("tradeChartInfo").textContent = `${cs.length} şam · hər şam ${({ "5m": "5 dəqiqə", "15m": "15 dəqiqə", "1h": "1 saat", "1d": "1 gün" })[data.interval]} · ${data.tz || ""}`;
  }

  async function load(quiet) {
    clearTimeout(timer);
    const my = ++token;
    try {
      const r = await fetch(`api/candles?symbol=${encodeURIComponent(sym)}&range=${range}`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
      const d = await r.json();
      if (my !== token) return;
      if (!d.candles) throw new Error(d.error || "məlumat yoxdur");
      data = d; $("tradeChartErr").hidden = true; header(); legend(hover); draw(); renderPick();
    } catch (e) {
      if (my !== token) return;
      if (!data || data.symbol !== sym) { data = null; draw(); }
      $("tradeChartErr").hidden = false; $("tradeChartErr").textContent = `${sym} üçün qrafik məlumatı alınmadı. Bir az sonra yenidən yoxlayın.`;
    }
    if (my === token) timer = setTimeout(() => { if (!document.hidden && !wrap.hidden) load(true); else timer = setTimeout(() => load(true), 1000); }, 5000);
  }

  function open(s) {
    sym = String(s).toUpperCase(); data = null; hover = -1; view = { count: 0, right: 0 }; pinT = 0; pinT = 0; renderPick();
    wrap.hidden = false;
    document.querySelectorAll(".trade-range").forEach((b) => b.classList.toggle("on", b.dataset.range === range));
    $("tradeChartSym").textContent = sym; $("tradeChartPx").textContent = ""; $("tradeChartInfo").textContent = "yüklənir…"; $("tradeChartLegend").innerHTML = "";
    draw(); load();
    wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function close() { wrap.hidden = true; clearTimeout(timer); token++; }

  wrap.addEventListener("click", (e) => {
    if (e.target.closest(".tc-pick-x")) { pinT = 0; renderPick(); draw(); return; }
    const sb = e.target.closest("[data-side]");
    if (sb && pinT && data) { const c = data.candles.find((k) => k.t === pinT); if (c) document.dispatchEvent(new CustomEvent("trade:price", { detail: { sym, price: c.c, side: sb.dataset.side } })); return; }
    const rb = e.target.closest(".trade-range");
    if (rb) { range = rb.dataset.range; document.querySelectorAll(".trade-range").forEach((b) => b.classList.toggle("on", b === rb)); data = null; view = { count: 0, right: 0 }; pinT = 0; renderPick(); draw(); load(); return; }
    if (e.target.closest("#tradeChartClose")) close();
    if (e.target.closest("#tradeChartCalc")) document.dispatchEvent(new CustomEvent("trade:calc", { detail: sym }));
  });

  function move(ev) {
    if (!data || !cv._geo) return;
    const rect = cv.getBoundingClientRect(), g = cv._geo, px = ev.clientX - rect.left;
    if (drag) { // sıxıb sürüşdürmə: sağa çəkəndə keçmiş şamlar görünür
      const step = g.pw / g.n, moved = Math.round((ev.clientX - drag.x) / step);
      view.count = drag.count; view.right = drag.right + moved;
      hover = -1; legend(-1); draw(); return;
    }
    const i = Math.floor(((px - g.padL) / g.pw) * g.n);
    hover = i >= 0 && i < g.n ? i : -1;
    legend(hover); draw();
  }
  cv.addEventListener("pointerdown", (ev) => {
    if (!data) return;
    const [ws, we] = win();
    drag = { x: ev.clientX, right: view.right, count: we - ws };
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* dəstəklənmir */ }
    cv.classList.add("grabbing");
    move(ev);
  });
  const endDrag = () => { drag = null; cv.classList.remove("grabbing"); };
  cv.addEventListener("pointerup", (ev) => {
    // Sürüşdürmə olmadan klik: şamı seç (təkrar klik seçimi götürür)
    if (drag && data && cv._geo && Math.abs(ev.clientX - drag.x) < 4) {
      const g = cv._geo, i = Math.floor(((ev.clientX - cv.getBoundingClientRect().left - g.padL) / g.pw) * g.n), [ws, we] = win();
      const c = i >= 0 && i < g.n ? data.candles[ws + i] : null;
      pinT = c && c.t !== pinT ? c.t : 0;
      renderPick(); draw();
    }
    endDrag();
  });
  cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("pointermove", move);
  cv.addEventListener("pointerleave", () => { if (drag) return; hover = -1; if (data) { legend(-1); draw(); } });
  // Təkər: yaxınlaşdır / uzaqlaşdır; iki dəfə klik: ilkin görünüş
  cv.addEventListener("wheel", (ev) => {
    if (!data) return;
    ev.preventDefault();
    const [ws, we] = win(), count = we - ws;
    view.count = Math.round(count * (ev.deltaY < 0 ? 0.85 : 1.18));
    if (view.count === count) view.count += ev.deltaY < 0 ? -1 : 1;
    draw(); legend(-1);
  }, { passive: false });
  cv.addEventListener("dblclick", () => { view = { count: 0, right: 0 }; draw(); legend(-1); });
  window.addEventListener("resize", () => { if (!wrap.hidden) draw(); });

  window.TradeChart = { open, close };
})();
