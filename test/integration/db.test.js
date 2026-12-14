// Т9: шар БД на справжньому файлі: міграції й повторний старт (ADR 0014), схема новіша
// за код, прагми (docs/er.md), обмеження в БД (ADR 0019, 0021), тег `sql` (ADR 0013)
// і зайнята БД — 503 (docs/errors.md).
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  createDb,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  sql,
} from "../../src/modules/shared/index.js";
import { api, login } from "../helpers.js";
import { useTempDir } from "./temp-db.js";

const temp = useTempDir("db");

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

const pragma = (db, name) =>
  Object.values(db.prepare(`PRAGMA ${name}`).get())[0];

const tables = (db) =>
  db
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((r) => r.name);

/** Відкриває файл, виконує `fn(db)` і закриває з'єднання — як один запуск застосунку. */
function session(file, fn) {
  const db = openDatabase(file);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

describe("Т9: БД на файлі", () => {
  test("Т9: міграції: новий файл отримує схему, 13 аспектів і user_version", () => {
    const file = temp.file("new.sqlite");
    session(file, (db) => {
      assert.equal(pragma(db, "user_version"), 0);
      assert.deepEqual(migrateDatabase(db), [
        "0001-init.sql",
        "0002-ranking-aggregates.sql",
      ]);
      assert.equal(pragma(db, "user_version"), 2);
      const aspects = db
        .prepare(
          "SELECT applies_to, COUNT(*) AS n FROM aspects GROUP BY applies_to",
        )
        .all()
        .map((r) => [r.applies_to, r.n]);
      assert.deepEqual(aspects, [
        ["all", 6],
        ["game", 4],
        ["screen", 3],
      ]);
    });
  });

  test("Т9: повторний старт на тому самому файлі: міграції вдруге не застосовуються, дані лишаються", () => {
    const file = temp.file("restart.sqlite");
    const schema = session(file, (db) => {
      migrateDatabase(db);
      db.exec(
        "INSERT INTO users (name, password_hash, created_at) VALUES ('keeper', 'h', 't')",
      );
      return tables(db);
    });
    session(file, (db) => {
      assert.deepEqual(migrateDatabase(db), []);
      assert.equal(pragma(db, "user_version"), 2);
      assert.deepEqual(tables(db), schema);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM aspects").get().n, 13);
      assert.deepEqual(
        db
          .prepare("SELECT name FROM users")
          .all()
          .map((r) => r.name),
        ["keeper"],
      );
    });
  });

  test("Т9: схема файлу новіша за код — помилка старту, файл не змінюється", () => {
    const file = temp.file("newer.sqlite");
    session(file, (db) => {
      migrateDatabase(db);
      db.exec("PRAGMA user_version = 99");
    });
    session(file, (db) => {
      assert.throws(
        () => migrateDatabase(db),
        /Database schema version 99 is newer than the code \(2\)/,
      );
      assert.equal(pragma(db, "user_version"), 99);
    });
  });

  test("Т9: міграція, що падає, відкочується повністю: ні таблиць, ні user_version", () => {
    const file = temp.file("broken.sqlite");
    session(file, (db) => {
      // Чужа таблиця з тією самою назвою: CREATE TABLE users у 0001 падає посередині файлу.
      db.exec("CREATE TABLE sessions (x)");
    });
    session(file, (db) => {
      assert.throws(
        () => migrateDatabase(db),
        /Migration 0001-init\.sql failed: .*sessions/,
      );
      assert.equal(pragma(db, "user_version"), 0);
      assert.deepEqual(tables(db), ["sessions"]);
      assert.equal(db.isTransaction, false);
    });
  });

  test("Т9: файл, що не є БД SQLite, не відкривається", async () => {
    const file = temp.file("not-a-database.sqlite");
    await writeFile(
      file,
      "this is a text file, not a SQLite database. ".repeat(10),
    );
    assert.throws(
      () => openDatabase(file),
      /Database check failed for ".*not-a-database\.sqlite": file is not a database/,
    );
  });

  test("Т9: файл у папці, якої немає, не відкривається", () => {
    assert.throws(
      () => openDatabase(temp.file("missing/x.sqlite")),
      /unable to open database file/,
    );
  });

  test("з'єднання з файлом вмикає прагми з docs/er.md", () => {
    session(temp.file("pragmas.sqlite"), (db) => {
      assert.equal(pragma(db, "foreign_keys"), 1);
      assert.equal(pragma(db, "journal_mode"), "wal");
      assert.equal(pragma(db, "synchronous"), 1); // NORMAL
      assert.equal(pragma(db, "busy_timeout"), 5000);
      assert.equal(pragma(db, "cache_size"), -65536); // 64 МБ, ADR 0028
    });
    const db = openDatabase(temp.file("timeout.sqlite"), { busyTimeoutMs: 50 });
    try {
      assert.equal(pragma(db, "busy_timeout"), 50);
    } finally {
      db.close();
    }
  });

  test("CHECK і зовнішні ключі в БД — останній захист (ADR 0019, 0021)", () => {
    session(temp.file("checks.sqlite"), (db) => {
      migrateDatabase(db);
      db.exec(`
        INSERT INTO users (id, name, password_hash, created_at) VALUES (1, 'u1', 'h', 't');
        INSERT INTO titles (id, source, external_id, type, name, created_at)
          VALUES (1, 's', 'e', 'film', 'T', 't');
        INSERT INTO review_titles (title_id, name, type) VALUES (1, 'T', 'film');`);
      const insert = (status, score, rewatch = 0) =>
        db
          .prepare(
            `INSERT INTO reviews (author_id, author_name, title_id, status, score, rewatch, created_at, updated_at)
             VALUES (1, 'u1', 1, ?, ?, ?, 't', 't')`,
          )
          .run(status, score, rewatch);
      assert.throws(
        () => insert("published", null),
        /CHECK/,
        "published without score",
      );
      assert.throws(
        () => insert("draft", null, 1),
        /CHECK/,
        "rewatch in a draft",
      );
      assert.throws(() => insert("draft", 21), /CHECK/, "score above 20");
      assert.throws(
        () =>
          db
            .prepare(
              "INSERT INTO review_aspects (review_id, aspect, score) VALUES (999, 'plot', 10)",
            )
            .run(),
        /FOREIGN KEY/,
      );
    });
  });

  test("тег sql: значення — лише параметри, фрагменти вставляються з параметрами", () => {
    const evil = "x'; DROP TABLE users; --";
    const where = sql`WHERE name = ${evil}`;
    const query = sql`
      SELECT id
      FROM users ${where} AND id > ${1}`;
    assert.equal(query.text, "SELECT id FROM users WHERE name = ? AND id > ?");
    assert.deepEqual(query.params, [evil, 1]);
  });

  test("транзакція, яку не вдалося почати, не виконує fn: помилка BEGIN не ковтається", () => {
    session(temp.file("begin-fails.sqlite"), (database) => {
      migrateDatabase(database);
      const db = createDb(database);
      // Транзакцію відкрито вручну на тому самому з'єднанні: BEGIN IMMEDIATE падає.
      database.exec("BEGIN");
      let called = false;
      runInProcessContext("test", silentLogger, () => {
        assert.throws(
          () =>
            db.transaction(() => {
              called = true;
            }),
          /cannot start a transaction within a transaction/,
        );
      });
      assert.equal(called, false);
      database.exec("ROLLBACK");
    });
  });
});

describe("Т9: зайнята БД", () => {
  /** Застосунок і «інша версія застосунку» на одному файлі; `holder` тримає блокування. */
  async function twoProcesses(name, { seed = false } = {}) {
    const file = temp.file(name);
    const holder = openDatabase(file);
    migrateDatabase(holder);
    const database = openDatabase(file, { busyTimeoutMs: 50 });
    const app = buildApp({ db: createDb(database), logger: false, seed });
    await app.ready();
    return {
      holder,
      app,
      async close() {
        if (holder.isTransaction) holder.exec("ROLLBACK");
        await app.close();
        holder.close();
      },
    };
  }

  const count = (db, table) =>
    db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  test("Т9: БД зайнята довше за busy_timeout — 503 service_unavailable, нічого не записано", async () => {
    const { holder, app, close } = await twoProcesses("busy.sqlite");
    try {
      holder.exec("BEGIN IMMEDIATE"); // інша версія застосунку тримає блокування на запис
      const res = await api(app, "POST", "/api/register", {
        body: { name: "busyuser", password: "secret-pass" },
      });
      assert.equal(res.status, 503);
      assert.equal(res.body.error, "service_unavailable");
      assert.ok(res.body.bp);
      holder.exec("ROLLBACK");
      assert.equal(count(holder, "users"), 0);
    } finally {
      await close();
    }
  });

  test("Т9: зайнята БД на початку транзакції (створення рев'ю) — 503, нічого не записано; після звільнення працює", async () => {
    const { holder, app, close } = await twoProcesses("busy-tx.sqlite", {
      seed: true,
    });
    try {
      const token = await login(app, "bob");
      const reviews = count(holder, "reviews");
      const titles = count(holder, "review_titles");
      // У bob немає рев'ю на Arrival (тайтл 2).
      const request = {
        token,
        body: { title_id: 2, aspects: [{ aspect: "plot", score: 8 }] },
      };
      holder.exec("BEGIN IMMEDIATE");
      const busy = await api(app, "POST", "/api/reviews", request);
      assert.equal(busy.status, 503);
      assert.equal(busy.body.error, "service_unavailable");
      holder.exec("ROLLBACK");
      assert.equal(count(holder, "reviews"), reviews);
      assert.equal(count(holder, "review_titles"), titles);

      const free = await api(app, "POST", "/api/reviews", request);
      assert.equal(free.status, 201);
    } finally {
      await close();
    }
  });
});
