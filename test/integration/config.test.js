// Конфігурація зі змінних середовища (README, «Змінні середовища»; критерій 8; ADR 0012).
// Прапорець SEED у дії — test/integration/seed.test.js (Т7).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { loadConfig } from "../../src/modules/shared/index.js";

const base = { DB_PATH: "x.sqlite" };

describe("config", () => {
  test("ADR 0012: LOG_LEVEL — за замовчуванням info, debug вмикає рядки БД, сміття — помилка", () => {
    assert.equal(loadConfig(base).logLevel, "info");
    assert.equal(loadConfig({ ...base, LOG_LEVEL: "debug" }).logLevel, "debug");
    assert.throws(
      () => loadConfig({ ...base, LOG_LEVEL: "loud" }),
      /LOG_LEVEL/,
    );
  });

  test("ADR 0012: LOG_LEVEL приймає кожен рівень pino", () => {
    for (const level of [
      "fatal",
      "error",
      "warn",
      "info",
      "debug",
      "trace",
      "silent",
    ]) {
      assert.equal(loadConfig({ ...base, LOG_LEVEL: level }).logLevel, level);
    }
  });

  test("без жодної змінної, крім DB_PATH, — значення за замовчуванням з README", () => {
    assert.deepEqual(loadConfig(base), {
      dbPath: "x.sqlite",
      port: 3000,
      host: "127.0.0.1",
      seed: false,
      logLevel: "info",
      sha: "unknown",
    });
  });

  test("критерій 8: DB_PATH не задано, порожній чи з самих пробілів — застосунок не стартує", () => {
    for (const env of [{}, { DB_PATH: "" }, { DB_PATH: "   " }]) {
      assert.throws(
        () => loadConfig(env),
        { message: "DB_PATH is not set" },
        JSON.stringify(env),
      );
    }
  });

  test("DB_PATH береться без пробілів по краях", () => {
    assert.equal(
      loadConfig({ DB_PATH: "  data/app.sqlite \n" }).dbPath,
      "data/app.sqlite",
    );
  });

  test("PORT: порожній — 3000; 0 і 65535 — межі допустимого; решта — помилка", () => {
    assert.equal(loadConfig({ ...base, PORT: "" }).port, 3000);
    assert.equal(loadConfig({ ...base, PORT: "0" }).port, 0);
    assert.equal(loadConfig({ ...base, PORT: "65535" }).port, 65535);
    assert.equal(loadConfig({ ...base, PORT: "8080" }).port, 8080);
    for (const PORT of ["-1", "65536", "80.5", "http", "1e9"]) {
      assert.throws(
        () => loadConfig({ ...base, PORT }),
        { message: `PORT must be an integer from 0 to 65535, got "${PORT}"` },
        PORT,
      );
    }
  });

  test("HOST: заданий — береться як є, порожній — 127.0.0.1", () => {
    assert.equal(loadConfig({ ...base, HOST: "0.0.0.0" }).host, "0.0.0.0");
    assert.equal(loadConfig({ ...base, HOST: "" }).host, "127.0.0.1");
  });

  test("Т24: RENDER_GIT_COMMIT — SHA без пробілів по краях; не задано чи порожній — unknown", () => {
    assert.equal(
      loadConfig({ ...base, RENDER_GIT_COMMIT: " abc123\n" }).sha,
      "abc123",
    );
    assert.equal(loadConfig(base).sha, "unknown");
    assert.equal(
      loadConfig({ ...base, RENDER_GIT_COMMIT: "  " }).sha,
      "unknown",
    );
  });
});
