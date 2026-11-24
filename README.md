# Reviews Journal

> **Аудит Завдання 1:** [`docs/audit.md`](docs/audit.md). DEFENSE прикріплено в Classroom.

Журнал рев'ю фільмів, серіалів і ігор для тих, кому бракує глибини Backloggd і Letterboxd. Крім загальної оцінки, автор оцінює й коментує окремі аспекти (сюжет, темп, геймплей тощо). З цього будується профіль смаку — які аспекти найсильніше впливають на його вердикт. Окремо є список тайтлів за аспектом: від найкращих до найгірших.

## Статус

Завдання 1: фундамент і структура. Бізнес-логіки ще немає.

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

| Змінна    | Обов'язкова | За замовчуванням | Призначення                                 |
| --------- | ----------- | ---------------- | ------------------------------------------- |
| `DB_PATH` | так         | —                | шлях до файлу SQLite                        |
| `PORT`    | ні          | `3000`           | порт HTTP-сервера (`0` — будь-який вільний) |
| `HOST`    | ні          | `127.0.0.1`      | адреса, на якій слухає сервер               |

Перевірка: `GET http://127.0.0.1:3000/health` → `200 {"status":"ok"}`. Якщо `DB_PATH` не задано, файл БД не відкривається або `SELECT 1` не проходить, застосунок завершується з кодом 1.

## Перевірки

Повний перелік і причини — [`standards/checks.md`](standards/checks.md). Hooks — [`.githooks/`](.githooks/), логіка перевірок — [`scripts/`](scripts/), smoke-тест — [`test/smoke.test.js`](test/smoke.test.js).

| Команда                       | Що робить                                                                        | Hook       |
| ----------------------------- | -------------------------------------------------------------------------------- | ---------- |
| `npm run check:forbidden`     | відхиляє `.env`, `*.db`, `*.sqlite`, `node_modules/` у коміті                    | pre-commit |
| `npm run format:check:staged` | Prettier для змінених файлів                                                     | pre-commit |
| `npm run lint:staged`         | ESLint (включно з межами модулів) для змінених файлів                            | pre-commit |
| `npm run check:commit-msg`    | conventional commits                                                             | commit-msg |
| `npm run lint`                | ESLint для всього проєкту                                                        | pre-push   |
| `npm run format:check`        | Prettier для всього проєкту, включно з переносами LF                             | pre-push   |
| `npm run test:smoke`          | застосунок стартує, відповідає на `/health`, без БД завершується з кодом 1       | pre-push   |
| `npm run build`               | сім модулів мають `index.js`, кожен файл [`src/`](src/) імпортується без помилок | pre-push   |

Межі модулів (хто кого може імпортувати) задано в [`eslint.config.js`](eslint.config.js) за [`docs/architecture.md`](docs/architecture.md).

## Документація

- [`spec.md`](spec.md) — специфікація поточного етапу
- [`docs/`](docs/) — [архітектура](docs/architecture.md), [ER-діаграма](docs/er.md), [що поза обсягом](docs/scope.md), [аудит](docs/audit.md)
- [`adr/`](adr/) — архітектурні рішення ([перелік](adr/README.md))
- [`standards/`](standards/) — [формат spec](standards/spec-format.md) і [ADR](standards/adr-format.md), [Definition of Done](standards/definition-of-done.md), [перелік перевірок](standards/checks.md)
- [`ai/`](ai/) — сліди роботи з AI: діалог про вимоги й архітектуру, промпти, рев'ю, звіт агента
- [`CLAUDE.md`](CLAUDE.md) — інструкції для агента
