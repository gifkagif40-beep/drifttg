const AUTH_API = "https://winter-race-api.gifkagif40.workers.dev";
const ADMIN_ID = "7895631172";
const WEBHOOK_PATH = "/telegram-webhook";
const CASE_PRICE = 25;
const BATTLE_PASS_PRICE = 150;
const CARS = [
  { index: 150, name: "Ferrari SF-24", weight: 5 },
  { index: 151, name: "Subaru Impreza WRX STI Colin McRae", weight: 15 },
  { index: 152, name: "Mitsubishi Lancer Evolution IX Tommi Makinen", weight: 15 },
  { index: 153, name: "Nissan Silvia S15 Goichi", weight: 25 },
  { index: 154, name: "Nissan 370Z Tsargradtsev", weight: 40 }
];
const ORIGINS = new Set(["https://gifkagif40-beep.github.io", "https://winter-race-new.pages.dev"]);
const allowedOrigin = origin => ORIGINS.has(origin) || /^https:\/\/[a-z0-9-]+\.winter-race-new\.pages\.dev$/.test(origin);
const response = (data, status = 200, origin = "") => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": allowedOrigin(origin) ? origin : "https://winter-race-new.pages.dev",
    "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type",
    "cache-control": "no-store", vary: "Origin" }
});
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
async function authenticate(body, env) {
  const raw = String(body.initData || ""), token = env.BOT_TOKEN;
  if (!raw || !token || raw.length > 8192) return null;
  const params = new URLSearchParams(raw), hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), new TextEncoder().encode(token));
  if (hex(await hmac(secret, new TextEncoder().encode(check))) !== hash) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && user.id ? String(user.id) : null;
  } catch { return null; }
}
async function bot(env, method, payload) {
  if (!env.BOT_TOKEN) throw new Error("BOT_TOKEN secret is not configured");
  const r = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.description || "Telegram Bot API error");
  return j.result;
}
function chooseCar() {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 100;
  let cursor = 0;
  for (const car of CARS) { cursor += car.weight; if (value < cursor) return car; }
  return CARS[CARS.length - 1];
}
async function webhook(request, env) {
  if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) return new Response("Forbidden", { status: 403 });
  const update = await request.json().catch(() => null);
  if (!update) return new Response("Bad Request", { status: 400 });
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let row=null,ok=false;
    if(String(q.invoice_payload||"").startsWith("wr_bpass_")){row=await env.DB.prepare("SELECT telegram_id,stars,status FROM battle_pass_payments WHERE payload=?").bind(q.invoice_payload).first();ok=!!row&&row.status==="pending"&&row.telegram_id===String(q.from.id)&&row.stars===BATTLE_PASS_PRICE&&q.currency==="XTR"&&q.total_amount===BATTLE_PASS_PRICE;}
    else{row=await env.DB.prepare("SELECT telegram_id,stars,status FROM premium_case_payments WHERE payload=?").bind(q.invoice_payload).first();ok=!!row&&row.status==="pending"&&row.telegram_id===String(q.from.id)&&row.stars===CASE_PRICE&&q.currency==="XTR"&&q.total_amount===CASE_PRICE;}
    await bot(env, "answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok, ...(ok ? {} : { error_message: "Счёт недействителен или уже использован. Попробуйте открыть кейс заново." }) });
    return new Response("OK");
  }
  const payment = update.message?.successful_payment;
  if (payment) {
    const payload = payment.invoice_payload;
    if(String(payload||"").startsWith("wr_bpass_")){
      const row=await env.DB.prepare("SELECT telegram_id,stars,status FROM battle_pass_payments WHERE payload=?").bind(payload).first();
      if(!row||row.status!=="pending"||row.telegram_id!==String(update.message.from.id)||payment.currency!=="XTR"||payment.total_amount!==BATTLE_PASS_PRICE)return new Response("Ignored");
      await env.DB.batch([
       env.DB.prepare("UPDATE battle_pass_payments SET status='paid',telegram_charge_id=?,paid_at=CURRENT_TIMESTAMP WHERE payload=? AND status='pending'").bind(payment.telegram_payment_charge_id,payload),
       env.DB.prepare("INSERT OR IGNORE INTO battle_pass(telegram_id) VALUES(?)").bind(row.telegram_id),
       env.DB.prepare("UPDATE battle_pass SET premium=1 WHERE telegram_id=? AND EXISTS(SELECT 1 FROM battle_pass_payments WHERE payload=? AND status='paid' AND telegram_charge_id=?)").bind(row.telegram_id,payload,payment.telegram_payment_charge_id)
      ]);
      return new Response("OK");
    }
    const row = await env.DB.prepare("SELECT telegram_id, stars, status FROM premium_case_payments WHERE payload=?").bind(payload).first();
    if (!row || row.status !== "pending" || row.telegram_id !== String(update.message.from.id) || payment.currency !== "XTR" || payment.total_amount !== CASE_PRICE) return new Response("Ignored");
    const car = chooseCar();
    const player = await env.DB.prepare("SELECT owned_json FROM players WHERE telegram_id=?").bind(row.telegram_id).first();
    if (!player) return new Response("Player not found", { status: 500 });
    // D1 batch runs atomically. Append against the latest owned_json inside SQL,
    // so simultaneous purchases cannot overwrite each other's cars.
    await env.DB.batch([
      env.DB.prepare("UPDATE premium_case_payments SET status='paid', telegram_charge_id=?, car_index=?, paid_at=CURRENT_TIMESTAMP WHERE payload=? AND status='pending'")
        .bind(payment.telegram_payment_charge_id, car.index, payload),
      env.DB.prepare("UPDATE players SET owned_json=CASE WHEN EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(owned_json) THEN owned_json ELSE '[0]' END) WHERE CAST(value AS INTEGER)=?) THEN CASE WHEN json_valid(owned_json) THEN owned_json ELSE '[0]' END ELSE json_insert(CASE WHEN json_valid(owned_json) THEN owned_json ELSE '[0]' END, '$[#]', ?) END, updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND EXISTS (SELECT 1 FROM premium_case_payments WHERE payload=? AND status='paid' AND telegram_charge_id=?)")
        .bind(car.index, car.index, row.telegram_id, payload, payment.telegram_payment_charge_id)
    ]);
    return new Response("OK");
  }
  return new Response("OK");
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    if (url.pathname === WEBHOOK_PATH && request.method === "POST") return webhook(request, env);
    if (origin && !allowedOrigin(origin)) return response({ ok: false, error: "Origin not allowed" }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": allowedOrigin(origin) ? origin : "https://winter-race-new.pages.dev",
      "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" } });
    if (request.method !== "POST") return response({ ok: false, error: "Method not allowed" }, 405, origin);
    const body = await request.json().catch(() => ({}));
    const telegramId = await authenticate(body, env);
    if (!telegramId) return response({ ok: false, error: "Открой игру через Telegram и попробуй снова." }, 401, origin);
    if(url.pathname==="/api/battle-pass/send-invoice"){
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS battle_pass (telegram_id TEXT PRIMARY KEY,xp_total INTEGER NOT NULL DEFAULT 0,daily_xp INTEGER NOT NULL DEFAULT 0,daily_date TEXT,premium INTEGER NOT NULL DEFAULT 0,claimed_free_json TEXT NOT NULL DEFAULT '[]',claimed_vip_json TEXT NOT NULL DEFAULT '[]')").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS battle_pass_payments (payload TEXT PRIMARY KEY,telegram_id TEXT NOT NULL,stars INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending',telegram_charge_id TEXT UNIQUE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,paid_at TEXT)").run();
      const existing=await env.DB.prepare("SELECT premium FROM battle_pass WHERE telegram_id=?").bind(telegramId).first();
      if(existing?.premium)return response({ok:false,error:"VIP-пропуск уже куплен."},409,origin);
      const payload="wr_bpass_"+crypto.randomUUID();
      await env.DB.prepare("INSERT INTO battle_pass_payments(payload,telegram_id,stars,status) VALUES(?,?,?,'pending')").bind(payload,telegramId,BATTLE_PASS_PRICE).run();
      try{const sent=await bot(env,"sendInvoice",{chat_id:Number(telegramId),title:"VIP-пропуск WINTER RACE",description:"VIP-дорожка боевого зимнего сезона на 125 уровней.",payload,currency:"XTR",provider_token:"",prices:[{label:"VIP-пропуск",amount:BATTLE_PASS_PRICE}]});return response({ok:true,payload,messageId:sent.message_id},200,origin);}
      catch(e){await env.DB.prepare("DELETE FROM battle_pass_payments WHERE payload=? AND status='pending'").bind(payload).run();return response({ok:false,error:e.message},502,origin);}
    }
    if(url.pathname==="/api/battle-pass/payment-status"){const row=await env.DB.prepare("SELECT status FROM battle_pass_payments WHERE payload=? AND telegram_id=?").bind(String(body.payload||""),telegramId).first();return response({ok:true,paid:row?.status==="paid"},200,origin);}
    if (url.pathname === "/api/premium/send-invoice") {
      const payload = "wr_premium_" + crypto.randomUUID();
      await env.DB.prepare("INSERT INTO premium_case_payments (payload, telegram_id, stars, status) VALUES (?, ?, ?, 'pending')")
        .bind(payload, telegramId, CASE_PRICE).run();
      try {
        const sent = await bot(env, "sendInvoice", {
          chat_id: Number(telegramId),
          title: "Премиум-кейс WINTER RACE",
          description: "Один случайный автомобиль из премиум-коллекции.",
          payload, currency: "XTR", provider_token: "",
          prices: [{ label: "Премиум-кейс", amount: CASE_PRICE }]
        });
        return response({ ok: true, payload, messageId: sent.message_id }, 200, origin);
      } catch (e) {
        await env.DB.prepare("DELETE FROM premium_case_payments WHERE payload=? AND status='pending'").bind(payload).run();
        return response({ ok: false, error: e.message }, 502, origin);
      }
    }
    if (url.pathname === "/api/premium/create-invoice") {
      const payload = "wr_premium_" + crypto.randomUUID();
      await env.DB.prepare("INSERT INTO premium_case_payments (payload, telegram_id, stars, status) VALUES (?, ?, ?, 'pending')")
        .bind(payload, telegramId, CASE_PRICE).run();
      try {
        const link = await bot(env, "createInvoiceLink", {
          title: "Премиум-кейс WINTER RACE", description: "Один случайный автомобиль из премиум-коллекции.",
          payload, currency: "XTR", provider_token: "", prices: [{ label: "Премиум-кейс", amount: CASE_PRICE }]
        });
        return response({ ok: true, invoiceLink: link, payload }, 200, origin);
      } catch (e) {
        await env.DB.prepare("DELETE FROM premium_case_payments WHERE payload=? AND status='pending'").bind(payload).run();
        return response({ ok: false, error: e.message }, 502, origin);
      }
    }
    if (url.pathname === "/api/premium/result") {
      const payload = String(body.payload || "");
      const row = await env.DB.prepare("SELECT telegram_id, status, car_index FROM premium_case_payments WHERE payload=?").bind(payload).first();
      if (!row || row.telegram_id !== telegramId) return response({ ok: false, error: "Платёж не найден." }, 404, origin);
      if (row.status !== "paid" || !Number.isInteger(row.car_index)) return response({ ok: false, pending: true }, 202, origin);
      return response({ ok: true, carIndex: row.car_index }, 200, origin);
    }
    if (url.pathname === "/api/premium/webhook-status") {
      if (telegramId !== ADMIN_ID) return response({ ok: false, error: "Недостаточно прав." }, 403, origin);
      if (!env.BOT_TOKEN) return response({ ok: false, error: "Не настроен BOT_TOKEN." }, 503, origin);
      const current = await bot(env, "getWebhookInfo", {});
      const expected = new URL(WEBHOOK_PATH, url.origin).toString();
      return response({ ok: true, connected: current.url === expected, webhook: current.url || "" }, 200, origin);
    }
    if (url.pathname === "/api/premium/setup-webhook") {
      if (telegramId !== ADMIN_ID) return response({ ok: false, error: "Недостаточно прав." }, 403, origin);
      if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) return response({ ok: false, error: "Сначала добавь BOT_TOKEN и WEBHOOK_SECRET в секреты Worker." }, 503, origin);
      const current = await bot(env, "getWebhookInfo", {});
      const expected = new URL(WEBHOOK_PATH, url.origin).toString();
      if (current.url && current.url !== expected) return response({ ok: false, error: "У бота уже настроен другой webhook. Не менял его, чтобы не сломать существующие функции. Нужна интеграция с текущим обработчиком." }, 409, origin);
      await bot(env, "setWebhook", { url: expected, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "pre_checkout_query"], drop_pending_updates: false });
      return response({ ok: true, webhook: expected }, 200, origin);
    }
    return response({ ok: false, error: "Not found" }, 404, origin);
  }
};