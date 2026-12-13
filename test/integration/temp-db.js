// Т9: інтеграційні тести працюють зі справжнім файлом БД, а не з `:memory:`.
// Кожен файл тестів отримує власну тимчасову папку; кожен тест — власний файл у ній.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before } from "node:test";
import {
  createDb,
  openDatabase,
  runInProcessContext,
} from "../../src/modules/shared/index.js";
import { createTestStorage, migrateAll } from "../helpers.js";

/**
 * Тимчасова папка на час файлу тестів. `file(name)` — шлях до нового файлу БД у ній.
 * Викликати на верхньому рівні файлу тестів (реєструє `before`/`after`).
 */
export function useTempDir(prefix) {
  let dir;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), `reviews-journal-${prefix}-`));
  });
  after(async () => {
    // Якщо --test-name-pattern відфільтрував усі тести файлу, before не виконувався.
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  return {
    file: (name) => path.join(dir, name),
  };
}

/**
 * Відкриває файл і проходить усі кроки змін БД, як src/server.js на старті (ADR 0026),
 * і повертає тестову обгортку (docs/architecture.md).
 */
export async function openMigratedFile(file, options) {
  const database = await migrateAll(openDatabase(file, options));
  return createTestStorage(createDb(database));
}

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/** Виконує `fn` у контексті процесу, як старт застосунку: обгортка БД логує через `ctx()`. */
export function inProcessContext(fn) {
  return runInProcessContext("test", silentLogger, fn);
}
