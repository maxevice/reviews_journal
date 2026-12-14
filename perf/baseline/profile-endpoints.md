# CPU-профіль: Н4. Окремі ендпоінти (`endpoints`)

Згенеровано `npm run profile` (spec, Т33; ADR 0027). Власний час (self time) — час семплів, коли функція була на вершині стека; простій циклу подій `(idle)` не входить у перелік.

- Коміт (`GET /version`): `e8ae9b3ad4b041c425b97006594ef0c62950fa9e`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Сценарій: групи title, profile, ranking, draft, edit, publish, own, login по черзі в одному процесі, прогрів 5 с, вимір 15 с на групу; профіль охоплює весь процес, від старту до завершення
- Тривалість профілю: 178.9 с, з них простій 26.0 с

| #   | Функція               | Де                                          | Власний час, мс | Частка профілю |
| --- | --------------------- | ------------------------------------------- | --------------- | -------------- |
| 1   | `execute`             | `src/modules/shared/db.js:292:19`           | 93531           | 52.3%          |
| 2   | `plain`               | `src/modules/shared/db.js:271:15`           | 10238           | 5.7%           |
| 3   | `control`             | `src/modules/shared/db.js:322:19`           | 7812            | 4.4%           |
| 4   | `writeUtf8String`     | —                                           | 7729            | 4.3%           |
| 5   | `serialize`           | `node_modules/fastify/lib/reply.js:1085:20` | 3300            | 1.8%           |
| 6   | `sql`                 | `src/modules/shared/db.js:34:20`            | 2162            | 1.2%           |
| 7   | `(program)`           | —                                           | 1647            | 0.9%           |
| 8   | `presentReview`       | `src/modules/reviews/present.js:4:30`       | 1310            | 0.7%           |
| 9   | `(garbage collector)` | —                                           | 1195            | 0.7%           |
| 10  | `(anonymous)`         | —                                           | 953             | 0.5%           |
| 11  | `ranks`               | `src/modules/taste/profile.js:10:22`        | 855             | 0.5%           |
| 12  | `aspectsOf`           | `src/modules/reviews/repository.js:63:21`   | 564             | 0.3%           |
| 13  | `prepare`             | `src/modules/shared/db.js:283:19`           | 511             | 0.3%           |
| 14  | `(anonymous)`         | `src/modules/shared/db.js:37:18`            | 479             | 0.3%           |
| 15  | `RegExp: \s+`         | —                                           | 433             | 0.2%           |
