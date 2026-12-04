# Architecture Decision Records

Формат — MADR: Status, Context and Problem Statement, Decision Drivers, Considered Options (з плюсами й мінусами кожного), Decision Outcome, Consequences (добрі, погані, нейтральні). Розділ Context описує факти про продукт і обставини без оцінок і без порівняння варіантів.

| №    | Рішення                                  | Status                                         |
| ---- | ---------------------------------------- | ---------------------------------------------- |
| 0001 | Моноліт з однією БД                      | Accepted                                       |
| 0002 | Вертикальні слайси з шарами всередині    | Accepted                                       |
| 0003 | Комунікація модулів через публічний вхід | Accepted                                       |
| 0004 | Чиста логіка профілю смаку               | Accepted                                       |
| 0005 | База даних: SQLite                       | Accepted                                       |
| 0006 | Платформа: Node.js, Fastify, JavaScript  | Accepted                                       |
| 0007 | Інструменти розробки                     | Accepted                                       |
| 0008 | Перерахунок агрегатів і профілю          | Accepted (good enough, перегляд після вимірів) |
| 0009 | Сторінки й дані з кількох модулів        | Accepted                                       |
| 0010 | Зберігання оцінок                        | Accepted                                       |
| 0011 | Гібридний каталог тайтлів                | Accepted                                       |
| 0012 | Фабрики + AsyncLocalStorage              | Accepted                                       |
