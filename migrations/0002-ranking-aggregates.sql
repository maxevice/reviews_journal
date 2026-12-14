-- Агрегати списку за аспектом (docs/er.md; ADR 0028, 0029): таблиця модуля rankings.
-- Наявні рев'ю переносяться тут же, один раз і до того, як сервер почне приймати запити
-- (ADR 0028, відступ від ADR 0026): перерахунок з оцінок — запит-еталон з docs/er.md,
-- згрупований за аспектом і тайтлом. Індекс списку — migrations/indexes/0003-ranking-aggregates-order.sql.
CREATE TABLE ranking_aggregates (
  aspect     TEXT    NOT NULL REFERENCES aspects(key),
  title_id   INTEGER NOT NULL REFERENCES review_titles(title_id),
  ratings    INTEGER NOT NULL CHECK (ratings > 0),
  score_sum  INTEGER NOT NULL,
  avg_score  REAL    NOT NULL,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL,
  year       INTEGER,
  type       TEXT    NOT NULL,
  poster_url TEXT,
  PRIMARY KEY (aspect, title_id)
);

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
JOIN review_titles rt ON rt.title_id = c.title_id;
