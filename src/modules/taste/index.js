// Публічний вхід модуля `taste`: профіль смаку; чиста логіка без HTTP і БД (ADR 0004) (docs/architecture.md).
// Інші модулі імпортують `taste` лише через цей файл (ADR 0003).
export { computeTasteProfile, spearman, ranks, explain } from "./profile.js";
export { createTasteService } from "./service.js";
