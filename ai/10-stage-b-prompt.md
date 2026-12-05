# 10 — постановка задачі: етап B (Завдання 2)

Мій промпт агенту, дослівно:

```markdown
# Етап B: заміна статичних даних на SQLite

Реалізуй етап B за `spec.md`, `docs/` і ADR 0012–0021. Документи не змінюй; прогалини й суперечності - в `ai/stage-b-questions.md`, якщо блокують - зупинись і спитай. Рішення, яких немає в документах, - коротко в `ai/stage-b-decisions.md`.

Оновлюй README і `.env.example`; `DEFENSE.md` не пиши. Невеликі коміти в `feature/task-2-scenarios`; усі тести (зокрема Т6), lint, format і build зелені.

Звіт наприкінці: таблиця «критерій → тести → статус»; `git diff --stat 3b0044c..HEAD -- test/api/` з поясненням змін; відхилення від документів; відкриті питання.
```

**Вхід перед етапом B:** ADR 0013–0021 ([`f14ad98`](https://github.com/maxevice/reviews_journal/commit/f14ad98)), рішення з відкритих питань і правило Т3 ([`459799d`](https://github.com/maxevice/reviews_journal/commit/459799d)), tagged template `sql` і `LOG_LEVEL` ([`e94ab61`](https://github.com/maxevice/reviews_journal/commit/e94ab61)).
