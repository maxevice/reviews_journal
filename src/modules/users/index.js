// Публічний вхід модуля `users`: акаунти, вхід, ім'я (docs/architecture.md).
// Інші модулі імпортують `users` лише через цей файл (ADR 0003).
export { createUsersRepository } from "./repository.js";
export { createUsersService, RESERVED_NAMES } from "./service.js";
export { usersRoutes, createAuthenticate } from "./routes.js";
export { SEED_USERS } from "./seed.js";
