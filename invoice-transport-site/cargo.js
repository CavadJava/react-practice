(function () {
  "use strict";

  /* ---------- Kargo: seçilmiş ölkə və çəki üçün bütün şirkətlərin qiyməti, ucuzdan bahaya (data/cargo.json) ----------
     rates: ölkə → [[çəkidən, çəkiyə qədər (null = və üzəri), perKg, qiymət ₼]]. perKg=1: 1 kq qiyməti çəkiyə vurulur.
     model (Meest): 5 funta qədər sabit $, sonra funt × perLb + base; kq → funt yuxarı yuvarlaqlaşdırılır (bizim fərziyyə). */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (v, d = 2) => Number(v).toLocaleString("az-AZ", { minimumFractionDigits: d, maximumFractionDigits: d });
  const kg = (w) => nf(w, w % 1 ? (w * 10 % 1 ? 2 : 1) : 0);
  const r2 = (n) => Math.round(Number(((Number(n) || 0) * 100).toFixed(6))) / 100;
  const COUNTRIES = ["Türkiyə", "ABŞ", "Çin", "İspaniya", "Almaniya", "İngiltərə", "BƏƏ", "Kanada"];
  const FLAG = { "Türkiyə": "🇹🇷", "ABŞ": "🇺🇸", "Çin": "🇨🇳", "İspaniya": "🇪🇸", "Almaniya": "🇩🇪", "İngiltərə": "🇬🇧", "BƏƏ": "🇦🇪", "Kanada": "🇨🇦" };

  let DATA = null, country = "Türkiyə", kind = "std"; // kind: std — adi mal, special — təhlükəli / xüsusi mal
  try { const s = localStorage.getItem("cargoCountry"); if (COUNTRIES.includes(s)) country = s; } catch (e) { /* yaddaş bağlıdır */ }

  const band = (rows, w) => (rows || []).find((r) => w >= r[0] - 1e-9 && (r[1] == null || w <= r[1] + 1e-9)) || null;
  const cost = (r, w) => r2(r[2] ? r[3] * w : r[3]);

  // Bir şirkətin bu ölkə və çəki üçün qiyməti: { azn, how, promo } və ya { none } / { over }
  function quote(c, ctry, w) {
    const src = kind === "special" ? c.special : c;
    if (kind === "special" && !src) return { nospecial: true };
    if (c.model) {
      const m = c.model;
      if (m.country !== ctry) return { none: true };
      const lbs = Math.max(1, Math.ceil(w * 2.20462 - 1e-9));
      if (lbs > m.maxLb) return { over: `${kg(m.maxLb / 2.20462)} kq-dan ağır bağlamaya əlavə rüsum tətbiq olunur.` };
      const f = m.flat.find((x) => x[0] === lbs), usd = f ? f[1] : lbs * m.perLb + m.base;
      return { azn: r2(usd * 1.7), how: `${lbs} funt — ${f ? "sabit qiymət" : `${lbs} × ${m.perLb} $ + ${m.base} $`} (${nf(usd)} $)` };
    }
    const rows = src.rates && src.rates[ctry];
    if (!rows) return (c.rates && c.rates[ctry]) ? { nospecial: true } : { none: true };
    const r = band(rows, w);
    if (!r) return { over: `${kg(rows[rows.length - 1][1])} kq-dan ağır bağlama üçün şirkətlə əlaqə saxlayın.` };
    const q = { azn: cost(r, w), how: (kind === "special" ? `${src.label}: ` : "") + (r[2] ? `${nf(r[3])} ₼ × ${kg(w)} kq` : `${kg(w)} kq bağlama üçün sabit qiymət`) };
    const p = src.promo && band(src.promo.rates[ctry], w);
    if (p && cost(p, w) < q.azn) q.promo = { azn: cost(p, w), label: src.promo.label };
    return q;
  }

  /* Sürüşkü: 0–700 mövqe → 0.1–10 kq (0.1 addım), 700–1000 → 10–50 kq (1 kq addım) — kiçik çəkilər dəqiq seçilsin */
  const KNEE = 700, MAXKG = 50;
  const posToKg = (p) => (p <= KNEE ? Math.max(0.1, Math.round((p / KNEE) * 100) / 10) : Math.round(10 + ((p - KNEE) / (1000 - KNEE)) * (MAXKG - 10)));
  const kgToPos = (w) => (w <= 10 ? Math.round((w / 10) * KNEE) : Math.round(KNEE + ((Math.min(w, MAXKG) - 10) / (MAXKG - 10)) * (1000 - KNEE)));
  function syncRange(w) {
    const r = $("cargoRange"), p = kgToPos(w || 0);
    r.value = p;
    r.style.setProperty("--fill", `${p / 10}%`);
    r.setAttribute("aria-valuetext", `${kg(w || 0)} kq`);
  }
  // Hər tam kiloqram (0–10) üçün işarə və rəqəm; 10-dan sonra 15, 20 … 50
  const TICKS = [...Array(11).keys(), 15, 20, 25, 30, 35, 40, 45, 50];
  const LABELS = new Set([...Array(11).keys(), 20, 30, 40, 50]);
  $("cargoTicks").innerHTML = TICKS.map((t) => `<span class="${LABELS.has(t) ? "lbl" : "mini"}" style="left:${kgToPos(t) / 10}%"><i></i>${LABELS.has(t) ? t + (t === 50 ? "+" : "") : ""}</span>`).join("");
  $("cargoRange").addEventListener("input", (e) => { const w = posToKg(Number(e.target.value)); $("cargoWeight").value = w; render(); });

  function weight() { const w = parseFloat($("cargoWeight").value); return w >= 0.001 ? w : 0; }

  function render() {
    if (!DATA) return;
    const w = weight();
    syncRange(w);
    document.querySelectorAll("#cargoCountries button").forEach((b) => { const on = b.dataset.c === country; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    document.querySelectorAll("#cargoKind button").forEach((b) => { const on = b.dataset.k === kind; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    document.querySelectorAll(".cargo-quick button").forEach((b) => b.classList.toggle("on", Number(b.dataset.w) === w));
    if (!w) {
      $("cargoTitle").textContent = "Çəkini yazın";
      $("cargoList").innerHTML = ""; $("cargoMissing").textContent = "Bağlamanın çəkisini kiloqramla yazın, məsələn 1.5."; $("cargoCount").textContent = "";
      return;
    }
    const all = DATA.carriers.map((c) => ({ c, q: quote(c, country, w) }));
    const ok = all.filter((x) => x.q.azn != null).sort((a, b) => a.q.azn - b.q.azn);
    const best = ok.length ? ok[0].q.azn : 0;
    $("cargoTitle").textContent = `${FLAG[country] || ""} ${country}dan ${kg(w)} kq bağlama`.replace(/([ıa])dan/, "$1dan");
    $("cargoTitle").textContent = `${FLAG[country] || ""} ${country} → Bakı · ${kg(w)} kq · ${kind === "special" ? "təhlükəli mal" : "adi mal"}`;
    $("cargoCount").textContent = ok.length ? `${ok.length} şirkət, ucuzdan bahaya` : "";
    $("cargoList").innerHTML = ok.length ? ok.map(({ c, q }, i) => `
      <li class="cargo-row${i === 0 ? " cargo-best" : ""}">
        <span class="cargo-rank">${i + 1}</span>
        <div class="cargo-co">
          <strong>${esc(c.name)}</strong>${i === 0 ? ' <span class="cat-badge best-badge">Ən münasib</span>' : ""}
          <small>${esc(q.how)}${c.days ? ` · ${esc(c.days)}` : ""}</small>
          ${q.promo ? `<small class="cargo-promo">🎁 ${esc(q.promo.label)}: <b>${nf(q.promo.azn)} ₼</b></small>` : ""}
        </div>
        <div class="cargo-px"><b>${nf(q.azn)} ₼</b><small>${i === 0 ? "ən ucuz" : `+${nf(q.azn - best)} ₼ baha`}</small></div>
        <div class="cargo-act"><a class="trade-cta" href="${esc(c.url)}" target="_blank" rel="noopener nofollow">Sayta keç <span aria-hidden="true">↗</span></a>${c.tariffUrl ? `<a class="trade-link" href="${esc(c.tariffUrl)}" target="_blank" rel="noopener nofollow">Tarif ↗</a>` : ""}</div>
      </li>`).join("") : `<li class="cargo-empty">Bu ölkə üçün açıq tarifi olan şirkət tapılmadı.</li>`;
    const ns = all.filter((x) => x.q.nospecial).map((x) => x.c.name);
    const no = all.filter((x) => x.q.none).map((x) => x.c.name), over = all.filter((x) => x.q.over).map((x) => `${x.c.name}: ${x.q.over}`);
    $("cargoMissing").textContent = [no.length ? `Bu ölkədən gətirmir: ${no.join(", ")}.` : "", ns.length ? `Təhlükəli mal üçün açıq tarif göstərmir: ${ns.join(", ")} — şirkətlə dəqiqləşdirin.` : "", ...over].filter(Boolean).join(" ");

    $("cargoAllWeight").textContent = `${kg(w)} kq · ${kind === "special" ? "təhlükəli mal" : "adi mal"}`;
    $("cargoAll").innerHTML = COUNTRIES.map((ctry) => {
      const list = DATA.carriers.map((c) => ({ c, q: quote(c, ctry, w) })).filter((x) => x.q.azn != null).sort((a, b) => a.q.azn - b.q.azn);
      if (!list.length) return "";
      return `<tr class="${ctry === country ? "cargo-cur" : ""}" data-c="${esc(ctry)}" tabindex="0"><td>${FLAG[ctry] || ""} ${esc(ctry)}</td><td>${esc(list[0].c.name)}</td><td class="text-end">${nf(list[0].q.azn)} ₼</td><td class="text-end">${list.length}</td></tr>`;
    }).join("");
  }

  function setCountry(c) {
    country = c;
    try { localStorage.setItem("cargoCountry", c); } catch (e) { /* yaddaş bağlıdır */ }
    render();
  }

  fetch("data/cargo.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !Array.isArray(d.carriers)) throw new Error("məlumat yoxdur");
      DATA = d;
      const served = COUNTRIES.filter((c) => d.carriers.some((x) => (x.rates && x.rates[c]) || (x.model && x.model.country === c)));
      if (!served.includes(country)) country = served[0];
      $("cargoCountries").innerHTML = served.map((c) => `<button type="button" role="radio" data-c="${esc(c)}">${FLAG[c] || ""} ${esc(c)}</button>`).join("");
      $("cargoUpdated").textContent = d.updated ? `yenilənib: ${d.updated}` : "";
      $("cargoOthers").innerHTML = (d.linkOnly || []).map((c) => `
        <div class="cargo-other">
          <div class="cargo-other-id"><strong>${esc(c.name)}</strong></div>
          <div class="cargo-other-note">${esc(c.note || "")}</div>
          <div class="trade-plat-act"><a class="trade-cta" href="${esc(c.url)}" target="_blank" rel="noopener nofollow">Keç <span aria-hidden="true">↗</span></a></div>
        </div>`).join("");
      render();
    })
    .catch(() => { $("cargoTitle").textContent = "Tariflər yüklənmədi"; $("cargoMissing").textContent = "Bir az sonra səhifəni yeniləyin."; });

  $("cargoKind").addEventListener("click", (e) => { const b = e.target.closest("button[data-k]"); if (b) { kind = b.dataset.k; render(); } });
  $("cargoCountries").addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (b) setCountry(b.dataset.c); });
  document.querySelector(".cargo-quick").addEventListener("click", (e) => { const b = e.target.closest("button[data-w]"); if (b) { $("cargoWeight").value = b.dataset.w; render(); } });
  $("cargoWeight").addEventListener("input", render);
  $("cargoForm").addEventListener("submit", (e) => e.preventDefault());
  const pickRow = (e) => { const tr = e.target.closest("tr[data-c]"); if (tr) { setCountry(tr.dataset.c); $("cargoForm").scrollIntoView({ behavior: "smooth", block: "start" }); } };
  $("cargoAll").addEventListener("click", pickRow);
  $("cargoAll").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickRow(e); } });
})();
