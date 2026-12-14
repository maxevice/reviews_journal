# CPU-профіль: Н4. Окремі ендпоінти (`endpoints`)

Згенеровано `npm run profile` (spec, Т33; ADR 0027). Власний час (self time) — час семплів, коли функція була на вершині стека; простій циклу подій `(idle)` не входить у перелік.

- Коміт (`GET /version`): `cf21036324f905c5947d3c12e2abe10c6f9296ec`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Сценарій: групи title, profile, ranking, draft, edit, publish, own, login по черзі в одному процесі, прогрів 5 с, вимір 15 с на групу; профіль охоплює весь процес, від старту до завершення
- Тривалість профілю: 186.1 с, з них простій 33.2 с

| #   | Функція               | Де                                          | Власний час, мс | Частка профілю |
| --- | --------------------- | ------------------------------------------- | --------------- | -------------- |
| 1   | `execute`             | `src/modules/shared/db.js:292:19`           | 81193           | 43.6%          |
| 2   | `control`             | `src/modules/shared/db.js:322:19`           | 15963           | 8.6%           |
| 3   | `plain`               | `src/modules/shared/db.js:271:15`           | 10829           | 5.8%           |
| 4   | `execInTransaction`   | `src/modules/shared/db.js:168:27`           | 8662            | 4.7%           |
| 5   | `writeUtf8String`     | —                                           | 6574            | 3.5%           |
| 6   | `serialize`           | `node_modules/fastify/lib/reply.js:1085:20` | 3249            | 1.7%           |
| 7   | `sql`                 | `src/modules/shared/db.js:34:20`            | 1936            | 1.0%           |
| 8   | `(program)`           | —                                           | 1329            | 0.7%           |
| 9   | `presentReview`       | `src/modules/reviews/present.js:4:30`       | 1250            | 0.7%           |
| 10  | `(garbage collector)` | —                                           | 1068            | 0.6%           |
| 11  | `ranks`               | `src/modules/taste/profile.js:10:22`        | 999             | 0.5%           |
| 12  | `(anonymous)`         | —                                           | 851             | 0.5%           |
| 13  | `prepare`             | `src/modules/shared/db.js:283:19`           | 430             | 0.2%           |
| 14  | `computeTasteProfile` | `src/modules/taste/profile.js:60:36`        | 409             | 0.2%           |
| 15  | `aspectsOf`           | `src/modules/reviews/repository.js:113:21`  | 390             | 0.2%           |
