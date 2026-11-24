import { DatabaseSync } from "node:sqlite";

// Таймаут очікування блокування задано явно: за замовчуванням він нульовий,
// а під час оновлення дві версії застосунку ділять один файл БД (ADR 0005).
const BUSY_TIMEOUT_MS = 5000;

/**
 * Відкриває БД і одразу перевіряє її простим запитом,
 * щоб застосунок не стартував зламаним (ADR 0005).
 */
export function openDatabase(path) {
  const db = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS });
  try {
    const row = db.prepare("SELECT 1 AS ok").get();
    if (row?.ok !== 1) {
      throw new Error("SELECT 1 returned an unexpected result");
    }
  } catch (err) {
    db.close();
    throw new Error(`Database check failed for "${path}": ${err.message}`, {
      cause: err,
    });
  }
  return db;
}
