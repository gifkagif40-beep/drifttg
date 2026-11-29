CREATE TABLE IF NOT EXISTS players (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  balance INTEGER NOT NULL DEFAULT 1200,
  best INTEGER NOT NULL DEFAULT 0,
  selected_car INTEGER NOT NULL DEFAULT 0,
  owned_json TEXT NOT NULL DEFAULT '[0]',
  car_stats_json TEXT NOT NULL DEFAULT '[]',
  daily_last TEXT,
  daily_streak INTEGER NOT NULL DEFAULT 0,
  job_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  telegram_id TEXT NOT NULL,
  code TEXT NOT NULL,
  redeemed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (telegram_id, code),
  FOREIGN KEY (telegram_id) REFERENCES players(telegram_id)
);
CREATE INDEX IF NOT EXISTS idx_players_username ON players(username);
