const AUTH_API = "https://winter-race-api.gifkagif40.workers.dev";
const ALLOWED_ORIGINS = new Set([
  "https://gifkagif40-beep.github.io",
  "https://winter-race-new.pages.dev"
]);
function isAllowedOrigin(origin) {
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      (url.hostname === "winter-race-new.pages.dev" ||
       url.hostname.endsWith(".winter-race-new.pages.dev"));
  } catch {
    return false;
  }
}
const json = (data, status = 200, origin = "") => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": isAllowedOrigin(origin) ? origin : "https://gifkagif40-beep.github.io",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "vary": "Origin",
    "cache-control": "no-store"
  }
});

async function authenticate(request, body) {
  const initData = String(body.initData || "");
  if (!initData || initData.length > 8192) return null;
  const response = await fetch(AUTH_API + "/api/state", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData })
  });
  if (!response.ok) return null;
  const result = await response.json().catch(() => null);
  if (!result?.ok || !result?.state?.telegramId) return null;
  return String(result.state.telegramId);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin && !isAllowedOrigin(origin)) return json({ error: "Origin not allowed" }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": isAllowedOrigin(origin) ? origin : "https://gifkagif40-beep.github.io",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "vary": "Origin"
      }
    });
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
    const url = new URL(request.url);
    if (!["/api/job/start", "/api/job/finish", "/api/job/cancel"].includes(url.pathname)) {
      return json({ error: "Not found" }, 404, origin);
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, origin); }
    let telegramId;
    try { telegramId = await authenticate(request, body); }
    catch (error) {
      console.error(JSON.stringify({ event: "job_auth_error", message: String(error) }));
      return json({ error: "Не удалось проверить Telegram. Перезапусти игру." }, 502, origin);
    }
    if (!telegramId) return json({ error: "Telegram authentication failed. Открой игру через бота." }, 401, origin);

    const db = env.DB;
    if (url.pathname === "/api/job/start") {
      const player = await db.prepare("SELECT job_until FROM players WHERE telegram_id = ?").bind(telegramId).first();
      if (!player) return json({ error: "Профиль игрока не найден" }, 404, origin);
      if (Number(player.job_until) > Date.now()) return json({ error: "Заказ пока недоступен" }, 409, origin);
      const token = crypto.randomUUID();
      await db.prepare("INSERT OR REPLACE INTO game_sessions (telegram_id, kind, token, started_at) VALUES (?, 'job', ?, ?)")
        .bind(telegramId, token, Date.now()).run();
      return json({ ok: true, token }, 200, origin);
    }

    if (url.pathname === "/api/job/cancel") {
      await db.prepare("DELETE FROM game_sessions WHERE telegram_id = ? AND kind = 'job'").bind(telegramId).run();
      return json({ ok: true }, 200, origin);
    }

    const session = await db.prepare("SELECT token, started_at FROM game_sessions WHERE telegram_id = ? AND kind = 'job'")
      .bind(telegramId).first();
    if (!session || session.token !== String(body.token || "")) return json({ error: "Смена не найдена" }, 409, origin);

    const mode = body.mode === "frost" ? "frost" : "snow";
    const elapsed = Date.now() - Number(session.started_at);
    const score = Math.max(0, Math.min(mode === "frost" ? 100 : 999, Math.floor(Number(body.score) || 0)));
    if (mode === "snow" && elapsed < 15000) return json({ error: "Смена со снежинками ещё не завершена" }, 400, origin);
    if (mode === "frost" && score < 100 && elapsed < 34000) return json({ error: "Сначала полностью очисти стекло" }, 400, origin);

    const reward = score === 0 ? 100 : Math.min(1800, 300 + score * 90);
    const until = Date.now() + 30 * 60 * 1000;
    const update = await db.prepare(
      "UPDATE players SET balance = balance + ?, job_until = ?, updated_at = CURRENT_TIMESTAMP WHERE telegram_id = ? AND job_until <= ?"
    ).bind(reward, until, telegramId, Date.now()).run();
    await db.prepare("DELETE FROM game_sessions WHERE telegram_id = ? AND kind = 'job' AND token = ?")
      .bind(telegramId, session.token).run();
    if (!update.meta?.changes) return json({ error: "Заказ пока недоступен" }, 409, origin);
    const player = await db.prepare("SELECT balance, best, selected_car, owned_json, car_stats_json, daily_last, daily_streak, job_until, username, telegram_id FROM players WHERE telegram_id = ?")
      .bind(telegramId).first();
    const state = player ? {
      telegramId: player.telegram_id, username: player.username, balance: player.balance, best: player.best,
      selectedCar: player.selected_car, owned: JSON.parse(player.owned_json || "[0]"),
      carStats: JSON.parse(player.car_stats_json || "[]"), dailyLast: player.daily_last,
      dailyStreak: player.daily_streak, jobUntil: player.job_until
    } : undefined;
    return json({ ok: true, reward, state }, 200, origin);
  }
};