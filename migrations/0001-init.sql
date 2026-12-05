-- Початкова схема (docs/er.md) і довідник аспектів (ADR 0014).
-- Застосовану міграцію не редагують: зміни схеми — лише новим файлом.

-- users
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- catalog
CREATE TABLE titles (
  id          INTEGER PRIMARY KEY,
  source      TEXT NOT NULL,
  external_id TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('film', 'series', 'game')),
  name        TEXT NOT NULL,
  year        INTEGER,
  poster_url  TEXT,
  description TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE (source, external_id)
);

CREATE TABLE genres (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE title_genres (
  title_id INTEGER NOT NULL REFERENCES titles(id),
  genre_id INTEGER NOT NULL REFERENCES genres(id),
  PRIMARY KEY (title_id, genre_id)
);

-- reviews
CREATE TABLE review_titles (
  title_id   INTEGER PRIMARY KEY REFERENCES titles(id),
  name       TEXT NOT NULL,
  year       INTEGER,
  type       TEXT NOT NULL,
  poster_url TEXT
);

CREATE TABLE aspects (
  key        TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  applies_to TEXT NOT NULL CHECK (applies_to IN ('all', 'screen', 'game'))
);

CREATE TABLE reviews (
  id              INTEGER PRIMARY KEY,
  author_id       INTEGER NOT NULL REFERENCES users(id),
  author_name     TEXT NOT NULL,
  title_id        INTEGER NOT NULL REFERENCES review_titles(title_id),
  status          TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'published')),
  score           INTEGER CHECK (score BETWEEN 2 AND 20),
  text            TEXT,
  rewatch         INTEGER NOT NULL DEFAULT 0 CHECK (rewatch IN (0, 1)),
  rewatch_comment TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  published_at    TEXT,
  UNIQUE (author_id, title_id),
  CHECK (status = 'draft' OR score IS NOT NULL),
  CHECK (status = 'published' OR rewatch = 0),
  CHECK (rewatch = 1 OR rewatch_comment IS NULL)
);

CREATE TABLE review_aspects (
  review_id INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  aspect    TEXT NOT NULL REFERENCES aspects(key),
  score     INTEGER CHECK (score BETWEEN 2 AND 20),
  comment   TEXT,
  PRIMARY KEY (review_id, aspect)
);

CREATE INDEX reviews_title_status  ON reviews (title_id, status);
CREATE INDEX review_aspects_aspect ON review_aspects (aspect, review_id);

-- Довідник аспектів: 13 рядків; screen = фільм і серіал (docs/er.md).
INSERT INTO aspects (key, name, applies_to) VALUES
  ('plot',         'Сюжет',                              'all'),
  ('characters',   'Персонажі',                          'all'),
  ('visuals',      'Візуальна складова',                 'all'),
  ('sound',        'Звук і музика',                      'all'),
  ('atmosphere',   'Атмосфера',                          'all'),
  ('pacing',       'Темп',                               'all'),
  ('acting',       'Акторська гра',                      'screen'),
  ('dialogue',     'Діалоги',                            'screen'),
  ('ending',       'Кінцівка',                           'screen'),
  ('gameplay',     'Геймплей',                           'game'),
  ('difficulty',   'Складність і баланс',                'game'),
  ('world_design', 'Світ і дизайн рівнів',               'game'),
  ('technical',    'Технічний стан (оптимізація, баги)', 'game');
