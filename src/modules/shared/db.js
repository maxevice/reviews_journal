// Підключення до SQLite, міграції й обгортка, через яку йде кожен запит (ADR 0005, 0012–0014).
// `node:sqlite` імпортують лише цей файл і репозиторії (docs/architecture.md).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { ctx } from "./context.js";
import { ServiceUnavailableError } from "./errors.js";

// Таймаут очікування блокування: під час оновлення дві версії застосунку
// ділять один файл БД (ADR 0005; docs/er.md).
const BUSY_TIMEOUT_MS = 5000;

const MIGRATIONS_DIR = new URL("../../../migrations/", import.meta.url);
const INDEXES_DIR = new URL("indexes/", MIGRATIONS_DIR);
const DATA_DIR = new URL("data/", MIGRATIONS_DIR);
const MIGRATION_FILE = /^(\d{4})-[a-z0-9-]+\.sql$/;
// Оновлення даних виконується пакетами, доки пакет щось змінює; файл, що й після стількох
// пакетів змінює рядки, вважається неідемпотентним — помилка кроку (ADR 0026).
const MAX_DATA_BATCHES = 1000;

const FRAGMENT = Symbol("sql");

/**
 * Tagged template для запитів (ADR 0013): текст стає підготовленим запитом із `?`,
 * кожне `${…}` — параметром. Значення ніколи не вклеюються в текст.
 * `${…}` з іншим `sql`-фрагментом вставляє його текст і параметри — так спільний
 * перелік колонок пишеться один раз, без склеювання рядків.
 * Пробіли й переноси рядків у тексті стискаються: так запит у лозі — один рядок.
 * @returns {{ text: string, params: unknown[] }}
 */
export function sql(strings, ...values) {
  let text = strings[0];
  const params = [];
  values.forEach((value, i) => {
    if (value?.[FRAGMENT]) {
      text += value.text;
      params.push(...value.params);
    } else {
      text += "?";
      params.push(value);
    }
    text += strings[i + 1];
  });
  return {
    [FRAGMENT]: true,
    text: text.replace(/\s+/g, " ").trim(),
    params,
  };
}

/**
 * Функції, яких бракує SQLite (ADR 0013), — реєструються на кожному з'єднанні.
 * `unicode_lower`: вбудована `lower()` зводить до нижнього регістру лише латиницю,
 * тож порівняння назв без урахування регістру (docs/er.md) йде через `toLowerCase`.
 * @param {DatabaseSync} db
 */
function registerFunctions(db) {
  db.function("unicode_lower", { deterministic: true }, (value) =>
    typeof value === "string" ? value.toLowerCase() : value,
  );
}

/**
 * Відкриває БД, вмикає прагми з docs/er.md, реєструє власні функції й перевіряє
 * її простим запитом, щоб застосунок не стартував зламаним (ADR 0005).
 * @param {string} path шлях до файлу або `:memory:`
 * @param {{ busyTimeoutMs?: number }} [options]
 */
export function openDatabase(path, { busyTimeoutMs = BUSY_TIMEOUT_MS } = {}) {
  const db = new DatabaseSync(path, { timeout: busyTimeoutMs });
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      -- Кеш сторінок 64 МБ (від'ємне — у КіБ): з типовим ~2 МБ індекс списку за аспектом
      -- не вміщується, і сторінки читаються системними викликами (docs/er.md; ADR 0028).
      PRAGMA cache_size = -65536;
    `);
    registerFunctions(db);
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

/** Міграції з `migrations/`: `[{ version, name, text }]` за зростанням номера. */
function readMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => MIGRATION_FILE.test(name))
    .sort()
    .map((name, index) => {
      const version = Number(MIGRATION_FILE.exec(name)[1]);
      if (version !== index + 1) {
        throw new Error(`Migration ${name}: expected number ${index + 1}`);
      }
      return {
        version,
        name,
        text: readFileSync(new URL(name, MIGRATIONS_DIR), "utf8"),
      };
    });
}

/**
 * Застосовує бракуючі міграції (ADR 0014): кожну у своїй транзакції разом зі збільшенням
 * `PRAGMA user_version`. Схема, новіша за код, — помилка старту.
 * @returns {string[]} назви застосованих міграцій
 */
export function migrateDatabase(db) {
  const migrations = readMigrations();
  const latest = migrations.length;
  const current = db.prepare("PRAGMA user_version").get().user_version;
  if (current > latest) {
    throw new Error(
      `Database schema version ${current} is newer than the code (${latest})`,
    );
  }
  const applied = [];
  for (const m of migrations.slice(current)) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(m.text);
      // PRAGMA не приймає параметрів; номер — ціле з назви файлу.
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw new Error(`Migration ${m.name} failed: ${err.message}`, {
        cause: err,
      });
    }
    applied.push(m.name);
  }
  return applied;
}

/** `.sql`-файли кроку після старту за зростанням назви; папки немає — файлів немає. */
function readStepFiles(dir) {
  const folder = dir instanceof URL ? fileURLToPath(dir) : dir;
  let names;
  try {
    names = readdirSync(folder);
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return names
    .filter((name) => MIGRATION_FILE.test(name))
    .sort()
    .map((name) => ({
      name,
      text: readFileSync(path.join(folder, name), "utf8"),
    }));
}

/**
 * Виконує текст в одній транзакції; повертає кількість змінених рядків.
 * Синхронно від BEGIN до COMMIT: запит застосунку на тому самому з'єднанні не вклиниться.
 */
function execInTransaction(db, text) {
  const before = db.prepare("SELECT total_changes() AS n").get().n;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(text);
    const changed = db.prepare("SELECT total_changes() AS n").get().n - before;
    db.exec("COMMIT");
    return changed;
  } catch (err) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * Крок після старту (ADR 0026): кожен файл — окремо; помилка файлу логується й не зупиняє
 * ні решту файлів, ні сервер. Між файлами черга подій віддається запитам.
 * @returns {Promise<{ done: string[], failed: string[] }>}
 */
async function runStep(step, dir, runFile) {
  const log = ctx().log;
  const result = { done: [], failed: [] };
  let files;
  try {
    files = readStepFiles(dir);
  } catch (err) {
    log.error({ step, err: err.message }, `${step} step failed`);
    return result;
  }
  for (const file of files) {
    await setImmediate();
    try {
      await runFile(file);
      result.done.push(file.name);
    } catch (err) {
      result.failed.push(file.name);
      log.error(
        { step, migration: file.name, err: err.message },
        `${step} migration failed`,
      );
    }
  }
  if (result.done.length > 0) {
    log.info({ step, migrations: result.done }, `${step} migrations applied`);
  }
  return result;
}

/**
 * Індекси з `migrations/indexes/` (ADR 0026): після того як сервер почав відповідати,
 * на кожному старті; файли містять лише `CREATE INDEX IF NOT EXISTS`, тож повтор порожній.
 * Не кидає помилок: збій логується, сервер працює далі.
 * @param {DatabaseSync} db
 * @param {{ dir?: URL | string }} [options] папка з файлами індексів
 */
export function buildIndexes(db, { dir = INDEXES_DIR } = {}) {
  return runStep("indexes", dir, (file) => execInTransaction(db, file.text));
}

/**
 * Оновлення даних з `migrations/data/` (ADR 0026): після індексів, на кожному старті.
 * Кожен файл ідемпотентний і за один прогін змінює невеликий пакет рядків; файл
 * виконується в окремих транзакціях, доки пакет щось змінює, а між пакетами черга подій
 * віддається запитам. Не кидає помилок: збій логується, сервер працює далі.
 * @param {DatabaseSync} db
 * @param {{ dir?: URL | string, maxBatches?: number }} [options]
 */
export function updateData(
  db,
  { dir = DATA_DIR, maxBatches = MAX_DATA_BATCHES } = {},
) {
  return runStep("data", dir, async (file) => {
    for (let batch = 1; ; batch += 1) {
      if (execInTransaction(db, file.text) === 0) {
        // Пакети, що щось змінили; 0 — дані вже оновлено на попередньому старті.
        ctx().log.info(
          { step: "data", migration: file.name, batches: batch - 1 },
          "data migration batches",
        );
        return;
      }
      if (batch >= maxBatches) {
        throw new Error(
          `still changing rows after ${maxBatches} batches; is it idempotent?`,
        );
      }
      await setImmediate();
    }
  });
}

const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;

/** БД зайнята довше за busy_timeout — 503 (docs/errors.md). */
function translate(err) {
  const primary = (err.errcode ?? 0) & 0xff;
  if (primary === SQLITE_BUSY || primary === SQLITE_LOCKED) {
    return new ServiceUnavailableError("Database is busy");
  }
  return err;
}

const plain = (row) => (row === undefined ? null : { ...row });

/**
 * Обгортка над з'єднанням (ADR 0012): кожен запит логується з `bp` на рівні `debug` —
 * текст без значень параметрів (паролі й токени в лог не потрапляють), результат,
 * тривалість, помилка. Транзакції — тут же. Методів лише для тестів немає (docs/architecture.md).
 * @param {DatabaseSync} database
 */
export function createDb(database) {
  const statements = new Map();
  let inTransaction = false;

  function prepare(text) {
    let statement = statements.get(text);
    if (!statement) {
      statement = database.prepare(text);
      statements.set(text, statement);
    }
    return statement;
  }

  function execute(kind, query) {
    const log = ctx().log;
    const started = performance.now();
    const ms = () => Math.round((performance.now() - started) * 1000) / 1000;
    try {
      const statement = prepare(query.text);
      let result;
      let summary;
      if (kind === "run") {
        const { changes, lastInsertRowid } = statement.run(...query.params);
        result = { changes, lastInsertRowid };
        summary = result;
      } else if (kind === "get") {
        result = plain(statement.get(...query.params));
        summary = { rows: result ? 1 : 0 };
      } else {
        result = statement.all(...query.params).map(plain);
        summary = { rows: result.length };
      }
      log.debug({ db: query.text, ...summary, ms: ms() }, "db query");
      return result;
    } catch (err) {
      log.debug(
        { db: query.text, err: err.message, ms: ms() },
        "db query failed",
      );
      throw translate(err);
    }
  }

  function control(text) {
    ctx().log.debug({ db: text }, "db transaction");
    database.exec(text);
  }

  return {
    /** Один рядок або `null`. */
    get: (query) => execute("get", query),
    /** Усі рядки. */
    all: (query) => execute("all", query),
    /** Запис: `{ changes, lastInsertRowid }`. */
    run: (query) => execute("run", query),

    /**
     * Атомарна група запитів одного репозиторію: за помилки — ROLLBACK.
     * `BEGIN IMMEDIATE` одразу бере блокування на запис, щоб дві транзакції
     * не впиралися одна в одну посередині. Вкладений виклик виконується в зовнішній.
     */
    transaction(fn) {
      if (inTransaction) return fn();
      try {
        control("BEGIN IMMEDIATE");
      } catch (err) {
        throw translate(err);
      }
      inTransaction = true;
      try {
        const result = fn();
        control("COMMIT");
        return result;
      } catch (err) {
        if (database.isTransaction) control("ROLLBACK");
        throw translate(err);
      } finally {
        inTransaction = false;
      }
    },

    close() {
      if (database.isOpen) database.close();
    },
  };
}
