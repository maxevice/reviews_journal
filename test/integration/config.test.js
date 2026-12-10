// Конфігурація: рівень логу (ADR 0012). Прапорець SEED — test/integration/seed.test.js (Т7).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { loadConfig } from "../../src/modules/shared/index.js";

describe("config", () => {
  test("ADR 0012: LOG_LEVEL — за замовчуванням info, debug вмикає рядки БД, сміття — помилка", () => {
    const base = { DB_PATH: "x.sqlite" };
    assert.equal(loadConfig(base).logLevel, "info");
    assert.equal(loadConfig({ ...base, LOG_LEVEL: "debug" }).logLevel, "debug");
    assert.throws(
      () => loadConfig({ ...base, LOG_LEVEL: "loud" }),
      /LOG_LEVEL/,
    );
  });
});
