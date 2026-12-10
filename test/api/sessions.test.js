// Сесії (docs/er.md, таблиця sessions): у БД лежить хеш токена, а не сам токен.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, test } from "node:test";
import { api, login, makeApp, tableRows } from "../helpers.js";

describe("sessions", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp();
  });
  afterEach(() => ctx.app.close());

  test("token_hash — SHA-256 токена в hex; самого токена в БД немає", async () => {
    const token = await login(ctx.app, "alice");
    const [session] = tableRows(ctx.app, "sessions");
    assert.equal(
      session.token_hash,
      createHash("sha256").update(token).digest("hex"),
    );
    assert.ok(!JSON.stringify(tableRows(ctx.app, "sessions")).includes(token));

    // Вихід шукає сесію за тим самим хешем і видаляє її.
    const res = await api(ctx.app, "POST", "/api/logout", { token });
    assert.equal(res.status, 204);
    assert.deepEqual(tableRows(ctx.app, "sessions"), []);
  });
});
