// Т39: якщо в БД уже є рев'ю, агрегати списку за аспектом один раз заповнює міграція, що
// створює таблицю, — на кроці міграцій структури, до того як сервер приймає запити (ADR 0028).
// БД зі старою схемою (лише 0001-init.sql) і рев'ю → старт, як у src/server.js → списки через API
// збігаються з перерахунком за запитом з docs/er.md; другий старт нічого не виконує.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  averageFromHalfPoints,
  buildIndexes,
  createDb,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  updateData,
} from "../../src/modules/shared/index.js";
import { api } from "../helpers.js";
import { aspectKeys, recomputed } from "./rankings-setup.js";
import { useTempDir } from "./temp-db.js";

const temp = useTempDir("rankings-backfill");

const INIT = readFileSync(
  new URL("../../migrations/0001-init.sql", import.meta.url),
  "utf8",
);

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Файл зі схемою до появи агрегатів і рев'ю, записаними напряму: кожен тайтл має кілька
 * рев'ю, частина — чернетки, частина аспектів — лише з коментарем.
 */
function oldDatabase(name) {
  const database = openDatabase(temp.file(name));
  database.exec(INIT);
  database.exec("PRAGMA user_version = 1");
  const aspects = database
    .prepare("SELECT key, applies_to FROM aspects ORDER BY key")
    .all();
  const names = ["Dune", "dune", "Яблуко", "ЯБЛУКО", "Arrival", "Zeta"];
  const types = ["film", "series", "game"];
  // mulberry32 з фіксованим зерном.
  let seed = 39;
  const next = (k) => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * k);
  };
  for (let u = 1; u <= 5; u += 1) {
    database
      .prepare(
        "INSERT INTO users (id, name, password_hash, created_at) VALUES (?, ?, 'h', 't')",
      )
      .run(u, `old${u}`);
  }
  for (let t = 1; t <= 12; t += 1) {
    const type = types[t % 3];
    const name = names[t % names.length];
    const year = t % 5 === 0 ? null : 1990 + (t % 4);
    database
      .prepare(
        "INSERT INTO titles (id, source, external_id, type, name, year, created_at) VALUES (?, 'old', ?, ?, ?, ?, 't')",
      )
      .run(t, `old-${t}`, type, name, year);
    database
      .prepare(
        "INSERT INTO review_titles (title_id, name, year, type) VALUES (?, ?, ?, ?)",
      )
      .run(t, name, year, type);
    for (let u = 1; u <= 5; u += 1) {
      if (next(4) === 0) continue;
      const published = next(5) !== 0;
      const { lastInsertRowid: id } = database
        .prepare(
          `INSERT INTO reviews (author_id, author_name, title_id, status, score, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 't', 't')`,
        )
        .run(u, `old${u}`, t, published ? "published" : "draft", 2 + next(19));
      for (const a of aspects) {
        const applies =
          a.applies_to === "all" ||
          (a.applies_to === "game") === (type === "game");
        if (!applies || next(3) === 0) continue;
        const score = next(6) === 0 ? null : 2 + next(19);
        database
          .prepare(
            "INSERT INTO review_aspects (review_id, aspect, score, comment) VALUES (?, ?, ?, ?)",
          )
          .run(id, a.key, score, score === null ? "c" : null);
      }
    }
  }
  return database;
}

/** Кроки старту як у src/server.js (ADR 0026): що застосовано на кожному кроці. */
async function start(database) {
  const migrations = migrateDatabase(database);
  // Сервер у цей момент уже приймав би запити: агрегати мають бути заповнені.
  const filledBeforeServing = database
    .prepare("SELECT COUNT(*) AS n FROM ranking_aggregates")
    .get().n;
  const { indexes, data } = await runInProcessContext(
    "startup",
    silentLogger,
    async () => ({
      indexes: await buildIndexes(database),
      data: await updateData(database),
    }),
  );
  return { migrations, filledBeforeServing, indexes, data };
}

const stored = (database) =>
  database
    .prepare("SELECT * FROM ranking_aggregates ORDER BY aspect, title_id")
    .all();

describe("Т39: агрегати для наявних рев'ю", () => {
  test("Т39: стара схема з рев'ю → старт → агрегати заповнені ще до прийому запитів, списки збігаються з перерахунком", async () => {
    const database = oldDatabase("old.sqlite");
    const first = await start(database);
    assert.deepEqual(first.migrations, ["0002-ranking-aggregates.sql"]);
    assert.ok(first.filledBeforeServing > 0);
    assert.equal(first.filledBeforeServing, stored(database).length);
    const app = buildApp({ db: createDb(database), logger: false });
    await app.ready();
    try {
      let nonEmpty = 0;
      for (const aspect of aspectKeys(database)) {
        const res = await api(app, "GET", `/api/rankings/${aspect}?limit=100`);
        assert.equal(res.status, 200);
        const expected = recomputed(database, aspect);
        assert.deepEqual(
          res.body.items.map((i) => [
            i.title.id,
            i.title.name,
            i.title.year,
            i.title.type,
            i.title.poster_url,
            i.average,
            i.ratings,
          ]),
          expected.map((r) => [
            ...r.slice(0, 5),
            averageFromHalfPoints(r[5]),
            r[6],
          ]),
          aspect,
        );
        assert.equal(res.body.total, expected.length, aspect);
        if (expected.length > 0) nonEmpty += 1;
      }
      assert.ok(nonEmpty >= 10, `аспектів з оцінками: ${nonEmpty}`);
    } finally {
      await app.close();
    }
  });

  test("Т39: другий старт агрегатів не перераховує — жодної міграції чи оновлення даних", async () => {
    const file = temp.file("restart.sqlite");
    const database = oldDatabase("restart.sqlite");
    await start(database);
    const filled = stored(database);
    database.close();

    const again = openDatabase(file);
    try {
      const changes = () =>
        again.prepare("SELECT total_changes() AS n").get().n;
      const before = changes();
      const second = await start(again);
      assert.deepEqual(second.migrations, []);
      assert.deepEqual(second.data, { done: [], failed: [] });
      assert.equal(changes(), before, "другий старт нічого не змінив");
      assert.deepEqual(stored(again), filled);
    } finally {
      again.close();
    }
  });
});
