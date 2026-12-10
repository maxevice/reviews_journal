// Лог (ADR 0012): кожна операція БД — з текстом і результатом, зокрема читання, помилка
// й керування транзакцією; процеси поза HTTP (старт) мають власний bp `startup-<uuid>`.
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { api, login, makeApp, SEED } from "../helpers.js";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

describe("logging", () => {
  let ctx;
  afterEach(() => ctx.app.close());

  test("ADR 0012: старт із початковими даними пише рядки з bp startup-<uuid>, і він один на весь старт", async () => {
    ctx = await makeApp({ logLevel: "info" });
    const loaded = ctx.logs.find((l) => l.msg === "seed loaded");
    assert.ok(loaded, "seed loaded is logged");
    assert.match(loaded.bp, new RegExp(`^startup-${UUID}$`));
    const startup = ctx.logs.filter((l) => l.bp?.startsWith("startup-"));
    assert.ok(startup.every((l) => l.bp === loaded.bp));
  });

  test("ADR 0012: читання з БД логується з текстом запиту й кількістю рядків", async () => {
    ctx = await makeApp({ logLevel: "debug" });
    ctx.logs.length = 0;
    const res = await api(ctx.app, "GET", `/api/titles/${SEED.titles.dune}`);
    assert.equal(res.status, 200);
    const reads = ctx.logs.filter((l) => l.msg === "db query");
    // get — один рядок тайтлу; all — список рев'ю тайтлу.
    assert.ok(
      reads.some((l) => l.db.startsWith("SELECT") && l.rows === 1),
      JSON.stringify(reads),
    );
    assert.ok(
      reads.some((l) => l.db.startsWith("SELECT") && l.rows === 2),
      JSON.stringify(reads),
    );
    for (const l of reads) assert.equal(typeof l.rows, "number");
  });

  test("ADR 0012: операція БД, що впала, логується з текстом запиту й помилкою; транзакція — BEGIN і ROLLBACK", async () => {
    ctx = await makeApp({ logLevel: "debug" });
    const token = await login(ctx.app, "alice");
    ctx.logs.length = 0;
    // У alice вже є рев'ю на Dune: INSERT падає на UNIQUE, транзакція відкочується.
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.dune, score: 5 },
    });
    assert.equal(res.status, 409);
    const failed = ctx.logs.find((l) => l.msg === "db query failed");
    assert.ok(failed, "failed query is logged");
    assert.match(failed.db, /^INSERT INTO reviews/);
    assert.match(failed.err, /UNIQUE/);
    assert.equal(failed.bp, res.body.bp);
    const control = ctx.logs
      .filter((l) => l.msg === "db transaction")
      .map((l) => l.db);
    assert.deepEqual(control, ["BEGIN IMMEDIATE", "ROLLBACK"]);
  });
});
