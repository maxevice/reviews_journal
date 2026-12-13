// Публічний вхід модуля `shared`: конфіг, логер і контекст запиту, підключення до БД,
// помилки, шкала оцінок (docs/architecture.md).
export { loadConfig } from "./config.js";
export {
  openDatabase,
  migrateDatabase,
  buildIndexes,
  updateData,
  createDb,
  sql,
} from "./db.js";
export {
  ctx,
  runInRequestContext,
  runInProcessContext,
  genRequestId,
  createRequestLogger,
} from "./context.js";
export {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  BadGatewayError,
  ServiceUnavailableError,
  errorHandler,
  frameworkErrorHandler,
  notFoundHandler,
} from "./errors.js";
export {
  SCORE_SCHEMA,
  toHalfPoints,
  fromHalfPoints,
  averageFromHalfPoints,
} from "./scores.js";
export { systemClock } from "./clock.js";
