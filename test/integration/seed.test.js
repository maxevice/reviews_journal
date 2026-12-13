// Початкові дані: лише за явним прапорцем і лише в порожню БД (docs/architecture.md; Т7).
// Т9: на справжньому файлі БД, з перезапуском на тому самому файлі.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  loadConfig,
  migrateDatabase,
  openDatabase,
} from "../../src/modules/shared/index.js";
import { api } from "../helpers.js";
import { openMigratedFile, useTempDir } from "./temp-db.js";

const temp = useTempDir("seed");

async function start(options) {
  const app = buildApp({ logger: false, ...options });
  await app.ready();
  return app;
}

describe("seed", () => {
  test("Т7: без прапорця сервер стартує порожнім", async () => {
    const storage = await openMigratedFile(temp.file("empty.sqlite"));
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

  test("Т7, Т9: з прапорцем початкові дані завантажуються лише в порожню БД; перезапуск нічого не додає", async () => {
    const file = temp.file("seed.sqlite");
    const first = await openMigratedFile(file);
    const app1 = await start({ db: first, seed: true });
    const users = first.rows("users").length;
    const reviews = first.rows("reviews").length;
    assert.ok(users > 0 && reviews > 0);
    await app1.close();

    // Перезапуск на тому самому файлі, вже не порожньому: нічого не додається й не падає.
    const second = await openMigratedFile(file);
    const app2 = await start({ db: second, seed: true });
    try {
      assert.equal(second.rows("users").length, users);
      assert.equal(second.rows("reviews").length, reviews);
    } finally {
      await app2.close();
    }
  });

  test("Т7: БД, де є лише користувач (каталог порожній), — не порожня, початкові дані не завантажуються", async () => {
    const file = temp.file("user-only.sqlite");
    const first = await openMigratedFile(file);
    const app1 = await start({ db: first });
    const res = await api(app1, "POST", "/api/register", {
      body: { name: "dave", password: "secret-pass" },
    });
    assert.equal(res.status, 201);
    await app1.close();

    const second = await openMigratedFile(file);
    const app2 = await start({ db: second, seed: true });
    try {
      assert.deepEqual(
        second.rows("users").map((u) => u.name),
        ["dave"],
      );
      assert.deepEqual(second.rows("titles"), []);
    } finally {
      await app2.close();
    }
  });

  test("Т7: БД, де є лише тайтл (користувачів немає), — не порожня, початкові дані не завантажуються", async () => {
    const file = temp.file("title-only.sqlite");
    // Без користувачів тайтл через API не додати: його пише інша версія застосунку.
    const database = openDatabase(file);
    migrateDatabase(database);
    database.exec(`
      INSERT INTO titles (source, external_id, type, name, created_at)
      VALUES ('static', 'film-solaris-1972', 'film', 'Solaris', '2026-01-01T00:00:00.000Z')`);
    database.close();

    const storage = await openMigratedFile(file);
    const app = await start({ db: storage, seed: true });
    try {
      assert.deepEqual(storage.rows("users"), []);
      assert.deepEqual(
        storage.rows("titles").map((t) => t.name),
        ["Solaris"],
      );
    } finally {
      await app.close();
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
