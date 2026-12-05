// Публічний вхід модуля `rankings`: список тайтлів за аспектом (docs/architecture.md).
// Інші модулі імпортують `rankings` лише через цей файл (ADR 0003).
export { createRankingsService, DEFAULT_LIMIT, MAX_LIMIT } from "./service.js";
