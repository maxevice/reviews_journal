# Reviews Journal

> **Аудит Завдання 1:** [`docs/audit.md`](docs/audit.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 2:** [`docs/audit-task-2.md`](docs/audit-task-2.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 3:** [`docs/audit-task-3.md`](docs/audit-task-3.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 4:** [`docs/audit-task-4.md`](docs/audit-task-4.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 5:** [`docs/audit-task-5.md`](docs/audit-task-5.md). DEFENSE прикріплено в Classroom.

Журнал рев'ю фільмів, серіалів і ігор для тих, кому бракує глибини Backloggd і Letterboxd. Крім загальної оцінки, автор оцінює й коментує окремі аспекти (сюжет, темп, геймплей тощо). З цього будується профіль смаку — які аспекти найсильніше впливають на його вердикт. Окремо є список тайтлів за аспектом: від найкращих до найгірших.

## Статус

Завдання 5, частина Б: список за аспектом читає збережені агрегати (таблиця `ranking_aggregates`), які змінюються в тій самій транзакції, що й рев'ю ([ADR 0028](adr/0028-ranking-aggregates.md)). Логіка й контракт списку — бібліотека [`packages/rankings/`](packages/rankings/) на TypeScript без збірки: залежності (сховище агрегатів, довідник аспектів) отримує портами через фабрику ([ADR 0029](adr/0029-rankings-library-boundary.md), [0030](adr/0030-rankings-dependency-injection.md), [0031](adr/0031-typescript-for-library.md)). Повторний вимір — [`perf/after/`](perf/after/), порівняння з базовою лінією — [`perf/after/compare.md`](perf/after/compare.md): Н1 6,1 → 328,1 запиту/с (поріг ≥ 150), p99 списку в Н4 11,1 с → 47,9 мс (поріг ≤ 50 мс); обидва пороги виконано. Кеш сторінок SQLite — 64 МБ; агрегати для наявних рев'ю один раз заповнює міграція, що створює таблицю ([ADR 0028](adr/0028-ranking-aggregates.md)).

Завдання 5, частина А: відтворюваний вимір під навантаженням — дані для виміру, сценарії Н1–Н4, звіт з перцентилями й розкидом, ресурси сервера, CPU-профіль і плани запитів ([ADR 0027](adr/0027-load-testing-and-profiling.md)); базова лінія — [`perf/baseline/`](perf/baseline/), див. [нижче](#виміри-продуктивності). Код застосунку (`src/`) не змінювався.

Завдання 4: CI на GitHub Actions ([ADR 0023](adr/0023-ci-github-actions.md)) на кожен PR у `main` і кожен коміт у `main`; застосунок пакується в Docker-образ ([ADR 0024](adr/0024-container-image.md)) і після зеленого CI на `main` розгортається на стейдж Render ([ADR 0025](adr/0025-staging-render.md)). Зміни БД поділено на кроки: міграції структури до прийому запитів, індекси й оновлення даних — після ([ADR 0026](adr/0026-zero-downtime-migrations.md)). `GET /version` показує SHA запущеного коміту.

Завдання 3: тести розкладено на unit (`taste`), інтеграційні (БД на файлі) і E2E (сервер окремим процесом), усі запускаються однією командою з перевіркою покриття; мутаційне тестування — Stryker ([ADR 0022](adr/0022-mutation-testing-stryker.md)).

Завдання 2, етап B: усі ендпоінти з [`docs/api.md`](docs/api.md) працюють на SQLite (`DB_PATH`) з фейковим зовнішнім джерелом ([ADR 0018](adr/0018-external-source.md)). Схему створюють міграції з [`migrations/`](migrations/) при кожному старті ([ADR 0014](adr/0014-schema-migrations.md)); початкові дані — лише за прапорцем `SEED=1`.

Прототип етапу A на статичних даних відтворюється з історії: `git checkout 3b0044c && npm test` ([ADR 0015](adr/0015-replace-memory-repositories.md)).

## Вимоги

- Node.js 26 (LTS); точна версія — у [`.node-version`](.node-version), її підхоплюють fnm і nvm-сумісні менеджери. Та сама версія стоїть у [`Dockerfile`](Dockerfile): міняти разом, розбіжність ловить `npm run build`.
- npm ≥ 11.10.0 (потрібен для `min-release-age` у [`.npmrc`](.npmrc)).
- Git; на Windows — Git for Windows (hooks виконуються його вбудованим `sh`).

Версії перевіряються під час встановлення (`engine-strict`): на невідповідних Node чи npm `npm ci` не виконається.

## Встановлення

```sh
git clone https://github.com/maxevice/reviews_journal.git
cd reviews_journal
npm ci
npm run hooks:install
```

`npm run hooks:install` обов'язковий: він вказує git на папку [`.githooks/`](.githooks/). Без нього перевірки перед комітом і push мовчки не працюють, бо git не переносить hooks при клонуванні, а install-скрипти npm вимкнено ([ADR 0007](adr/0007-tooling.md)).

## Запуск

```sh
cp .env.example .env   # на Windows: copy .env.example .env
npm start
```

Приклад змінних — [`.env.example`](.env.example).

| Змінна              | Обов'язкова | За замовчуванням | Призначення                                                                                                                                                   |
| ------------------- | ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB_PATH`           | так         | —                | шлях до файлу SQLite                                                                                                                                          |
| `PORT`              | ні          | `3000`           | порт HTTP-сервера (`0` — будь-який вільний)                                                                                                                   |
| `HOST`              | ні          | `127.0.0.1`      | адреса, на якій слухає сервер                                                                                                                                 |
| `SEED`              | ні          | `0`              | `1` — завантажити початкові дані                                                                                                                              |
| `LOG_LEVEL`         | ні          | `info`           | рівень логу: `fatal`, `error`, `warn`, `info`, `debug`, `trace` або `silent`; інше значення — застосунок не стартує; `debug` показує кожен запит до БД з `bp` |
| `RENDER_GIT_COMMIT` | ні          | —                | SHA коміту для `GET /version`; задає Render, локально не потрібна (`"unknown"`)                                                                               |

Перевірка: `GET http://127.0.0.1:3000/health` → `200 {"status":"ok"}`; `GET http://127.0.0.1:3000/version` → `200 {"sha":"unknown"}` (на стейджі — SHA коміту).
Стейдж: https://reviews-journal.onrender.com (`/health`, `/version`). Після мерджу в `main` Render розгортає коміт, коли на ньому зелений CI ([ADR 0025](adr/0025-staging-render.md)).

Початкові дані (лише з `SEED=1` і лише в порожню БД; для локальної розробки й тестів): користувачі `alice`, `bob`, `carol` з паролями `alice-password`, `bob-password`, `carol-password`; тайтли 1–4 (Dune, Arrival, Dark, Hades); опубліковані рев'ю й чернетки. Приклад:

```sh
curl -X POST http://127.0.0.1:3000/api/login -H "content-type: application/json" -d '{"name":"alice","password":"alice-password"}'
curl http://127.0.0.1:3000/api/titles/1
curl http://127.0.0.1:3000/api/rankings/plot
curl http://127.0.0.1:3000/api/users/alice
```

Фейкове джерело (`source: "static"`) знає також `film-dune-1984`, `series-severance-2022`, `game-outer-wilds-2019`, `game-celeste-2018` для пошуку й імпорту.

На старті застосунок відкриває файл БД (якщо його немає, SQLite створює новий), вмикає прагми з [`docs/er.md`](docs/er.md) і застосовує бракуючі міграції; версію схеми видно командою `PRAGMA user_version`. Якщо `DB_PATH` не задано, файл не відкривається, `SELECT 1` не проходить, міграція падає або схема файлу новіша за код, застосунок завершується з кодом 1.

Порядок старту ([ADR 0026](adr/0026-zero-downtime-migrations.md)):

1. міграції структури — нумеровані файли [`migrations/*.sql`](migrations/), лише ті, що ще не застосовані; `0002` створює таблицю агрегатів списку за аспектом і один раз заповнює її з наявних рев'ю, тож на великій БД перший старт нової версії довший ([ADR 0028](adr/0028-ranking-aggregates.md));
2. сервер приймає запити;
3. індекси — [`migrations/indexes/`](migrations/indexes/), лише `CREATE INDEX IF NOT EXISTS`, на кожному старті;
4. оновлення даних — [`migrations/data/`](migrations/data/), на кожному старті; кожен файл ідемпотентний і змінює невеликий пакет рядків, а застосунок повторює його окремими транзакціями, доки пакет щось змінює (не більше 1000 разів).

Помилка кроків 3–4 пишеться в лог (рівень `error`, `bp` `startup-…`, поле `migration`), сервер працює далі, а на наступному старті крок повторюється. Початкові дані (`SEED`) — не міграція. Поруч із файлом БД SQLite тримає `*-wal` і `*-shm` (режим WAL); вони в `.gitignore`.

Щоб побачити запити до БД у лозі: `LOG_LEVEL=debug npm start` (на Windows — `LOG_LEVEL=debug` у `.env`).

## Перевірки

Повний перелік і причини — [`standards/checks.md`](standards/checks.md). Hooks — [`.githooks/`](.githooks/), логіка перевірок — [`scripts/`](scripts/). Тести — [нижче](#тести).

| Команда                       | Що робить                                                                                                                                                                                                                                        | Hook       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| `npm run check:forbidden`     | відхиляє `.env`, `*.db`, `*.sqlite`, `node_modules/` у коміті                                                                                                                                                                                    | pre-commit |
| `npm run format:check:staged` | Prettier для змінених файлів                                                                                                                                                                                                                     | pre-commit |
| `npm run lint:staged`         | ESLint (включно з межами модулів) для змінених файлів                                                                                                                                                                                            | pre-commit |
| `npm run check:commit-msg`    | conventional commits                                                                                                                                                                                                                             | commit-msg |
| `npm run lint`                | ESLint для всього проєкту                                                                                                                                                                                                                        | pre-push   |
| `npm run format:check`        | Prettier для всього проєкту, включно з переносами LF                                                                                                                                                                                             | pre-push   |
| `npm test`                    | те саме, що `npm run test:all`: усі тести з перевіркою покриття                                                                                                                                                                                  | pre-push   |
| `npm run build`               | сім модулів мають `index.js`, кожен файл [`src/`](src/) імпортується без помилок, версія Node у [`Dockerfile`](Dockerfile) збігається з `.node-version`; `tsc --noEmit` для бібліотеки rankings, її тестів типів і SQL-сховища, що реалізує порт | pre-push   |

Лише в CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): `npm ci`, `npm run check:forbidden -- --range <base>..<head>` (файли кожного коміту PR: файл, доданий і видалений усередині PR, теж ловиться), `npm run check:commit-msg -- --range <base>..<head>` (кожен коміт PR), `docker build`, `npm audit --omit=dev --audit-level=high`.

Межі модулів (хто кого може імпортувати) і правило «`node:sqlite` лише в репозиторіях і `shared/db`» задано в [`eslint.config.js`](eslint.config.js) за [`docs/architecture.md`](docs/architecture.md). Там же межі бібліотеки rankings: вона імпортує лише власні файли (`./<файл>.ts`), а саму бібліотеку імпортують лише `src/app.js` і модуль `rankings`; `.ts` ESLint читає парсером `typescript-eslint`.

## Тести

Усі тести — на вбудованому `node:test`; окремо нічого піднімати не треба (SQLite вбудований). На чистому клоні після `npm ci` досить однієї команди:

```sh
npm run test:all
```

| Команда                    | Що запускає                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:unit`        | [`test/unit/`](test/unit/): профіль смаку за [`docs/taste-profile.md`](docs/taste-profile.md); статистика звіту навантаження (Т30) і порівняння до/після (Т45); [`packages/rankings/test/`](packages/rankings/test/): бібліотека rankings без БД, сховище в пам'яті (Т43). Падає, якщо покриття гілок `src/modules/taste/` менше 100% (Т8)                                                                        |
| `npm run test:integration` | [`test/integration/`](test/integration/): БД на справжньому файлі — міграції, повторний старт, схема новіша за код, зайнята БД; початкові дані; конфігурація (Т9); індекси й оновлення даних після старту (Т26, Т27); агрегати списку за аспектом — збіг з перерахунком після випадкових операцій (Т37), відкат рев'ю, якщо порт агрегатів упав (Т38), заповнення наявних даних (Т39), плани запитів списку (Т40) |
| `npm run test:e2e`         | [`test/e2e/`](test/e2e/): `src/server.js` окремим процесом — шлях від реєстрації до виходу, перезапуск на тій самій БД (Т10); порядок старту й індекс, що не створився (Т26); smoke-тест                                                                                                                                                                                                                          |
| `npm run test:smoke`       | лише smoke: застосунок стартує, відповідає на `/health`, без робочої БД завершується з кодом 1                                                                                                                                                                                                                                                                                                                    |
| `npm run test:all`         | `test:unit`, потім усі тести (`unit`, `integration`, `e2e`, [`test/api/`](test/api/), [`test/scripts/`](test/scripts/) — перевірки CI по комітах, звірка версії Node, генератор даних з агрегатами і короткий прогін навантаження `mixed`, ~5 с) і тести бібліотеки; падає, якщо покриття гілок `src/` разом із `packages/rankings/src/` менше 96% (Т11, Т12, Т43)                                                |
| `npm run mutation`         | мутаційне тестування (Т13), див. нижче                                                                                                                                                                                                                                                                                                                                                                            |

[`test/api/`](test/api/) — тести API за критеріями Завдання 2 через `fastify.inject` на SQLite `:memory:`; не змінюються (Т16), лише додано `version.test.js` (Т24). Спільні хелпери — [`test/helpers.js`](test/helpers.js).

### Мутаційне тестування

```sh
npm run mutation
```

Stryker з tap-runner ([ADR 0022](adr/0022-mutation-testing-stryker.md)), конфігурація — [`stryker.config.json`](stryker.config.json). Мутує весь `src/` і проганяє `test/unit`, `test/integration`, `test/api`; E2E і smoke не проганяє, бо мутант вмикається лише в процесі тестів. Команда падає, якщо mutation score нижчий за поріг `thresholds.break`. Звіт — `reports/mutation/mutation.html` (і `.json`), у git не потрапляє. `timeoutFactor` = 3: тести, що покривають мутанта, tap-runner запускає по черзі, і з типовим 1,5 повільно вбиті й навіть вижилі мутанти записувались як таймаути. Прогін довгий (~30 хв на 12 логічних ядрах), у hooks його немає ([`standards/checks.md`](standards/checks.md), № 7).

### Окремий критерій

Тест кожного критерію названо з його номера: 1–16 і Т1–Т7 - docs/spec-task-2.md, Т8–Т17 - docs/spec-task-3.md, Т18–Т28 - docs/spec-task-4.md, Т29–Т45 - spec.md. Один критерій можна запустити окремо — номер із двокрапкою, щоб `критерій 1` не зачепив 10–16:

```bash
node --test --test-name-pattern="критерій 13:" "test/**/*.test.js"
node --test --test-name-pattern="Т4:" "test/**/*.test.js"
```

Т3 перевіряється не одним прогоном, а порівнянням етапів: `git checkout 3b0044c && npm test` і `git diff --stat 3b0044c..HEAD -- test/api/`.

## Виміри продуктивності

Скрипти — [`scripts/perf/`](scripts/perf/), рішення — [ADR 0027](adr/0027-load-testing-and-profiling.md) і [`ai/task-5-decisions.md`](ai/task-5-decisions.md). Усе запускається на тій самій машині, що й сервер; числа порівнюються лише між прогонами на одній машині.

```sh
npm run load:data                                  # БД для виміру з агрегатами, ~2 хв
npm run load                                       # Н1–Н4, звіт у perf/load.md і perf/load.json, ~20 хв
npm run load -- --scenario read                    # один сценарій: read, author, mixed, endpoints
npm run profile -- --scenario endpoints            # CPU-профіль і топ 15 функцій за власним часом
npm run explain                                    # кожен SQL-запит Н4: виклики, рядки, час, план
npm run perf:compare                               # до/після: perf/baseline/ і perf/after/, пороги ADR 0028
```

| Команда                | Що робить                                                                                                                                                                                                                                                                                                                                   | Результат                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `npm run load:data`    | 2 000 користувачів, 20 000 тайтлів, 200 000 рев'ю (90% опубліковані), ~1,3 млн оцінок аспектів через репозиторії модулів, з фіксованим зерном; повтор дає ті самі дані (Т29). Публікації оновлюють агрегати через бібліотеку rankings, як у застосунку, тож файл одразу з агрегатами (Т39). Пароль усіх користувачів — `load-password-0027` | `perf/data/load.db` і опис `load.db.json` (не комітяться) |
| `npm run load`         | кожен повтор: свіжа копія БД → новий процес сервера з SHA поточного коміту → прогрів 5 с → очікування відповідей на всі запити прогріву → вимір 30 с (у Н4 — 15 с); повторів 5 (у Н4 — 3); запити/с, p50/p95/p99, помилки, CPU, затримка циклу подій, RSS (Т30–Т32)                                                                         | `perf/load.md`, `perf/load.json` (`load-<сценарій>.*`)    |
| `npm run profile`      | сервер з `--cpu-prof` на весь сценарій, один повтор (Т33)                                                                                                                                                                                                                                                                                   | `perf/profile-<сценарій>.cpuprofile` і `.md` з топом 15   |
| `npm run explain`      | один повтор Н4 з `LOG_LEVEL=debug`; із логу запитів з `bp` — виклики, рядки, медіана й p99 часу; `EXPLAIN QUERY PLAN` і кількість рядків таблиць (Т34)                                                                                                                                                                                      | `perf/explain.md` і консоль                               |
| `npm run perf:compare` | медіани `perf/baseline/load.json` і `perf/after/load.json` по всіх сценаріях і ендпоінтах з коефіцієнтом зміни; PASS/FAIL порогів ADR 0028 (p99 списку в Н4 ≤ 50 мс, Н1 ≥ 150 запитів/с); перевіряє, що машина й обсяг даних ті самі; код виходу 1 при FAIL (Т45); `--before`, `--after` — інші папки                                       | `perf/after/compare.md` і консоль                         |

Спільні параметри: `--db <файл>` (за замовчуванням `perf/data/load.db`), `--out <папка>` (за замовчуванням `perf/`), `--repeats`, `--duration`, `--warmup` (секунди) — для короткого прогону. Генератор: `--out`, `--users`, `--titles`, `--reviews`, `--seed`. Профіль відкривається в Chrome DevTools: Performance → Load profile. Якщо в робочій копії є незакомічені зміни поза `perf/`, звіт це позначає.

Базова лінія — [`perf/baseline/`](perf/baseline/): [`load.md`](perf/baseline/load.md) (і `load.json`), [`profile-endpoints.md`](perf/baseline/profile-endpoints.md), [`explain.md`](perf/baseline/explain.md); відтворюється тими самими командами з `--out perf/baseline`. Перевірка Т35: `git merge-base --is-ancestor <SHA зі звіту> HEAD`.

Після агрегатів (Т45) — [`perf/after/`](perf/after/): ті самі три звіти тими самими командами з `--out perf/after` на тих самих даних (без таблиці агрегатів контрольна сума та сама, що в базовій лінії) і [`compare.md`](perf/after/compare.md) з `npm run perf:compare`.

## CI і розгортання

CI — [`.github/workflows/ci.yml`](.github/workflows/ci.yml), job `ci`: на кожен PR у `main` і кожен push у `main`. Без зеленого `ci` PR не змерджити, прямий push у `main` заборонено ([`standards/checks.md`](standards/checks.md), «Політика мерджа»).

Образ ([`Dockerfile`](Dockerfile)) — локально, якщо встановлено Docker:

```sh
docker build -t reviews-journal .
docker run --rm -p 3000:3000 -e DB_PATH=/app/data/reviews.sqlite -e SEED=1 reviews-journal
```

У Git Bash на Windows перед `docker run` — `export MSYS_NO_PATHCONV=1`, інакше `/app/data/…` перетвориться на шлях Windows. В образі лише `package.json`, lock-файл, `src/`, `migrations/` і бібліотека `packages/rankings/` без тестів ([`.dockerignore`](.dockerignore)); її `.ts` Node виконує без збірки ([ADR 0031](adr/0031-typescript-for-library.md)); процес працює від користувача `node`, `HOST=0.0.0.0`; файл БД — у `/app/data/`. `DB_PATH` образ не задає.

Стейдж — Render ([ADR 0025](adr/0025-staging-render.md)): після зеленого CI на коміті в `main` Render сам збирає образ із того самого Dockerfile і перемикає трафік на новий контейнер лише після успішного `GET /health`. БД стейджу порожня після кожного деплою, рестарту й засинання. Що зараз запущено: `curl https://<стейдж>/version`.

## Документація

- [`spec.md`](spec.md) — специфікація поточного етапу
- [docs/spec-task-2.md](docs/spec-task-2.md) — специфікація Завдання 2
- [docs/spec-task-3.md](docs/spec-task-3.md) — специфікація Завдання 3
- [docs/spec-task-4.md](docs/spec-task-4.md) — специфікація Завдання 4
- [`docs/`](docs/) — [архітектура](docs/architecture.md), [ER-діаграма](docs/er.md), [API](docs/api.md), [помилки](docs/errors.md), [що поза обсягом](docs/scope.md), [аудит](docs/audit.md)
- [`adr/`](adr/) — архітектурні рішення ([перелік](adr/README.md))
- [`standards/`](standards/) — [формат spec](standards/spec-format.md) і [ADR](standards/adr-format.md), [Definition of Done](standards/definition-of-done.md), [перелік перевірок](standards/checks.md)
- [`ai/`](ai/) — сліди роботи з AI: діалог про вимоги й архітектуру, промпти, рев'ю, звіт агента; етап A — [рішення](ai/stage-a-decisions.md) і [відкриті питання](ai/stage-a-questions.md); етап B — [рішення](ai/stage-b-decisions.md) і [відкриті питання](ai/stage-b-questions.md); Завдання 3 — [рішення](ai/task-3-decisions.md), [питання](ai/task-3-questions.md) і [чернетка розбору мутантів](ai/task-3-mutation-draft.md); Завдання 4 — [рішення](ai/task-4-decisions.md) і [питання](ai/task-4-questions.md); Завдання 5 — [рішення](ai/task-5-decisions.md) і [питання](ai/task-5-questions.md)
- [`CLAUDE.md`](CLAUDE.md) — інструкції для агента
