-- Удаляет устаревшую статью о метках доступности: статусы убраны из каталога,
-- а материал больше не соответствует сайту.
-- Запуск на D1: wrangler d1 execute megathread-db --remote --file=migrations/2027-01-02-remove-stale-status-article.sql

DELETE FROM comments WHERE page IN ('blog/metki-dostupnosti', 'guides/metki-dostupnosti');
DELETE FROM articles WHERE slug = 'metki-dostupnosti';
