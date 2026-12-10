// Формат вхідних даних (docs/errors.md, docs/api.md): поле чи параметр адреси не того
// формату — 400 bad_request, і нічого не змінюється; аспекти в одному запиті не повторюються;
// порожній аспект у POST не зберігається.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  api,
  createReview,
  login,
  makeApp,
  myReviews,
  SEED,
  tableRows,
} from "../helpers.js";

/** 400 bad_request у форматі `{ error, message, bp }`; message — непорожній текст для людини. */
function assertBadRequest(res, label) {
  assert.equal(res.status, 400, label);
  assert.equal(res.body.error, "bad_request", label);
  assert.equal(typeof res.body.message, "string", label);
  assert.notEqual(res.body.message, "", label);
}

describe("validation", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp();
  });
  afterEach(() => ctx.app.close());

  describe("параметр адреси не того формату — 400, а не 404 (docs/errors.md)", () => {
    test("id тайтлу — не ціле число від 1", async () => {
      for (const id of ["abc", "0", "-1", "1.5"]) {
        assertBadRequest(
          await api(ctx.app, "GET", `/api/titles/${id}`),
          `/api/titles/${id}`,
        );
      }
      // Правильний формат, але тайтлу немає — 404.
      const missing = await api(ctx.app, "GET", "/api/titles/999");
      assert.equal(missing.status, 404);
    });

    test("ключ аспекту довший за 50 символів", async () => {
      assertBadRequest(
        await api(ctx.app, "GET", `/api/rankings/${"a".repeat(51)}`),
      );
      const missing = await api(
        ctx.app,
        "GET",
        `/api/rankings/${"a".repeat(50)}`,
      );
      assert.equal(missing.status, 404);
    });

    test("ім'я довше за 20 символів", async () => {
      assertBadRequest(
        await api(ctx.app, "GET", `/api/users/${"a".repeat(21)}`),
      );
      const missing = await api(ctx.app, "GET", `/api/users/${"a".repeat(20)}`);
      assert.equal(missing.status, 404);
    });

    test("id рев'ю — не ціле число від 1: публікація, зміна, видалення", async () => {
      const token = await login(ctx.app, "carol");
      const before = tableRows(ctx.app, "reviews");
      for (const id of ["abc", "0"]) {
        for (const [method, url, body] of [
          ["POST", `/api/reviews/${id}/publish`],
          ["PATCH", `/api/reviews/${id}`, { text: "x" }],
          ["DELETE", `/api/reviews/${id}`],
        ]) {
          assertBadRequest(
            await api(ctx.app, method, url, { token, body }),
            `${method} ${url}`,
          );
        }
      }
      assert.deepEqual(tableRows(ctx.app, "reviews"), before);
    });
  });

  describe("поле тіла не того типу — 400 bad_request", () => {
    test("імпорт: source не рядок, порожній чи довший за 50 — bad_request, а не unknown_source", async () => {
      const token = await login(ctx.app, "alice");
      const titles = tableRows(ctx.app, "titles");
      for (const source of [{ name: "static" }, "", "s".repeat(51)]) {
        assertBadRequest(
          await api(ctx.app, "POST", "/api/titles/import", {
            token,
            body: { source, external_id: "film-dune-1984" },
          }),
          JSON.stringify(source),
        );
      }
      assert.deepEqual(tableRows(ctx.app, "titles"), titles);
    });

    test("PATCH: rewatch не boolean — рев'ю не змінюється", async () => {
      const token = await login(ctx.app, "alice");
      const before = tableRows(ctx.app, "reviews");
      assertBadRequest(
        await api(ctx.app, "PATCH", `/api/reviews/${SEED.reviews.aliceDune}`, {
          token,
          body: { rewatch: "yes" },
        }),
      );
      assert.deepEqual(tableRows(ctx.app, "reviews"), before);
    });

    test("вхід: ім'я чи пароль не рядок або довші за ліміт — 400, а не 401", async () => {
      for (const body of [
        { name: { first: "alice" }, password: "alice-password" },
        { name: "alice", password: { value: "alice-password" } },
        { name: "a".repeat(21), password: "alice-password" },
        { name: "alice", password: "p".repeat(1000) },
      ]) {
        assertBadRequest(
          await api(ctx.app, "POST", "/api/login", { body }),
          JSON.stringify(body).slice(0, 60),
        );
      }
      assert.deepEqual(tableRows(ctx.app, "sessions"), []);
    });
  });

  describe("аспекти в тілі рев'ю (docs/api.md)", () => {
    test("аспект, повторений у POST, — 400, рев'ю не створюється", async () => {
      const token = await login(ctx.app, "carol");
      const before = tableRows(ctx.app, "reviews");
      assertBadRequest(
        await api(ctx.app, "POST", "/api/reviews", {
          token,
          body: {
            title_id: SEED.titles.arrival,
            aspects: [
              { aspect: "plot", score: 5 },
              { aspect: "acting", score: 6 },
              { aspect: "plot", score: 9 },
            ],
          },
        }),
      );
      assert.deepEqual(tableRows(ctx.app, "reviews"), before);
    });

    test("аспект, повторений у PATCH, — 400, аспекти рев'ю не змінюються", async () => {
      const token = await login(ctx.app, "alice");
      const aspects = tableRows(ctx.app, "review_aspects");
      assertBadRequest(
        await api(ctx.app, "PATCH", `/api/reviews/${SEED.reviews.aliceDune}`, {
          token,
          body: {
            aspects: [
              { aspect: "plot", score: 1 },
              { aspect: "plot", comment: "again" },
            ],
          },
        }),
      );
      assert.deepEqual(tableRows(ctx.app, "review_aspects"), aspects);
    });

    test("POST: аспект лише з коментарем зберігається, без оцінки й коментаря — ні", async () => {
      const token = await login(ctx.app, "carol");
      const review = await createReview(ctx.app, token, {
        title_id: SEED.titles.arrival,
        aspects: [
          { aspect: "plot", comment: "тільки коментар" },
          { aspect: "acting", score: null, comment: null },
          { aspect: "pacing" },
          { aspect: "visuals", score: 7 },
        ],
      });
      const shape = (aspects) =>
        aspects.map((a) => [a.aspect, a.score, a.comment]);
      const expected = [
        ["plot", null, "тільки коментар"],
        ["visuals", 7, null],
      ];
      assert.deepEqual(shape(review.aspects), expected);
      const mine = (await myReviews(ctx.app, token)).find(
        (r) => r.id === review.id,
      );
      assert.deepEqual(shape(mine.aspects), expected);
    });
  });
});
