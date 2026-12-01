#!/usr/bin/env node
// banco.az-dan bank məzənnələrini və nağd kredit təkliflərini toplayıb data/banks.json-a yazır.
// İşlətmək: node scripts/fetch-banks.mjs   (Node 18+)
// Gündə 1 dəfə cron / launchd ilə işlədilir (README-yə baxın).

import { writeFile, rename, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "banks.json");
const SOURCES = {
  fx: "https://banco.az/az/bank-azn-courses",
  loans: "https://banco.az/az/online-order/cash",
};

// banco.az adları → saytdakı bank adları
const FX_NAMES = {
  "Ziraat Bankı": "Ziraat Bank Azərbaycan",
  "Turanbank": "Turan Bank",
  "Paşa Bank": "PAŞA Bank",
  "Beynəlxalq Bank": "ABB (Azərbaycan Beynəlxalq Bankı)",
};

// Kredit kartlarında bank adı yoxdur – loqo faylının adından tanıyırıq
const LOGO_NAMES = [
  [/accessbank/i, "AccessBank"],
  [/bank_of_baku/i, "Bank of Baku"],
  [/bank_respublika/i, "Bank Respublika"],
  [/beynalxalq/i, "ABB (Azərbaycan Beynəlxalq Bankı)"],
  [/btb/i, "Bank BTB"],
  [/expre+ssbank/i, "Expressbank"],
  [/kapital/i, "Kapital Bank"],
  [/xalq/i, "Xalq Bank"],
  [/turanbank/i, "Turan Bank"],
  [/unibank/i, "Unibank"],
  [/vtb/i, "VTB Bank (Azərbaycan)"],
  [/yapikredi/i, "Yapı Kredi Bank Azərbaycan"],
  [/yelo/i, "Yelo Bank"],
];

const decode = (s) => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (bank-rates-job)" } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

function parseFx(html) {
  const tbody = html.split('id="tablesorter"')[1]?.split("</tbody>")[0] || "";
  const fx = {};
  for (const tr of tbody.split("<tr>").slice(1)) {
    const name = tr.match(/<a[^>]*>([^<]+)<\/a>/)?.[1];
    const nums = [...tr.matchAll(/<td>\s*([\d.]+)\s*<\/td>/g)].map((m) => parseFloat(m[1]));
    if (!name || nums.length < 5) continue; // ilk rəqəm sıra nömrəsidir
    const [, usdBuy, usdSell, eurBuy, eurSell] = nums;
    // Satış alışdan aşağıdırsa mənbədə səhv var – həmin dəyəri göstərmirik
    const pair = (b, s) => [b, s != null && b != null && s < b ? null : s];
    const bank = FX_NAMES[decode(name)] || decode(name);
    fx[bank] = { USD: pair(usdBuy, usdSell), EUR: pair(eurBuy, eurSell) };
  }
  return fx;
}

function parseLoans(html) {
  const loans = {};
  const unknown = new Set();
  for (const card of html.split('class="item tr-3s panel').slice(1)) {
    const logo = card.match(/banklogooo\/([^"]+)"/)?.[1] || "";
    const bank = LOGO_NAMES.find(([re]) => re.test(logo))?.[1];
    const name = card.match(/class="line-camp-n"[^>]*>([^<]+)<\/a>/)?.[1];
    const rate = card.match(/Minimal faiz:[\s\S]*?<span>\s*([\d.]+)\s*%/)?.[1];
    const maxRaw = card.match(/Maks\. məbləğ:[\s\S]*?<span>([^<]+)<\/span>/)?.[1];
    if (!name || rate == null) continue;
    if (!bank) { unknown.add(logo); continue; }
    const max = maxRaw ? parseInt(maxRaw.replace(/[^\d]/g, ""), 10) : null;
    (loans[bank] ||= []).push([decode(name), parseFloat(rate), max > 0 ? max : null]);
  }
  for (const list of Object.values(loans)) list.sort((a, b) => a[1] - b[1]);
  return { loans, unknown: [...unknown] };
}

async function main() {
  const [fxHtml, loanHtml] = await Promise.all([get(SOURCES.fx), get(SOURCES.loans)]);
  const fx = parseFx(fxHtml);
  const { loans, unknown } = parseLoans(loanHtml);

  const fxCount = Object.keys(fx).length;
  const loanCount = Object.values(loans).reduce((n, l) => n + l.length, 0);
  // Səhifə dəyişibsə köhnə faylı pozmamaq üçün minimum yoxlama
  if (fxCount < 5 || loanCount < 10) {
    throw new Error(`Az məlumat tapıldı (məzənnə: ${fxCount}, kredit: ${loanCount}) – banco.az strukturu dəyişmiş ola bilər. Köhnə fayl saxlanıldı.`);
  }

  const data = { updated: new Date().toISOString(), source: "banco.az", sources: SOURCES, fx, loans };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT + ".tmp", JSON.stringify(data, null, 2));
  await rename(OUT + ".tmp", OUT); // atomik əvəzləmə

  console.log(`[${data.updated}] OK: ${fxCount} bank məzənnəsi, ${loanCount} kredit təklifi → ${OUT}`);
  if (unknown.length) console.log(`Tanınmayan loqolar (ötürüldü): ${unknown.join(", ")}`);
}

main().catch((err) => {
  console.error(`[${new Date().toISOString()}] XƏTA: ${err.message}`);
  process.exit(1);
});
