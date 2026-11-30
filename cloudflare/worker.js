const ALLOWED_ORIGIN = "*";
const PROMOS = { WINTERSTART: 5000 };
const CASES = [
 {price:2000,from:0,to:84,type:0},
 {price:5000,from:45,to:129,type:1},
 {price:10000,from:90,to:149,type:2}
];
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 "content-type":"application/json; charset=utf-8",
 "access-control-allow-origin":ALLOWED_ORIGIN,
 "access-control-allow-methods":"GET,POST,OPTIONS",
 "access-control-allow-headers":"content-type",
 "cache-control":"no-store"
}});
async function hmac(key,data){
 const k=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return new Uint8Array(await crypto.subtle.sign("HMAC",k,data));
}
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,"0")).join("");
async function verifyInitData(raw, env) {
  if (!raw || raw.length > 8192) return { user: null, reason: raw ? "INIT_DATA_TOO_LONG" : "EMPTY_INIT_DATA" };
  try {
   const r = await fetch("https://winter-race-premium.gifkagif40.workers.dev/internal/verify", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ initData: raw })
   });
   const responseText = await r.text();
   let j = {};
   try { j = JSON.parse(responseText); } catch {}
   return r.ok && j.ok && j.user && j.user.id
     ? { user: j.user, reason: "OK" }
     : { user: null, reason: j.reason || j.error || "PREMIUM_VERIFY_REJECTED", fields: j.fields, hasSignature: j.hasSignature, authDatePresent: j.authDatePresent, userPresent: j.userPresent, verifyStatus: r.status, premiumBody: responseText.slice(0, 500) };
  } catch (error) { return { user: null, reason: "PREMIUM_WORKER_UNREACHABLE", verifyError: String(error).slice(0, 300) }; }
}
async function getPlayer(db,user){
 const id=String(user.id),username=String(user.username||"");
 await db.prepare("INSERT OR IGNORE INTO players (telegram_id,username) VALUES (?,?)").bind(id,username).run();
 await db.prepare("UPDATE players SET username=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(username,id).run();
 return db.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first();
}
function state(p){return {telegramId:p.telegram_id,username:p.username,balance:p.balance,best:p.best,selectedCar:p.selected_car,owned:JSON.parse(p.owned_json),carStats:JSON.parse(p.car_stats_json),dailyLast:p.daily_last,dailyStreak:p.daily_streak,jobUntil:p.job_until};}
const rarity=i=>i>=140?3:i>=115?2:i>=75?1:0;
const sellValue=i=>i===155?100000:i===156?350000:Math.floor(([1800,4200,9000,18000][rarity(i)])*.85);
const upgradeFee=i=>[180,450,850,1400][rarity(i)];
const PASS_LEVELS=125,PASS_XP_PER_LEVEL=7000,PASS_DAILY_CAP=35000;
async function passRow(db,id){
 await db.prepare("CREATE TABLE IF NOT EXISTS battle_pass (telegram_id TEXT PRIMARY KEY,xp_total INTEGER NOT NULL DEFAULT 0,daily_xp INTEGER NOT NULL DEFAULT 0,daily_date TEXT,premium INTEGER NOT NULL DEFAULT 0,claimed_free_json TEXT NOT NULL DEFAULT '[]',claimed_vip_json TEXT NOT NULL DEFAULT '[]')").run();
 await db.prepare("INSERT OR IGNORE INTO battle_pass(telegram_id) VALUES(?)").bind(id).run();
 let r=await db.prepare("SELECT * FROM battle_pass WHERE telegram_id=?").bind(id).first();
 const today=new Date().toISOString().slice(0,10);
 if(r.daily_date!==today){await db.prepare("UPDATE battle_pass SET daily_xp=0,daily_date=? WHERE telegram_id=?").bind(today,id).run();r.daily_xp=0;r.daily_date=today;}
 return r;
}
function passView(r){const level=Math.min(PASS_LEVELS,Math.floor(r.xp_total/PASS_XP_PER_LEVEL));return {xp:r.xp_total,level,xpIntoLevel:level>=PASS_LEVELS?0:r.xp_total%PASS_XP_PER_LEVEL,dailyXp:r.daily_xp,dailyCap:PASS_DAILY_CAP,premium:!!r.premium,claimedFree:JSON.parse(r.claimed_free_json||"[]"),claimedVip:JSON.parse(r.claimed_vip_json||"[]")};}
function randomInt(max){const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%max;}
function randomFloat(){return randomInt(1000000)/1000000;}
async function fresh(db,id){return state(await db.prepare("SELECT * FROM players WHERE telegram_id=?").bind(id).first());}
export default {async fetch(request,env){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"access-control-allow-origin":ALLOWED_ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
 const origin=request.headers.get("Origin");
 const url=new URL(request.url);
 if(url.pathname==="/api/health")return json({ok:true,botTokenConfigured:!!env.BOT_TOKEN,databaseConfigured:!!env.DB});
 if(!url.pathname.startsWith("/api/"))return json({error:"Not found"},404);
 let body={};if(request.method==="POST"){try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}}
 const auth=await verifyInitData(body.initData||url.searchParams.get("initData"),env.BOT_TOKEN);
 if(!auth || !auth.user || !auth.user.id)return json({error:"Telegram authentication failed. Open the game from its Telegram bot.",authReason:(auth?.reason||"INVALID_AUTH_USER")+(auth?.premiumBody?" · "+auth.premiumBody:auth?.verifyError?" · "+auth.verifyError:""),authDiagnostic:auth?.premiumBody||auth?.verifyError||null,authFields:auth?.fields,hasSignature:auth?.hasSignature,authDatePresent:auth?.authDatePresent,userPresent:auth?.userPresent,verifyStatus:auth?.verifyStatus},401);
 const user=auth.user;
 const db=env.DB,id=String(user.id);
 if(url.pathname==="/api/leaderboard"&&request.method==="POST"){
  try{
   const {results=[]}=await db.prepare("SELECT username,balance,owned_json FROM players WHERE telegram_id<>?").bind("7895631172").all();
   const carValue=i=>i===156?350000:i===155?100000:Math.floor([1800,4200,9000,18000][i>=140?3:i>=115?2:i>=75?1:0]*.85);
   const players=results.map(row=>{
    let owned=[];try{owned=JSON.parse(row.owned_json||"[0]");}catch{owned=[0];}
    if(!Array.isArray(owned))owned=[0];
    return {username:String(row.username||""),balance:Number(row.balance)||0,cars:owned.length,fleetValue:owned.reduce((sum,n)=>sum+carValue(Number(n)||0),0)};
   });
   return json({ok:true,money:[...players].sort((a,b)=>b.balance-a.balance||b.fleetValue-a.fleetValue).slice(0,3),fleet:[...players].sort((a,b)=>b.cars-a.cars||b.fleetValue-a.fleetValue||b.balance-a.balance).slice(0,3),updatedAt:Date.now()});
  }catch(error){return json({ok:false,error:"Не удалось получить рейтинг: "+String(error?.message||error).slice(0,180)},503);}
 }
 let p=await getPlayer(db,user);


 if(url.pathname==="/api/notice/claim"&&request.method==="POST"){
  if(id!=="6152805431")return json({ok:true,show:false});
  await db.prepare("CREATE TABLE IF NOT EXISTS player_notices (telegram_id TEXT NOT NULL,notice_key TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(telegram_id,notice_key))").run();
  const claim=await db.prepare("INSERT OR IGNORE INTO player_notices(telegram_id,notice_key) VALUES(?,?)").bind(id,"garage_gift_nov_2026").run();
  return json({ok:true,show:Number(claim.meta?.changes||0)>0});
 }
 if(url.pathname==="/api/state"&&(request.method==="GET"||request.method==="POST"))return json({ok:true,state:state(p)});
 if(url.pathname==="/api/profile"&&request.method==="POST"){
  const owned=JSON.parse(p.owned_json),requested=Math.max(0,Math.min(156,Math.floor(Number(body.selectedCar)||0)));
  const selected=owned.includes(requested)?requested:(owned[0]||0);
  const best=Math.max(Number(p.best)||0,Math.max(0,Math.floor(Number(body.best)||0)));
  await db.prepare("UPDATE players SET selected_car=?,best=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(selected,best,id).run();
  return json({ok:true,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/promo"&&request.method==="POST"){
  const code=String(body.code||"").trim().toUpperCase(),reward=PROMOS[code];if(!reward)return json({error:"Промокод не существует"},400);
  try{await db.prepare("INSERT INTO promo_redemptions(telegram_id,code) VALUES(?,?)").bind(id,code).run();}catch{return json({error:"Промокод уже использован"},409);}
  await db.prepare("UPDATE players SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(reward,id).run();
  return json({ok:true,reward,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/daily"&&request.method==="POST"){
  const today=new Date().toISOString().slice(0,10),last=p.daily_last;if(last===today)return json({error:"Ежедневный бонус уже получен"},409);
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10),streak=last===yesterday?(p.daily_streak||0)+1:1,reward=500+Math.min(streak-1,6)*250;
  const r=await db.prepare("UPDATE players SET balance=balance+?,daily_last=?,daily_streak=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND (daily_last IS NULL OR daily_last<>?)").bind(reward,today,streak,id,today).run();
  if(!r.meta.changes)return json({error:"Ежедневный бонус уже получен"},409);
  return json({ok:true,reward,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/case"&&request.method==="POST"){
  const n=Number(body.caseIndex),box=CASES[n];if(!box)return json({error:"Неизвестный кейс"},400);
  if(p.balance<box.price)return json({error:"Не хватает монет"},400);
  const owned=JSON.parse(p.owned_json),pool=Array.from({length:box.to-box.from+1},(_,k)=>box.from+k);
  const weights=pool.map(i=>box.type===0?(rarity(i)===1?4.0384615:1):box.type===1?(rarity(i)===2?2.5128205:1):(rarity(i)===3?2.6923077:1));
  let roll=randomFloat()*weights.reduce((a,b)=>a+b,0),pick=pool[0];for(let i=0;i<pool.length;i++){roll-=weights[i];if(roll<=0){pick=pool[i];break;}}
  const duplicate=owned.includes(pick),refund=duplicate?Math.floor(box.price*.35):0,newOwned=duplicate?owned:[...owned,pick];
  const balance=p.balance-box.price+refund;
  await db.prepare("UPDATE players SET balance=?,owned_json=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(balance,JSON.stringify(newOwned),id).run();
  return json({ok:true,carIndex:pick,duplicate,refund,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/sell"&&request.method==="POST"){
  const i=Math.floor(Number(body.carIndex)),owned=JSON.parse(p.owned_json);if(!Number.isInteger(i)||i<0||i>156||!owned.includes(i))return json({error:"Этой машины нет в гараже"},400);
  if(owned.length<=1)return json({error:"Нельзя продать последнюю машину"},400);
  const next=owned.filter(x=>x!==i),selected=p.selected_car===i?next[0]:p.selected_car;
  await db.prepare("UPDATE players SET balance=balance+?,owned_json=?,selected_car=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(sellValue(i),JSON.stringify(next),selected,id).run();
  return json({ok:true,reward:sellValue(i),state:await fresh(db,id)});
 }
 if(url.pathname==="/api/upgrade"&&request.method==="POST"){
  const i=Math.floor(Number(body.carIndex)),chance=Math.max(1,Math.min(100,Math.floor(Number(body.chance)||1))),owned=JSON.parse(p.owned_json);
  if(!owned.includes(i))return json({error:"Этой машины нет в гараже"},400);
  const fee=upgradeFee(i);if(p.balance<fee)return json({error:"Не хватает монет"},400);
  const stats=JSON.parse(p.car_stats_json);const base=body.baseStats||{};
  const current=stats[i]||{speed:Math.max(.5,Math.min(1.9,Number(base.speed)||1)),grip:Math.max(.5,Math.min(1.35,Number(base.grip)||1))};
  const won=randomFloat()*100<chance;
  if(won){current.speed=Math.min(1.9,current.speed*1.06);current.grip=Math.min(1.35,current.grip*1.05);}
  stats[i]=current;
  await db.prepare("UPDATE players SET balance=balance-?,car_stats_json=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(fee,JSON.stringify(stats),id).run();
  return json({ok:true,won,fee,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/job/start"&&request.method==="POST"){
  if(Number(p.job_until)>Date.now())return json({error:"Заказ пока недоступен"},409);
  const token=crypto.randomUUID(),now=Date.now();
  await db.prepare("INSERT OR REPLACE INTO game_sessions(telegram_id,kind,token,started_at) VALUES(?,?,?,?)").bind(id,"job",token,now).run();
  return json({ok:true,token});
 }
 if(url.pathname==="/api/job/cancel"&&request.method==="POST"){
  await db.prepare("DELETE FROM game_sessions WHERE telegram_id=? AND kind='job'").bind(id).run();return json({ok:true});
 }
 if(url.pathname==="/api/job/finish"&&request.method==="POST"){
  const session=await db.prepare("SELECT token,started_at FROM game_sessions WHERE telegram_id=? AND kind='job'").bind(id).first();
  if(!session||session.token!==body.token)return json({error:"Смена не найдена"},409);
  if(Date.now()-session.started_at<34000)return json({error:"Смена ещё не завершена"},400);
  const score=Math.max(0,Math.min(100,Math.floor(Number(body.score)||0))),reward=score===0?100:Math.min(1800,300+score*90),until=Date.now()+30*60*1000;
  const r=await db.prepare("UPDATE players SET balance=balance+?,job_until=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND job_until<=?").bind(reward,until,id,Date.now()).run();
  await db.prepare("DELETE FROM game_sessions WHERE telegram_id=? AND kind='job' AND token=?").bind(id,body.token).run();
  if(!r.meta.changes)return json({error:"Заказ пока недоступен"},409);
  return json({ok:true,reward,state:await fresh(db,id)});
 }
 if(url.pathname==="/api/pass/state"&&request.method==="POST"){return json({ok:true,pass:passView(await passRow(db,id))});}
 if(url.pathname==="/api/pass/claim"&&request.method==="POST"){
  const level=Math.floor(Number(body.level)),track=String(body.track||"free");
  if(!Number.isInteger(level)||level<1||level>125||(track!=="free"&&track!=="vip"))return json({error:"Неверная награда"},400);
  const r=await passRow(db,id),view=passView(r);if(level>view.level)return json({error:"Уровень ещё не открыт"},400);if(track==="vip"&&!r.premium)return json({error:"Сначала купи VIP-пропуск"},403);
  const col=track==="free"?"claimed_free_json":"claimed_vip_json",claimed=JSON.parse(r[col]||"[]");if(claimed.includes(level))return json({error:"Награда уже получена"},409);claimed.push(level);
  const car=level===125?(track==="free"?155:156):null,player=await db.prepare("SELECT owned_json FROM players WHERE telegram_id=?").bind(id).first(),owned=JSON.parse(player.owned_json||"[0]");if(car!==null&&!owned.includes(car))owned.push(car);
  await db.batch([db.prepare("UPDATE battle_pass SET "+col+"=? WHERE telegram_id=?").bind(JSON.stringify(claimed),id),db.prepare("UPDATE players SET balance=balance+?,owned_json=?,updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(level===125?0:(track==="free"?2200:6000),JSON.stringify(owned),id)]);
  return json({ok:true,reward:car!==null?{carIndex:car}:{coins:track==="free"?2200:6000},pass:passView(await passRow(db,id)),state:await fresh(db,id)});
 }
 if(url.pathname==="/api/race/start"&&request.method==="POST"){
  const token=crypto.randomUUID();await db.prepare("INSERT OR REPLACE INTO game_sessions(telegram_id,kind,token,started_at) VALUES(?,?,?,?)").bind(id,"race",token,Date.now()).run();return json({ok:true,token});
 }
 if(url.pathname==="/api/race/finish"&&request.method==="POST"){
  const session=await db.prepare("SELECT token,started_at FROM game_sessions WHERE telegram_id=? AND kind='race'").bind(id).first();
  if(!session||session.token!==body.token)return json({error:"Заезд не найден"},409);
  if(Date.now()-session.started_at<15000)return json({error:"Заезд ещё не завершён"},400);
  const score=Math.max(0,Math.floor(Number(body.score)||0)),reward=Math.max(100,Math.min(1500,Math.floor(score/3)));
  await db.prepare("DELETE FROM game_sessions WHERE telegram_id=? AND kind='race' AND token=?").bind(id,body.token).run();
  await db.prepare("UPDATE players SET balance=balance+?,best=MAX(best,?),updated_at=CURRENT_TIMESTAMP WHERE telegram_id=?").bind(reward,score,id).run();
  let pass=await passRow(db,id),passGain=0;
  if(body.mode!=="traffic"&&score>0){passGain=Math.min(score,Math.max(0,PASS_DAILY_CAP-Number(pass.daily_xp||0)));if(passGain)await db.prepare("UPDATE battle_pass SET xp_total=xp_total+?,daily_xp=daily_xp+?,daily_date=? WHERE telegram_id=?").bind(passGain,passGain,new Date().toISOString().slice(0,10),id).run();}
  pass=await passRow(db,id);
  return json({ok:true,reward,passGain,pass:passView(pass),state:await fresh(db,id)});
 }
 return json({error:"Not found"},404);
}};
