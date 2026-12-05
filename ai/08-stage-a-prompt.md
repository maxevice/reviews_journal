# 08 — постановка задачі: етап A (Завдання 2)

Мій промпт агенту, дослівно (Claude Code, гілка `feature/task-2-scenarios`):

```markdown
# Етап A: HTTP API на статичних даних

Прочитай `spec.md`, усе в `docs/` і `adr/`. Це джерело правди: не змінюй ці файли й не додавай ендпоінтів, полів чи кодів, яких там немає. Суперечність або прогалину не вирішуй мовчки: запиши в `ai/stage-a-questions.md` і обери найпростіший варіант; якщо блокує — спитай.

**Що зробити:** усі ендпоінти з `docs/api.md` на статичних репозиторіях у пам'яті, без SQL і SQLite (це етап B). Інтерфейс репозиторіїв такий, щоб етап B замінив лише їх.

**Окремо для етапу A:**

- фейковий адаптер джерела: статичні результати пошуку + режим збою для тестів;
- початкові дані: кілька користувачів, тайтли всіх типів, опубліковані рев'ю з аспектами, хоча б одна чернетка;
- реалізація репозиторіїв обирається в одній точці, щоб ті самі тести пішли на етапі B.

**Тести:** `fastify.inject`, щонайменше один на кожен критерій з розділу 6 `spec.md`, з номером критерію в назві. Т6 — пропущений тест із поясненням. Усе має проходити.

**Робота:** гілка `feature/task-2-scenarios`, невеликі коміти. Рішення, яких немає в документах, записуй коротко в `ai/stage-a-decisions.md`.

**Звіт наприкінці:** критерій → тест → статус; відхилення від документів і чому; відкриті питання; що доведеться змінити на етапі B.
```

**Вхід, на який посилається промпт:** [`spec.md`](../spec.md) (перша версія — [`5edf2e6`](https://github.com/maxevice/reviews_journal/commit/5edf2e6)), [`docs/`](../docs/) ([`6e190f8`](https://github.com/maxevice/reviews_journal/commit/6e190f8), [`519c21f`](https://github.com/maxevice/reviews_journal/commit/519c21f), [`c2c7c61`](https://github.com/maxevice/reviews_journal/commit/c2c7c61), [`6783b42`](https://github.com/maxevice/reviews_journal/commit/6783b42), [`d6b1971`](https://github.com/maxevice/reviews_journal/commit/d6b1971)), [`adr/0012`](../adr/0012-dependency-management.md) ([`8995cca`](https://github.com/maxevice/reviews_journal/commit/8995cca), [`789e11d`](https://github.com/maxevice/reviews_journal/commit/789e11d)).
