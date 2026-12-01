// Telegram support bot: customers chat with the bot in private.
// - Commands answer common questions instantly.
// - Free-text questions are answered by AI (if ANTHROPIC_API_KEY is set) or by FAQ rules.
// - Anything the AI cannot handle, or any conversation an operator takes over,
//   is forwarded to the SUPPORT_CHAT_ID group where humans reply.
// Requires Node 18+ (global fetch). No npm dependencies.

import { readFileSync, existsSync } from "node:fs";

// ---------- config ----------
function loadEnv(path = ".env") {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const SUPPORT_CHAT_ID = process.env.SUPPORT_CHAT_ID; // operator group id, e.g. -1001234567890
const OPERATOR_IDS = (process.env.OPERATOR_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
const AI_MODEL = process.env.AI_MODEL || "claude-haiku-5-5";
const COMPANY = process.env.COMPANY_NAME || "our team";

if (!BOT_TOKEN) {
  console.error("Missing TELEGRAM_BOT_TOKEN (see .env.example)");
  process.exit(1);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

// ---------- state (in memory; restart clears it) ----------
// mode: "ai" = bot answers; "human" = bot only forwards to operators
const conversations = new Map(); // customerId -> { mode, name }
const getConv = (id, name) => {
  if (!conversations.has(id)) conversations.set(id, { mode: "ai", name });
  return conversations.get(id);
};

// ---------- Telegram helpers ----------
async function tg(method, body = {}) {
  let data;
  try {
    const res = await fetch(`${API}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    data = await res.json();
  } catch (err) {
    // Network hiccup (e.g. ECONNRESET during long polling): log and let the caller continue.
    console.error(`[tg ${method}] network error:`, err.cause?.code || err.message);
    await new Promise((r) => setTimeout(r, 3000));
    return null;
  }
  if (!data.ok) console.error(`[tg ${method}]`, data.description);
  return data.result;
}
const send = (chat_id, text, extra = {}) => tg("sendMessage", { chat_id, text, ...extra });

// ---------- FAQ / commands ----------
const FAQ = {
  hours: `Support hours: Mon–Fri 09:00–18:00 (Baku time). Messages outside these hours get answered next working day.`,
  price: `Pricing is on our website. Tell me which plan you're interested in and I'll help you choose.`,
  refund: `Refunds are possible within 14 days of purchase. Send your order number and we'll check it.`,
  contact: `I'll connect you with a team member now. Please describe your issue.`,
};

const HELP = `Commands:
/start – welcome message
/help – this list
/hours – support hours
/price – pricing info
/refund – refund policy
/human – talk to a team member

You can also just type your question.`;

const KEYWORDS = [
  [/\b(hour|open|time|when)\b/i, "hours"],
  [/\b(price|cost|how much|plan)\b/i, "price"],
  [/\b(refund|money back|return)\b/i, "refund"],
  [/\b(human|agent|operator|real person)\b/i, "contact"],
];

// ---------- AI answer (optional) ----------
async function aiAnswer(question, name) {
  if (!ANTHROPIC_API_KEY) return null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: AI_MODEL,
        max_tokens: 400,
        system:
          `You are the support assistant for ${COMPANY}. Answer briefly and politely in the customer's language. ` +
          `If you are not sure, or the customer asks for money, account access, or a person, reply exactly with: HANDOFF`,
        messages: [{ role: "user", content: `Customer ${name}: ${question}` }],
      }),
    });
    const data = await res.json();
    const text = data?.content?.find((c) => c.type === "text")?.text?.trim();
    if (!text || text.includes("HANDOFF")) return null;
    return text;
  } catch (err) {
    console.error("[ai]", err.message);
    return null;
  }
}

// ---------- forwarding to operators ----------
async function forwardToOperators(from, text) {
  if (!SUPPORT_CHAT_ID) {
    console.warn("SUPPORT_CHAT_ID not set; message not forwarded:", from.id, text);
    return;
  }
  // The "#<id>" tag lets operators reply to this message and the bot routes the reply back.
  await send(SUPPORT_CHAT_ID, `#${from.id} ${from.first_name || ""}${from.username ? " @" + from.username : ""}:\n${text}\n\n(Reply to this message to answer the customer)`);
}

const isOperator = (userId) => OPERATOR_IDS.includes(String(userId));

// ---------- handlers ----------
async function handleCustomer(msg) {
  const chatId = msg.chat.id;
  const from = msg.from;
  const text = (msg.text || "").trim();
  const conv = getConv(from.id, from.first_name);

  // Commands
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\S+$/, "");
  if (cmd === "/start") return send(chatId, `Hello ${from.first_name || ""}! Welcome to ${COMPANY} support.\n\n${HELP}`);
  if (cmd === "/help") return send(chatId, HELP);
  if (cmd === "/hours") return send(chatId, FAQ.hours);
  if (cmd === "/price") return send(chatId, FAQ.price);
  if (cmd === "/refund") return send(chatId, FAQ.refund);
  if (cmd === "/human") {
    conv.mode = "human";
    await send(chatId, FAQ.contact);
    return forwardToOperators(from, "[customer requested a human]");
  }

  if (!text) return send(chatId, "Please send text. Type /help for options.");

  // Human mode: operators answer, bot stays quiet except acknowledging once.
  if (conv.mode === "human") {
    await forwardToOperators(from, text);
    return send(chatId, "Your message was forwarded to the team.");
  }

  // AI / FAQ mode
  const ai = await aiAnswer(text, from.first_name || "customer");
  if (ai) return send(chatId, ai);

  const hit = KEYWORDS.find(([re]) => re.test(text));
  if (hit && hit[1] !== "contact") return send(chatId, FAQ[hit[1]]);

  // Could not answer: hand off to a human.
  conv.mode = "human";
  await send(chatId, "I'm not sure about that, so I've passed your message to a team member. They'll reply here.");
  return forwardToOperators(from, text);
}

async function handleSupportGroup(msg) {
  const text = (msg.text || "").trim();
  const sender = msg.from;

  // Operator commands
  if (isOperator(sender.id) && text.startsWith("/")) {
    const [cmd, arg] = text.split(/\s+/);
    const id = arg;
    const conv = id && conversations.get(Number(id));
    if (cmd === "/release" && conv) {
      conv.mode = "ai";
      return send(SUPPORT_CHAT_ID, `#${id} returned to AI mode.`);
    }
    if (cmd === "/takeover" && conv) {
      conv.mode = "human";
      return send(SUPPORT_CHAT_ID, `#${id} is now in human mode.`);
    }
    if (cmd === "/status") {
      const lines = [...conversations].map(([k, v]) => `#${k} ${v.name} – ${v.mode}`);
      return send(SUPPORT_CHAT_ID, lines.join("\n") || "No conversations yet.");
    }
    return;
  }

  // Operator replying to a forwarded message -> send back to customer
  const replied = msg.reply_to_message?.text || "";
  const m = replied.match(/^#(\d+)/);
  if (m && isOperator(sender.id) && text) {
    const customerId = m[1];
    await send(customerId, text);
    const conv = conversations.get(Number(customerId));
    if (conv) conv.mode = "human"; // stays with human until /release
  }
}

// ---------- polling loop ----------
async function run() {
  const me = await tg("getMe");
  console.log(`Bot @${me?.username} started. Ctrl+C to stop.`);
  let offset = 0;
  while (true) {
    const updates = await tg("getUpdates", { offset, timeout: 30, allowed_updates: ["message"] }) || [];
    for (const u of updates) {
      offset = u.update_id + 1;
      const msg = u.message;
      if (!msg) continue;
      try {
        if (msg.chat.type === "private") await handleCustomer(msg);
        else if (String(msg.chat.id) === String(SUPPORT_CHAT_ID)) await handleSupportGroup(msg);
      } catch (err) {
        console.error("[handler]", err);
      }
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
