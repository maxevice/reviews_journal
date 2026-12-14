# Аудит - Завдання 4: CI/CD і розгортання

Слід роботи з агентом - [`ai/14`](../ai/14-task-4-prompt.md), [`ai/15`](../ai/15-task-4-review.md). Вимоги - [`spec-task-4.md`](spec-task-4.md) (Т18–Т28), рішення - ADR [0023](../adr/0023-ci-github-actions.md)–[0026](../adr/0026-zero-downtime-migrations.md). Стейдж - https://reviews-journal.onrender.com.

## 1. CI справді падає на порушеннях (Т20, Т21)

Кожен PR створено від `main`, і в ньому зламано рівно одну перевірку. Hooks ловлять ці порушення локально, тож коміти й push зроблено з `--no-verify`. Це навмисний обхід hooks, від якого й захищає CI. Жоден із цих PR не змерджено.

| Перевірка (`standards/checks.md`) | Що зламано                                                      | PR                                                         | Червоний прогін                                                                                            | Упав крок                               |
| --------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| № 6 форматування                  | `const   x=1` у `src/app.js`                                    | [#6](https://github.com/maxevice/reviews_journal/pull/6)   | [49140582016](https://github.com/maxevice/reviews_journal/actions/runs/49140582016/job/151164321996?pr=6)  | Форматування (№ 6)                      |
| № 5 лінт                          | невикористана змінна в `src/app.js`                             | [#7](https://github.com/maxevice/reviews_journal/pull/7)   | [49140838209](https://github.com/maxevice/reviews_journal/actions/runs/49140838209/job/151165146048?pr=7)  | Лінт, включно з межами модулів (№ 5)    |
| № 7 тести                         | очікуване значення в `test/unit/taste.test.js`                  | [#8](https://github.com/maxevice/reviews_journal/pull/8)   | [49141033251](https://github.com/maxevice/reviews_journal/actions/runs/49141033251/job/151165749644?pr=8)  | Усі тести з покриттям (№ 7)             |
| № 8 збірка                        | `node:26.13.0-slim` у Dockerfile, а в `.node-version` - 26.13.1 | [#9](https://github.com/maxevice/reviews_journal/pull/9)   | [49141177716](https://github.com/maxevice/reviews_journal/actions/runs/49141177716/job/151166223195?pr=9)  | Збірка (№ 8)                            |
| № 4 повідомлення коміту           | коміт `add stuff`                                               | [#10](https://github.com/maxevice/reviews_journal/pull/10) | [49141298386](https://github.com/maxevice/reviews_journal/actions/runs/49141298386/job/151166621460?pr=10) | Повідомлення кожного коміту (№ 4)       |
| № 3 заборонені файли              | `.env` додано в одному коміті й видалено в наступному           | [#11](https://github.com/maxevice/reviews_journal/pull/11) | [49141468421](https://github.com/maxevice/reviews_journal/actions/runs/49141468421/job/151167157689?pr=11) | Заборонені файли в кожному коміті (№ 3) |

У кожному прогоні кроки до зламаного зелені, а впав саме той, який ламали.

Не ламав окремо:

- `npm audit` (№ 9): щоб зламати його чесно, довелося б ставити вразливу залежність. Крок зелений у кожному прогоні;
- `docker build`: зламаний Dockerfile (розбіжність версії) раніше ловить `npm run build`.

**Мердж заблоковано.** Правила гілки `main` - https://github.com/maxevice/reviews_journal/rules: лише PR, обов'язкова перевірка `ci`, без обходу (зокрема для власника), force push заборонено. На брудних PR кнопка Merge неактивна; [#6](https://github.com/maxevice/reviews_journal/pull/6) лишається відкритим як живий доказ.

**Прямий push у `main` відхилено:**

```text
remote: error: GH013: Repository rule violations found for refs/heads/main.
remote: Review all repository rules at https://github.com/maxevice/reviews_journal/rules?ref=refs%2Fheads%2Fmain
remote:
remote: - Changes must be made through a pull request.
remote:
remote: - Required status check "ci" is expected.
remote:
To https://github.com/maxevice/reviews_journal.git
 ! [remote rejected] main -> main (push declined due to repository rule violations)
```

**Зелені прогони для порівняння:**

- PR [#5](https://github.com/maxevice/reviews_journal/pull/5) (Завдання 4) - [49138868222](https://github.com/maxevice/reviews_journal/actions/runs/49138868222);
- `main` після мерджу #5 - [49140262097](https://github.com/maxevice/reviews_journal/actions/runs/49140262097).

## 2. CD розгортає стейдж (Т22, Т23, Т24, Т28)

**Т22, Т24: стейдж оновлюється сам.** PR [#12](https://github.com/maxevice/reviews_journal/pull/12) (адреса стейджу в README): прогін PR - [49143365060](https://github.com/maxevice/reviews_journal/actions/runs/49143365060/job/151173202578?pr=12). Після мерджу CI пройшов на `main` - [49143517556](https://github.com/maxevice/reviews_journal/actions/runs/49143517556), і Render без ручних дій розгорнув цей коміт:

```text
> git rev-parse HEAD
ff6349ad0f3f0130e6afae11649ed9edeb459f58
> curl.exe -s https://reviews-journal.onrender.com/version
{"sha":"ff6349ad0f3f0130e6afae11649ed9edeb459f58"}
```

До цього, після першого деплою (мердж #5), `/version` повертав `bd7de03faedf4cf5a1d8eaa66655fde5482b0e58`. Отже, `RENDER_GIT_COMMIT` доходить до контейнера.

**Т23: стейдж доступний з інтернету.**

```text
> curl.exe -s https://reviews-journal.onrender.com/health
{"status":"ok"}
```

**Т28: нова версія не отримує трафік, поки не готова.** У Render прибрав `DB_PATH` і запустив деплой. Новий контейнер не стартував, деплой - Failed:

```text
==> Deploying...
Startup failed: DB_PATH is not set
==> Exited with status 1
==> Instance srv-dcfdi4o473hc73aah1og-tjdbp restarted
Startup failed: DB_PATH is not set
```

Поки деплой падав і після цього, `/health` відповідав `{"status":"ok"}`, а `/version` - як і раніше, `bd7de03…`: трафік лишився на старій версії. Потім повернув `DB_PATH`, і деплой пройшов.

**Т25.** У [`ci.yml`](../.github/workflows/ci.yml) немає секретів БД і кроків SSH. Міграції структури виконуються під час старту контейнера (`CMD ["node", "src/server.js"]`), тим самим механізмом, що й локально.
