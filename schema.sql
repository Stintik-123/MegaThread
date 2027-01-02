-- Atlas: схема базы D1 (SQLite).
-- Применение: wrangler d1 execute megathread-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'article' CHECK (type IN ('article', 'guide')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  body_md TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'Аноним',
  tags TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_articles_type_status_created
  ON articles (type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_ip_created
  ON articles (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'Аноним',
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  ip_hash TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_comments_page_status_created
  ON comments (page, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_ip_created
  ON comments (ip_hash, created_at);

-- Картинки, загруженные через редактор статей (base64, до 600 КБ).
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  ext TEXT NOT NULL,
  size INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ip_hash TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_media_ip_created ON media (ip_hash, created_at);

-- Анонимная статистика посещений Atlas.
CREATE TABLE IF NOT EXISTS analytics_views (
  day TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor_hash, path)
);

CREATE INDEX IF NOT EXISTS idx_analytics_day ON analytics_views (day);
