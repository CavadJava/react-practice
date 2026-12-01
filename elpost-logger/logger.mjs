// elpost.az network logger.
// Usage: npm start [-- <url>] [--headless] [--chromium]
// Opens Chrome, logs every request/response/WebSocket/console message until the window is closed or Ctrl+C.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:\/\//.test(a)) || 'https://elpost.az';
const headless = args.includes('--headless');
const useBundledChromium = args.includes('--chromium');
const MAX_BODY = 200_000; // bytes of response body kept per entry

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
const siteName = new URL(url).hostname.replace(/^www\./, '');
const dir = path.resolve('logs', `${siteName}_${stamp}`);
fs.mkdirSync(dir, { recursive: true });
const eventsFile = path.join(dir, 'events.ndjson');
const harFile = path.join(dir, 'session.har');
const summaryFile = path.join(dir, 'summary.md');
const events = fs.createWriteStream(eventsFile);

const endpoints = new Map(); // "METHOD origin+path" -> {count, statuses:Set, types:Set, example}
const write = (obj) => events.write(JSON.stringify({ t: new Date().toISOString(), ...obj }) + '\n');

const isApi = (req) => ['xhr', 'fetch'].includes(req.resourceType());
const textual = (ct = '') => /json|text|xml|javascript|html|x-www-form/.test(ct);

const browser = await chromium.launch({
  headless,
  ...(useBundledChromium ? {} : { channel: 'chrome' }),
});
const context = await browser.newContext({
  recordHar: { path: harFile, content: 'embed' },
  viewport: null,
});

function attach(page) {
  page.on('request', (req) => {
    write({
      kind: 'request',
      id: req.url() + '#' + req.method(),
      method: req.method(),
      url: req.url(),
      type: req.resourceType(),
      headers: req.headers(),
      postData: req.postData()?.slice(0, MAX_BODY) ?? null,
      frame: req.frame()?.url(),
    });
  });
  page.on('response', async (res) => {
    const req = res.request();
    const u = new URL(res.url());
    const entry = { kind: 'response', method: req.method(), url: res.url(), status: res.status(), type: req.resourceType(), headers: res.headers() };
    if (isApi(req)) {
      try {
        const ct = res.headers()['content-type'] || '';
        if (textual(ct)) entry.body = (await res.text()).slice(0, MAX_BODY);
      } catch { /* body unavailable (redirect/aborted) */ }
      const key = `${req.method()} ${u.origin}${u.pathname}`;
      const e = endpoints.get(key) || { count: 0, statuses: new Set(), query: new Set(), example: null };
      e.count++;
      e.statuses.add(res.status());
      if (u.search) e.query.add(u.search);
      e.example ??= { request: req.postData()?.slice(0, 500) ?? null, response: entry.body?.slice(0, 500) ?? null };
      endpoints.set(key, e);
    }
    write(entry);
    if (isApi(req)) console.log(`${res.status()} ${req.method()} ${res.url()}`);
  });
  page.on('requestfailed', (req) => write({ kind: 'requestfailed', method: req.method(), url: req.url(), error: req.failure()?.errorText }));
  page.on('console', (m) => write({ kind: 'console', level: m.type(), text: m.text(), location: m.location() }));
  page.on('pageerror', (e) => write({ kind: 'pageerror', message: e.message }));
  page.on('framenavigated', (f) => f === page.mainFrame() && (write({ kind: 'navigation', url: f.url() }), console.log(`NAV ${f.url()}`)));
  page.on('websocket', (ws) => {
    write({ kind: 'ws-open', url: ws.url() });
    ws.on('framesent', (f) => write({ kind: 'ws-sent', url: ws.url(), data: String(f.payload).slice(0, MAX_BODY) }));
    ws.on('framereceived', (f) => write({ kind: 'ws-received', url: ws.url(), data: String(f.payload).slice(0, MAX_BODY) }));
    ws.on('close', () => write({ kind: 'ws-close', url: ws.url() }));
  });
}
context.on('page', attach);

let finished = false;
async function finish() {
  if (finished) return;
  finished = true;
  console.log('\nSaxlanılır...');
  const cookies = await context.cookies().catch(() => []);
  fs.writeFileSync(path.join(dir, 'cookies.json'), JSON.stringify(cookies, null, 2));
  await context.close().catch(() => {}); // flushes the HAR
  await browser.close().catch(() => {});
  const rows = [...endpoints.entries()].sort((a, b) => b[1].count - a[1].count);
  const md = [
    `# API summary — ${url}`,
    `Unique XHR/fetch endpoints: ${rows.length}`,
    '',
    ...rows.map(([k, e]) =>
      [`## ${k}`, `- calls: ${e.count}, statuses: ${[...e.statuses].join(', ')}`,
        e.query.size ? `- query examples: ${[...e.query].slice(0, 3).join(' | ')}` : '',
        e.example.request ? `- request body: \`${e.example.request.replace(/`/g, "'")}\`` : '',
        e.example.response ? `- response: \`${e.example.response.replace(/[`\n]/g, ' ')}\`` : '', ''].filter(Boolean).join('\n')),
  ].join('\n');
  fs.writeFileSync(summaryFile, md);
  events.end();
  console.log(`Hazırdır:\n  ${eventsFile}\n  ${harFile}\n  ${summaryFile}\n  ${path.join(dir, 'cookies.json')}`);
  process.exit(0);
}
process.on('SIGINT', finish);
process.on('SIGTERM', finish);
browser.on('disconnected', finish);

const page = await context.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded' }).catch((e) => console.error('goto:', e.message));
console.log(`Loglama gedir: ${url}\nSaytda gəzin. Bitirmək üçün Chrome pəncərəsini bağlayın və ya Ctrl+C.`);
