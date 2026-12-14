# Architecture Decision Records

Формат — MADR: Status, Context and Problem Statement, Decision Drivers, Considered Options (з плюсами й мінусами кожного), Decision Outcome, Consequences (добрі, погані, нейтральні). Розділ Context описує факти про продукт і обставини без оцінок і без порівняння варіантів.

| №    | Рішення                                      | Status                                       |
| ---- | -------------------------------------------- | -------------------------------------------- |
| 0001 | Моноліт з однією БД                          | Accepted                                     |
| 0002 | Вертикальні слайси з шарами всередині        | Accepted                                     |
| 0003 | Комунікація модулів через публічний вхід     | Accepted                                     |
| 0004 | Чиста логіка профілю смаку                   | Accepted                                     |
| 0005 | База даних: SQLite                           | Accepted                                     |
| 0006 | Платформа: Node.js, Fastify, JavaScript      | Accepted                                     |
| 0007 | Інструменти розробки                         | Accepted                                     |
| 0008 | Перерахунок агрегатів і профілю              | Superseded by 0028 для списку                |
| 0009 | Сторінки й дані з кількох модулів            | Accepted                                     |
| 0010 | Зберігання оцінок                            | Accepted                                     |
| 0011 | Гібридний каталог тайтлів                    | Accepted                                     |
| 0012 | Фабрики + AsyncLocalStorage                  | Accepted                                     |
| 0013 | Доступ до БД: сирий SQL через node:sqlite    | Accepted                                     |
| 0014 | Міграції схеми                               | Accepted                                     |
| 0015 | Репозиторії в пам'яті замінюються SQLite     | Accepted                                     |
| 0016 | Автентифікація: паролі й токени сесій        | Accepted                                     |
| 0017 | Повторні й одночасні запити                  | Accepted                                     |
| 0018 | Зовнішнє джерело: адаптер, таймаут і повтори | Accepted                                     |
| 0019 | Валідація вхідних даних                      | Accepted                                     |
| 0020 | Ідентифікатори: INTEGER                      | Accepted                                     |
| 0021 | Видалення рев'ю назавжди                     | Accepted                                     |
| 0022 | Мутаційне тестування: Stryker з tap-runner   | Accepted                                     |
| 0023 | CI: GitHub Actions                           | Accepted                                     |
| 0024 | Пакування: Docker-образ                      | Accepted                                     |
| 0025 | Стейдж на Render і розгортання з main        | Accepted (good enough, перегляд після проду) |
| 0026 | Міграції без простою                         | Accepted (good enough)                       |
| 0027 | Навантажувальний тест і профілювання         | Accepted                                     |
| 0028 | Збережені агрегати списку за аспектом        | Accepted                                     |
| 0029 | Бібліотека rankings: межа модуля             | Accepted                                     |
| 0030 | Бібліотека rankings: залежності через порти  | Accepted                                     |
| 0031 | TypeScript для бібліотеки rankings           | Accepted                                     |
