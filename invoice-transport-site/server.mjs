#!/usr/bin/env node
// Saytı göstərən və gündəlik job-ları özü işlədən Node serveri (əlavə paket lazım deyil).
//
//   node server.mjs                 → http://localhost:8000
//   PORT=3000 JOB_HOUR=8 node server.mjs
//
// - Statik faylları (index.html, js, css, data/*.json) göstərir
// - Başlayanda məlumat 20 saatdan köhnədirsə job-ları dərhal işlədir
// - Hər gün JOB_HOUR:00-da (standart 09:00) scripts/fetch-banks.mjs və scripts/fetch-pasha.mjs işlədir
// - Job nəticələri: data/jobs.log və GET /api/jobs

import http from "node:http";
import { readFile, stat, appendFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { extname, join, normalize, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8000;
const HOST = process.env.HOST || "127.0.0.1"; // yalnız lokal; xaricdən Caddy reverse proxy ilə
const JOB_HOUR = Number(process.env.JOB_HOUR ?? 9);
const JOBS = ["scripts/fetch-banks.mjs", "scripts/fetch-pasha.mjs"];
const LOG = join(ROOT, "data", "jobs.log");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};

/* ---------------- Job-lar ---------------- */
const state = { running: false, lastRun: null, lastResult: [], nextRun: null };

async function log(line) {
  const msg = `[${new Date().toISOString()}] ${line}`;
  console.log(msg);
  await appendFile(LOG, msg + "\n").catch(() => {});
}

function runScript(script) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, script)], { cwd: ROOT });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ script, ok: code === 0, code, output: out.trim() }));
  });
}

async function runJobs(reason) {
  if (state.running) return;
  state.running = true;
  await log(`Job-lar başladı (${reason})`);
  const results = [];
  for (const s of JOBS) {
    const r = await runScript(s); // ardıcıl: biri xəta versə də digəri işləyir
    results.push(r);
    await log(`${r.ok ? "OK " : "XƏTA"} ${s}${r.output ? " — " + r.output.split("\n").pop() : ""}`);
  }
  state.lastRun = new Date().toISOString();
  state.lastResult = results.map(({ script, ok, code }) => ({ script, ok, code }));
  state.running = false;
}

function scheduleNext() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(JOB_HOUR, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  state.nextRun = next.toISOString();
  setTimeout(async () => { await runJobs("gündəlik"); scheduleNext(); }, next - now);
  console.log(`Növbəti job: ${next.toLocaleString("az-AZ")}`);
}

async function isStale(file, hours) {
  try { return Date.now() - (await stat(join(ROOT, file))).mtimeMs > hours * 3600e3; }
  catch { return true; }
}

/* ---------------- Səhm qiymətləri: GET /api/quote?symbols=AAPL,TSLA ----------------
   Yahoo Finance-in açıq (rəsmi olmayan, açarsız) chart endpoint-i; brauzer birbaşa çağırmır (CORS), server 60 san keşləyir.
   Qiymətlər gecikmiş ola bilər — yalnız məlumat üçündür. Mənbə dəyişsə/bağlansa, sayt əl ilə yazılan qiymətlə işləməyə davam edir. */
const quoteCache = new Map(); // simvol → { at, data }
const inflight = new Map();   // eyni simvola paralel sorğular bir Yahoo çağırışını bölüşür
const QUOTE_TTL = 5e3;        // Yahoo-nu bir simvol üçün 5 saniyədən tez-tez çağırmırıq (brauzer 1 saniyədən bir soruşa bilər)
const SYMBOL = /^[A-Z]{1,5}([.-][A-Z]{1,2})?$/;

async function pullQuote(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m`,
    { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0], m = res?.meta;
  if (!m || !(m.regularMarketPrice > 0)) throw new Error("qiymət yoxdur");
  const prev = m.chartPreviousClose ?? m.previousClose;
  // Günün qrafiki: 5 dəqiqəlik bağlanışlar, ən çox ~48 nöqtə; sonuncu nöqtə cari qiymət
  let spark = (res.indicators?.quote?.[0]?.close || []).filter((v) => v > 0);
  const step = Math.max(1, Math.ceil(spark.length / 48));
  spark = spark.filter((_, i) => i % step === 0).map((v) => Math.round(v * 100) / 100);
  if (spark.length) spark[spark.length - 1] = m.regularMarketPrice;
  return { symbol: sym, name: m.shortName || m.longName || sym, price: m.regularMarketPrice, prevClose: prev ?? null,
    changePct: prev > 0 ? ((m.regularMarketPrice - prev) / prev) * 100 : null, currency: m.currency || "USD",
    exchange: m.fullExchangeName || "", time: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null,
    fetchedAt: new Date().toISOString(), spark };
}

async function fetchQuote(sym) {
  const hit = quoteCache.get(sym);
  if (hit && Date.now() - hit.at < QUOTE_TTL) return hit.data;
  if (!inflight.has(sym)) {
    inflight.set(sym, pullQuote(sym).then((data) => { quoteCache.set(sym, { at: Date.now(), data }); return data; })
      .catch((e) => { if (hit) return hit.data; throw e; }) // Yahoo xəta versə — son məlum qiymət
      .finally(() => inflight.delete(sym)));
  }
  return inflight.get(sym);
}

async function handleQuote(url, res) {
  const syms = [...new Set((url.searchParams.get("symbols") || "").toUpperCase().split(",").map((s) => s.trim()).filter(Boolean))];
  const send = (code, obj) => { res.writeHead(code, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
  if (!syms.length || syms.length > 16 || !syms.every((s) => SYMBOL.test(s))) return send(400, { error: "symbols: 1–16 simvol, məs. AAPL,TSLA" });
  const out = {}, errors = {};
  await Promise.all(syms.map(async (s) => {
    try { out[s] = await fetchQuote(s); } catch (e) { errors[s] = String(e.message || e); }
  }));
  send(Object.keys(out).length ? 200 : 502, { quotes: out, errors, source: "Yahoo Finance (gecikmiş ola bilər)" });
}

/* ---------------- Şam qrafiki: GET /api/candles?symbol=AAPL&range=1d ----------------
   Yahoo chart: açılış/yüksək/aşağı/bağlanış/həcm. range → interval: 1d→5m, 5d→15m, 1mo→1h, 6mo→1d, 1y→1d. 15 saniyə keşlənir. */
const RANGES = { "1d": "5m", "5d": "15m", "1mo": "1h", "6mo": "1d", "1y": "1d" };
const candleCache = new Map();

async function fetchCandles(sym, range) {
  const key = `${sym}|${range}`, hit = candleCache.get(key);
  if (hit && Date.now() - hit.at < 15e3) return hit.data;
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${RANGES[range]}`,
    { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0], q = res?.indicators?.quote?.[0], ts = res?.timestamp;
  if (!res || !q || !ts) throw new Error("məlumat yoxdur");
  const candles = [];
  ts.forEach((t, i) => {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o > 0 && h > 0 && l > 0 && c > 0 && (RANGES[range] === "1d" || q.volume[i] > 0)) candles.push({ t: t * 1000, o, h, l, c, v: q.volume[i] || 0 });
  });
  if (!candles.length) throw new Error("şam yoxdur");
  const m = res.meta, data = { symbol: sym, range, interval: RANGES[range], currency: m.currency || "USD", price: m.regularMarketPrice,
    prevClose: m.chartPreviousClose ?? null, name: m.shortName || m.longName || sym, tz: m.exchangeTimezoneName || "", gmtoffset: m.gmtoffset || 0, candles };
  candleCache.set(key, { at: Date.now(), data });
  return data;
}

async function handleCandles(url, res) {
  const send = (code, obj) => { res.writeHead(code, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
  const sym = (url.searchParams.get("symbol") || "").toUpperCase(), range = url.searchParams.get("range") || "1d";
  if (!SYMBOL.test(sym) || !RANGES[range]) return send(400, { error: "symbol (məs. AAPL) və range (1d, 5d, 1mo, 6mo, 1y) lazımdır" });
  try { send(200, await fetchCandles(sym, range)); }
  catch (e) { const hit = candleCache.get(`${sym}|${range}`); hit ? send(200, hit.data) : send(502, { error: String(e.message || e) }); }
}

/* ---------------- Axtarış: GET /api/search?q=tesla → ABŞ səhm/ETF nəticələri (Yahoo search, 60 san keş) ---------------- */
const searchCache = new Map();
async function handleSearch(url, res) {
  const send = (code, obj) => { res.writeHead(code, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
  const q = (url.searchParams.get("q") || "").trim().slice(0, 40);
  if (q.length < 1 || /[^\p{L}\p{N} .&'-]/u.test(q)) return send(400, { error: "q: 1–40 simvol (hərf, rəqəm)" });
  const key = q.toLowerCase(), hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < 60e3) return send(200, hit.data);
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&listsCount=0`,
      { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const items = ((await r.json()).quotes || [])
      .filter((x) => (x.quoteType === "EQUITY" || x.quoteType === "ETF") && SYMBOL.test(x.symbol || ""))
      .slice(0, 8).map((x) => ({ symbol: x.symbol, name: x.shortname || x.longname || x.symbol, exchange: x.exchDisp || x.exchange || "", type: x.quoteType }));
    const data = { q, results: items };
    searchCache.set(key, { at: Date.now(), data });
    send(200, data);
  } catch (e) { hit ? send(200, hit.data) : send(502, { error: String(e.message || e) }); }
}

/* ---------------- AI bot məhdudiyyəti ----------------
   Claude, GPT və digər AI crawler/agentlər saytı oxuya, kontent toplaya, API-dən istifadə edə bilməz.
   robots.txt-ə tabe olmayanlar üçün User-Agent ilə 403. Axtarış motorları (Googlebot, Bingbot) açıqdır. */
const AI_BOTS = /claude|anthropic|gptbot|chatgpt|openai|oai-searchbot|perplexity|google-extended|googleother|ccbot|bytespider|amazonbot|applebot-extended|meta-externalagent|facebookbot|cohere|diffbot|youbot|mistral|ai2bot|omgili|imagesift|timpibot|petalbot|scrapy|firecrawl|duckassistbot|kangaroo|webzio|icc-crawler|novaact|operator/i;
const ROBOTS = [
  "anthropic-ai", "ClaudeBot", "Claude-User", "Claude-SearchBot", "Claude-Web", "GPTBot", "ChatGPT-User", "OAI-SearchBot",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "GoogleOther", "CCBot", "Bytespider", "Amazonbot", "Applebot-Extended",
  "meta-externalagent", "FacebookBot", "cohere-ai", "Diffbot", "YouBot", "MistralAI-User", "AI2Bot", "omgili", "Timpibot", "DuckAssistBot", "FirecrawlAgent",
].map((b) => `User-agent: ${b}\nDisallow: /\n`).join("\n") + "\nUser-agent: *\nDisallow: /api/\nAllow: /\n";
const NOAI = "noai, noimageai";

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("X-Robots-Tag", NOAI);
    if (url.pathname === "/robots.txt") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "max-age=3600" });
      return res.end(ROBOTS);
    }
    if (AI_BOTS.test(req.headers["user-agent"] || "")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("AI bots are not permitted on this site.");
    }
    if (url.pathname === "/api/quote") return await handleQuote(url, res);
    if (url.pathname === "/api/search") return await handleSearch(url, res);
    if (url.pathname === "/api/candles") return await handleCandles(url, res);
    if (url.pathname === "/api/jobs") {
      res.writeHead(200, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
      return res.end(JSON.stringify(state, null, 2));
    }

    // Dil ünvanları: "/" Azərbaycanca, "/en", "/ru" — eyni səhifə (i18n.js dili URL-dən götürür).
    // "/az" → "/", "/en/" → "/en" (308): hər dilin tək ünvanı olsun; nisbi fayl yolları da düz işləsin
    const lm = /^\/(az|en|ru)\/?$/.exec(url.pathname);
    if (lm && (lm[1] === "az" || url.pathname.endsWith("/"))) {
      res.writeHead(308, { Location: (lm[1] === "az" ? "/" : "/" + lm[1]) + url.search });
      return res.end();
    }
    let path = decodeURIComponent(lm ? "/index.html" : url.pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(ROOT, path));
    // Kök qovluqdan kənara çıxmağa (../), gizli fayllara, server kodu və loglara icazə vermə
    if (!file.startsWith(ROOT + sep) || /[\\/]\./.test(path)
        || /^\/(scripts|node_modules)\//.test(path) || /\.(mjs|log|sh|plist|md)$/i.test(path)) {
      res.writeHead(403); return res.end("Forbidden");
    }

    const body = await readFile(file);
    const isData = path.startsWith("/data/");
    res.writeHead(200, {
      "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": isData ? "no-store" : "no-cache",
    });
    res.end(body);
  } catch (err) {
    res.writeHead(err.code === "ENOENT" || err.code === "EISDIR" ? 404 : 500, { "Content-Type": MIME[".txt"] });
    res.end(err.code === "ENOENT" ? "Not found" : "Server error");
  }
});

server.listen(PORT, HOST, async () => {
  console.log(`Sayt: http://localhost:${PORT}  ·  job statusu: http://localhost:${PORT}/api/jobs`);
  scheduleNext();
  if (await isStale("data/banks.json", 20) || await isStale("data/pasha.json", 20)) {
    runJobs("başlanğıc — məlumat köhnədir");
  }
});

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { console.log("Server dayandırılır…"); server.close(() => process.exit(0)); });
