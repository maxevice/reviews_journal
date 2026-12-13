# HTTP API

До [`spec-task-2.md`](spec-task-2.md), розділ 5. Усе JSON під `/api/…`. Помилки — у [`errors.md`](errors.md).

«З токеном» — заголовок `Authorization: Bearer <токен>`; без нього чи з недійсним — 401.

| Метод  | Адреса                                    | Хто може  | Сценарій | Успіх                                 |
| ------ | ----------------------------------------- | --------- | -------- | ------------------------------------- |
| POST   | `/api/register`                           | будь-хто  | 1        | 201                                   |
| POST   | `/api/login`                              | будь-хто  | 1        | 200, токен                            |
| POST   | `/api/logout`                             | з токеном | 1        | 204                                   |
| GET    | `/api/catalog/search?q=…&type=…`          | з токеном | 2        | 200, результати джерела               |
| POST   | `/api/titles/import`                      | з токеном | 2        | 201 новий / 200 наявний               |
| POST   | `/api/reviews`                            | з токеном | 3        | 201, чернетка                         |
| GET    | `/api/me/reviews`                         | з токеном | 3        | 200, власні рев'ю разом із чернетками |
| POST   | `/api/reviews/<id>/publish`               | автор     | 4        | 200                                   |
| PATCH  | `/api/reviews/<id>`                       | автор     | 5        | 200                                   |
| DELETE | `/api/reviews/<id>`                       | автор     | 6        | 204                                   |
| GET    | `/api/titles/<id>`                        | анонімно  | 7        | 200, тайтл і опубліковані рев'ю       |
| GET    | `/api/rankings/<аспект>?limit=…&offset=…` | анонімно  | 8        | 200                                   |
| GET    | `/api/users/<ім'я>`                       | анонімно  | 9        | 200, рев'ю й профіль смаку            |

Пагінація: `limit` 1–100 включно, за замовчуванням 20; `offset` ≥ 0, за замовчуванням 0.

Відповідь списку за аспектом містить `items`, `total` (кількість усіх тайтлів), `limit` і `offset`. Сортування — за точною середньою; у відповіді `average` — середня на шкалі 1–10, округлена до сотих.

Порядок: рев'ю на сторінці тайтлу й у профілі — новіші перші (за часом публікації, при рівності — за id); `/api/me/reviews` — за id за спаданням; оцінки аспектів у рев'ю — за ключем.

`PATCH /api/reviews/<id>`: передані аспекти замінюють свої рядки, непередані не змінюються. Аспект з `score: null` і `comment: null` не зберігається в `POST` і видаляється в `PATCH`; аспект лише з коментарем, без оцінки, зберігається.

Кожен аспект у списку `aspects` — не більше одного разу, і в `POST`, і в `PATCH`; повтор — 400.

## Формат запитів і відповідей

Поля — `snake_case`. Оцінки в API — числа 1–10 з кроком 0,5 або `null`; час — рядок ISO 8601 (UTC). Невідоме поле в тілі чи в рядку запиту — 400. Нижче `?` — поле необов'язкове.

**Спільні об'єкти**

- Тайтл (`Title`): `{ id, source, external_id, type, name, year, poster_url, description, genres }`; `type` — `film` | `series` | `game`; `year`, `poster_url`, `description` можуть бути `null`; `genres` — масив рядків.
- Копія тайтлу в рев'ю й у списку (`TitleRef`): `{ id, name, year, type, poster_url }`.
- Рев'ю (`Review`): `{ id, author, title, status, score, text, rewatch, rewatch_comment, created_at, updated_at, published_at, aspects }`; `author` — ім'я автора; `title` — `TitleRef`; `status` — `draft` | `published`; `published_at` — `null` у чернетці.
- Оцінка аспекту: `{ aspect, name, score, comment }`; `aspect` — ключ з довідника ([`er.md`](er.md)), `name` — назва для показу.

**Запити й відповіді**

| Адреса                           | Тіло чи параметри запиту                                                                  | Відповідь                                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `POST /api/register`             | `{ name, password }`                                                                      | `{ id, name }`                                                                                    |
| `POST /api/login`                | `{ name, password }`                                                                      | `{ token, expires_at }`                                                                           |
| `POST /api/logout`               | —                                                                                         | порожня                                                                                           |
| `GET /api/catalog/search`        | `q` (1–200 символів), `type?`                                                             | `{ results: [{ source, external_id, type, name, year, poster_url }] }`                            |
| `POST /api/titles/import`        | `{ source, external_id }`                                                                 | `Title`                                                                                           |
| `POST /api/reviews`              | `{ title_id, score?, text?, aspects?: [{ aspect, score?, comment? }] }`                   | `Review`                                                                                          |
| `GET /api/me/reviews`            | —                                                                                         | `{ reviews: [Review] }`                                                                           |
| `POST /api/reviews/<id>/publish` | —                                                                                         | `Review`                                                                                          |
| `PATCH /api/reviews/<id>`        | `{ score?, text?, rewatch?, rewatch_comment?, aspects?: [{ aspect, score?, comment? }] }` | `Review`                                                                                          |
| `DELETE /api/reviews/<id>`       | —                                                                                         | порожня                                                                                           |
| `GET /api/titles/<id>`           | —                                                                                         | `{ title: Title, reviews: [Review без title] }`                                                   |
| `GET /api/rankings/<аспект>`     | `limit?`, `offset?`                                                                       | `{ aspect: { key, name }, items: [{ title: TitleRef, average, ratings }], total, limit, offset }` |
| `GET /api/users/<ім'я>`          | —                                                                                         | `{ user: { name }, reviews: [Review без aspects], taste: [...] }`                                 |

Профіль смаку (`taste`) — масив `{ aspect, name, n, r, small_sample, explanation }` за правилами [`taste-profile.md`](taste-profile.md); якщо даних недостатньо, `r` і `small_sample` — `null`.

## Службові адреси

Поза `/api/…`, без автентифікації.

| Метод | Адреса     | Успіх                                                                                   |
| ----- | ---------- | --------------------------------------------------------------------------------------- |
| GET   | `/health`  | `200 {"status":"ok"}`                                                                   |
| GET   | `/version` | `200 {"sha":"<SHA>"}` - коміт запущеної версії; локально, де SHA невідомий, `"unknown"` |

SHA береться зі змінної середовища `RENDER_GIT_COMMIT` ([ADR 0025](../adr/0025-staging-render.md)).
