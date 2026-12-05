// Сценарії 3–6: чернетка, публікація, редагування, видалення (spec, критерії 5–9, 14–16).
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  api,
  createReview,
  login,
  makeApp,
  myReviews,
  publish,
  registerAndLogin,
  SEED,
  tableRows,
} from "../helpers.js";

const HOUR_MS = 60 * 60 * 1000;

describe("reviews", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp();
  });
  afterEach(() => ctx.app.close());

  test("критерій 5: повторна публікація — 200, стан і published_at не змінюються", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const before = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    assert.equal(before.status, "published");

    ctx.clock.advance(HOUR_MS);
    const res = await publish(ctx.app, token, id);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "published");
    assert.equal(res.body.published_at, before.published_at);
    assert.deepEqual(res.body, before);
  });

  test("критерій 5: перша публікація ставить published_at", async () => {
    const token = await login(ctx.app, "carol");
    ctx.clock.advance(HOUR_MS);
    const res = await publish(ctx.app, token, SEED.reviews.carolDuneDraft);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "published");
    assert.equal(res.body.published_at, ctx.clock.now().toISOString());
  });

  test("критерій 6: нове рев'ю — чернетка навіть без жодного поля рев'ю", async () => {
    const token = await registerAndLogin(ctx.app, "dave");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.arrival },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, "draft");
    assert.equal(res.body.author, "dave");
    assert.equal(res.body.score, null);
    assert.equal(res.body.text, null);
    assert.equal(res.body.rewatch, false);
    assert.equal(res.body.published_at, null);
    assert.deepEqual(res.body.aspects, []);
    assert.equal(res.body.title.name, "Arrival");
  });

  test("критерій 6: друге рев'ю на ту саму пару — 409, перше не змінилося", async () => {
    const token = await registerAndLogin(ctx.app, "dave");
    const first = await createReview(ctx.app, token, {
      title_id: SEED.titles.arrival,
      score: 7,
      text: "first",
    });
    const reviewsBefore = tableRows(ctx.app, "reviews").length;

    const second = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: {
        title_id: SEED.titles.arrival,
        score: 3,
        text: "second",
        aspects: [{ aspect: "plot", score: 2 }],
      },
    });
    assert.equal(second.status, 409);
    assert.equal(second.body.error, "review_exists");
    assert.equal(tableRows(ctx.app, "reviews").length, reviewsBefore);
    assert.deepEqual(await myReviews(ctx.app, token), [first]);
  });

  test("критерій 6: рев'ю на тайтл, якого немає в каталозі, — 400 bad_request, рев'ю не створюється", async () => {
    const token = await login(ctx.app, "alice");
    const before = tableRows(ctx.app, "reviews").length;
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: 999 },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "bad_request");
    assert.equal(tableRows(ctx.app, "reviews").length, before);
  });

  test("критерій 7: публікація без загальної оцінки — 400, лишається чернеткою", async () => {
    const token = await login(ctx.app, "bob");
    const id = SEED.reviews.bobDarkDraft;
    const res = await publish(ctx.app, token, id);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "score_required");
    const review = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    assert.equal(review.status, "draft");
    assert.equal(review.published_at, null);
  });

  test("критерій 8: PATCH з полем status чи іншим невідомим полем — 400, рев'ю не змінюється", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const current = async () =>
      (await myReviews(ctx.app, token)).find((r) => r.id === id);
    const before = await current();
    assert.equal(before.status, "published");

    for (const body of [
      { status: "draft" },
      { status: "draft", text: "changed" },
      { published_at: null },
      { unknown: 1 },
    ]) {
      const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
        token,
        body,
      });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error, "bad_request");
    }
    assert.deepEqual(await current(), before);
  });

  test("критерій 8: зняття оцінки в опублікованому — 400 score_required, рев'ю не змінюється", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const cleared = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { score: null },
    });
    assert.equal(cleared.status, 400);
    assert.equal(cleared.body.error, "score_required");
    const review = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    assert.equal(review.status, "published");
    assert.equal(review.score, 9);
  });

  test("критерій 9: зняття прапорця повторного перегляду видаляє коментар", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const before = (await myReviews(ctx.app, token)).find((r) => r.id === id);
    assert.equal(before.rewatch, true);
    assert.equal(before.rewatch_comment, "Even better on IMAX.");

    const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { rewatch: false },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.rewatch, false);
    assert.equal(res.body.rewatch_comment, null);

    const back = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: { rewatch: true },
    });
    assert.equal(back.body.rewatch, true);
    assert.equal(
      back.body.rewatch_comment,
      null,
      "comment is gone, not hidden",
    );
  });

  test("критерій 9: повторний перегляд у чернетці — 400 rewatch_not_allowed", async () => {
    const token = await login(ctx.app, "carol");
    const id = SEED.reviews.carolDuneDraft;
    const before = await myReviews(ctx.app, token);
    for (const body of [
      { rewatch: true },
      { rewatch: true, rewatch_comment: "again" },
    ]) {
      const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
        token,
        body,
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error, "rewatch_not_allowed");
    }
    assert.deepEqual(await myReviews(ctx.app, token), before);
  });

  test("критерій 9: коментар повторного перегляду без rewatch: true — 400 bad_request", async () => {
    const token = await login(ctx.app, "bob");
    const id = SEED.reviews.bobDune; // опубліковане, rewatch: false
    const before = await myReviews(ctx.app, token);
    for (const body of [
      { rewatch_comment: "again" },
      { rewatch: false, rewatch_comment: "again" },
    ]) {
      const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
        token,
        body,
      });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error, "bad_request");
    }
    assert.deepEqual(await myReviews(ctx.app, token), before);
  });

  test("сценарій 5: редагування змінює оцінки й аспекти, старі значення не зберігаються", async () => {
    const token = await login(ctx.app, "bob");
    const id = SEED.reviews.bobDune;
    const res = await api(ctx.app, "PATCH", `/api/reviews/${id}`, {
      token,
      body: {
        score: 8,
        aspects: [
          { aspect: "plot", score: 8.5, comment: "Grew on me." },
          { aspect: "acting", score: null, comment: null },
        ],
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.score, 8);
    assert.deepEqual(
      res.body.aspects.map((a) => [a.aspect, a.score, a.comment]),
      [
        ["plot", 8.5, "Grew on me."],
        ["visuals", 9, null],
      ],
    );
  });

  test("критерій 14: аспект, що не підходить типу тайтлу, — 400 aspect_not_applicable", async () => {
    const token = await registerAndLogin(ctx.app, "dave");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: {
        title_id: SEED.titles.hades,
        aspects: [{ aspect: "acting", score: 5 }],
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "aspect_not_applicable");
  });

  test("критерій 6: аспект, якого немає в довіднику, — 400 bad_request, рев'ю не створюється", async () => {
    const token = await registerAndLogin(ctx.app, "erin");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: {
        title_id: SEED.titles.dune,
        aspects: [{ aspect: "directing", score: 5 }],
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "bad_request");
    assert.deepEqual(await myReviews(ctx.app, token), []);
  });

  test("критерій 6: PATCH з аспектом, якого немає в довіднику, — 400 bad_request, рев'ю не змінюється", async () => {
    const token = await login(ctx.app, "alice");
    const url = `/api/reviews/${SEED.reviews.aliceDune}`;
    const before = (await myReviews(ctx.app, token)).find(
      (r) => r.id === SEED.reviews.aliceDune,
    );
    const res = await api(ctx.app, "PATCH", url, {
      token,
      body: { text: "changed", aspects: [{ aspect: "directing", score: 5 }] },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "bad_request");
    const after = (await myReviews(ctx.app, token)).find(
      (r) => r.id === SEED.reviews.aliceDune,
    );
    assert.deepEqual(after, before);
  });

  test("Т2: невалідний JSON — 400 у форматі { error, message, bp }", async () => {
    const token = await registerAndLogin(ctx.app, "frank");
    const res = await api(ctx.app, "POST", "/api/reviews", {
      token,
      headers: { "content-type": "application/json" },
      body: "{ not json",
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "bad_request");
    assert.ok(res.body.message);
    assert.ok(res.body.bp);
  });

  for (const [where, body] of [
    ["загальна 0", { score: 0 }],
    ["загальна 11", { score: 11 }],
    ["загальна 0.5", { score: 0.5 }],
    ["загальна 7.3 (крок не 0,5)", { score: 7.3 }],
    ["загальна 7.25 (крок не 0,5)", { score: 7.25 }],
    ["аспект 7.3", { aspects: [{ aspect: "plot", score: 7.3 }] }],
    ["аспект 0", { aspects: [{ aspect: "plot", score: 0 }] }],
    ["аспект 11", { aspects: [{ aspect: "plot", score: 11 }] }],
  ]) {
    test(`критерій 14: оцінка поза 1–10 чи з кроком не 0,5 (${where}) — 400`, async () => {
      const token = await login(ctx.app, "carol");
      const created = await api(ctx.app, "POST", "/api/reviews", {
        token,
        body: { title_id: SEED.titles.arrival, ...body },
      });
      assert.equal(created.status, 400);
      const patched = await api(
        ctx.app,
        "PATCH",
        `/api/reviews/${SEED.reviews.carolDuneDraft}`,
        { token, body },
      );
      assert.equal(patched.status, 400);
      const draft = (await myReviews(ctx.app, token)).find(
        (r) => r.id === SEED.reviews.carolDuneDraft,
      );
      assert.equal(draft.score, 6);
    });
  }

  test("критерій 14: межі 1 і 10 приймаються на POST і PATCH", async () => {
    const token = await registerAndLogin(ctx.app, "dave");
    const res = await createReview(ctx.app, token, {
      title_id: SEED.titles.dark,
      score: 1,
      aspects: [{ aspect: "plot", score: 10 }],
    });
    assert.equal(res.score, 1);
    assert.equal(res.aspects[0].score, 10);

    const patched = await api(ctx.app, "PATCH", `/api/reviews/${res.id}`, {
      token,
      body: { score: 10, aspects: [{ aspect: "plot", score: 1 }] },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.score, 10);
    assert.equal(patched.body.aspects[0].score, 1);
  });

  test("критерій 15: символи рахуються як кодові точки Unicode (емодзі — одна)", async () => {
    const token = await registerAndLogin(ctx.app, "emoji");
    const smile = "😀"; // одна кодова точка, дві одиниці UTF-16
    const ok = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.dune, text: smile.repeat(10_000) },
    });
    assert.equal(ok.status, 201);
    assert.equal([...ok.body.text].length, 10_000);
    const tooLong = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.arrival, text: smile.repeat(10_001) },
    });
    assert.equal(tooLong.status, 400);
  });

  test("критерій 15: текст 10 000 символів приймається, 10 001 — 400", async () => {
    const token = await registerAndLogin(ctx.app, "dave");
    const ok = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.dune, text: "a".repeat(10_000) },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.text.length, 10_000);

    const tooLong = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.arrival, text: "a".repeat(10_001) },
    });
    assert.equal(tooLong.status, 400);

    const patched = await api(ctx.app, "PATCH", `/api/reviews/${ok.body.id}`, {
      token,
      body: { text: "b".repeat(10_001) },
    });
    assert.equal(patched.status, 400);
    const kept = (await myReviews(ctx.app, token)).find(
      (r) => r.id === ok.body.id,
    );
    assert.equal(kept.text, "a".repeat(10_000));
  });

  test("критерій 15: ліміти коментарів — аспект 2 500, повторний перегляд 1 000", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceArrival;
    const patch = (body) =>
      api(ctx.app, "PATCH", `/api/reviews/${id}`, { token, body });
    const aspect = (comment) => ({
      aspects: [{ aspect: "plot", comment }],
    });
    assert.equal((await patch(aspect("c".repeat(2_500)))).status, 200);
    assert.equal((await patch(aspect("c".repeat(2_501)))).status, 400);
    const rewatch = (c) => ({ rewatch: true, rewatch_comment: c });
    assert.equal((await patch(rewatch("r".repeat(1_000)))).status, 200);
    assert.equal((await patch(rewatch("r".repeat(1_001)))).status, 400);
  });

  for (const [state, id, owner] of [
    ["опубліковане", SEED.reviews.aliceDune, "alice"],
    ["чернетка", SEED.reviews.carolDuneDraft, "carol"],
  ]) {
    test(`критерій 16: дії з чужим рев'ю (${state}) — 403, рев'ю не змінюється`, async () => {
      const bob = await login(ctx.app, "bob");
      const ownerToken = await login(ctx.app, owner);
      const before = await myReviews(ctx.app, ownerToken);

      const attempts = [
        ["PATCH", `/api/reviews/${id}`, { score: 1, text: "hijacked" }],
        ["POST", `/api/reviews/${id}/publish`, undefined],
        ["DELETE", `/api/reviews/${id}`, undefined],
      ];
      for (const [method, url, body] of attempts) {
        const res = await api(ctx.app, method, url, { token: bob, body });
        assert.equal(res.status, 403, `${method} ${url}`);
        assert.equal(res.body.error, "forbidden");
      }
      assert.deepEqual(await myReviews(ctx.app, ownerToken), before);
    });
  }

  test("критерій 16: дії з неіснуючим рев'ю — 404 not_found", async () => {
    const token = await login(ctx.app, "bob");
    for (const [method, url] of [
      ["PATCH", "/api/reviews/999"],
      ["POST", "/api/reviews/999/publish"],
      ["DELETE", "/api/reviews/999"],
    ]) {
      const res = await api(ctx.app, method, url, {
        token,
        body: method === "PATCH" ? {} : undefined,
      });
      assert.equal(res.status, 404, `${method} ${url}`);
      assert.equal(res.body.error, "not_found");
    }
  });
});
