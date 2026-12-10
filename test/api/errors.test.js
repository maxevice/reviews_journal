// Коди помилок з docs/errors.md, яких не перевіряють тести сценаріїв: завелике тіло (413),
// тіло не JSON (415), невідома адреса (404, Т2), джерело повернуло сміття (502, Т5).
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import {
  createFakeSource,
  FAKE_SOURCE_TITLES,
} from "../../src/modules/catalog/index.js";
import { api, login, makeApp, tableRows } from "../helpers.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Формат помилки (Т2): рівно `{ error, message, bp }`, message — непорожній текст. */
function assertError(res, status, error) {
  assert.equal(res.status, status);
  assert.deepEqual(Object.keys(res.body).sort(), ["bp", "error", "message"]);
  assert.equal(res.body.error, error);
  assert.equal(typeof res.body.message, "string");
  assert.notEqual(res.body.message, "");
  assert.match(res.body.bp, UUID);
}

describe("errors", () => {
  let ctx;
  afterEach(() => ctx.app.close());

  test("тіло завелике — 413 payload_too_large, нічого не змінюється", async () => {
    ctx = await makeApp();
    const token = await login(ctx.app, "carol");
    const before = tableRows(ctx.app, "reviews");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title_id: 2, text: "x".repeat(2 * 1024 * 1024) }),
    });
    assertError(res, 413, "payload_too_large");
    assert.deepEqual(tableRows(ctx.app, "reviews"), before);
  });

  test("тіло не JSON — 415 unsupported_media_type, нічого не змінюється", async () => {
    ctx = await makeApp();
    const token = await login(ctx.app, "carol");
    const before = tableRows(ctx.app, "reviews");
    // docs/errors.md: будь-який інший Content-Type, зокрема text/plain.
    for (const [type, body] of [
      ["text/plain", '{"title_id": 2}'],
      ["text/plain; charset=utf-8", "title_id=2"],
      ["application/xml", "<review><title_id>2</title_id></review>"],
    ]) {
      const res = await api(ctx.app, "POST", "/api/reviews", {
        token,
        headers: { "content-type": type },
        body,
      });
      assertError(res, 415, "unsupported_media_type");
    }
    assert.deepEqual(tableRows(ctx.app, "reviews"), before);
  });

  test("Т2: невідома адреса — 404 not_found у тому самому форматі", async () => {
    ctx = await makeApp();
    for (const [method, url] of [
      ["GET", "/api/nothing-here"],
      ["POST", "/api/titles"],
      ["GET", "/"],
    ]) {
      assertError(await api(ctx.app, method, url), 404, "not_found");
    }
  });

  test("Т5: джерело повернуло некоректний тайтл — 502 bad_gateway, у каталог нічого не потрапляє", async () => {
    const valid = {
      type: "film",
      name: "Valid",
      year: 2000,
      poster_url: null,
      description: null,
      genres: ["Drama"],
    };
    const broken = {
      "no-type": { type: undefined },
      "type-book": { type: "book" },
      "name-missing": { name: undefined },
      "name-number": { name: 42 },
      "name-empty": { name: "" },
      "year-text": { year: "2000" },
      "year-fraction": { year: 2000.5 },
      "genres-missing": { genres: undefined },
      "genres-text": { genres: "Drama" },
    };
    const source = createFakeSource({
      titles: [
        ...FAKE_SOURCE_TITLES, // для початкових даних
        { external_id: "valid", ...valid },
        { external_id: "valid-no-year", ...valid, year: null },
        ...Object.entries(broken).map(([id, patch]) => ({
          external_id: id,
          ...valid,
          ...patch,
        })),
      ],
    });
    ctx = await makeApp({ source });
    const token = await login(ctx.app, "alice");
    const before = tableRows(ctx.app, "titles");
    for (const id of Object.keys(broken)) {
      const res = await api(ctx.app, "POST", "/api/titles/import", {
        token,
        body: { source: source.name, external_id: id },
      });
      assert.equal(res.status, 502, id);
      assert.equal(res.body.error, "bad_gateway", id);
    }
    assert.deepEqual(tableRows(ctx.app, "titles"), before);

    // Ті самі перевірки пропускають коректний тайтл, зокрема без року.
    for (const id of ["valid", "valid-no-year"]) {
      const res = await api(ctx.app, "POST", "/api/titles/import", {
        token,
        body: { source: source.name, external_id: id },
      });
      assert.equal(res.status, 201, id);
    }
  });
});
