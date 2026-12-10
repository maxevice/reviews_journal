// Перевірка працездатності (README, «Запуск»): GET /health → 200 {"status":"ok"}.
// Smoke перевіряє її на окремому процесі; тут — у процесі тестів, де її бачить Stryker.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, makeApp } from "../helpers.js";

describe("health", () => {
  test('GET /health — 200 {"status":"ok"} без токена', async () => {
    const { app } = await makeApp({ seed: false });
    try {
      const res = await api(app, "GET", "/health");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { status: "ok" });
    } finally {
      await app.close();
    }
  });
});
