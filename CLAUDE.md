# Інструкції для агента

Перед роботою прочитай:
@spec.md
@docs/architecture.md
@standards/definition-of-done.md
@standards/checks.md

ADR — у папці adr/; читай потрібний ADR перед рішенням, якого він стосується.

Правила:

- Реалізуй лише поточний етап за критеріями прийняття spec.md, нічого поза ними.
- Не змінюй spec.md, adr/, standards/, docs/. Якщо щось неясно, суперечить одне одному або потребує нового рішення — зупинись і запитай.
- Залежності — лише названі в ADR [0006](adr/0006-platform-node-fastify-js.md) і [0007](adr/0007-tooling.md).
- Не імпортуй в обхід публічного входу модуля (docs/architecture.md).
- Повідомлення комітів — conventional commits; працюй у поточній feature-гілці, не в main.
- Автор працює на Windows: логіка скриптів на Node, переноси рядків LF.
