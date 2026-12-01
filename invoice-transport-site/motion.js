(function () {
  "use strict";

  /* =========================================================
     ANİMASİYA AÇARI — bütün hərəkət (Yeni il səhnəsi, qar, slaydlar) bir yerdən idarə olunur.
       • data/site.json → { "animation": true | false }
           Sayt sahibi üçün: kodu dəyişmədən hamı üçün açıb-söndürmək (fayl keşlənmir, növbəti açılışda tətbiq olunur)
       • window.Motion.set(true | false) — işləyən səhifədə dərhal (konsoldan və ya başqa skriptdən);
         Motion.set(null) — bu əmri ləğv edir
       • ?anim=1 / ?anim=0 — yoxlamaq üçün
     Üstünlük sırası: Motion.set / ?anim  →  site.json false (hamı üçün bağlı)  →  istifadəçinin ⏸ seçimi
       →  sistemdə "azaldılmış hərəkət" (bağlı)  →  açıq.
     Vəziyyət dəyişəndə document-ə "motion:change" hadisəsi gedir: { detail: { on } }; <html> "motion-off" sinfi alır.
     ========================================================= */

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* yaddaş bağlıdır */ } },
  };
  const reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const q = /[?&]anim=([01])/.exec(location.search);

  let site = true;                           // data/site.json
  let forced = q ? q[1] === "1" : null;      // Motion.set / ?anim
  let user = store.get("motion");            // "on" | "off" | null — istifadəçinin ⏸ seçimi

  const compute = () => {
    if (forced != null) return forced;
    if (!site) return false;
    if (user === "on" || user === "off") return user === "on";
    return !reduce.matches;
  };
  let on = compute();
  document.documentElement.classList.toggle("motion-off", !on);

  function emit() {
    const next = compute();
    if (next === on) return;
    on = next;
    document.documentElement.classList.toggle("motion-off", !on);
    document.dispatchEvent(new CustomEvent("motion:change", { detail: { on } }));
  }

  window.Motion = {
    get on() { return on; },
    // Proqramdan: true / false — dərhal; null — əmri ləğv et (yenə site.json və istifadəçi seçimi qüvvədədir)
    set(v) { forced = v == null ? null : !!v; emit(); return on; },
    // İstifadəçinin ⏸ / ▶ düyməsi (yadda qalır)
    user(v) { user = v ? "on" : "off"; store.set("motion", user); emit(); return on; },
  };

  // Sayt sahibinin açarı
  fetch("data/site.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((c) => { if (c && typeof c.animation === "boolean") { site = c.animation; emit(); } })
    .catch(() => {});

  if (reduce.addEventListener) reduce.addEventListener("change", emit);
})();
