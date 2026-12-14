# Запити до БД під час Н4

Згенеровано `npm run explain` (spec, Т34; ADR 0027). Виклики, рядки й час — з логу запитів з `bp` (рівень `debug`, ADR 0012), один повтор кожного ендпоінта Н4. Для запитів на запис «рядків» — змінено рядків. План — `EXPLAIN QUERY PLAN` на згенерованій БД; кількість рядків у таблицях — там же, до навантаження.

- Коміт (`GET /version`): `cf21036324f905c5947d3c12e2abe10c6f9296ec`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Прогрів 5 с, вимір 15 с на ендпоінт; запити прогріву теж враховано
- «Прогін Н4» — ендпоінт, під час прогону якого виконано запит. Перед прогрівом кожне з'єднання автора один раз входить і читає власні рев'ю (spec, Н2), тому запити входу й `GET /api/me/reviews` є і в прогонах інших ендпоінтів автора

## Зведення

Відсортовано за сумарним часом.

| #   | Запит                                                                    | Прогін Н4                                                                                                                            | Викликів | Рядків, медіана | Час: медіана, мс | p99, мс | Сума, мс |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------- | ---------------- | ------- | -------- |
| 1   | `SELECT ra.review_id, ra.aspect, a.name, ra.score, ra.comment FROM rev…` | GET /api/me/reviews, GET /api/titles/:id, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                   | 52662    | 7               | 0.100            | 2.717   | 19173    |
| 2   | `SELECT title_id, name, year, type, poster_url, avg_score, ratings FRO…` | GET /api/rankings/:aspect                                                                                                            | 4020     | 20              | 1.918            | 5.769   | 9052     |
| 3   | `SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_scor…` | GET /api/users/:name                                                                                                                 | 3860     | 588             | 2.261            | 4.155   | 8910     |
| 4   | `SELECT COUNT(*) AS total FROM ranking_aggregates WHERE aspect = ?`      | GET /api/rankings/:aspect                                                                                                            | 4020     | 1               | 1.921            | 4.357   | 8285     |
| 5   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                                             | 47489    | 1               | 0.142            | 0.400   | 7409     |
| 6   | `SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id …` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                        | 41966    | 1               | 0.129            | 0.330   | 5764     |
| 7   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/titles/:id                                                                                                                  | 10699    | 9               | 0.490            | 1.125   | 5524     |
| 8   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/users/:name                                                                                                                 | 3860     | 90              | 1.306            | 2.851   | 5176     |
| 9   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                        | 3744     | 100             | 1.233            | 2.793   | 4811     |
| 10  | `INSERT INTO review_aspects (review_id, aspect, score, comment) SELECT…` | PATCH /api/reviews/:id, POST /api/reviews                                                                                            | 17436    | 1               | 0.063            | 1.783   | 2466     |
| 11  | `SELECT t.id, t.source, t.external_id, t.type, t.name, t.year, t.poste…` | GET /api/titles/:id, POST /api/reviews                                                                                               | 18868    | 1               | 0.116            | 0.321   | 2303     |
| 12  | `SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url, ra.aspe…` | PATCH /api/reviews/:id, POST /api/reviews/:id/publish                                                                                | 9367     | 7               | 0.153            | 0.404   | 1513     |
| 13  | `UPDATE ranking_aggregates AS a SET ratings = a.ratings + (c.value ->>…` | PATCH /api/reviews/:id                                                                                                               | 7618     | 1               | 0.144            | 0.414   | 1193     |
| 14  | `SELECT id, name, password_hash, created_at FROM users WHERE name = ?`   | GET /api/me/reviews, GET /api/users/:name, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish | 4805     | 1               | 0.114            | 0.402   | 614      |
| 15  | `INSERT INTO reviews (author_id, author_name, title_id, score, text, c…` | POST /api/reviews                                                                                                                    | 8169     | 1               | 0.052            | 0.181   | 499      |
| 16  | `UPDATE reviews SET status = 'published', published_at = ?, updated_at…` | POST /api/reviews/:id/publish                                                                                                        | 20786    | 0               | 0.015            | 0.064   | 360      |
| 17  | `INSERT INTO ranking_aggregates (aspect, title_id, ratings, score_sum,…` | PATCH /api/reviews/:id, POST /api/reviews/:id/publish                                                                                | 365      | 1               | 0.178            | 4.364   | 322      |
| 18  | `INSERT INTO review_titles (title_id, name, year, type, poster_url) VA…` | POST /api/reviews                                                                                                                    | 8169     | 0               | 0.030            | 0.124   | 274      |
| 19  | `INSERT INTO sessions (user_id, token_hash, created_at, expires_at) VA…` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish                       | 935      | 1               | 0.177            | 1.190   | 266      |
| 20  | `UPDATE reviews SET score = ?, text = ?, rewatch = ?, rewatch_comment …` | PATCH /api/reviews/:id                                                                                                               | 9267     | 1               | 0.018            | 0.058   | 187      |
| 21  | `SELECT key, name, applies_to FROM aspects ORDER BY key`                 | GET /api/rankings/:aspect, PATCH /api/reviews/:id, POST /api/reviews                                                                 | 3        | 13              | 0.160            | 0.488   | 1        |

## Запити

### 1. GET /api/me/reviews, GET /api/titles/:id, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT ra.review_id, ra.aspect, a.name, ra.score, ra.comment FROM review_aspects ra JOIN aspects a ON a.key = ra.aspect WHERE ra.review_id IN (SELECT value FROM json_each(?)) ORDER BY ra.review_id, ra.aspect
```

- Викликів: 52662
- Рядків за виклик: медіана 7, максимум 682
- Час, мс: медіана 0.100, p99 2.717, сума 19173
- Таблиці: `review_aspects` (1306737 рядків), `aspects` (13 рядків)

```text
SEARCH ra USING INDEX sqlite_autoindex_review_aspects_1 (review_id=?)
LIST SUBQUERY 1
  SCAN json_each VIRTUAL TABLE INDEX 1:
SEARCH a USING INDEX sqlite_autoindex_aspects_1 (key=?)
```

### 2. GET /api/rankings/:aspect

```sql
SELECT title_id, name, year, type, poster_url, avg_score, ratings FROM ranking_aggregates WHERE aspect = ? ORDER BY avg_score DESC, name_key, year, title_id LIMIT ? OFFSET ?
```

- Викликів: 4020
- Рядків за виклик: медіана 20, максимум 20
- Час, мс: медіана 1.918, p99 5.769, сума 9052
- Таблиці: `ranking_aggregates` (186329 рядків)

```text
SEARCH ranking_aggregates USING INDEX ranking_aggregates_order (aspect=?)
```

### 3. GET /api/users/:name

```sql
SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_score FROM reviews r JOIN review_aspects ra ON ra.review_id = r.id AND ra.score IS NOT NULL JOIN aspects a ON a.key = ra.aspect WHERE r.author_id = ? AND r.status = 'published' AND r.score IS NOT NULL
```

- Викликів: 3860
- Рядків за виклик: медіана 588, максимум 631
- Час, мс: медіана 2.261, p99 4.155, сума 8910
- Таблиці: `reviews` (200000 рядків), `review_aspects` (1306737 рядків), `aspects` (13 рядків)

```text
SEARCH r USING INDEX sqlite_autoindex_reviews_1 (author_id=?)
SEARCH ra USING INDEX sqlite_autoindex_review_aspects_1 (review_id=?)
SEARCH a USING INDEX sqlite_autoindex_aspects_1 (key=?)
```

### 4. GET /api/rankings/:aspect

```sql
SELECT COUNT(*) AS total FROM ranking_aggregates WHERE aspect = ?
```

- Викликів: 4020
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 1.921, p99 4.357, сума 8285
- Таблиці: `ranking_aggregates` (186329 рядків)

```text
SEARCH ranking_aggregates USING COVERING INDEX sqlite_autoindex_ranking_aggregates_1 (aspect=?)
```

### 5. PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.id = ?
```

- Викликів: 47489
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.142, p99 0.400, сума 7409
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH r USING INTEGER PRIMARY KEY (rowid=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
```

### 6. GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?
```

- Викликів: 41966
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.129, p99 0.330, сума 5764
- Таблиці: `sessions` (0 рядків), `users` (2000 рядків)

```text
SEARCH s USING INDEX sqlite_autoindex_sessions_1 (token_hash=?)
SEARCH u USING INTEGER PRIMARY KEY (rowid=?)
```

### 7. GET /api/titles/:id

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.title_id = ? AND r.status = 'published' ORDER BY r.published_at DESC, r.id DESC
```

- Викликів: 10699
- Рядків за виклик: медіана 9, максимум 25
- Час, мс: медіана 0.490, p99 1.125, сума 5524
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
SEARCH r USING INDEX reviews_title_status (title_id=? AND status=?)
USE TEMP B-TREE FOR ORDER BY
```

### 8. GET /api/users/:name

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.author_id = ? AND r.status = 'published' ORDER BY r.published_at DESC, r.id DESC
```

- Викликів: 3860
- Рядків за виклик: медіана 90, максимум 90
- Час, мс: медіана 1.306, p99 2.851, сума 5176
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH r USING INDEX sqlite_autoindex_reviews_1 (author_id=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR ORDER BY
```

### 9. GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.author_id = ? ORDER BY r.id DESC
```

- Викликів: 3744
- Рядків за виклик: медіана 100, максимум 100
- Час, мс: медіана 1.233, p99 2.793, сума 4811
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH r USING INDEX sqlite_autoindex_reviews_1 (author_id=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR ORDER BY
```

### 10. PATCH /api/reviews/:id, POST /api/reviews

```sql
INSERT INTO review_aspects (review_id, aspect, score, comment) SELECT ?, value ->> '$.aspect', value ->> '$.score', value ->> '$.comment' FROM json_each(?) WHERE true ON CONFLICT (review_id, aspect) DO UPDATE SET score = excluded.score, comment = excluded.comment
```

- Викликів: 17436
- Рядків за виклик: медіана 1, максимум 10
- Час, мс: медіана 0.063, p99 1.783, сума 2466
- Таблиці: `review_aspects` (1306737 рядків)

```text
SCAN json_each VIRTUAL TABLE INDEX 1:
```

### 11. GET /api/titles/:id, POST /api/reviews

```sql
SELECT t.id, t.source, t.external_id, t.type, t.name, t.year, t.poster_url, t.description, t.created_at, (SELECT json_group_array(g.name) FROM title_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.title_id = t.id) AS genres FROM titles t WHERE t.id = ?
```

- Викликів: 18868
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.116, p99 0.321, сума 2303
- Таблиці: `title_genres` (39932 рядків), `genres` (16 рядків), `titles` (20000 рядків)

```text
SEARCH t USING INTEGER PRIMARY KEY (rowid=?)
CORRELATED SCALAR SUBQUERY 1
  SEARCH tg USING COVERING INDEX sqlite_autoindex_title_genres_1 (title_id=?)
  SEARCH g USING INTEGER PRIMARY KEY (rowid=?)
```

### 12. PATCH /api/reviews/:id, POST /api/reviews/:id/publish

```sql
SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url, ra.aspect, ra.score FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id LEFT JOIN review_aspects ra ON ra.review_id = r.id AND ra.score IS NOT NULL WHERE r.id = ? AND r.status = 'published' ORDER BY ra.aspect
```

- Викликів: 9367
- Рядків за виклик: медіана 7, максимум 10
- Час, мс: медіана 0.153, p99 0.404, сума 1513
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків), `review_aspects` (1306737 рядків)

```text
SEARCH r USING INTEGER PRIMARY KEY (rowid=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
SEARCH ra USING INDEX sqlite_autoindex_review_aspects_1 (review_id=?) LEFT-JOIN
```

### 13. PATCH /api/reviews/:id

```sql
UPDATE ranking_aggregates AS a SET ratings = a.ratings + (c.value ->> '$.ratings'), score_sum = a.score_sum + (c.value ->> '$.score_sum'), avg_score = CAST(a.score_sum + (c.value ->> '$.score_sum') AS REAL) / (a.ratings + (c.value ->> '$.ratings')) FROM json_each(?) c WHERE a.aspect = c.value ->> '$.aspect' AND a.title_id = c.value ->> '$.title_id'
```

- Викликів: 7618
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.144, p99 0.414, сума 1193
- Таблиці: `ranking_aggregates` (186329 рядків)

```text
SCAN c VIRTUAL TABLE INDEX 1:
SEARCH a USING INDEX sqlite_autoindex_ranking_aggregates_1 (aspect=? AND title_id=?)
```

### 14. GET /api/me/reviews, GET /api/users/:name, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT id, name, password_hash, created_at FROM users WHERE name = ?
```

- Викликів: 4805
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.114, p99 0.402, сума 614
- Таблиці: `users` (2000 рядків)

```text
SEARCH users USING INDEX sqlite_autoindex_users_1 (name=?)
```

### 15. POST /api/reviews

```sql
INSERT INTO reviews (author_id, author_name, title_id, score, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
```

- Викликів: 8169
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.052, p99 0.181, сума 499
- Таблиці: `reviews` (200000 рядків)

```text

```

### 16. POST /api/reviews/:id/publish

```sql
UPDATE reviews SET status = 'published', published_at = ?, updated_at = ? WHERE id = ? AND author_id = ? AND status = 'draft' AND score IS NOT NULL
```

- Викликів: 20786
- Рядків за виклик: медіана 0, максимум 1
- Час, мс: медіана 0.015, p99 0.064, сума 360
- Таблиці: `reviews` (200000 рядків)

```text
SEARCH reviews USING INTEGER PRIMARY KEY (rowid=?)
```

### 17. PATCH /api/reviews/:id, POST /api/reviews/:id/publish

```sql
INSERT INTO ranking_aggregates (aspect, title_id, ratings, score_sum, avg_score, name, name_key, year, type, poster_url) SELECT value ->> '$.aspect', value ->> '$.title_id', value ->> '$.ratings', value ->> '$.score_sum', CAST(value ->> '$.score_sum' AS REAL) / (value ->> '$.ratings'), value ->> '$.name', value ->> '$.name_key', value ->> '$.year', value ->> '$.type', value ->> '$.poster_url' FROM json_each(?) WHERE true ON CONFLICT (aspect, title_id) DO UPDATE SET ratings = ratings + excluded.ratings, score_sum = score_sum + excluded.score_sum, avg_score = CAST(score_sum + excluded.score_sum AS REAL) / (ratings + excluded.ratings)
```

- Викликів: 365
- Рядків за виклик: медіана 1, максимум 9
- Час, мс: медіана 0.178, p99 4.364, сума 322
- Таблиці: `ranking_aggregates` (186329 рядків)

```text
SCAN json_each VIRTUAL TABLE INDEX 1:
```

### 18. POST /api/reviews

```sql
INSERT INTO review_titles (title_id, name, year, type, poster_url) VALUES (?, ?, ?, ?, ?) ON CONFLICT (title_id) DO NOTHING
```

- Викликів: 8169
- Рядків за виклик: медіана 0, максимум 0
- Час, мс: медіана 0.030, p99 0.124, сума 274
- Таблиці: `review_titles` (19998 рядків)

```text

```

### 19. GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish

```sql
INSERT INTO sessions (user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)
```

- Викликів: 935
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.177, p99 1.190, сума 266
- Таблиці: `sessions` (0 рядків)

```text

```

### 20. PATCH /api/reviews/:id

```sql
UPDATE reviews SET score = ?, text = ?, rewatch = ?, rewatch_comment = ?, updated_at = ? WHERE id = ?
```

- Викликів: 9267
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.018, p99 0.058, сума 187
- Таблиці: `reviews` (200000 рядків)

```text
SEARCH reviews USING INTEGER PRIMARY KEY (rowid=?)
```

### 21. GET /api/rankings/:aspect, PATCH /api/reviews/:id, POST /api/reviews

```sql
SELECT key, name, applies_to FROM aspects ORDER BY key
```

- Викликів: 3
- Рядків за виклик: медіана 13, максимум 13
- Час, мс: медіана 0.160, p99 0.488, сума 1
- Таблиці: `aspects` (13 рядків)

```text
SCAN aspects USING INDEX sqlite_autoindex_aspects_1
```
