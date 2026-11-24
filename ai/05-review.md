# 05 — мій рев'ю результату агента

Коміти агента: [`4e22370`](https://github.com/maxevice/reviews_journal/commit/4e22370), [`c45af48`](https://github.com/maxevice/reviews_journal/commit/c45af48), [`349b302`](https://github.com/maxevice/reviews_journal/commit/349b302), [`3ea6cfd`](https://github.com/maxevice/reviews_journal/commit/3ea6cfd), [`d32c720`](https://github.com/maxevice/reviews_journal/commit/d32c720), [`249187f`](https://github.com/maxevice/reviews_journal/commit/249187f)
Перевіряв сам за критеріями [`spec.md`](../spec.md), а не за звітом агента.

## Що перевірено

| Що                                                                                              | Як                                                                    | Результат                                                                                                           |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Залежності (ADR [0006](../adr/0006-platform-node-fastify-js.md)–[0007](../adr/0007-tooling.md)) | [`package.json`](../package.json)                                     | лише `fastify`, `eslint`, `prettier`, точні версії — ✓                                                              |
| `engines`, [`.node-version`](../.node-version)                                                  | [`package.json`](../package.json)                                     | Node 26, npm ≥ 11.10.0 — ✓                                                                                          |
| Сім модулів із публічним входом (крит. 1)                                                       | [`src/modules/`](../src/modules/)                                     | ✓                                                                                                                   |
| [`scripts/git-staged.js`](../scripts/git-staged.js) — чи не зайвий                              | `Select-String … "git-staged"`                                        | спільна функція для [`check-forbidden.js`](../scripts/check-forbidden.js) і [`staged.js`](../scripts/staged.js) — ✓ |
| [`src/app.js`](../src/app.js), [`src/server.js`](../src/server.js)                              | читання коду                                                          | БД передається в `buildApp` параметром; відповідає новому правилу (див. зауваження 1)                               |
| Межі модулів (крит. 2)                                                                          | 8 навмисних імпортів + `npm run lint`                                 | 7 порушень зловлено, дозволений імпорт пропущено — ✓                                                                |
| Hooks (крит. 3–7)                                                                               | навмисні порушення: форматування, лінт, `.env`, `wip`, зламаний smoke | усі відхилено — ✓                                                                                                   |
| Старт без БД (крит. 8)                                                                          | `npm start` без `DB_PATH`, `$LASTEXITCODE`                            | код 1 — ✓                                                                                                           |
| Чисте клонування (крит. 9–11)                                                                   | клон → `npm ci` → `hooks:install` → `format:check`, `lint`, `build`   | ✓                                                                                                                   |

Спостереження: hook зупиняється на першій перевірці, що впала (спершу форматування, потім лінт), тож за один коміт видно лише одну проблему. Свідома особливість, не помилка.

## Мої зауваження й що з ними зроблено

1. **[`src/app.js`](../src/app.js) і [`src/server.js`](../src/server.js) не описано в [`docs/architecture.md`](../docs/architecture.md); правил імпорту для них немає, і імпорт [`src/app.js`](../src/app.js) із модуля лінтер не відхиляв.** Виправлено входом: абзац про точку входу — коміт [`18b55d6`](https://github.com/maxevice/reviews_journal/commit/18b55d6). Моє повідомлення агенту, дослівно:

   ```text
   Додав правила для src/app.js і src/server.js у docs/architecture.md (коміт 18b55d6). Онови перевірку меж в eslint.config.js відповідно, перевір і закоміть.
   ```

   Правила в лінтері — коміт агента [`334d633`](https://github.com/maxevice/reviews_journal/commit/334d633).

Рішення щодо обмежень, про які повідомив агент (`npm audit`, перевірка напрямків), — у [`ai/06-agent-report.md`](06-agent-report.md).
