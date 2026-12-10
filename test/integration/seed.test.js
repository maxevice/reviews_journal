// Початкові дані: лише за явним прапорцем і лише в порожню БД (docs/architecture.md; Т7).
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  createDb,
  loadConfig,
  migrateDatabase,
  openDatabase,
} from "../../src/modules/shared/index.js";
import { api, createTestDatabase, createTestStorage } from "../helpers.js";

async function start(options) {
  const app = buildApp({ logger: false, ...options });
  await app.ready();
  return app;
}

/** З'єднання з файлом БД, як у src/server.js. */
function openFile(file) {
  const database = openDatabase(file);
  migrateDatabase(database);
  return createTestStorage(createDb(database));
}

describe("seed", () => {
  test("Т7: без прапорця сервер стартує порожнім", async () => {
    const storage = createTestStorage(createTestDatabase());
    const app = await start({ db: storage });
    try {
      assert.deepEqual(storage.rows("users"), []);
      assert.deepEqual(storage.rows("titles"), []);
      const res = await api(app, "POST", "/api/login", {
        body: { name: "alice", password: "alice-password" },
      });
      assert.equal(res.status, 401);
    } finally {
      await app.close();
    }
  });

  test("Т7: з прапорцем початкові дані завантажуються лише в порожню БД", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-seed-"));
    const file = path.join(dir, "seed.sqlite");
    try {
      const first = openFile(file);
      const app1 = await start({ db: first, seed: true });
      const users = first.rows("users").length;
      const reviews = first.rows("reviews").length;
      assert.ok(users > 0 && reviews > 0);
      await app1.close();

      // Перезапуск на тому самому файлі, вже не порожньому: нічого не додається й не падає.
      const second = openFile(file);
      const app2 = await start({ db: second, seed: true });
      try {
        assert.equal(second.rows("users").length, users);
        assert.equal(second.rows("reviews").length, reviews);
      } finally {
        await app2.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("Т7: прапорець SEED у конфігурації: 1 — увімкнено, інакше вимкнено, сміття — помилка", () => {
    const base = { DB_PATH: "x.sqlite" };
    assert.equal(loadConfig(base).seed, false);
    assert.equal(loadConfig({ ...base, SEED: "0" }).seed, false);
    assert.equal(loadConfig({ ...base, SEED: "1" }).seed, true);
    assert.throws(() => loadConfig({ ...base, SEED: "yes" }), /SEED/);
  });
});
