const ORIGIN = "https://gifkagif40-beep.github.io";
const BOT_ID = "8835707909";
const PUBLIC_KEY = "e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d";
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{
  "content-type":"application/json; charset=utf-8",
  "access-control-allow-origin":ORIGIN,
  "access-control-allow-methods":"POST,OPTIONS",
  "access-control-allow-headers":"content-type",
  "cache-control":"no-store"
}});
function fromHex(s){return new Uint8Array(s.match(/.{2}/g).map(x=>parseInt(x,16)));}
function fromB64url(s){
  const b=s.replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(b+"=".repeat((4-b.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function auth(raw){
  if(!raw || raw.length>8192) return null;
  const p=new URLSearchParams(raw), sig=p.get("signature");
  if(!sig) return null;
  p.delete("hash"); p.delete("signature");
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const msg=new TextEncoder().encode(BOT_ID+":WebAppData\n"+check);
  try{
    const key=await crypto.subtle.importKey("raw",fromHex(PUBLIC_KEY),{name:"Ed25519"},false,["verify"]);
    if(!await crypto.subtle.verify({name:"Ed25519"},key,fromB64url(sig),msg)) return null;
    const date=Number(p.get("auth_date")||0);
    if(!date || Math.abs(Date.now()/1000-date)>86400) return null;
    const user=JSON.parse(p.get("user")||"null");
    return user && user.id ? user : null;
  }catch{return null;}
}
export default {async fetch(request,env){
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{
    "access-control-allow-origin":ORIGIN,"access-control-allow-methods":"POST,OPTIONS","access-control-allow-headers":"content-type"
  }});
  const origin=request.headers.get("Origin");
  if(origin && origin!==ORIGIN) return json({error:"Origin not allowed"},403);
  const url=new URL(request.url);
  if(url.pathname==="/api/health") return json({ok:true,databaseConfigured:!!env.DB});
  if(url.pathname!=="/api/transfer" || request.method!=="POST") return json({error:"Not found"},404);
  let body; try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
  const user=await auth(String(body.initData||""));
  if(!user) return json({error:"Не удалось подтвердить Telegram-аккаунт. Перезапусти игру."},401);
  const senderId=String(user.id);
  const recipientName=String(body.username||"").trim().replace(/^@/,"").toLowerCase();
  const amount=Number(body.amount);
  if(!/^[a-z0-9_]{5,32}$/.test(recipientName)) return json({error:"Введи корректный Telegram-ник получателя"},400);
  if(!Number.isSafeInteger(amount)||amount<10||amount>500000) return json({error:"Сумма должна быть от 10 до 500 000 монет"},400);
  const db=env.DB;
  const recipient=await db.prepare("SELECT telegram_id, username FROM players WHERE lower(username)=? LIMIT 1").bind(recipientName).first();
  if(!recipient) return json({error:"Игрок не найден. Он должен хотя бы один раз открыть игру."},404);
  if(String(recipient.telegram_id)===senderId) return json({error:"Нельзя переводить монеты самому себе"},400);
  const results=await db.batch([
    db.prepare("UPDATE players SET balance=balance-?, updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND balance>=?").bind(amount,senderId,amount),
    db.prepare("UPDATE players SET balance=balance+?, updated_at=CURRENT_TIMESTAMP WHERE telegram_id=? AND changes()=1").bind(amount,String(recipient.telegram_id)),
    db.prepare("INSERT INTO transfers(from_id,to_id,amount) SELECT ?,?,? WHERE changes()=1").bind(senderId,String(recipient.telegram_id),amount)
  ]);
  if(!results[0]?.meta?.changes) return json({error:"Недостаточно монет для перевода"},400);
  if(!results[1]?.meta?.changes) return json({error:"Не удалось выполнить перевод. Попробуй ещё раз."},409);
  const balance=await db.prepare("SELECT balance FROM players WHERE telegram_id=?").bind(senderId).first();
  return json({ok:true,amount,recipient:recipient.username,balance:Number(balance.balance)});
}};