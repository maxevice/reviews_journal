// Сховище в пам'яті для етапу A: замінник `node:sqlite` з тими самими правилами,
// що й обгортка БД з ADR 0012: кожна операція йде через `exec`, логується з `bp`
// (назва операції, результат, тривалість, помилка), транзакції — тут же.
// Репозиторії модулів працюють лише зі своїми таблицями (docs/er.md).
import { performance } from "node:perf_hooks";
import { ctx } from "./context.js";

// Результат для логу: рядки (SELECT) або змінені записи (запис).
// Операції запису повертають кількість змін або `{ changes, lastInsertRowid }`, як `node:sqlite`.
function summarize(result) {
  if (Array.isArray(result)) return { rows: result.length };
  if (typeof result === "number") return { changes: result };
  if (result && Object.hasOwn(result, "changes")) {
    return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
  }
  if (result == null) return { rows: 0 };
  return { rows: 1 };
}

export function createMemoryDb() {
  let tables = new Map();
  let sequences = new Map();
  let inTransaction = false;
  let failWhen = null;
  let queries = 0;

  const access = {
    /** Таблиця як Map(id → рядок); створюється за першого звернення. */
    get(name) {
      if (!tables.has(name)) tables.set(name, new Map());
      return tables.get(name);
    },
    /** Наступний id, як `INTEGER PRIMARY KEY` у SQLite. */
    nextId(name) {
      const next = (sequences.get(name) ?? 0) + 1;
      sequences.set(name, next);
      return next;
    },
  };

  /**
   * Одна операція («запит»). `sql` — опис без значень параметрів
   * (паролі й токени в лог не потрапляють).
   */
  function exec(sql, fn) {
    const log = ctx().log;
    const started = performance.now();
    queries += 1;
    try {
      if (failWhen?.(sql)) throw new Error(`Injected failure: ${sql}`);
      const result = structuredClone(fn(access));
      const ms = Math.round((performance.now() - started) * 1000) / 1000;
      log.debug({ db: sql, ...summarize(result), ms }, "db query");
      return result;
    } catch (err) {
      const ms = Math.round((performance.now() - started) * 1000) / 1000;
      log.debug({ db: sql, err: err.message, ms }, "db query failed");
      throw err;
    }
  }

  /** Атомарна група операцій: за помилки стан повертається до початкового. */
  function transaction(fn) {
    if (inTransaction) return fn();
    const log = ctx().log;
    const snapshot = {
      tables: structuredClone(tables),
      sequences: new Map(sequences),
    };
    inTransaction = true;
    log.debug({ db: "BEGIN" }, "db transaction");
    try {
      const result = fn();
      log.debug({ db: "COMMIT" }, "db transaction");
      return result;
    } catch (err) {
      tables = snapshot.tables;
      sequences = snapshot.sequences;
      log.debug({ db: "ROLLBACK", err: err.message }, "db transaction");
      throw err;
    } finally {
      inTransaction = false;
    }
  }

  return {
    exec,
    transaction,
    // Нижче — лише для тестів: імітація збою (Т4), лічильник запитів (Т6), читання таблиць.
    failOn(predicate) {
      failWhen = predicate;
    },
    get queryCount() {
      return queries;
    },
    rows(table) {
      return structuredClone([...(tables.get(table)?.values() ?? [])]);
    },
    close() {},
  };
}
