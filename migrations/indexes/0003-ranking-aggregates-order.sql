-- Список за аспектом: сторінка в порядку списку й COUNT за аспектом (docs/er.md, «Індекси»; ADR 0028).
CREATE INDEX IF NOT EXISTS ranking_aggregates_order ON ranking_aggregates (aspect, avg_score DESC, name_key, year, title_id);
