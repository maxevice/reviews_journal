# Reviews Journal

> **Аудит Завдання 1:** [`docs/audit.md`](docs/audit.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 2:** [`docs/audit-task-2.md`](docs/audit-task-2.md). DEFENSE прикріплено в Classroom.
> **Аудит Завдання 3:** [`docs/audit-task-3.md`](docs/audit-task-3.md). DEFENSE прикріплено в Classroom.

Журнал рев'ю фільмів, серіалів і ігор для тих, кому бракує глибини Backloggd і Letterboxd. Крім загальної оцінки, автор оцінює й коментує окремі аспекти (сюжет, темп, геймплей тощо). З цього будується профіль смаку — які аспекти найсильніше впливають на його вердикт. Окремо є список тайтлів за аспектом: від найкращих до найгірших.

## Статус

Завдання 3: тести розкладено на unit (`taste`), інтеграційні (БД на файлі) і E2E (сервер окремим процесом), усі запускаються однією командою з перевіркою покриття; мутаційне тестування — Stryker ([ADR 0022](adr/0022-mutation-testing-stryker.md)).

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

| Змінна      | Обов'язкова | За замовчуванням | Призначення                                                                                                                                                   |
| ----------- | ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB_PATH`   | так         | —                | шлях до файлу SQLite                                                                                                                                          |
| `PORT`      | ні          | `3000`           | порт HTTP-сервера (`0` — будь-який вільний)                                                                                                                   |
| `HOST`      | ні          | `127.0.0.1`      | адреса, на якій слухає сервер                                                                                                                                 |
| `SEED`      | ні          | `0`              | `1` — завантажити початкові дані                                                                                                                              |
| `LOG_LEVEL` | ні          | `info`           | рівень логу: `fatal`, `error`, `warn`, `info`, `debug`, `trace` або `silent`; інше значення — застосунок не стартує; `debug` показує кожен запит до БД з `bp` |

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

Повний перелік і причини — [`standards/checks.md`](standards/checks.md). Hooks — [`.githooks/`](.githooks/), логіка перевірок — [`scripts/`](scripts/). Тести — [нижче](#тести).

| Команда                       | Що робить                                                                        | Hook       |
| ----------------------------- | -------------------------------------------------------------------------------- | ---------- |
| `npm run check:forbidden`     | відхиляє `.env`, `*.db`, `*.sqlite`, `node_modules/` у коміті                    | pre-commit |
| `npm run format:check:staged` | Prettier для змінених файлів                                                     | pre-commit |
| `npm run lint:staged`         | ESLint (включно з межами модулів) для змінених файлів                            | pre-commit |
| `npm run check:commit-msg`    | conventional commits                                                             | commit-msg |
| `npm run lint`                | ESLint для всього проєкту                                                        | pre-push   |
| `npm run format:check`        | Prettier для всього проєкту, включно з переносами LF                             | pre-push   |
| `npm test`                    | те саме, що `npm run test:all`: усі тести з перевіркою покриття                  | pre-push   |
| `npm run build`               | сім модулів мають `index.js`, кожен файл [`src/`](src/) імпортується без помилок | pre-push   |

Межі модулів (хто кого може імпортувати) і правило «`node:sqlite` лише в репозиторіях і `shared/db`» задано в [`eslint.config.js`](eslint.config.js) за [`docs/architecture.md`](docs/architecture.md).

## Тести

Усі тести — на вбудованому `node:test`; окремо нічого піднімати не треба (SQLite вбудований). На чистому клоні після `npm ci` досить однієї команди:

```sh
npm run test:all
```

| Команда                    | Що запускає                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:unit`        | [`test/unit/`](test/unit/): профіль смаку за [`docs/taste-profile.md`](docs/taste-profile.md); падає, якщо покриття гілок `src/modules/taste/` менше 100% (Т8)    |
| `npm run test:integration` | [`test/integration/`](test/integration/): БД на справжньому файлі — міграції, повторний старт, схема новіша за код, зайнята БД; початкові дані; конфігурація (Т9) |
| `npm run test:e2e`         | [`test/e2e/`](test/e2e/): `src/server.js` окремим процесом — шлях від реєстрації до виходу, перезапуск на тій самій БД (Т10); smoke-тест                          |
| `npm run test:smoke`       | лише smoke: застосунок стартує, відповідає на `/health`, без робочої БД завершується з кодом 1                                                                    |
| `npm run test:all`         | `test:unit`, потім усі тести (`unit`, `integration`, `e2e`, [`test/api/`](test/api/)); падає, якщо покриття гілок `src/` менше 96% (Т11, Т12)                     |
| `npm run mutation`         | мутаційне тестування (Т13), див. нижче                                                                                                                            |

[`test/api/`](test/api/) — тести API за критеріями Завдання 2 через `fastify.inject` на SQLite `:memory:`; не змінюються (Т16). Спільні хелпери — [`test/helpers.js`](test/helpers.js).

### Мутаційне тестування

```sh
npm run mutation
```

Stryker з tap-runner ([ADR 0022](adr/0022-mutation-testing-stryker.md)), конфігурація — [`stryker.config.json`](stryker.config.json). Мутує весь `src/` і проганяє `test/unit`, `test/integration`, `test/api`; E2E і smoke не проганяє, бо мутант вмикається лише в процесі тестів. Команда падає, якщо mutation score нижчий за поріг `thresholds.break`. Звіт — `reports/mutation/mutation.html` (і `.json`), у git не потрапляє. `timeoutFactor` = 3: тести, що покривають мутанта, tap-runner запускає по черзі, і з типовим 1,5 повільно вбиті й навіть вижилі мутанти записувались як таймаути. Прогін довгий (~30 хв на 12 логічних ядрах), у hooks його немає ([`standards/checks.md`](standards/checks.md), № 7).

### Окремий критерій

Тест кожного критерію названо з його номера: 1–16 і Т1–Т7 - docs/spec-task-2.md, Т8–Т17 - docs/spec-task-3.md. Один критерій можна запустити окремо — номер із двокрапкою, щоб `критерій 1` не зачепив 10–16:

```bash
node --test --test-name-pattern="критерій 13:" "test/**/*.test.js"
node --test --test-name-pattern="Т4:" "test/**/*.test.js"
```

Т3 перевіряється не одним прогоном, а порівнянням етапів: `git checkout 3b0044c && npm test` і `git diff --stat 3b0044c..HEAD -- test/api/`.

## Документація

- [`spec.md`](spec.md) — специфікація поточного етапу
- [docs/spec-task-2.md](docs/spec-task-2.md) — специфікація Завдання 2
- [docs/spec-task-3.md](docs/spec-task-3.md) — специфікація Завдання 3
- [`docs/`](docs/) — [архітектура](docs/architecture.md), [ER-діаграма](docs/er.md), [API](docs/api.md), [помилки](docs/errors.md), [що поза обсягом](docs/scope.md), [аудит](docs/audit.md)
- [`adr/`](adr/) — архітектурні рішення ([перелік](adr/README.md))
- [`standards/`](standards/) — [формат spec](standards/spec-format.md) і [ADR](standards/adr-format.md), [Definition of Done](standards/definition-of-done.md), [перелік перевірок](standards/checks.md)
- [`ai/`](ai/) — сліди роботи з AI: діалог про вимоги й архітектуру, промпти, рев'ю, звіт агента; етап A — [рішення](ai/stage-a-decisions.md) і [відкриті питання](ai/stage-a-questions.md); етап B — [рішення](ai/stage-b-decisions.md) і [відкриті питання](ai/stage-b-questions.md); Завдання 3 — [рішення](ai/task-3-decisions.md), [питання](ai/task-3-questions.md) і [чернетка розбору мутантів](ai/task-3-mutation-draft.md)
- [`CLAUDE.md`](CLAUDE.md) — інструкції для агента
