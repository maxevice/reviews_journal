const DEFAULT_PORT = 3000;
const DEFAULT_HOST = "127.0.0.1";

/**
 * Читає конфігурацію зі змінних середовища.
 * Без `DB_PATH` застосунок не стартує (spec, критерій 8).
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

  return { dbPath, port, host: env.HOST || DEFAULT_HOST };
}
