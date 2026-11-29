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

CREATE TABLE IF NOT EXISTS battle_pass (
  telegram_id TEXT PRIMARY KEY,
  xp_total INTEGER NOT NULL DEFAULT 0,
  daily_xp INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT,
  premium INTEGER NOT NULL DEFAULT 0,
  claimed_free_json TEXT NOT NULL DEFAULT '[]',
  claimed_vip_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS battle_pass_payments (
  payload TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  stars INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  telegram_charge_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT
);
