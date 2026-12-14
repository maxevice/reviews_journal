-- Агрегати списку за аспектом для рев'ю, опублікованих до появи таблиці (ADR 0026, 0028).
-- Перерахунок з оцінок - запит-еталон з docs/er.md, згрупований за аспектом і тайтлом.
-- Пакет записує до 50 000 пар, яких у таблиці немає або в яких сума чи кількість
-- не збігаються з перерахунком; коли всі збігаються, пакет нічого не змінює.
-- Так файл ідемпотентний і виправляє пару, яку встигли змінити запити застосунку,
-- поки оновлення ще не дійшло до неї.
INSERT INTO ranking_aggregates
  (aspect, title_id, ratings, score_sum, avg_score, name, name_key, year, type, poster_url)
SELECT c.aspect, c.title_id, c.ratings, c.score_sum, CAST(c.score_sum AS REAL) / c.ratings,
       rt.name, unicode_lower(rt.name), rt.year, rt.type, rt.poster_url
FROM (
  SELECT ra.aspect, r.title_id, COUNT(*) AS ratings, SUM(ra.score) AS score_sum
  FROM review_aspects ra
  JOIN reviews r ON r.id = ra.review_id AND r.status = 'published'
  WHERE ra.score IS NOT NULL
  GROUP BY ra.aspect, r.title_id
) c
JOIN review_titles rt ON rt.title_id = c.title_id
WHERE NOT EXISTS (
  SELECT 1 FROM ranking_aggregates a
  WHERE a.aspect = c.aspect AND a.title_id = c.title_id
    AND a.ratings = c.ratings AND a.score_sum = c.score_sum
)
LIMIT 50000
ON CONFLICT (aspect, title_id) DO UPDATE SET
  ratings = excluded.ratings,
  score_sum = excluded.score_sum,
  avg_score = excluded.avg_score;
