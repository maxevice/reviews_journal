# ER-діаграма і схема БД

До [`spec-task-2.md`](spec-task-2.md)

```mermaid
erDiagram
  USER ||--o{ SESSION : має
  USER ||--o{ REVIEW : пише
  TITLE }o--o{ GENRE : має
  TITLE ||--o| REVIEW_TITLE : "копія в reviews"
  REVIEW_TITLE ||--o{ REVIEW : має
  REVIEW ||--o{ ASPECT_RATING : містить
  ASPECT ||--o{ ASPECT_RATING : оцінюється
```

У SQL сутності названо таблицями в множині: `ASPECT_RATING` — `review_aspects`, зв'язок `TITLE`–`GENRE` — `title_genres`, решта — за назвою (`USER` — `users`, `REVIEW_TITLE` — `review_titles`).

## Таблиці за модулями

| Модуль   | Таблиці                                                 |
| -------- | ------------------------------------------------------- |
| users    | `users`, `sessions`                                     |
| catalog  | `titles`, `genres`, `title_genres`                      |
| reviews  | `review_titles`, `reviews`, `review_aspects`, `aspects` |
| rankings | `ranking_aggregates`                                    |

SQL до таблиць модуля пише лише репозиторій цього модуля. Іншим модулям потрібні дані надає публічний вхід модуля (ADR 0003), зокрема дані для профілю смаку дає reviews. Агрегати списку за аспектом зберігає rankings; змінює їх бібліотека rankings через порт у транзакції reviews ([ADR 0030](../adr/0030-rankings-dependency-injection.md)).

## Схема

Кожне з'єднання вмикає `PRAGMA foreign_keys = ON` (без неї не працюють зовнішні ключі й каскадне видалення), `journal_mode = WAL`, `synchronous = NORMAL`, `busy_timeout = 5000` мс і `cache_size = -65536` (кеш сторінок 64 МБ, [ADR 0028](../adr/0028-ranking-aggregates.md)).

```sql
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
CREATE TABLE review_titles (               -- незмінна копія тайтлу, ADR 0009
  title_id   INTEGER PRIMARY KEY REFERENCES titles(id),
  name       TEXT NOT NULL,
  year       INTEGER,
  type       TEXT NOT NULL,
  poster_url TEXT
);


-- Довідник аспектів: 13 рядків, заповнює міграція. Ключ іде в адресу /api/rankings/<ключ>
-- і змінюється лише міграцією.
--   all:    plot — Сюжет; characters — Персонажі; visuals — Візуальна складова;
--           sound — Звук і музика; atmosphere — Атмосфера; pacing — Темп
--   screen: acting — Акторська гра; dialogue — Діалоги; ending — Кінцівка
--   game:   gameplay — Геймплей; difficulty — Складність і баланс;
--           world_design — Світ і дизайн рівнів; technical — Технічний стан (оптимізація, баги)
CREATE TABLE aspects (
  key        TEXT PRIMARY KEY,             -- перелік вище
  name       TEXT NOT NULL,                -- назва для показу
  applies_to TEXT NOT NULL CHECK (applies_to IN ('all', 'screen', 'game'))
);                                         -- screen = фільм і серіал

CREATE TABLE reviews (
  id              INTEGER PRIMARY KEY,
  author_id       INTEGER NOT NULL REFERENCES users(id),
  author_name     TEXT NOT NULL,             -- копія, ім'я незмінне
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

-- rankings
CREATE TABLE ranking_aggregates (           -- агрегати списку за аспектом, ADR 0028
  aspect     TEXT    NOT NULL REFERENCES aspects(key),
  title_id   INTEGER NOT NULL REFERENCES review_titles(title_id),
  ratings    INTEGER NOT NULL CHECK (ratings > 0), -- кількість оцінок; рядок з 0 видаляється
  score_sum  INTEGER NOT NULL,             -- сума оцінок, шкала 2–20
  avg_score  REAL    NOT NULL,             -- score_sum / ratings
  name       TEXT    NOT NULL,             -- копія полів тайтлу для відповіді й порядку, ADR 0009
  name_key   TEXT    NOT NULL,             -- назва в нижньому регістрі (toLowerCase), для порядку
  year       INTEGER,
  type       TEXT    NOT NULL,
  poster_url TEXT,
  PRIMARY KEY (aspect, title_id)
);
```

## Правила поза схемою

- Правила стану рев'ю (`CHECK` у `reviews`) перевіряє і сервіс, і БД.
- Відповідність аспекту типу тайтлу, ліміти довжини текстів, формат і зарезервовані імена перевіряє лише сервіс.
- Оцінка 1–10 з кроком 0,5 зберігається як ціле 2–20 (ADR 0010).

## Індекси

Унікальні обмеження вже дають індекси на `token_hash`, `(source, external_id)`, ім'я користувача та `(author_id, title_id)`. Додатково - окремим кроком після старту сервера, файлами в `migrations/indexes/` ([ADR 0026](../adr/0026-zero-downtime-migrations.md))::

```sql
CREATE INDEX IF NOT EXISTS reviews_title_status  ON reviews (title_id, status);         -- сторінка тайтлу
CREATE INDEX IF NOT EXISTS review_aspects_aspect ON review_aspects (aspect, review_id); -- перерахунок агрегатів (оновлення даних)
CREATE INDEX IF NOT EXISTS ranking_aggregates_order ON ranking_aggregates (aspect, avg_score DESC, name_key, year, title_id); -- список за аспектом
```

## Ключові запити

Планова кількість запитів до БД на сценарій. Під час аудиту її звіряють з фактом за рядками логу з одним `bp`.

| Сценарій              | Запити                                                                                                                                                                                                          | Кількість       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Перевірка токена      | сесія + користувач за `token_hash`, де `expires_at > now`; додається до кожного сценарію з входом (1. Вихід, 2–6)                                                                                               | +1 до сценарію  |
| 1. Реєстрація         | `INSERT users` (UNIQUE → 409)                                                                                                                                                                                   | 1               |
| 1. Вхід / вихід       | `SELECT` користувача, `INSERT sessions` / `DELETE sessions`                                                                                                                                                     | 2 / 1           |
| 2. Додати тайтл       | наявний тайтл за `(source, external_id)`; якщо його немає — транзакція в catalog: `INSERT titles … ON CONFLICT DO NOTHING`, `SELECT id`, `INSERT genres`, `INSERT title_genres`; тайтл із жанрами для відповіді | 6 (наявний — 1) |
| 3. Чернетка           | тайтл через catalog; транзакція в reviews: `INSERT review_titles … ON CONFLICT DO NOTHING`, `INSERT reviews` (UNIQUE → 409), `INSERT review_aspects`; рев'ю й аспекти для відповіді                             | 6               |
| 4. Публікація         | умовний `UPDATE`; рев'ю й аспекти для відповіді (і для вибору 403 / 404 / 400, якщо `UPDATE` нічого не змінив); агрегати - див. нижче                                                                           | 3 + агрегати    |
| 5. Редагування        | рев'ю (перевірка 403 / 404); транзакція: `UPDATE reviews` + upsert аспектів; рев'ю й аспекти для відповіді; агрегати, якщо рев'ю опубліковане                                                                   | 5 + агрегати    |
| 6. Видалення          | `DELETE … WHERE id = ? AND author_id = ?`, аспекти каскадом; агрегати, якщо рев'ю було опубліковане                                                                                                             | 1 + агрегати    |
| 7. Сторінка тайтлу    | тайтл із жанрами; опубліковані рев'ю тайтлу; їхні аспекти через `IN (…)`                                                                                                                                        | 3               |
| 8. Список за аспектом | сторінка з `ranking_aggregates` за індексом + `COUNT` для пагінації                                                                                                                                             | 2               |
| 9. Профіль            | користувач; опубліковані рев'ю з `review_titles`; дані для профілю смаку                                                                                                                                        | 3               |

Кількість заміряно на етапі B лічильником запитів у тестах. Вона не залежить від кількості аспектів, жанрів чи рев'ю: аспекти й жанри вставляються одним запитом, списки читаються одним запитом із `IN (…)`.
Кожна транзакція не виходить за межі одного модуля: рев'ю створюється лише для тайтлу, що вже є в каталозі. Виняток - агрегати списку за аспектом ([ADR 0030](../adr/0030-rankings-dependency-injection.md)).

**Агрегати** (публікація, редагування й видалення опублікованого рев'ю) - у тій самій транзакції: опубліковані оцінки аспектів рев'ю до зміни, потім сховище видаляє пари, у яких не лишилось оцінок, оновлює наявні й вставляє нові - лише потрібні з цих кроків. До 4 запитів, незалежно від кількості аспектів. Одним upsert не обійтись: `CHECK (ratings > 0)` перевіряється ще до `DO UPDATE`.

### Публікація

Повторна публікація нічого не змінює. Якщо змінено 0 рядків, сервіс одним `SELECT` з'ясовує причину: немає, чуже, вже опубліковане, немає оцінки.

```sql
UPDATE reviews
SET status = 'published', published_at = ?, updated_at = ?
WHERE id = ? AND author_id = ? AND status = 'draft' AND score IS NOT NULL;
```

### Список за аспектом

Сторінка читає `ranking_aggregates` за індексом `ranking_aggregates_order`, `total` - за первинним ключем:

```sql
SELECT title_id, name, year, type, poster_url, avg_score, ratings
FROM ranking_aggregates
WHERE aspect = ?
ORDER BY avg_score DESC, name_key, year, title_id
LIMIT ? OFFSET ?;

SELECT COUNT(*) AS total FROM ranking_aggregates WHERE aspect = ?;
```

Перерахунок з оцінок - еталон для тесту узгодженості (Т37) і для заповнення таблиці на наявних даних (міграція, що створює таблицю, [ADR 0028](../adr/0028-ranking-aggregates.md)):

```sql
SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url,
       AVG(ra.score) AS avg_score, COUNT(*) AS ratings
FROM review_aspects ra
JOIN reviews r        ON r.id = ra.review_id AND r.status = 'published'
JOIN review_titles rt ON rt.title_id = r.title_id
WHERE ra.aspect = ? AND ra.score IS NOT NULL
GROUP BY rt.title_id
ORDER BY avg_score DESC, unicode_lower(rt.name), rt.year, rt.title_id
LIMIT ? OFFSET ?;
```

### Дані для профілю смаку

Кореляцію рахує модуль taste.

```sql
SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_score
FROM reviews r
JOIN review_aspects ra ON ra.review_id = r.id AND ra.score IS NOT NULL
JOIN aspects a         ON a.key = ra.aspect
WHERE r.author_id = ? AND r.status = 'published' AND r.score IS NOT NULL;
```
