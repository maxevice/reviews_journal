# Reviews Journal

> **Аудит Завдання 1:** [`docs/audit.md`](docs/audit.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 2:** [`docs/audit-task-2.md`](docs/audit-task-2.md). DEFENSE прикріплено в Classroom.

Журнал рев'ю фільмів, серіалів і ігор для тих, кому бракує глибини Backloggd і Letterboxd. Крім загальної оцінки, автор оцінює й коментує окремі аспекти (сюжет, темп, геймплей тощо). З цього будується профіль смаку — які аспекти найсильніше впливають на його вердикт. Окремо є список тайтлів за аспектом: від найкращих до найгірших.

## Статус

Завдання 2, етап B: усі ендпоінти з [`docs/api.md`](docs/api.md) працюють на SQLite (`DB_PATH`) з фейковим зовнішнім джерелом ([ADR 0018](adr/0018-external-source.md)). Схему створюють міграції з [`migrations/`](migrations/) при кожному старті ([ADR 0014](adr/0014-schema-migrations.md)); початкові дані — лише за прапорцем `SEED=1`.

Прототип етапу A на статичних даних відтворюється з історії: `git checkout 3b0044c && npm test` ([ADR 0015](adr/0015-replace-memory-repositories.md)).

## Вимоги

- Node.js 26 (LTS); точна версія — у [`.node-version`](.node-version), її підхоплюють fnm і nvm-сумісні менеджери.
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

| Змінна      | Обов'язкова | За замовчуванням | Призначення                                           |
| ----------- | ----------- | ---------------- | ----------------------------------------------------- |
| `DB_PATH`   | так         | —                | шлях до файлу SQLite                                  |
| `PORT`      | ні          | `3000`           | порт HTTP-сервера (`0` — будь-який вільний)           |
| `HOST`      | ні          | `127.0.0.1`      | адреса, на якій слухає сервер                         |
| `SEED`      | ні          | `0`              | `1` — завантажити початкові дані                      |
| `LOG_LEVEL` | ні          | `info`           | рівень логу; `debug` показує кожен запит до БД з `bp` |

Перевірка: `GET http://127.0.0.1:3000/health` → `200 {"status":"ok"}`.

Початкові дані (лише з `SEED=1` і лише в порожню БД; для локальної розробки й тестів): користувачі `alice`, `bob`, `carol` з паролями `alice-password`, `bob-password`, `carol-password`; тайтли 1–4 (Dune, Arrival, Dark, Hades); опубліковані рев'ю й чернетки. Приклад:

```sh
curl -X POST http://127.0.0.1:3000/api/login -H "content-type: application/json" -d '{"name":"alice","password":"alice-password"}'
curl http://127.0.0.1:3000/api/titles/1
curl http://127.0.0.1:3000/api/rankings/plot
curl http://127.0.0.1:3000/api/users/alice
```

Фейкове джерело (`source: "static"`) знає також `film-dune-1984`, `series-severance-2022`, `game-outer-wilds-2019`, `game-celeste-2018` для пошуку й імпорту.

На старті застосунок відкриває файл БД (якщо його немає, SQLite створює новий), вмикає прагми з [`docs/er.md`](docs/er.md) і застосовує бракуючі міграції; версію схеми видно командою `PRAGMA user_version`. Якщо `DB_PATH` не задано, файл не відкривається, `SELECT 1` не проходить, міграція падає або схема файлу новіша за код, застосунок завершується з кодом 1. Поруч із файлом БД SQLite тримає `*-wal` і `*-shm` (режим WAL); вони в `.gitignore`.

Щоб побачити запити до БД у лозі: `LOG_LEVEL=debug npm start` (на Windows — `LOG_LEVEL=debug` у `.env`).

## Перевірки

Повний перелік і причини — [`standards/checks.md`](standards/checks.md). Hooks — [`.githooks/`](.githooks/), логіка перевірок — [`scripts/`](scripts/), smoke-тест — [`test/e2e/smoke.test.js`](test/e2e/smoke.test.js).

| Команда                       | Що робить                                                                                   | Hook       |
| ----------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| `npm run check:forbidden`     | відхиляє `.env`, `*.db`, `*.sqlite`, `node_modules/` у коміті                               | pre-commit |
| `npm run format:check:staged` | Prettier для змінених файлів                                                                | pre-commit |
| `npm run lint:staged`         | ESLint (включно з межами модулів) для змінених файлів                                       | pre-commit |
| `npm run check:commit-msg`    | conventional commits                                                                        | commit-msg |
| `npm run lint`                | ESLint для всього проєкту                                                                   | pre-push   |
| `npm run format:check`        | Prettier для всього проєкту, включно з переносами LF                                        | pre-push   |
| `npm test`                    | усі тести на SQLite `:memory:`: API за критеріями spec, БД і міграції, профіль смаку, smoke | —          |
| `npm run test:smoke`          | застосунок стартує, відповідає на `/health`, без БД завершується з кодом 1                  | pre-push   |
| `npm run build`               | сім модулів мають `index.js`, кожен файл [`src/`](src/) імпортується без помилок            | pre-push   |

Тест кожного критерію названо з його номера: 1–16 і Т1–Т7 - docs/spec-task-2.md, з Т8 - spec.md. Один критерій можна запустити окремо — номер із двокрапкою, щоб `критерій 1` не зачепив 10–16:

```bash
node --test --test-name-pattern="критерій 13:" "test/**/*.test.js"
node --test --test-name-pattern="Т4:" "test/**/*.test.js"
```

Т3 перевіряється не одним прогоном, а порівнянням етапів: `git checkout 3b0044c && npm test` і `git diff --stat 3b0044c..HEAD -- test/api/`.

Межі модулів (хто кого може імпортувати) і правило «`node:sqlite` лише в репозиторіях і `shared/db`» задано в [`eslint.config.js`](eslint.config.js) за [`docs/architecture.md`](docs/architecture.md).

## Документація

- [`spec.md`](spec.md) — специфікація поточного етапу
- [docs/spec-task-2.md](docs/spec-task-2.md) — специфікація Завдання 2
- [`docs/`](docs/) — [архітектура](docs/architecture.md), [ER-діаграма](docs/er.md), [API](docs/api.md), [помилки](docs/errors.md), [що поза обсягом](docs/scope.md), [аудит](docs/audit.md)
- [`adr/`](adr/) — архітектурні рішення ([перелік](adr/README.md))
- [`standards/`](standards/) — [формат spec](standards/spec-format.md) і [ADR](standards/adr-format.md), [Definition of Done](standards/definition-of-done.md), [перелік перевірок](standards/checks.md)
- [`ai/`](ai/) — сліди роботи з AI: діалог про вимоги й архітектуру, промпти, рев'ю, звіт агента; етап A — [рішення](ai/stage-a-decisions.md) і [відкриті питання](ai/stage-a-questions.md); етап B — [рішення](ai/stage-b-decisions.md) і [відкриті питання](ai/stage-b-questions.md)
- [`CLAUDE.md`](CLAUDE.md) — інструкції для агента
