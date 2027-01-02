-- Анонимная статистика посещений Atlas.
-- Хранится только обезличенный дневной хеш посетителя и путь страницы.
CREATE TABLE IF NOT EXISTS analytics_views (
  day TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor_hash, path)
);

CREATE INDEX IF NOT EXISTS idx_analytics_day ON analytics_views (day);
