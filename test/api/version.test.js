// Т24 (spec.md; docs/api.md, «Службові адреси»): GET /version → 200 {"sha":"<SHA>"};
// SHA — зі змінної RENDER_GIT_COMMIT (ADR 0025), без неї — "unknown".
// Застосунок збирається з конфігурації, як у src/server.js: loadConfig → buildApp.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import { loadConfig } from "../../src/modules/shared/index.js";
import { api, createTestDatabase } from "../helpers.js";

async function appFor(env) {
  const config = loadConfig({ DB_PATH: ":memory:", ...env });
  const app = buildApp({
    db: await createTestDatabase(),
    logger: false,
    sha: config.sha,
  });
  await app.ready();
  return app;
}

describe("version", () => {
  test("Т24: GET /version — SHA з RENDER_GIT_COMMIT, без токена", async () => {
    const sha = "3f1c2a9d8e7b6a5c4d3e2f1a0b9c8d7e6f5a4b3c";
    const app = await appFor({ RENDER_GIT_COMMIT: sha });
    try {
      const res = await api(app, "GET", "/version");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { sha });
    } finally {
      await app.close();
    }
  });

  test('Т24: локально, де SHA невідомий, — {"sha":"unknown"}', async () => {
    for (const env of [{}, { RENDER_GIT_COMMIT: "" }]) {
      const app = await appFor(env);
      try {
        const res = await api(app, "GET", "/version");
        assert.equal(res.status, 200, JSON.stringify(env));
        assert.deepEqual(res.body, { sha: "unknown" }, JSON.stringify(env));
      } finally {
        await app.close();
      }
    }
  });
});
