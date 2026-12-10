// Шар БД: міграції (ADR 0014), прагми (docs/er.md), обмеження в БД (ADR 0019, 0021),
// тег `sql` (ADR 0013) і зайнята БД — 503 (docs/errors.md).
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  createDb,
  migrateDatabase,
  openDatabase,
  sql,
} from "../../src/modules/shared/index.js";
import { api } from "../helpers.js";

let dir;
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-db-"));
});
after(async () => {
  // Якщо --test-name-pattern відфільтрував усі тести файлу, before не виконувався.
  if (dir) await rm(dir, { recursive: true, force: true });
});

const pragma = (db, name) =>
  Object.values(db.prepare(`PRAGMA ${name}`).get())[0];

describe("db", () => {
  test("міграції: нова БД отримує схему, 13 аспектів і user_version; повтор нічого не робить", () => {
    const db = openDatabase(":memory:");
    try {
      assert.deepEqual(migrateDatabase(db), ["0001-init.sql"]);
      assert.equal(pragma(db, "user_version"), 1);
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
      assert.deepEqual(migrateDatabase(db), []);
      assert.equal(pragma(db, "user_version"), 1);
    } finally {
      db.close();
    }
  });

  test("міграції: схема, новіша за код, — помилка старту", () => {
    const db = openDatabase(":memory:");
    try {
      db.exec("PRAGMA user_version = 99");
      assert.throws(() => migrateDatabase(db), /newer than the code/);
    } finally {
      db.close();
    }
  });

  test("з'єднання вмикає прагми з docs/er.md", () => {
    const db = openDatabase(path.join(dir, "pragmas.sqlite"));
    try {
      assert.equal(pragma(db, "foreign_keys"), 1);
      assert.equal(pragma(db, "journal_mode"), "wal");
      assert.equal(pragma(db, "synchronous"), 1); // NORMAL
      assert.equal(pragma(db, "busy_timeout"), 5000);
    } finally {
      db.close();
    }
  });

  test("CHECK і зовнішні ключі в БД — останній захист (ADR 0019, 0021)", () => {
    const db = openDatabase(":memory:");
    try {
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
    } finally {
      db.close();
    }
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

  test("БД зайнята довше за busy_timeout — 503 service_unavailable, нічого не записано", async () => {
    const file = path.join(dir, "busy.sqlite");
    const holder = openDatabase(file);
    migrateDatabase(holder);
    const database = openDatabase(file, { busyTimeoutMs: 50 });
    const app = buildApp({ db: createDb(database), logger: false });
    await app.ready();
    try {
      holder.exec("BEGIN IMMEDIATE"); // інша версія застосунку тримає блокування на запис
      const res = await api(app, "POST", "/api/register", {
        body: { name: "busyuser", password: "secret-pass" },
      });
      assert.equal(res.status, 503);
      assert.equal(res.body.error, "service_unavailable");
      assert.ok(res.body.bp);
      holder.exec("ROLLBACK");
      assert.equal(
        holder.prepare("SELECT COUNT(*) AS n FROM users").get().n,
        0,
      );
    } finally {
      if (holder.isTransaction) holder.exec("ROLLBACK");
      await app.close();
      holder.close();
    }
  });
});
