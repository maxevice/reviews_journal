# 12 — постановка задачі: Завдання 3

Мій промпт агенту, дослівно:

```markdown
Завдання 3 - тестування, за spec.md (Т8–Т13, Т16, Т17) і ADR 0022. Тести з кореня test/ розклади по unit, integration і e2e.
Після першого прогону Stryker розбери мутантів, що вижили або без покриття, в ai/task-3-mutation-draft.md: реальна прогалина, еквівалентний чи прийнятний, і чому. Тести під них поки не пиши - спершу я перегляну класифікацію.
Питання й суперечності записуй в ai/task-3-questions.md, рішення, яких немає в документах, - в ai/task-3-decisions.md. README онови, DEFENSE не пиши, коміти невеликі.
У кінці звіт: які критерії якими тестами закриті й чи все проходить; перший прогін Stryker (score, скільки вижило й без покриття, скільки тривав); що показав npm audit після встановлення Stryker; де відійшов від документів; відкриті питання.
```

**Вхід перед Завданням 3:** spec Завдання 2 перенесено в `docs/spec-task-2.md`, нова `spec.md` з критеріями Т8–Т17, ADR 0022 (Stryker з tap-runner) і правило залежностей у `CLAUDE.md`, усі тести в pre-push (`standards/checks.md`) — [`c634cdf`](https://github.com/maxevice/reviews_journal/commit/c634cdf), [`6461f7e`](https://github.com/maxevice/reviews_journal/commit/6461f7e), [`a957f6d`](https://github.com/maxevice/reviews_journal/commit/a957f6d), [`4f45fe4`](https://github.com/maxevice/reviews_journal/commit/4f45fe4).
