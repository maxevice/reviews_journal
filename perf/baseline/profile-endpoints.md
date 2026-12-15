# CPU-профіль: Н4. Окремі ендпоінти (`endpoints`)

Згенеровано `npm run profile` (spec, Т33; ADR 0027). Власний час (self time) — час семплів, коли функція була на вершині стека; простій циклу подій `(idle)` не входить у перелік.

- Коміт (`GET /version`): `32ee2b7c06c06666894eb649b7c4ebb35eb95a7a`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Сценарій: групи title, profile, ranking, draft, edit, publish, own, login по черзі в одному процесі, прогрів 5 с, вимір 15 с на групу; профіль охоплює весь процес, від старту до завершення
- Тривалість профілю: 194.5 с, з них простій 33.6 с

| #   | Функція               | Де                                          | Власний час, мс | Частка профілю |
| --- | --------------------- | ------------------------------------------- | --------------- | -------------- |
| 1   | `execute`             | `src/modules/shared/db.js:292:19`           | 102033          | 52.4%          |
| 2   | `plain`               | `src/modules/shared/db.js:271:15`           | 10719           | 5.5%           |
| 3   | `control`             | `src/modules/shared/db.js:322:19`           | 7551            | 3.9%           |
| 4   | `writeUtf8String`     | —                                           | 6862            | 3.5%           |
| 5   | `serialize`           | `node_modules/fastify/lib/reply.js:1085:20` | 3165            | 1.6%           |
| 6   | `sql`                 | `src/modules/shared/db.js:34:20`            | 2084            | 1.1%           |
| 7   | `(program)`           | —                                           | 1640            | 0.8%           |
| 8   | `presentReview`       | `src/modules/reviews/present.js:4:30`       | 1282            | 0.7%           |
| 9   | `(garbage collector)` | —                                           | 1134            | 0.6%           |
| 10  | `(anonymous)`         | —                                           | 893             | 0.5%           |
| 11  | `ranks`               | `src/modules/taste/profile.js:10:22`        | 883             | 0.5%           |
| 12  | `prepare`             | `src/modules/shared/db.js:283:19`           | 486             | 0.2%           |
| 13  | `stringify`           | `node_modules/pino/lib/tools.js:375:20`     | 463             | 0.2%           |
| 14  | `(anonymous)`         | `src/modules/shared/db.js:37:18`            | 403             | 0.2%           |
| 15  | `authenticate`        | `src/modules/users/service.js:111:23`       | 400             | 0.2%           |
