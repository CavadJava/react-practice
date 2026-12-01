#!/usr/bin/env node
// PAŞA Həyat: HYS qaydalarını (min/maks məbləğ, gəlirlilik) və məhsul siyahısını toplayıb data/pasha.json-a yazır.
// İşlətmək: node scripts/fetch-pasha.mjs   (Node 18+)
//
// Mənbələr:
//   - hys.az (rəsmi HYS kalkulyatoru): min. məbləğ və sektor üzrə maks. faiz kalkulyatorun JS kodundan
//   - pasha-life.az: məhsul siyahısı, HYS gəlirlilik faizi, məhsullardakı AZN məbləğləri
// Fərdi hesablama API-si çağırılmır.

import { writeFile, rename, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "pasha.json");
const HYS = "https://hys.az";
const LIFE = "https://pasha-life.az";
const UA = { "User-Agent": "Mozilla/5.0 (pasha-info-job)" };

async function get(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

const decode = (s) => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();

const textOf = (html) => decode(html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>/g, " ")
  .replace(/<[^>]+>/g, " "));

/* ---------- hys.az: kalkulyator limitləri ---------- */
async function hysLimits() {
  const html = await get(HYS + "/");
  const webpack = html.match(/\/_next\/static\/chunks\/webpack-[0-9a-f]+\.js/)?.[0];
  if (!webpack) throw new Error("hys.az: webpack faylı tapılmadı");
  const rt = await get(HYS + webpack);
  // JS chunk xəritəsi: {id:"hash",...} – CSS xəritəsindən fərqli olaraq 16 simvollu hash-lar
  const maps = [...rt.matchAll(/\{(\d+:"[0-9a-f]+"(?:,\d+:"[0-9a-f]+")*)\}/g)].map((m) => m[1]);
  const jsMap = maps.find((m) => /\d+:"[0-9a-f]{16}"/.test(m) && m.includes("261:"))
    || maps.find((m) => /\d+:"[0-9a-f]{16}"/.test(m));
  const chunks = [...(jsMap || "").matchAll(/(\d+):"([0-9a-f]+)"/g)].map(([, id, h]) => `${HYS}/_next/static/chunks/${id}.${h}.js`);

  for (const url of chunks) {
    const js = await get(url).catch(() => "");
    const pct = js.match(/"1"===\w+\?([\d.]+):([\d.]+)/);            // 1 = neft-qaz/dövlət, 2 = özəl
    const min = js.match(/GrossInsuranceFee:[^;]{0,120}?\.min\((\d+)/);
    if (pct) {
      return {
        minFee: min ? Number(min[1]) : null,
        maxPct: { state: Number(pct[1]), private: Number(pct[2]) },
        source: url,
      };
    }
  }
  throw new Error("hys.az: kalkulyator limitləri tapılmadı (sayt dəyişmiş ola bilər)");
}

/* ---------- pasha-life.az: məhsullar ---------- */
async function products() {
  const home = await get(LIFE + "/");
  const byUrl = new Map();
  for (const [, url, raw] of home.matchAll(/href="(https:\/\/pasha-life\.az\/products\/[^"\/]+\/)"[^>]*>\s*([^<]{3,80})</g)) {
    const name = decode(raw);
    if (name.length > 2 && !byUrl.has(url)) byUrl.set(url, name); // boş adlı təkrar linkləri ötür
  }
  const links = [...byUrl].map(([url, name]) => ({ url, name }));
  if (links.length < 3) throw new Error("pasha-life.az: məhsul siyahısı tapılmadı");

  const out = [];
  let yieldPct = null;
  for (const p of links) {
    const html = await get(p.url).catch(() => "");
    const desc = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || "");
    const text = textOf(html);
    // Məhsul mətnindəki AZN məbləğləri (qiymət / təminat dəyişəndə görünsün)
    const amounts = [...new Set([...text.matchAll(/(\d[\d\s.,]*)\s?AZN/g)].map((m) => m[1].replace(/\s/g, "") + " AZN"))].slice(0, 6);
    const y = text.match(/\+\s?(\d+(?:[.,]\d+)?)\s?%\s?gəlirlilik/i);
    if (y && /\/hys\//.test(p.url)) yieldPct = Number(y[1].replace(",", "."));
    out.push({ ...p, description: desc && desc !== p.name ? desc : "", amounts });
  }
  return { products: out, yieldPct };
}

async function main() {
  const [hys, life] = await Promise.all([hysLimits(), products()]);
  const s = hys.maxPct;
  // Məntiqi yoxlama – səhv məlumatla köhnə faylı əvəz etməmək üçün
  if (!(s.private > 10 && s.private < 100 && s.state > 10 && s.state < 100)) {
    throw new Error(`Şübhəli limitlər: ${JSON.stringify(s)} – köhnə fayl saxlanıldı.`);
  }

  const data = {
    updated: new Date().toISOString(),
    sources: [HYS, LIFE],
    hys: { minFee: hys.minFee ?? 50, maxPct: hys.maxPct, yieldPct: life.yieldPct },
    products: life.products,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT + ".tmp", JSON.stringify(data, null, 2));
  await rename(OUT + ".tmp", OUT);

  console.log(`[${data.updated}] OK: HYS min ${data.hys.minFee} ₼, maks. özəl ${s.private}% / dövlət ${s.state}%, gəlirlilik ${life.yieldPct ?? "?"}%, ${life.products.length} məhsul → ${OUT}`);
}

main().catch((err) => {
  console.error(`[${new Date().toISOString()}] XƏTA: ${err.message}`);
  process.exit(1);
});
