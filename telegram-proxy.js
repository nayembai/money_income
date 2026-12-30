/* ═══════════════════════════════════════════════════════════════
   Telegram Bot API Proxy — Vercel Serverless Function
   ─────────────────────────────────────────────────────────────
   ✅ Bot token stays ONLY on the server
   ✅ Browser can never read the token
   ✅ Only allows sendMessage and sendPhoto methods
   ✅ Blocks any other attempts (getUpdates, getMe, etc.)
   ═══════════════════════════════════════════════════════════════ */

export const config = {
  api: {
    bodyParser: false,   // we stream the raw body straight to Telegram
  },
};

/* ─── Bot token (hidden from clients) ─── */
const BOT_TOKEN =
  process.env.BOT_TOKEN ||
  "আপনার টেলিগ্রামের বট টুকেন দিন";

const TG_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

/* ─── Only these Telegram methods are allowed ─── */
const ALLOWED_METHODS = ["sendMessage", "sendPhoto"];

export default async function handler(req, res) {
  /* ── CORS ── */
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  /* ── Whitelist check ── */
  const method = String(req.query.method || "sendMessage");
  if (!ALLOWED_METHODS.includes(method)) {
    res.status(403).json({ ok: false, error: "Forbidden method" });
    return;
  }

  try {
    /* ── Read raw request body ── */
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks);

    /* ── Forward to Telegram ── */
    const upstream = await fetch(`${TG_BASE}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": req.headers["content-type"] || "application/json",
      },
      body: rawBody,
    });

    const data = await upstream.json();
    res.status(200).json(data);
  } catch (err) {
    console.error("Proxy error:", err);
    res.status(500).json({ ok: false, error: String(err) });
  }
}
