-- Сторінка тайтлу (docs/er.md, «Індекси»; ADR 0026).
CREATE INDEX IF NOT EXISTS reviews_title_status ON reviews (title_id, status);
