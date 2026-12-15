// Кроки змін БД після старту сервера (ADR 0026; docs/architecture.md): індекси (Т26)
// і оновлення даних (Т27). Помилка кроку лише логується з контекстом startup, сервер працює далі.
// Справжній порядок у src/server.js (спершу відповідає /health, потім індекси) — test/e2e/startup.test.js.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  buildIndexes,
  createDb,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  updateData,
} from "../../src/modules/shared/index.js";
import { api } from "../helpers.js";
import { useTempDir } from "./temp-db.js";

const temp = useTempDir("startup-steps");

/** Логер процесу, що запам'ятовує рядки разом із прив'язками (`bp`). */
function captureLogger() {
  const lines = [];
  const make = (bindings) => {
    const write = (level) => (obj, msg) =>
      lines.push({ level, ...bindings, ...obj, msg });
    return {
      child: (more) => make({ ...bindings, ...more }),
      debug() {},
      info: write("info"),
      warn: write("warn"),
      error: write("error"),
    };
  };
  return { logger: make({}), lines };
}

/** Крок у контексті старту, як у src/server.js. */
async function asStartup(step) {
  const { logger, lines } = captureLogger();
  const result = await runInProcessContext("startup", logger, step);
  return { result, lines };
}

/** Файл БД після міграцій структури — стан у момент, коли сервер починає відповідати. */
function structureOnly(name) {
  const database = openDatabase(temp.file(name));
  migrateDatabase(database);
  return database;
}

const indexes = (db) =>
  db
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex%' ORDER BY name",
    )
    .all()
    .map((r) => r.name);

const indexColumns = (db, name) =>
  db
    .prepare(`PRAGMA index_info(${name})`)
    .all()
    .map((r) => r.name);

/** Папка з файлами кроку: `{ "0001-x.sql": "..." }`. */
async function stepDir(name, files) {
  const dir = temp.file(name);
  await mkdir(dir);
  for (const [file, text] of Object.entries(files)) {
    await writeFile(path.join(dir, file), text);
  }
  return dir;
}

function addUsers(db, count) {
  const insert = db.prepare(
    "INSERT INTO users (name, password_hash, created_at) VALUES (?, 'h', 't')",
  );
  for (let i = 1; i <= count; i += 1) insert.run(`user${i}`);
}

const hashes = (db) =>
  db
    .prepare("SELECT password_hash FROM users ORDER BY id")
    .all()
    .map((r) => r.password_hash);

// Ідемпотентне оновлення пакетами по 2 рядки: повторний прогін нічого не змінює.
const BATCHED_UPDATE = `
  UPDATE users SET password_hash = 'v2:' || password_hash
  WHERE id IN (SELECT id FROM users WHERE password_hash NOT LIKE 'v2:%' ORDER BY id LIMIT 2);
`;

describe("Т26: індекси після старту", () => {
  test("Т26: міграції структури індексів не створюють; крок індексів будує всі три з docs/er.md, повтор нічого не ламає", async () => {
    const db = structureOnly("indexes.sqlite");
    try {
      assert.deepEqual(indexes(db), []);

      const first = await asStartup(() => buildIndexes(db));
      assert.deepEqual(first.result, {
        done: [
          "0001-reviews-title-status.sql",
          "0002-review-aspects-aspect.sql",
          "0003-ranking-aggregates-order.sql",
        ],
        failed: [],
      });
      assert.deepEqual(indexes(db), [
        "ranking_aggregates_order",
        "review_aspects_aspect",
        "reviews_title_status",
      ]);
      assert.deepEqual(indexColumns(db, "reviews_title_status"), [
        "title_id",
        "status",
      ]);
      assert.deepEqual(indexColumns(db, "review_aspects_aspect"), [
        "aspect",
        "review_id",
      ]);
      assert.deepEqual(indexColumns(db, "ranking_aggregates_order"), [
        "aspect",
        "avg_score",
        "name_key",
        "year",
        "title_id",
      ]);

      // Наступний старт: IF NOT EXISTS — крок порожній і без помилок.
      const second = await asStartup(() => buildIndexes(db));
      assert.deepEqual(second.result.failed, []);
      assert.deepEqual(indexes(db), [
        "ranking_aggregates_order",
        "review_aspects_aspect",
        "reviews_title_status",
      ]);
      assert.equal(second.lines.filter((l) => l.level === "error").length, 0);
    } finally {
      db.close();
    }
  });

  test("Т26: індекс не створився — помилка в лозі з контекстом startup, решта індексів будується, сервер відповідає", async () => {
    const database = structureOnly("index-fails.sqlite");
    // Назву індексу зайняла таблиця: CREATE INDEX IF NOT EXISTS падає.
    database.exec("CREATE TABLE reviews_title_status (x)");
    const app = buildApp({ db: createDb(database), logger: false });
    await app.ready();
    try {
      const { result, lines } = await asStartup(() => buildIndexes(database));
      assert.deepEqual(result, {
        done: [
          "0002-review-aspects-aspect.sql",
          "0003-ranking-aggregates-order.sql",
        ],
        failed: ["0001-reviews-title-status.sql"],
      });
      assert.deepEqual(indexes(database), [
        "ranking_aggregates_order",
        "review_aspects_aspect",
      ]);

      const errors = lines.filter((l) => l.level === "error");
      assert.equal(errors.length, 1);
      assert.equal(errors[0].migration, "0001-reviews-title-status.sql");
      assert.equal(errors[0].step, "indexes");
      assert.match(errors[0].err, /already a table named reviews_title_status/);
      assert.match(errors[0].bp, /^startup-[0-9a-f-]{36}$/);

      assert.equal((await api(app, "GET", "/health")).status, 200);
      const reg = await api(app, "POST", "/api/register", {
        body: { name: "dave", password: "secret-pass" },
      });
      assert.equal(reg.status, 201);
      assert.equal((await api(app, "GET", "/api/rankings/plot")).status, 200);
    } finally {
      await app.close();
    }
  });
});

describe("Т27: оновлення даних після старту", () => {
  test("Т27: файл виконується окремими транзакціями-пакетами, доки пакет щось змінює; повторний старт нічого не змінює", async () => {
    const db = structureOnly("data.sqlite");
    try {
      addUsers(db, 5);
      const dir = await stepDir("data-batched", {
        "0001-prefix-hashes.sql": BATCHED_UPDATE,
      });

      const first = await asStartup(() => updateData(db, { dir }));
      assert.deepEqual(first.result, {
        done: ["0001-prefix-hashes.sql"],
        failed: [],
      });
      assert.deepEqual(hashes(db), Array(5).fill("v2:h"));
      const batches = first.lines.find(
        (l) => l.msg === "data migration batches",
      );
      // 5 рядків пакетами по 2 — три транзакції зі змінами.
      assert.equal(batches.batches, 3);
      assert.equal(db.isTransaction, false);

      const second = await asStartup(() => updateData(db, { dir }));
      assert.deepEqual(second.result.failed, []);
      assert.deepEqual(hashes(db), Array(5).fill("v2:h"));
      assert.equal(
        second.lines.find((l) => l.msg === "data migration batches").batches,
        0,
      );
    } finally {
      db.close();
    }
  });

  test("Т27: файл, що падає, відкочується й логується з контекстом startup; наступні файли виконуються, сервер відповідає", async () => {
    const database = structureOnly("data-fails.sqlite");
    addUsers(database, 3);
    const dir = await stepDir("data-fails", {
      "0001-broken.sql":
        "UPDATE users SET password_hash = 'broken'; INSERT INTO missing_table VALUES (1);",
      "0002-prefix-hashes.sql": BATCHED_UPDATE,
    });
    const app = buildApp({ db: createDb(database), logger: false });
    await app.ready();
    try {
      const { result, lines } = await asStartup(() =>
        updateData(database, { dir }),
      );
      assert.deepEqual(result, {
        done: ["0002-prefix-hashes.sql"],
        failed: ["0001-broken.sql"],
      });
      // Зміни зламаного файлу відкочено; другий файл застосовано.
      assert.deepEqual(hashes(database), Array(3).fill("v2:h"));
      assert.equal(database.isTransaction, false);

      const [error] = lines.filter((l) => l.level === "error");
      assert.equal(error.migration, "0001-broken.sql");
      assert.equal(error.step, "data");
      assert.match(error.err, /no such table: missing_table/);
      assert.match(error.bp, /^startup-/);

      assert.equal((await api(app, "GET", "/health")).status, 200);
    } finally {
      await app.close();
    }
  });

  test("Т27: неідемпотентний файл не крутиться вічно — помилка після ліміту пакетів, крок завершується", async () => {
    const db = structureOnly("data-endless.sqlite");
    try {
      addUsers(db, 1);
      const dir = await stepDir("data-endless", {
        "0001-endless.sql":
          "UPDATE users SET password_hash = password_hash || 'x';",
      });
      const { result, lines } = await asStartup(() =>
        updateData(db, { dir, maxBatches: 5 }),
      );
      assert.deepEqual(result, { done: [], failed: ["0001-endless.sql"] });
      assert.match(
        lines.find((l) => l.level === "error").err,
        /still changing rows after 5 batches/,
      );
      assert.deepEqual(hashes(db), ["hxxxxx"]);
    } finally {
      db.close();
    }
  });

  test("Т27: оновлень даних у репозиторії поки немає, папки може не бути — крок порожній і без помилок", async () => {
    const db = structureOnly("data-none.sqlite");
    try {
      for (const options of [{}, { dir: temp.file("no-such-dir") }]) {
        const { result, lines } = await asStartup(() =>
          updateData(db, options),
        );
        assert.deepEqual(result, { done: [], failed: [] });
        assert.deepEqual(lines, []);
      }
    } finally {
      db.close();
    }
  });
});
