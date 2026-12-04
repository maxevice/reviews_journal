// Технічні критерії spec: Т1, Т2, Т4, Т6 (Т3 — сам `npm test`, Т5 — test/api/catalog.test.js).
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  api,
  importTitle,
  login,
  makeApp,
  SEED,
  tableRows,
} from "../helpers.js";

describe("technical", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp({ logLevel: "debug" });
  });
  afterEach(() => ctx.app.close());

  test("Т1: кожен рядок логу запиту містить той самий bp, включно з рядками шару БД", async () => {
    const token = await login(ctx.app, "carol");
    ctx.logs.length = 0;

    const bp = "t1-request-id";
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      headers: { "x-request-id": bp },
      body: {
        title_id: SEED.titles.arrival,
        score: 8,
        aspects: [{ aspect: "plot", score: 7 }],
      },
    });
    assert.equal(res.status, 201);

    assert.ok(ctx.logs.length > 0);
    for (const line of ctx.logs)
      assert.equal(line.bp, bp, JSON.stringify(line));
    const dbLines = ctx.logs.filter((l) => l.db);
    assert.ok(
      dbLines.some(
        (l) => l.db.startsWith("INSERT INTO reviews") && l.changes === 1,
      ),
      "a DB write with its result is logged",
    );
    assert.ok(
      dbLines
        .filter((l) => l.msg === "db query")
        .every((l) => typeof l.ms === "number"),
    );
    assert.ok(
      ctx.logs.some((l) => l.msg === "request completed"),
      "Fastify's own lines carry bp too",
    );
  });

  test("Т1: без X-Request-Id bp — згенерований UUID, той самий у відповіді про помилку", async () => {
    ctx.logs.length = 0;
    const res = await api(ctx.app, "GET", "/api/me/reviews");
    assert.equal(res.status, 401);
    assert.match(res.body.bp, /^[0-9a-f-]{36}$/);
    assert.ok(ctx.logs.every((l) => l.bp === res.body.bp));
  });

  test("Т2: неочікувана помилка — 500 { error, message, bp } без стеку й деталей", async () => {
    ctx.app.storage.failOn((sql) => sql.startsWith("SELECT titles"));
    ctx.logs.length = 0;
    const res = await api(ctx.app, "GET", `/api/titles/${SEED.titles.dune}`, {
      headers: { "x-request-id": "t2-request-id" },
    });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, {
      error: "internal_error",
      message: "Internal Server Error",
      bp: "t2-request-id",
    });
    const logged = ctx.logs.find((l) => l.level >= 50);
    assert.ok(logged?.err?.stack, "details go to the log");
    assert.equal(logged.bp, "t2-request-id");
  });

  test("Т4: збій посередині створення рев'ю — часткових змін немає", async () => {
    const token = await login(ctx.app, "carol");
    const title = await importTitle(ctx.app, token, "game-outer-wilds-2019");
    const tables = ["reviews", "review_titles", "review_aspects"];
    const snapshot = () => tables.map((t) => tableRows(ctx.app, t));
    const before = snapshot();

    // Падає третя операція транзакції: рев'ю й копія тайтлу вже записані.
    ctx.app.storage.failOn((sql) =>
      sql.startsWith("INSERT INTO review_aspects"),
    );
    const body = {
      title_id: title.id,
      score: 9,
      aspects: [{ aspect: "gameplay", score: 9.5 }],
    };
    const failed = await api(ctx.app, "POST", "/api/reviews", { token, body });
    assert.equal(failed.status, 500);
    assert.deepEqual(snapshot(), before);

    ctx.app.storage.failOn(null);
    const retry = await api(ctx.app, "POST", "/api/reviews", { token, body });
    assert.equal(retry.status, 201, "no leftover review blocks a retry");
  });

  test("Т4: збій посередині редагування — рев'ю не змінюється", async () => {
    const token = await login(ctx.app, "bob");
    const before = tableRows(ctx.app, "reviews");
    const aspectsBefore = tableRows(ctx.app, "review_aspects");

    ctx.app.storage.failOn((sql) =>
      sql.startsWith("INSERT INTO review_aspects"),
    );
    const res = await api(
      ctx.app,
      "PATCH",
      `/api/reviews/${SEED.reviews.bobDune}`,
      {
        token,
        body: {
          score: 2,
          text: "changed",
          aspects: [{ aspect: "plot", score: 1 }],
        },
      },
    );
    assert.equal(res.status, 500);
    assert.deepEqual(tableRows(ctx.app, "reviews"), before);
    assert.deepEqual(tableRows(ctx.app, "review_aspects"), aspectsBefore);
  });

  test(
    "Т6: сторінка тайтлу робить не більше 3 запитів до БД",
    {
      skip:
        "Етап B: критерій стосується запитів до SQLite. На етапі A сховище в пам'яті " +
        "рахує власні операції, а не SQL-запити, тож результат нічого не доводить.",
    },
    async () => {
      const before = ctx.app.storage.queryCount;
      const res = await api(ctx.app, "GET", `/api/titles/${SEED.titles.dune}`);
      assert.equal(res.status, 200);
      assert.ok(ctx.app.storage.queryCount - before <= 3);
    },
  );
});
