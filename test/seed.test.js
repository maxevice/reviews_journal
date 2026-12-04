// Початкові дані: лише за явним прапорцем і лише в порожню БД (docs/architecture.md).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../src/app.js";
import { createMemoryDb, loadConfig } from "../src/modules/shared/index.js";
import { api, createTestStorage } from "./helpers.js";

async function start(options) {
  const app = buildApp({ logger: false, ...options });
  await app.ready();
  return app;
}

describe("seed", () => {
  test("Т7: без прапорця сервер стартує порожнім", async () => {
    const storage = createTestStorage(createMemoryDb());
    const app = await start({ storage });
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
    const inner = createMemoryDb();
    const storage = createTestStorage(inner);
    const first = await start({ storage, seed: true });
    const users = storage.rows("users").length;
    const reviews = storage.rows("reviews").length;
    assert.ok(users > 0 && reviews > 0);
    await first.close();

    // Те саме сховище, вже не порожнє: повторний старт нічого не додає й не падає.
    const second = await start({ storage, seed: true });
    try {
      assert.equal(storage.rows("users").length, users);
      assert.equal(storage.rows("reviews").length, reviews);
    } finally {
      await second.close();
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
