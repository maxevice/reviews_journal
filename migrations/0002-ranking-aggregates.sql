-- Агрегати списку за аспектом (docs/er.md; ADR 0028, 0029): таблиця модуля rankings.
-- Наявні рев'ю переносить оновлення даних migrations/data/0001-ranking-aggregates.sql,
-- індекс списку - migrations/indexes/0003-ranking-aggregates-order.sql (ADR 0026).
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
