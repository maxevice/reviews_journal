# Запити до БД під час Н4

Згенеровано `npm run explain` (spec, Т34; ADR 0027). Виклики, рядки й час — з логу запитів з `bp` (рівень `debug`, ADR 0012), один повтор кожного ендпоінта Н4. Для запитів на запис «рядків» — змінено рядків. План — `EXPLAIN QUERY PLAN` на згенерованій БД; кількість рядків у таблицях — там же, до навантаження.

- Коміт (`GET /version`): `e8ae9b3ad4b041c425b97006594ef0c62950fa9e`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Прогрів 5 с, вимір 15 с на ендпоінт; запити прогріву теж враховано
- «Прогін Н4» — ендпоінт, під час прогону якого виконано запит. Перед прогрівом кожне з'єднання автора один раз входить і читає власні рев'ю (spec, Н2), тому запити входу й `GET /api/me/reviews` є і в прогонах інших ендпоінтів автора

## Зведення

Відсортовано за сумарним часом.

| #   | Запит                                                                    | Прогін Н4                                                                                                                            | Викликів | Рядків, медіана | Час: медіана, мс | p99, мс | Сума, мс |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------- | ---------------- | ------- | -------- |
| 1   | `SELECT ra.review_id, ra.aspect, a.name, ra.score, ra.comment FROM rev…` | GET /api/me/reviews, GET /api/titles/:id, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                   | 56889    | 7               | 0.106            | 2.809   | 19548    |
| 2   | `SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url, AVG(ra.…` | GET /api/rankings/:aspect                                                                                                            | 35       | 20              | 490.935          | 653.172 | 17330    |
| 3   | `SELECT COUNT(DISTINCT r.title_id) AS total FROM review_aspects ra JOI…` | GET /api/rankings/:aspect                                                                                                            | 35       | 1               | 323.427          | 405.646 | 10856    |
| 4   | `SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_scor…` | GET /api/users/:name                                                                                                                 | 3731     | 588             | 2.355            | 3.698   | 8799     |
| 5   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                                             | 57083    | 1               | 0.139            | 0.348   | 8547     |
| 6   | `SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id …` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                        | 47185    | 1               | 0.137            | 0.328   | 6723     |
| 7   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/titles/:id                                                                                                                  | 9707     | 9               | 0.546            | 1.131   | 5474     |
| 8   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/users/:name                                                                                                                 | 3731     | 90              | 1.370            | 2.214   | 5111     |
| 9   | `SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.scor…` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish                                        | 3699     | 100             | 1.277            | 2.211   | 4737     |
| 10  | `INSERT INTO review_aspects (review_id, aspect, score, comment) SELECT…` | PATCH /api/reviews/:id, POST /api/reviews                                                                                            | 21183    | 1               | 0.051            | 1.829   | 2670     |
| 11  | `SELECT t.id, t.source, t.external_id, t.type, t.name, t.year, t.poste…` | GET /api/titles/:id, POST /api/reviews                                                                                               | 17293    | 1               | 0.131            | 0.346   | 2375     |
| 12  | `UPDATE reviews SET status = 'published', published_at = ?, updated_at…` | POST /api/reviews/:id/publish                                                                                                        | 22303    | 0               | 0.040            | 0.144   | 981      |
| 13  | `SELECT id, name, password_hash, created_at FROM users WHERE name = ?`   | GET /api/me/reviews, GET /api/users/:name, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish | 4829     | 1               | 0.134            | 0.350   | 695      |
| 14  | `INSERT INTO reviews (author_id, author_name, title_id, score, text, c…` | POST /api/reviews                                                                                                                    | 7586     | 1               | 0.058            | 0.187   | 505      |
| 15  | `INSERT INTO review_titles (title_id, name, year, type, poster_url) VA…` | POST /api/reviews                                                                                                                    | 7586     | 0               | 0.033            | 0.144   | 293      |
| 16  | `UPDATE reviews SET score = ?, text = ?, rewatch = ?, rewatch_comment …` | PATCH /api/reviews/:id                                                                                                               | 13597    | 1               | 0.019            | 0.056   | 276      |
| 17  | `INSERT INTO sessions (user_id, token_hash, created_at, expires_at) VA…` | GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish                       | 1089     | 1               | 0.148            | 0.776   | 258      |
| 18  | `SELECT key, name, applies_to FROM aspects ORDER BY key`                 | GET /api/rankings/:aspect, PATCH /api/reviews/:id, POST /api/reviews                                                                 | 3        | 13              | 0.171            | 0.462   | 1        |

## Запити

### 1. GET /api/me/reviews, GET /api/titles/:id, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT ra.review_id, ra.aspect, a.name, ra.score, ra.comment FROM review_aspects ra JOIN aspects a ON a.key = ra.aspect WHERE ra.review_id IN (SELECT value FROM json_each(?)) ORDER BY ra.review_id, ra.aspect
```

- Викликів: 56889
- Рядків за виклик: медіана 7, максимум 682
- Час, мс: медіана 0.106, p99 2.809, сума 19548
- Таблиці: `review_aspects` (1306737 рядків), `aspects` (13 рядків)

```text
SEARCH ra USING INDEX sqlite_autoindex_review_aspects_1 (review_id=?)
LIST SUBQUERY 1
  SCAN json_each VIRTUAL TABLE INDEX 1:
SEARCH a USING INDEX sqlite_autoindex_aspects_1 (key=?)
```

### 2. GET /api/rankings/:aspect

```sql
SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url, AVG(ra.score) AS avg_score, COUNT(*) AS ratings FROM review_aspects ra JOIN reviews r ON r.id = ra.review_id AND r.status = 'published' JOIN review_titles rt ON rt.title_id = r.title_id WHERE ra.aspect = ? AND ra.score IS NOT NULL GROUP BY rt.title_id ORDER BY avg_score DESC, unicode_lower(rt.name), rt.year, rt.title_id LIMIT ? OFFSET ?
```

- Викликів: 35
- Рядків за виклик: медіана 20, максимум 20
- Час, мс: медіана 490.935, p99 653.172, сума 17330
- Таблиці: `review_aspects` (1306737 рядків), `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH ra USING INDEX review_aspects_aspect (aspect=?)
SEARCH r USING INTEGER PRIMARY KEY (rowid=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
USE TEMP B-TREE FOR GROUP BY
USE TEMP B-TREE FOR ORDER BY
```

### 3. GET /api/rankings/:aspect

```sql
SELECT COUNT(DISTINCT r.title_id) AS total FROM review_aspects ra JOIN reviews r ON r.id = ra.review_id AND r.status = 'published' WHERE ra.aspect = ? AND ra.score IS NOT NULL
```

- Викликів: 35
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 323.427, p99 405.646, сума 10856
- Таблиці: `review_aspects` (1306737 рядків), `reviews` (200000 рядків)

```text
USE TEMP B-TREE FOR count(DISTINCT)
SEARCH ra USING INDEX review_aspects_aspect (aspect=?)
SEARCH r USING INTEGER PRIMARY KEY (rowid=?)
```

### 4. GET /api/users/:name

```sql
SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_score FROM reviews r JOIN review_aspects ra ON ra.review_id = r.id AND ra.score IS NOT NULL JOIN aspects a ON a.key = ra.aspect WHERE r.author_id = ? AND r.status = 'published' AND r.score IS NOT NULL
```

- Викликів: 3731
- Рядків за виклик: медіана 588, максимум 631
- Час, мс: медіана 2.355, p99 3.698, сума 8799
- Таблиці: `reviews` (200000 рядків), `review_aspects` (1306737 рядків), `aspects` (13 рядків)

```text
SEARCH r USING INDEX sqlite_autoindex_reviews_1 (author_id=?)
SEARCH ra USING INDEX sqlite_autoindex_review_aspects_1 (review_id=?)
SEARCH a USING INDEX sqlite_autoindex_aspects_1 (key=?)
```

### 5. PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.id = ?
```

- Викликів: 57083
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.139, p99 0.348, сума 8547
- Таблиці: `reviews` (200000 рядків), `review_titles` (19998 рядків)

```text
SEARCH r USING INTEGER PRIMARY KEY (rowid=?)
SEARCH rt USING INTEGER PRIMARY KEY (rowid=?)
```

### 6. GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?
```

- Викликів: 47185
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.137, p99 0.328, сума 6723
- Таблиці: `sessions` (0 рядків), `users` (2000 рядків)

```text
SEARCH s USING INDEX sqlite_autoindex_sessions_1 (token_hash=?)
SEARCH u USING INTEGER PRIMARY KEY (rowid=?)
```

### 7. GET /api/titles/:id

```sql
SELECT r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text, r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at, rt.name AS title_name, rt.year AS title_year, rt.type AS title_type, rt.poster_url AS title_poster_url FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id WHERE r.title_id = ? AND r.status = 'published' ORDER BY r.published_at DESC, r.id DESC
```

- Викликів: 9707
- Рядків за виклик: медіана 9, максимум 25
- Час, мс: медіана 0.546, p99 1.131, сума 5474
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

- Викликів: 3731
- Рядків за виклик: медіана 90, максимум 90
- Час, мс: медіана 1.370, p99 2.214, сума 5111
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

- Викликів: 3699
- Рядків за виклик: медіана 100, максимум 100
- Час, мс: медіана 1.277, p99 2.211, сума 4737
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

- Викликів: 21183
- Рядків за виклик: медіана 1, максимум 10
- Час, мс: медіана 0.051, p99 1.829, сума 2670
- Таблиці: `review_aspects` (1306737 рядків)

```text
SCAN json_each VIRTUAL TABLE INDEX 1:
```

### 11. GET /api/titles/:id, POST /api/reviews

```sql
SELECT t.id, t.source, t.external_id, t.type, t.name, t.year, t.poster_url, t.description, t.created_at, (SELECT json_group_array(g.name) FROM title_genres tg JOIN genres g ON g.id = tg.genre_id WHERE tg.title_id = t.id) AS genres FROM titles t WHERE t.id = ?
```

- Викликів: 17293
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.131, p99 0.346, сума 2375
- Таблиці: `title_genres` (39932 рядків), `genres` (16 рядків), `titles` (20000 рядків)

```text
SEARCH t USING INTEGER PRIMARY KEY (rowid=?)
CORRELATED SCALAR SUBQUERY 1
  SEARCH tg USING COVERING INDEX sqlite_autoindex_title_genres_1 (title_id=?)
  SEARCH g USING INTEGER PRIMARY KEY (rowid=?)
```

### 12. POST /api/reviews/:id/publish

```sql
UPDATE reviews SET status = 'published', published_at = ?, updated_at = ? WHERE id = ? AND author_id = ? AND status = 'draft' AND score IS NOT NULL
```

- Викликів: 22303
- Рядків за виклик: медіана 0, максимум 1
- Час, мс: медіана 0.040, p99 0.144, сума 981
- Таблиці: `reviews` (200000 рядків)

```text
SEARCH reviews USING INTEGER PRIMARY KEY (rowid=?)
```

### 13. GET /api/me/reviews, GET /api/users/:name, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish

```sql
SELECT id, name, password_hash, created_at FROM users WHERE name = ?
```

- Викликів: 4829
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.134, p99 0.350, сума 695
- Таблиці: `users` (2000 рядків)

```text
SEARCH users USING INDEX sqlite_autoindex_users_1 (name=?)
```

### 14. POST /api/reviews

```sql
INSERT INTO reviews (author_id, author_name, title_id, score, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
```

- Викликів: 7586
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.058, p99 0.187, сума 505
- Таблиці: `reviews` (200000 рядків)

```text

```

### 15. POST /api/reviews

```sql
INSERT INTO review_titles (title_id, name, year, type, poster_url) VALUES (?, ?, ?, ?, ?) ON CONFLICT (title_id) DO NOTHING
```

- Викликів: 7586
- Рядків за виклик: медіана 0, максимум 0
- Час, мс: медіана 0.033, p99 0.144, сума 293
- Таблиці: `review_titles` (19998 рядків)

```text

```

### 16. PATCH /api/reviews/:id

```sql
UPDATE reviews SET score = ?, text = ?, rewatch = ?, rewatch_comment = ?, updated_at = ? WHERE id = ?
```

- Викликів: 13597
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.019, p99 0.056, сума 276
- Таблиці: `reviews` (200000 рядків)

```text
SEARCH reviews USING INTEGER PRIMARY KEY (rowid=?)
```

### 17. GET /api/me/reviews, PATCH /api/reviews/:id, POST /api/login, POST /api/reviews, POST /api/reviews/:id/publish

```sql
INSERT INTO sessions (user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)
```

- Викликів: 1089
- Рядків за виклик: медіана 1, максимум 1
- Час, мс: медіана 0.148, p99 0.776, сума 258
- Таблиці: `sessions` (0 рядків)

```text

```

### 18. GET /api/rankings/:aspect, PATCH /api/reviews/:id, POST /api/reviews

```sql
SELECT key, name, applies_to FROM aspects ORDER BY key
```

- Викликів: 3
- Рядків за виклик: медіана 13, максимум 13
- Час, мс: медіана 0.171, p99 0.462, сума 1
- Таблиці: `aspects` (13 рядків)

```text
SCAN aspects USING INDEX sqlite_autoindex_aspects_1
```
