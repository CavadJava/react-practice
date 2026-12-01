(function () {
  "use strict";

  // Sol tablar: yalnız seçilmiş bölmə görünür, URL hash ilə yadda qalır
  const tabs = [...document.querySelectorAll(".side-tab")];
  const ids = tabs.map((t) => t.dataset.tab);

  function show(id) {
    if (!ids.includes(id)) id = ids[0];
    ids.forEach((s) => document.getElementById(s).classList.toggle("d-none", s !== id));
    tabs.forEach((t) => {
      const active = t.dataset.tab === id;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", active);
    });
    // Digər modullar (məs. müqayisə paneli) hansı tabın açıq olduğunu bilsin
    document.dispatchEvent(new CustomEvent("tab:show", { detail: id }));
  }

  tabs.forEach((t) => t.addEventListener("click", (e) => {
    e.preventDefault();
    history.replaceState(null, "", "#" + t.dataset.tab);
    show(t.dataset.tab);
    if (window.innerWidth < 992) document.querySelector(".side-tabs").scrollIntoView({ block: "start" });
  }));

  window.addEventListener("hashchange", () => show(location.hash.slice(1)));

  // Rəng rejimi: Avtomatik (sistemə görə) → Açıq → Tünd
  const themeBtn = document.getElementById("themeToggle");
  if (themeBtn) {
    const MODES = [["auto", "🌓", "Avtomatik"], ["light", "☀️", "Açıq"], ["dark", "🌙", "Tünd"]];
    let mode = "auto";
    try { mode = localStorage.getItem("theme") || "auto"; } catch (e) {}
    const apply = () => {
      const [, ico, label] = MODES.find((m) => m[0] === mode) || MODES[0];
      if (mode === "auto") document.documentElement.removeAttribute("data-theme");
      else document.documentElement.setAttribute("data-theme", mode);
      themeBtn.innerHTML = `${ico} <span>${label}</span>`;
      themeBtn.title = `Rəng rejimi: ${label} (dəyişmək üçün klikləyin)`;
    };
    themeBtn.addEventListener("click", () => {
      mode = MODES[(MODES.findIndex((m) => m[0] === mode) + 1) % MODES.length][0];
      try { localStorage.setItem("theme", mode); } catch (e) {}
      apply();
    });
    apply();
  }
  show(location.hash.slice(1));
})();
