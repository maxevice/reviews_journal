# 14 - постановка задачі: Завдання 4

Мій промпт агенту, дослівно:

```markdown
Завдання 4 - CI/CD, за spec.md (Т18–Т20, Т24–Т27) і ADR 0023–0026. Т21–Т23 і Т28 - налаштування GitHub і Render, їх роблю сам, тобі нічого там не чіпати й нічого не пушити.
Індекси з migrations/0001-init.sql переносяться в окремий крок - це виняток, описаний в ADR 0026, інші застосовані міграції не редагуй.
Питання й суперечності записуй в ai/task-4-questions.md, рішення, яких немає в документах, - в ai/task-4-decisions.md. README онови, DEFENSE не пиши, коміти невеликі.
У кінці звіт: які критерії чим закриті й чи все проходить локально; чи вдалося зібрати образ docker build і запустити контейнер; назва job CI для правил гілки; що мені налаштувати в Render (змінні, health check); де відійшов від документів; відкриті питання.
```

**Вхід перед Завданням 4:** spec Завдання 3 перенесено в `docs/spec-task-3.md`, нова `spec.md` з критеріями Т18–Т28, ADR 0023–0026 (CI, образ, стейдж на Render, міграції без простою), CI і політика мерджа в `standards/checks.md`, `/version`, порядок старту й розгортання в `docs/` - [`4131bb6`](https://github.com/maxevice/reviews_journal/commit/4131bb6), [`7c95ad8`](https://github.com/maxevice/reviews_journal/commit/7c95ad8), [`293238b`](https://github.com/maxevice/reviews_journal/commit/293238b), [`57fcaa9`](https://github.com/maxevice/reviews_journal/commit/57fcaa9), [`16dc33d`](https://github.com/maxevice/reviews_journal/commit/16dc33d), [`71a0cc6`](https://github.com/maxevice/reviews_journal/commit/71a0cc6).
