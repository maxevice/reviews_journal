// Публічний вхід модуля `reviews`: рев'ю, оцінки аспектів, повторний перегляд; власна копія тайтлів,
// довідник аспектів (docs/architecture.md).
// Інші модулі імпортують `reviews` лише через цей файл (ADR 0003).
export { createReviewsRepository } from "./repository.js";
export { createReviewsService } from "./service.js";
export { reviewsRoutes } from "./routes.js";
export { presentReview } from "./present.js";
export { SEED_REVIEWS } from "./seed.js";
