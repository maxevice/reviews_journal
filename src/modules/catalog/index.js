// Публічний вхід модуля `catalog`: тайтли, жанри, адаптер зовнішнього джерела (docs/architecture.md).
// Інші модулі імпортують `catalog` лише через цей файл (ADR 0003).
export { createCatalogMemoryRepository } from "./repository.memory.js";
export { createCatalogService, presentTitle, TITLE_TYPES } from "./service.js";
export { catalogRoutes } from "./routes.js";
export {
  createFakeSource,
  FAKE_SOURCE,
  FAKE_SOURCE_TITLES,
} from "./source.fake.js";
export { SEED_TITLES } from "./seed.js";
