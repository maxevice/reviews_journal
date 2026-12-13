-- Список за аспектом (docs/er.md, «Індекси»; ADR 0026).
CREATE INDEX IF NOT EXISTS review_aspects_aspect ON review_aspects (aspect, review_id);
