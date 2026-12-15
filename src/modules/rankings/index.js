// Публічний вхід модуля `rankings`: список тайтлів за аспектом — сервіс (маршрут списку — у `pages`),
// SQL-сховище агрегатів; логіка й контракт — бібліотека `@reviews-journal/rankings`
// (docs/architecture.md, ADR 0029). Інші модулі імпортують `rankings` лише через цей файл (ADR 0003).
export { DEFAULT_LIMIT, MAX_LIMIT } from "@reviews-journal/rankings";
export { createRankingsRepository } from "./repository.js";
export { createRankingsService } from "./service.js";
