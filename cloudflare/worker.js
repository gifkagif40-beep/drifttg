const ALLOWED_ORIGIN = "https://gifkagif40-beep.github.io";
const PROMOS = { WINTERSTART: 5000 };
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": ALLOWED_ORIGIN, "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" }
});
async function hmac(key, data) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, data));
}
function hex(bytes) { return [...bytes].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function verifyInitData(initData, botToken) {
  if (!initData || !botToken || initData.length > 8192) return null;
  const params = new URLSearchParams(initData), hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => k+"="+v).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), new TextEncoder().encode(botToken));
  if (hex(await hmac(secret, new TextEncoder().encode(check))) !== hash) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now()/1000-authDate) > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && user.id ? user : null;
  } catch { return null; }
}
async function player(db, user) {
  const id = String(user.id), username = String(user.username || "");
  await db.prepare("INSERT OR IGNORE INTO players (telegram_id, username) VALUES (?, ?)").bind(id, username).run();
  await db.prepare("UPDATE players SET username=?, updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(username,id).run();
  return db.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first();
}
function publicState(p) {
  return { telegramId:p.telegram_id, username:p.username, balance:p.balance, best:p.best, selectedCar:p.selected_car, owned:JSON.parse(p.owned_json), carStats:JSON.parse(p.car_stats_json), dailyLast:p.daily_last, dailyStreak:p.daily_streak, jobUntil:p.job_until };
}
export default {
 async fetch(request, env) {
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-origin":ALLOWED_ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
  const origin=request.headers.get("Origin");
  if (origin && origin !== ALLOWED_ORIGIN) return json({error:"Origin not allowed"},403);
  const url=new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return json({error:"Not found"},404);
  let body={};
  if(request.method==="POST"){try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}}
  const user=await verifyInitData(body.initData || url.searchParams.get("initData"),env.BOT_TOKEN);
  if(!user)return json({error:"Telegram authentication failed. Open the game from its Telegram bot."},401);
  const p=await player(env.DB,user),id=String(user.id);
  if(url.pathname==="/api/state" && request.method==="GET") return json({ok:true,state:publicState(p)});
  if(url.pathname==="/api/profile" && request.method==="POST"){
    const selected=Math.max(0,Math.min(149,Number(body.selectedCar)||0));
    const best=Math.max(Number(p.best)||0,Math.max(0,Number(body.best)||0));
    let owned=JSON.parse(p.owned_json);
    if(Array.isArray(body.owned)) owned=[...new Set(body.owned.map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<150))];
    let stats=JSON.parse(p.car_stats_json);
    if(Array.isArray(body.carStats)) stats=body.carStats.slice(0,150).map(x=>({speed:Math.max(0,Math.min(100,Number(x.speed)||0)),grip:Math.max(0,Math.min(100,Number(x.grip)||0))}));
    await env.DB.prepare("UPDATE players SET selected_car=?,best=?,owned_json=?,car_stats_json=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(selected,best,JSON.stringify(owned.length?owned:[0]),JSON.stringify(stats),id).run();
    return json({ok:true,state:publicState(await env.DB.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first())});
  }
  if(url.pathname==="/api/promo" && request.method==="POST"){
    const code=String(body.code||"").trim().toUpperCase(), reward=PROMOS[code];
    if(!reward)return json({error:"Промокод не существует"},400);
    try{await env.DB.prepare("INSERT INTO promo_redemptions (telegram_id,code) VALUES (?,?)").bind(id,code).run();}
    catch{return json({error:"Промокод уже использован"},409);}
    await env.DB.prepare("UPDATE players SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(reward,id).run();
    const fresh=await env.DB.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first();
    return json({ok:true,reward,state:publicState(fresh)});
  }
  if(url.pathname==="/api/daily" && request.method==="POST"){
    const today=new Date().toISOString().slice(0,10),last=p.daily_last;
    if(last===today)return json({error:"Ежедневный бонус уже получен"},409);
    const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
    const streak=last===yesterday?(p.daily_streak||0)+1:1,reward=500+Math.min(streak-1,6)*250;
    const result=await env.DB.prepare("UPDATE players SET balance=balance+?,daily_last=?,daily_streak=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND (daily_last IS NULL OR daily_last<>?)").bind(reward,today,streak,id,today).run();
    if(!result.meta.changes)return json({error:"Ежедневный бонус уже получен"},409);
    return json({ok:true,reward,state:publicState(await env.DB.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first())});
  }
  if(url.pathname==="/api/job" && request.method==="POST"){
    if(Number(p.job_until)>Date.now())return json({error:"Заказ пока недоступен"},409);
    const score=Math.max(0,Math.min(100,Math.floor(Number(body.score)||0)));
    const reward=score===0?100:Math.min(1800,300+score*90),until=Date.now()+30*60*1000;
    const result=await env.DB.prepare("UPDATE players SET balance=balance+?,job_until=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND job_until<=?").bind(reward,until,id,Date.now()).run();
    if(!result.meta.changes)return json({error:"Заказ пока недоступен"},409);
    return json({ok:true,reward,state:publicState(await env.DB.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first())});
  }
  return json({error:"Not found"},404);
 }
};
