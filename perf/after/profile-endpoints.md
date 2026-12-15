# CPU-профіль: Н4. Окремі ендпоінти (`endpoints`)

Згенеровано `npm run profile` (spec, Т33; ADR 0027). Власний час (self time) — час семплів, коли функція була на вершині стека; простій циклу подій `(idle)` не входить у перелік.

- Коміт (`GET /version`): `8a38dded51e28ede71f3fe7a8d268150303f539a`
- Node v26.13.1; 13th Gen Intel(R) Core(TM) i5-13420H, ядер: 12
- Дані: 2000 користувачів, 20000 тайтлів, 200000 рев'ю, 1306737 оцінок аспектів
- Сценарій: групи title, profile, ranking, draft, edit, publish, own, login по черзі в одному процесі, прогрів 5 с, вимір 15 с на групу; профіль охоплює весь процес, від старту до завершення
- Тривалість профілю: 176.7 с, з них простій 33.4 с

| #   | Функція               | Де                                          | Власний час, мс | Частка профілю |
| --- | --------------------- | ------------------------------------------- | --------------- | -------------- |
| 1   | `execute`             | `src/modules/shared/db.js:295:19`           | 72564           | 41.1%          |
| 2   | `control`             | `src/modules/shared/db.js:325:19`           | 16492           | 9.3%           |
| 3   | `plain`               | `src/modules/shared/db.js:274:15`           | 12367           | 7.0%           |
| 4   | `writeUtf8String`     | —                                           | 9151            | 5.2%           |
| 5   | `serialize`           | `node_modules/fastify/lib/reply.js:1085:20` | 3705            | 2.1%           |
| 6   | `sql`                 | `src/modules/shared/db.js:34:20`            | 2102            | 1.2%           |
| 7   | `(garbage collector)` | —                                           | 1407            | 0.8%           |
| 8   | `(program)`           | —                                           | 1352            | 0.8%           |
| 9   | `presentReview`       | `src/modules/reviews/present.js:4:30`       | 1334            | 0.8%           |
| 10  | `ranks`               | `src/modules/taste/profile.js:10:22`        | 1036            | 0.6%           |
| 11  | `(anonymous)`         | —                                           | 759             | 0.4%           |
| 12  | `writeString`         | —                                           | 504             | 0.3%           |
| 13  | `prepare`             | `src/modules/shared/db.js:286:19`           | 503             | 0.3%           |
| 14  | `aspectsOf`           | `src/modules/reviews/repository.js:113:21`  | 495             | 0.3%           |
| 15  | `Hash`                | `node:internal/crypto/hash:105:14`          | 475             | 0.3%           |
