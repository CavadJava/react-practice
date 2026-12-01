(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /* =========================================================
     3. KALKULYATOR
     ========================================================= */
  const keys = [
    ["C", "fn"], ["⌫", "fn"], ["%", "op"], ["/", "op"],
    ["7"], ["8"], ["9"], ["*", "op"],
    ["4"], ["5"], ["6"], ["-", "op"],
    ["1"], ["2"], ["3"], ["+", "op"],
    ["0"], ["."], ["(", "fn"], ["=", "op"],
  ];

  let expr = "";
  const display = $("display");

  function showDisplay(v) { display.value = v || "0"; }

  function evaluate(s) {
    // Yalnız təhlükəsiz simvollara icazə
    if (!/^[0-9+\-*/().%\s]+$/.test(s)) throw new Error("bad");
    const safe = s.replace(/(\d+(\.\d+)?)%/g, "($1/100)");
    // eslint-disable-next-line no-new-func
    return Function(`"use strict"; return (${safe});`)();
  }

  function press(k) {
    if (k === "C") { expr = ""; showDisplay("0"); return; }
    if (k === "⌫") { expr = expr.slice(0, -1); showDisplay(expr); return; }
    if (k === "=") {
      try {
        const r = evaluate(expr);
        expr = Number.isFinite(r) ? String(+r.toFixed(10)) : "";
        showDisplay(expr || "Xəta");
      } catch (e) { showDisplay("Xəta"); expr = ""; }
      return;
    }
    expr += k;
    showDisplay(expr);
  }

  keys.forEach(([label, type]) => {
    const col = document.createElement("div");
    col.className = "col";
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.className = "btn " + (type === "op" ? "btn-op" : type === "fn" ? "btn-fn" : "btn-light border");
    b.addEventListener("click", () => press(label));
    col.appendChild(b);
    $("keys").appendChild(col);
  });

  document.addEventListener("keydown", (e) => {
    if (document.activeElement && ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    if (/^[0-9+\-*/().%]$/.test(e.key)) press(e.key);
    else if (e.key === "Enter" || e.key === "=") { e.preventDefault(); press("="); }
    else if (e.key === "Backspace") press("⌫");
    else if (e.key === "Escape") press("C");
  });

  // Faiz hesablayıcı
  function pct(sign) {
    const base = parseFloat($("pctBase").value) || 0;
    const rate = parseFloat($("pctRate").value) || 0;
    const delta = base * rate / 100;
    const result = sign > 0 ? base + delta : base - delta;
    $("pctResult").textContent =
      `Faiz: ${delta.toFixed(2)} | Nəticə: ${result.toFixed(2)} ₼`;
  }
  $("pctAdd").addEventListener("click", () => pct(1));
  $("pctSub").addEventListener("click", () => pct(-1));

})();
