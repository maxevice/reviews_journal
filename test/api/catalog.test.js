// Сценарій 2: додати тайтл (spec, критерій 4; Т5).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import {
  createCatalogService,
  createFakeSource,
} from "../../src/modules/catalog/index.js";
import { api, login, makeApp, SEED, tableRows } from "../helpers.js";

describe("catalog", () => {
  let ctx;
  let token;
  before(async () => {
    ctx = await makeApp();
    token = await login(ctx.app, "alice");
  });
  after(() => ctx.app.close());

  const importBody = (external_id) => ({ source: "static", external_id });

  test("сценарій 2: пошук у джерелі потребує токена й повертає результати", async () => {
    assert.equal(
      (await api(ctx.app, "GET", "/api/catalog/search?q=dune")).status,
      401,
    );
    const res = await api(ctx.app, "GET", "/api/catalog/search?q=dune", {
      token,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.results.map((r) => r.external_id).sort(), [
      "film-dune-1984",
      "film-dune-2021",
    ]);
    const games = await api(
      ctx.app,
      "GET",
      "/api/catalog/search?q=e&type=game",
      { token },
    );
    assert.ok(games.body.results.length > 0);
    assert.ok(games.body.results.every((r) => r.type === "game"));
  });

  test("критерій 4: повторне додавання повертає наявний тайтл без дубля", async () => {
    const before = tableRows(ctx.app, "titles").length;
    const first = await api(ctx.app, "POST", "/api/titles/import", {
      token,
      body: importBody("series-severance-2022"),
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.name, "Severance");
    assert.deepEqual(first.body.genres, ["Drama", "Thriller"]);

    const second = await api(ctx.app, "POST", "/api/titles/import", {
      token,
      body: importBody("series-severance-2022"),
    });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(tableRows(ctx.app, "titles").length, before + 1);
  });

  test("критерій 4: одночасне додавання того самого тайтлу дає один запис", async () => {
    const before = tableRows(ctx.app, "titles").length;
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        api(ctx.app, "POST", "/api/titles/import", {
          token,
          body: importBody("game-outer-wilds-2019"),
        }),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
    assert.equal(new Set(results.map((r) => r.body.id)).size, 1);
    assert.equal(tableRows(ctx.app, "titles").length, before + 1);
  });

  test("критерій 4: external_id, якого немає в джерелі, — 400 bad_request; невідоме джерело — 400 unknown_source", async () => {
    const before = tableRows(ctx.app, "titles").length;
    const missing = await api(ctx.app, "POST", "/api/titles/import", {
      token,
      body: importBody("film-does-not-exist"),
    });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, "bad_request");
    const unknown = await api(ctx.app, "POST", "/api/titles/import", {
      token,
      body: { source: "elsewhere", external_id: "film-dune-2021" },
    });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.body.error, "unknown_source");
    assert.equal(tableRows(ctx.app, "titles").length, before);
  });

  test("Т5: джерело недоступне — 503, нових тайтлів немає, каталог читається", async () => {
    const { app, source } = await makeApp();
    try {
      const t = await login(app, "alice");
      const before = tableRows(app, "titles").length;
      source.setMode("unavailable");

      const search = await api(app, "GET", "/api/catalog/search?q=dune", {
        token: t,
      });
      assert.equal(search.status, 503);
      assert.equal(search.body.error, "service_unavailable");
      assert.ok(search.body.bp);

      const add = await api(app, "POST", "/api/titles/import", {
        token: t,
        body: importBody("film-dune-1984"),
      });
      assert.equal(add.status, 503);
      assert.equal(tableRows(app, "titles").length, before);

      const existing = await api(app, "POST", "/api/titles/import", {
        token: t,
        body: importBody("film-dune-2021"),
      });
      assert.equal(existing.status, 200);

      const page = await api(app, "GET", `/api/titles/${SEED.titles.dune}`);
      assert.equal(page.status, 200);
      assert.equal(page.body.title.name, "Dune");
    } finally {
      await app.close();
    }
  });

  test("Т5: недоступність джерела повторюється (до 2 повторів), некоректна відповідь — ні", async () => {
    const { app, source } = await makeApp();
    try {
      const t = await login(app, "alice");
      const search = () =>
        api(app, "GET", "/api/catalog/search?q=dune", { token: t });

      source.setMode("unavailable", { times: 2 });
      let calls = source.calls;
      assert.equal((await search()).status, 200, "third attempt succeeds");
      assert.equal(source.calls - calls, 3);

      source.setMode("unavailable", { times: 3 });
      calls = source.calls;
      assert.equal((await search()).status, 503);
      assert.equal(source.calls - calls, 3, "1 attempt + 2 retries");

      source.setMode("invalid", { times: 1 });
      calls = source.calls;
      assert.equal((await search()).status, 502);
      assert.equal(source.calls - calls, 1);
    } finally {
      await app.close();
    }
  });

  test("Т5: джерело не відповідає довше за таймаут — 503 після повторів", async () => {
    const source = createFakeSource();
    source.setMode("hang");
    const catalog = createCatalogService({
      repo: {},
      source,
      clock: { now: () => new Date() },
      sourceTimeoutMs: 20,
    });
    await assert.rejects(catalog.search("dune"), {
      status: 503,
      message: "External source timed out",
    });
    assert.equal(source.calls, 3);
  });

  test("Т5: джерело відповідає некоректно — 502, нових тайтлів немає", async () => {
    const { app, source } = await makeApp();
    try {
      const t = await login(app, "alice");
      const before = tableRows(app, "titles").length;
      source.setMode("invalid");
      const add = await api(app, "POST", "/api/titles/import", {
        token: t,
        body: importBody("film-dune-1984"),
      });
      assert.equal(add.status, 502);
      assert.equal(add.body.error, "bad_gateway");
      assert.equal(tableRows(app, "titles").length, before);
    } finally {
      await app.close();
    }
  });
});
