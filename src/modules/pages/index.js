// Публічний вхід модуля `pages`: складені сторінки; лише викликає інші модулі, нічого не зберігає (ADR 0009) (docs/architecture.md).
// Інші модулі імпортують `pages` лише через цей файл (ADR 0003).
export { createPagesService } from "./service.js";
export { pagesRoutes } from "./routes.js";
