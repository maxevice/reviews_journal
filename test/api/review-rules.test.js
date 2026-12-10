// Правила рев'ю, яких не перевіряють тести сценаріїв: відповідність аспекту типу тайтлу
// (docs/er.md: screen — фільм і серіал, game — гра), зміна тексту в PATCH (сценарій 5),
// rewatch_comment: null без rewatch (docs/errors.md: 400 лише для коментаря без rewatch).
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

describe("review rules", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp();
  });
  afterEach(() => ctx.app.close());

  test("аспект гри до фільму — 400 aspect_not_applicable, рев'ю не створюється", async () => {
    const token = await login(ctx.app, "carol");
    const before = tableRows(ctx.app, "reviews");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: {
        title_id: SEED.titles.arrival,
        aspects: [{ aspect: "gameplay", score: 5 }],
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "aspect_not_applicable");
    assert.deepEqual(tableRows(ctx.app, "reviews"), before);
  });

  test("аспект screen до серіалу приймається, як і до фільму", async () => {
    const token = await login(ctx.app, "carol");
    const review = await createReview(ctx.app, token, {
      title_id: SEED.titles.dark,
      aspects: [
        { aspect: "acting", score: 8 },
        { aspect: "ending", score: 6 },
      ],
    });
    assert.deepEqual(
      review.aspects.map((a) => [a.aspect, a.score]),
      [
        ["acting", 8],
        ["ending", 6],
      ],
    );
  });

  test("сценарій 5: PATCH змінює текст, решта рев'ю лишається", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const before = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { text: "Переглянуте враження." },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.text, "Переглянуте враження.");
    const after = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    assert.deepEqual(after, {
      ...before,
      text: "Переглянуте враження.",
      updated_at: after.updated_at,
    });
  });

  test("критерій 9: коментар повторного перегляду в чернетці, навіть без rewatch, — 400 rewatch_not_allowed", async () => {
    const token = await login(ctx.app, "carol");
    const id = SEED.reviews.carolDuneDraft;
    const before = await myReviews(ctx.app, token);
    const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { rewatch_comment: "again" },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "rewatch_not_allowed");
    assert.deepEqual(await myReviews(ctx.app, token), before);
  });

  test("rewatch_comment: null без rewatch в опублікованому рев'ю — не помилка", async () => {
    const token = await login(ctx.app, "bob");
    const id = SEED.reviews.bobDune;
    const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { rewatch_comment: null },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.rewatch, false);
    assert.equal(res.body.rewatch_comment, null);
  });
});
