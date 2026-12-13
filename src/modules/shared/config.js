const DEFAULT_PORT = 3000;
const DEFAULT_HOST = "127.0.0.1";
// Рівні pino; `debug` показує рядки обгортки БД (ADR 0012).
const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
];
const DEFAULT_LOG_LEVEL = "info";
// SHA для `GET /version`, коли платформа його не передала (локально; docs/api.md).
const UNKNOWN_SHA = "unknown";

/**
 * Читає конфігурацію зі змінних середовища.
 * Без `DB_PATH` застосунок не стартує (spec, критерій 8).
 * `SEED=1` — явний прапорець початкових даних (тестові користувачі з відомими паролями);
 * за замовчуванням вимкнено (docs/architecture.md).
 * `LOG_LEVEL` — рівень логу, за замовчуванням `info` (ADR 0012).
 * `RENDER_GIT_COMMIT` — SHA запущеного коміту, який передає Render; без неї `"unknown"`
 * (ADR 0025; docs/api.md).
 */
export function loadConfig(env = process.env) {
  const dbPath = env.DB_PATH?.trim();
  if (!dbPath) {
    throw new Error("DB_PATH is not set");
  }

  const port =
    env.PORT === undefined || env.PORT === "" ? DEFAULT_PORT : Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(
      `PORT must be an integer from 0 to 65535, got "${env.PORT}"`,
    );
  }

  const seedFlag = env.SEED ?? "";
  if (!["", "0", "1"].includes(seedFlag)) {
    throw new Error(`SEED must be 0 or 1, got "${env.SEED}"`);
  }

  const logLevel = env.LOG_LEVEL || DEFAULT_LOG_LEVEL;
  if (!LOG_LEVELS.includes(logLevel)) {
    throw new Error(
      `LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}, got "${env.LOG_LEVEL}"`,
    );
  }

  return {
    dbPath,
    port,
    host: env.HOST || DEFAULT_HOST,
    seed: seedFlag === "1",
    logLevel,
    sha: env.RENDER_GIT_COMMIT?.trim() || UNKNOWN_SHA,
  };
}
