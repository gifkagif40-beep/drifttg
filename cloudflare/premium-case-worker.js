const AUTH_API = "https://winter-race-api.gifkagif40.workers.dev";
const ADMIN_ID = "7895631172";
const WEBHOOK_PATH = "/telegram-webhook";
const CASE_PRICE = 25;
const BATTLE_PASS_PRICE = 150;
const BATTLE_PASS_END = Date.parse("2027-01-01T00:01:00+07:00");
const battlePassExpired = () => Date.now() >= BATTLE_PASS_END;
const BP_FREE_CARS={"8":3,"20":11,"32":19,"44":27,"56":35,"68":43,"80":51,"92":59,"104":67,"116":75};
const BP_VIP_CARS={"8":78,"19":84,"30":90,"41":96,"52":102,"63":108,"74":114,"85":120,"96":126,"107":132,"116":138};
const BP_FREE_VALUES=[2000,2200,2400,2600,2800,3000];
const BP_VIP_VALUES=[5000,5400,5800,6200,6600,7000];
function battlePassReward(track,level){if(level===125)return track==="free"?{type:"car",carIndex:155,value:100000,name:"ВАЗ-2104 Боевая классика · Зимний дрифт"}:{type:"car",carIndex:156,value:350000,name:"Toyota Mark II JZX100 2JZ-GTE 900 HP"};const map=track==="free"?BP_FREE_CARS:BP_VIP_CARS,car=map[level];if(car!==undefined)return {type:"car",carIndex:car,value:track==="free"?2500:6000};const vals=track==="free"?BP_FREE_VALUES:BP_VIP_VALUES;return {type:"coins",coins:vals[(level*7+(track==="vip"?3:0))%vals.length]};}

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
  const raw = String(body.initData || "");
  if (!raw) return { id: null, reason: "EMPTY_INIT_DATA" };
  if (raw.length > 8192) return { id: null, reason: "INIT_DATA_TOO_LONG" };
  const params = new URLSearchParams(raw);
  const signature = params.get("signature");
  if (!signature) return { id: null, reason: "SIGNATURE_MISSING" };
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate) return { id: null, reason: "AUTH_DATE_MISSING" };
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) return { id: null, reason: "AUTH_DATE_EXPIRED" };
  params.delete("hash");
  params.delete("signature");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  const data = new TextEncoder().encode("8835707909:WebAppData\n" + check);
  const publicKey = Uint8Array.from("e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d".match(/../g), x => parseInt(x, 16));
  try {
    const encoded = signature.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(encoded + "=".repeat((4 - encoded.length % 4) % 4));
    const signatureBytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", publicKey, { name: "Ed25519" }, false, ["verify"]);
    const valid = await crypto.subtle.verify({ name: "Ed25519" }, key, signatureBytes, data);
    if (!valid) return { id: null, reason: "SIGNATURE_INVALID" };
    const user = JSON.parse(params.get("user") || "null");
    return user && user.id ? { id: String(user.id), reason: "OK" } : { id: null, reason: "USER_MISSING" };
  } catch (error) {
    return { id: null, reason: "ED25519_VERIFY_ERROR" };
  }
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
    if(String(q.invoice_payload||"").startsWith("wr_bpass_")){row=await env.DB.prepare("SELECT telegram_id,stars,status FROM battle_pass_payments WHERE payload=?").bind(q.invoice_payload).first();ok=!!row&&row.status==="pending"&&row.telegram_id===String(q.from.id)&&row.stars===BATTLE_PASS_PRICE&&q.currency==="XTR"&&q.total_amount===BATTLE_PASS_PRICE&&!battlePassExpired();}
    else{row=await env.DB.prepare("SELECT telegram_id,stars,status FROM premium_case_payments WHERE payload=?").bind(q.invoice_payload).first();ok=!!row&&row.status==="pending"&&row.telegram_id===String(q.from.id)&&row.stars===CASE_PRICE&&q.currency==="XTR"&&q.total_amount===CASE_PRICE;}
    await bot(env, "answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok, ...(ok ? {} : { error_message: "Счёт недействителен или уже использован. Попробуйте открыть кейс заново." }) });
    return new Response("OK");
  }
  const incoming = update.message;
  const startMatch = String(incoming?.text || "").match(/^\/start(?:@\\w+)?\\s+drag_([a-f0-9-]{8,40})/i);
  if (startMatch) {
    const roomId = startMatch[1];
    const room = await env.DB.prepare("SELECT creator_id, stake, status FROM drag_races WHERE id=?").bind(roomId).first().catch(() => null);
    if (!room || room.status !== "waiting" || room.creator_id === String(incoming.from.id)) {
      await bot(env, "sendMessage", { chat_id: incoming.chat.id, text: "Это приглашение уже недействительно или создано тобой. Попроси друга отправить новое." });
      return new Response("OK");
    }
    const appUrl = "https://gifkagif40-beep.github.io/drifttg/?drag=" + encodeURIComponent(roomId);
    await bot(env, "sendMessage", {
      chat_id: incoming.chat.id,
      text: "🏁 Тебя вызывают на дрег-заезд в WINTER RACE!\\nСтавка: " + Number(room.stake).toLocaleString("ru-RU") + " монет. Прими вызов, чтобы начать гонку.",
      reply_markup: { inline_keyboard: [[{ text: "🏎 ПРИНЯТЬ ВЫЗОВ", web_app: { url: appUrl } }]] }
    });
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
    if (url.pathname === "/internal/diagnostic" && request.method === "GET") {
      try {
        if (!env.BOT_TOKEN) return response({ ok: false, reason: "BOT_TOKEN_MISSING" }, 503, "");
        const check = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/getMe");
        const data = await check.json().catch(() => ({}));
        return response({ ok: !!(check.ok && data.ok), botId: data.result?.id || null, botUsername: data.result?.username || null, reason: check.ok && data.ok ? "TOKEN_VALID" : "TELEGRAM_REJECTED_TOKEN" }, 200, "");
      } catch (e) {
        return response({ ok: false, reason: "TELEGRAM_API_UNREACHABLE" }, 502, "");
      }
    }
    if (url.pathname === "/internal/verify" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const auth = await authenticate(body, env);
      if (!auth.id) return response({ ok: false, error: "Telegram authentication failed", reason: auth.reason, fields: auth.fields || undefined, hasSignature: auth.hasSignature, authDatePresent: auth.authDatePresent, userPresent: auth.userPresent }, 401, "");
      const telegramId = auth.id;
      let user = {};
      try { user = JSON.parse(new URLSearchParams(String(body.initData || "")).get("user") || "{}"); } catch {}
      return response({ ok: true, user: { id: telegramId, username: String(user.username || "") } }, 200, "");
    }
    if (url.pathname === WEBHOOK_PATH && request.method === "POST") return webhook(request, env);
    if (origin && !allowedOrigin(origin)) return response({ ok: false, error: "Origin not allowed" }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": allowedOrigin(origin) ? origin : "https://winter-race-new.pages.dev",
      "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" } });
    if (request.method !== "POST") return response({ ok: false, error: "Method not allowed" }, 405, origin);
    const body = await request.json().catch(() => ({}));
    const auth = await authenticate(body, env);
    const telegramId = auth.id;
    if (!telegramId) return response({ ok: false, error: "Открой игру через Telegram и попробуй снова." }, 401, origin);
    if (url.pathname.startsWith("/api/drag/")) {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS drag_races (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, opponent_id TEXT, stake INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', creator_gas_ms INTEGER NOT NULL DEFAULT 0, creator_gas_since INTEGER, opponent_gas_ms INTEGER NOT NULL DEFAULT 0, opponent_gas_since INTEGER, winner_id TEXT, created_at INTEGER NOT NULL, started_at INTEGER)").run();
      if (url.pathname === "/api/drag/create") {
        const stake = Math.floor(Number(body.stake));
        if (!Number.isInteger(stake) || stake < 1000 || stake > 500000) return response({ok:false,error:"Ставка должна быть от 1 000 до 500 000 монет."},400,origin);
        const player = await env.DB.prepare("SELECT balance FROM players WHERE telegram_id=?").bind(telegramId).first();
        if (!player || Number(player.balance) < stake) return response({ok:false,error:"Не хватает монет для такой ставки."},400,origin);
        const roomId = crypto.randomUUID().replace(/-/g,"").slice(0,16);
        await env.DB.prepare("INSERT INTO drag_races(id,creator_id,stake,status,created_at) VALUES(?,?,?,'waiting',?)").bind(roomId,telegramId,stake,Date.now()).run();
        return response({ok:true,roomId,shareUrl:"https://t.me/Worldanarchybot?start=drag_"+roomId,stake},200,origin);
      }
      if (url.pathname === "/api/drag/join") {
        const roomId=String(body.roomId||"").replace(/[^a-f0-9-]/gi,"").slice(0,40);
        const room=await env.DB.prepare("SELECT * FROM drag_races WHERE id=?").bind(roomId).first();
        if(!room||room.status!=="waiting")return response({ok:false,error:"Приглашение уже недействительно или заезд начался."},409,origin);
        if(room.creator_id===telegramId)return response({ok:false,error:"Нельзя принять собственное приглашение."},400,origin);
        const now=Date.now();
        const lock=await env.DB.prepare("UPDATE drag_races SET status='joining',opponent_id=? WHERE id=? AND status='waiting'").bind(telegramId,roomId).run();
        if(!lock.meta.changes)return response({ok:false,error:"Другой игрок уже принимает этот вызов."},409,origin);
        const a=await env.DB.prepare("UPDATE players SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND balance>=?").bind(room.stake,room.creator_id,room.stake).run();
        if(!a.meta.changes){await env.DB.prepare("UPDATE drag_races SET status='waiting',opponent_id=NULL WHERE id=? AND status='joining'").bind(roomId).run();return response({ok:false,error:"У создателя уже недостаточно монет для ставки."},409,origin);}
        const b=await env.DB.prepare("UPDATE players SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND balance>=?").bind(room.stake,telegramId,room.stake).run();
        if(!b.meta.changes){await env.DB.prepare("UPDATE players SET balance=balance+? WHERE telegram_id=?").bind(room.stake,room.creator_id).run();await env.DB.prepare("UPDATE drag_races SET status='waiting',opponent_id=NULL WHERE id=? AND status='joining'").bind(roomId).run();return response({ok:false,error:"У тебя недостаточно монет для этой ставки."},409,origin);}
        await env.DB.prepare("UPDATE drag_races SET status='racing',started_at=? WHERE id=? AND status='joining'").bind(now,roomId).run();
        return response({ok:true,roomId,stake:Number(room.stake),status:"racing"},200,origin);
      }
      if (url.pathname === "/api/drag/gas") {
        const roomId=String(body.roomId||"");
        const room=await env.DB.prepare("SELECT * FROM drag_races WHERE id=? AND status='racing'").bind(roomId).first();
        if(!room)return response({ok:false,error:"Заезд не найден или уже завершён."},404,origin);
        const creator=room.creator_id===telegramId,opponent=room.opponent_id===telegramId;
        if(!creator&&!opponent)return response({ok:false,error:"Ты не участник этого заезда."},403,origin);
        const msCol=creator?"creator_gas_ms":"opponent_gas_ms",sinceCol=creator?"creator_gas_since":"opponent_gas_since",now=Date.now();
        if(body.pressed===true) await env.DB.prepare("UPDATE drag_races SET "+sinceCol+"=COALESCE("+sinceCol+",?) WHERE id=? AND status='racing'").bind(now,roomId).run();
        else await env.DB.prepare("UPDATE drag_races SET "+msCol+"="+msCol+"+CASE WHEN "+sinceCol+" IS NULL THEN 0 ELSE MAX(0,?-"+sinceCol+") END,"+sinceCol+"=NULL WHERE id=? AND status='racing'").bind(now,roomId).run();
        return response({ok:true},200,origin);
      }
      if (url.pathname === "/api/drag/state") {
        const roomId=String(body.roomId||"");
        let room=await env.DB.prepare("SELECT * FROM drag_races WHERE id=?").bind(roomId).first();
        if(!room)return response({ok:false,error:"Заезд не найден."},404,origin);
        const creator=room.creator_id===telegramId,opponent=room.opponent_id===telegramId;
        if(!creator&&!opponent)return response({ok:false,error:"Ты не участник этого заезда."},403,origin);
        const now=Date.now();
        const gas=(sum,since)=>Number(sum||0)+(since?Math.max(0,now-Number(since)):0);
        const c=gas(room.creator_gas_ms,room.creator_gas_since),o=gas(room.opponent_gas_ms,room.opponent_gas_since);
        if(room.status==="racing"&&(c>=5000||o>=5000)){
          const cFinish=c>=5000?now-(c-5000):Infinity,oFinish=o>=5000?now-(o-5000):Infinity;
          const winner=cFinish===oFinish?null:(cFinish<oFinish?room.creator_id:room.opponent_id);
          const settled=await env.DB.prepare("UPDATE drag_races SET status='finished',winner_id=? WHERE id=? AND status='racing'").bind(winner,roomId).run();
          if(settled.meta.changes){
            if(winner)await env.DB.prepare("UPDATE players SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(Number(room.stake)*2,winner).run();
            else await env.DB.batch([env.DB.prepare("UPDATE players SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(room.stake,room.creator_id),env.DB.prepare("UPDATE players SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(room.stake,room.opponent_id)]);
          }
          room=await env.DB.prepare("SELECT * FROM drag_races WHERE id=?").bind(roomId).first();
        }
        const myGas=creator?c:o,otherGas=creator?o:c;
        return response({ok:true,roomId,status:room.status,stake:Number(room.stake),isCreator:creator,myGasMs:Math.min(5000,myGas),opponentGasMs:Math.min(5000,otherGas),winnerId:room.winner_id||null,won:room.winner_id===telegramId,draw:room.status==="finished"&&!room.winner_id},200,origin);
      }
      if (url.pathname === "/api/drag/cancel") {
        const roomId=String(body.roomId||"");
        const r=await env.DB.prepare("UPDATE drag_races SET status='cancelled' WHERE id=? AND creator_id=? AND status='waiting'").bind(roomId,telegramId).run();
        if(!r.meta.changes)return response({ok:false,error:"Нельзя отменить этот заезд."},409,origin);
        return response({ok:true},200,origin);
      }
    }
    if(url.pathname.startsWith("/api/battle-pass/")){
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS battle_pass (telegram_id TEXT PRIMARY KEY,xp_total INTEGER NOT NULL DEFAULT 0,daily_xp INTEGER NOT NULL DEFAULT 0,daily_date TEXT,premium INTEGER NOT NULL DEFAULT 0,claimed_free_json TEXT NOT NULL DEFAULT '[]',claimed_vip_json TEXT NOT NULL DEFAULT '[]')").run();
      await env.DB.prepare("INSERT OR IGNORE INTO battle_pass(telegram_id) VALUES(?)").bind(telegramId).run();
      let bp=await env.DB.prepare("SELECT * FROM battle_pass WHERE telegram_id=?").bind(telegramId).first();const today=new Date().toISOString().slice(0,10);
      if(bp.daily_date!==today){await env.DB.prepare("UPDATE battle_pass SET daily_xp=0,daily_date=? WHERE telegram_id=?").bind(today,telegramId).run();bp.daily_xp=0;bp.daily_date=today;}
      const view=()=>{const level=Math.min(125,Math.floor(bp.xp_total/7000));return {endsAt:BATTLE_PASS_END,expired:battlePassExpired(),xp:bp.xp_total,level,xpIntoLevel:level>=125?0:bp.xp_total%7000,dailyXp:bp.daily_xp,dailyCap:35000,premium:!!bp.premium,claimedFree:JSON.parse(bp.claimed_free_json||"[]"),claimedVip:JSON.parse(bp.claimed_vip_json||"[]")};};
      if(url.pathname==="/api/battle-pass/state")return response({ok:true,pass:view()},200,origin);
      if(url.pathname==="/api/battle-pass/credit"){if(battlePassExpired())return response({ok:false,error:"Батл-пасс завершён."},410,origin);const score=Math.max(0,Math.floor(Number(body.score)||0));let gain=0;if(body.mode!=="traffic"&&score>0){gain=Math.min(score,Math.max(0,35000-Number(bp.daily_xp||0)));if(gain)await env.DB.prepare("UPDATE battle_pass SET xp_total=xp_total+?,daily_xp=daily_xp+?,daily_date=? WHERE telegram_id=?").bind(gain,gain,today,telegramId).run();}bp=await env.DB.prepare("SELECT * FROM battle_pass WHERE telegram_id=?").bind(telegramId).first();return response({ok:true,passGain:gain,pass:view()},200,origin);}
      if(url.pathname==="/api/battle-pass/claim"){if(battlePassExpired())return response({ok:false,error:"Батл-пасс завершён. Забрать награды уже нельзя."},410,origin);const level=Math.floor(Number(body.level)),track=String(body.track||"free");if(!Number.isInteger(level)||level<1||level>125||(track!=="free"&&track!=="vip"))return response({ok:false,error:"Неверная награда"},400,origin);const st=view();if(level>st.level)return response({ok:false,error:"Уровень ещё не открыт"},400,origin);if(track==="vip"&&!bp.premium)return response({ok:false,error:"Сначала купи VIP-пропуск"},403,origin);const col=track==="free"?"claimed_free_json":"claimed_vip_json",claimed=JSON.parse(bp[col]||"[]");if(claimed.includes(level))return response({ok:false,error:"Награда уже получена"},409,origin);claimed.push(level);const reward=battlePassReward(track,level),player=await env.DB.prepare("SELECT owned_json FROM players WHERE telegram_id=?").bind(telegramId).first(),owned=JSON.parse(player.owned_json||"[0]");let coins=reward.coins||0,carIndex=null;if(reward.type==="car"){if(owned.includes(reward.carIndex))coins=reward.value;else{owned.push(reward.carIndex);carIndex=reward.carIndex;}}await env.DB.batch([env.DB.prepare("UPDATE battle_pass SET "+col+"=? WHERE telegram_id=?").bind(JSON.stringify(claimed),telegramId),env.DB.prepare("UPDATE players SET balance=balance+?,owned_json=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(coins,JSON.stringify(owned),telegramId)]);bp=await env.DB.prepare("SELECT * FROM battle_pass WHERE telegram_id=?").bind(telegramId).first();return response({ok:true,reward:carIndex!==null?{carIndex,value:reward.value,name:reward.name||null}:{coins},pass:view()},200,origin);}
      if(url.pathname==="/api/battle-pass/profile"){const selected=Math.max(0,Math.min(156,Math.floor(Number(body.selectedCar)||0)));const player=await env.DB.prepare("SELECT owned_json FROM players WHERE telegram_id=?").bind(telegramId).first(),owned=JSON.parse(player.owned_json||"[0]");if(!owned.includes(selected))return response({ok:false,error:"Этой машины нет в гараже."},403,origin);await env.DB.prepare("UPDATE players SET selected_car=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(selected,telegramId).run();return response({ok:true},200,origin);}
      if(url.pathname==="/api/battle-pass/sell"){const i=Math.floor(Number(body.carIndex));if(i!==155&&i!==156)return response({ok:false,error:"Неверная машина."},400,origin);const player=await env.DB.prepare("SELECT owned_json FROM players WHERE telegram_id=?").bind(telegramId).first(),owned=JSON.parse(player.owned_json||"[0]");if(!owned.includes(i)||owned.length<=1)return response({ok:false,error:"Нельзя продать эту машину."},400,origin);const next=owned.filter(x=>x!==i),reward=i===155?100000:i===156?350000:({3:2500,11:2500,19:2500,27:2500,35:2500,43:2500,51:2500,59:2500,67:2500,75:2500,78:6000,84:6000,90:6000,96:6000,102:6000,108:6000,114:6000,120:6000,126:6000,132:6000,138:6000}[i]||0);await env.DB.prepare("UPDATE players SET balance=balance+?,owned_json=?,selected_car=CASE WHEN selected_car=? THEN ? ELSE selected_car END,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(reward,JSON.stringify(next),i,next[0],telegramId).run();return response({ok:true,reward},200,origin);}
    }
    if(url.pathname==="/api/battle-pass/send-invoice"){if(battlePassExpired())return response({ok:false,error:"Продажа VIP-пропуска завершена вместе с сезоном."},410,origin);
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