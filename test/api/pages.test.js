// Сценарії 6–9 на складених сторінках (spec, критерії 10–13).
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  createFakeSource,
  FAKE_SOURCE_TITLES,
} from "../../src/modules/catalog/index.js";
import {
  api,
  createReview,
  importTitle,
  login,
  makeApp,
  myReviews,
  publish,
  registerAndLogin,
  SEED,
  START,
  tableRows,
} from "../helpers.js";

describe("pages", () => {
  let ctx;
  beforeEach(async () => {
    ctx = await makeApp();
  });
  afterEach(() => ctx.app.close());

  const ids = (reviews) => reviews.map((r) => r.id);

  test("критерій 10: видалене рев'ю з оцінками аспектів зникає зі сторінки тайтлу, профілю, власного списку, списку за аспектом і профілю смаку", async () => {
    const token = await login(ctx.app, "alice");
    const id = SEED.reviews.aliceDune;
    const titleUrl = `/api/titles/${SEED.titles.dune}`;
    assert.ok(
      ids((await api(ctx.app, "GET", titleUrl)).body.reviews).includes(id),
    );

    const res = await api(ctx.app, "DELETE", `/api/reviews/${id}`, { token });
    assert.equal(res.status, 204);

    assert.ok(
      !ids((await api(ctx.app, "GET", titleUrl)).body.reviews).includes(id),
    );
    const profile = await api(ctx.app, "GET", "/api/users/alice");
    assert.ok(!ids(profile.body.reviews).includes(id));
    assert.ok(!ids(await myReviews(ctx.app, token)).includes(id));
    assert.ok(
      !tableRows(ctx.app, "review_aspects").some((a) => a.review_id === id),
      "aspect ratings are deleted with the review",
    );
    // і зі списку за аспектом: у Dune лишилась одна оцінка сюжету (bob, 7)
    const ranking = await api(ctx.app, "GET", "/api/rankings/plot");
    const dune = ranking.body.items.find(
      (i) => i.title.id === SEED.titles.dune,
    );
    assert.deepEqual([dune.average, dune.ratings], [7, 1]);
    // і з профілю смаку: Dune більше не дає пари для сюжету
    const plot = profile.body.taste.find((t) => t.aspect === "plot");
    assert.equal(plot.n, 2);

    assert.equal(
      (await api(ctx.app, "DELETE", `/api/reviews/${id}`, { token })).status,
      404,
    );
  });

  test("критерій 11: чернетку бачить лише автор у /api/me/reviews; на сторінці тайтлу й у профілі її немає", async () => {
    const draftId = SEED.reviews.carolDuneDraft;
    const carol = await login(ctx.app, "carol");
    const own = await myReviews(ctx.app, carol);
    assert.deepEqual(
      own.map((r) => [r.id, r.status]),
      [[draftId, "draft"]],
    );

    const bob = await login(ctx.app, "bob");
    const titleUrl = `/api/titles/${SEED.titles.dune}`;
    for (const token of [undefined, bob]) {
      const page = await api(ctx.app, "GET", titleUrl, { token });
      assert.equal(page.status, 200);
      assert.ok(!ids(page.body.reviews).includes(draftId));
      assert.ok(page.body.reviews.every((r) => r.status === "published"));
      const profile = await api(ctx.app, "GET", "/api/users/carol", { token });
      assert.equal(profile.status, 200);
      assert.deepEqual(profile.body.reviews, []);
      assert.deepEqual(profile.body.taste, []);
    }
    const bobOwn = await myReviews(ctx.app, bob);
    assert.ok(!ids(bobOwn).includes(draftId));
    assert.ok(ids(bobOwn).includes(SEED.reviews.bobDarkDraft), "own draft");
  });

  test("критерій 11: чернетка не впливає на профіль смаку", async () => {
    const token = await registerAndLogin(ctx.app, "taster");
    // Три опубліковані рев'ю з оцінкою сюжету й чернетка з нею ж.
    for (const [titleId, score, plot] of [
      [SEED.titles.dune, 6, 6],
      [SEED.titles.arrival, 8, 8],
      [SEED.titles.dark, 10, 10],
    ]) {
      const r = await createReview(ctx.app, token, {
        title_id: titleId,
        score,
        aspects: [{ aspect: "plot", score: plot }],
      });
      assert.equal((await publish(ctx.app, token, r.id)).status, 200);
    }
    const draft = await createReview(ctx.app, token, {
      title_id: SEED.titles.hades,
      score: 1,
      aspects: [{ aspect: "plot", score: 10 }],
    });

    const plotOf = async (viewer) =>
      (
        await api(ctx.app, "GET", "/api/users/taster", { token: viewer })
      ).body.taste.find((t) => t.aspect === "plot");
    const bob = await login(ctx.app, "bob");
    for (const viewer of [undefined, bob, token]) {
      const plot = await plotOf(viewer);
      assert.deepEqual([plot.n, plot.r], [3, 1], "draft pair is not counted");
    }

    // Та сама чернетка після публікації змінює профіль: отже, раніше її справді не враховано.
    assert.equal((await publish(ctx.app, token, draft.id)).status, 200);
    const plot = await plotOf(undefined);
    assert.equal(plot.n, 4);
    assert.notEqual(plot.r, 1);
  });

  test("критерій 12: сторінка тайтлу — дані тайтлу й опубліковані рев'ю з авторами та аспектами", async () => {
    const res = await api(ctx.app, "GET", `/api/titles/${SEED.titles.dune}`);
    assert.equal(res.status, 200);
    const at = START;
    assert.deepEqual(res.body, {
      title: {
        id: 1,
        source: "static",
        external_id: "film-dune-2021",
        type: "film",
        name: "Dune",
        year: 2021,
        poster_url: "https://posters.example/dune-2021.jpg",
        description:
          "A noble family becomes embroiled in a war for a desert planet.",
        genres: ["Adventure", "Science Fiction"],
      },
      reviews: [
        {
          id: 2,
          author: "bob",
          status: "published",
          score: 7.5,
          text: "Beautiful but slow.",
          rewatch: false,
          rewatch_comment: null,
          created_at: at,
          updated_at: at,
          published_at: at,
          aspects: [
            {
              aspect: "acting",
              name: "Акторська гра",
              score: 8,
              comment: "Solid cast.",
            },
            { aspect: "plot", name: "Сюжет", score: 7, comment: null },
            {
              aspect: "visuals",
              name: "Візуальна складова",
              score: 9,
              comment: null,
            },
          ],
        },
        {
          id: 1,
          author: "alice",
          status: "published",
          score: 9,
          text: "Huge, patient and loud in the best way.",
          rewatch: true,
          rewatch_comment: "Even better on IMAX.",
          created_at: at,
          updated_at: at,
          published_at: at,
          aspects: [
            { aspect: "pacing", name: "Темп", score: 7, comment: null },
            {
              aspect: "plot",
              name: "Сюжет",
              score: 8.5,
              comment: "Only half of the book.",
            },
            {
              aspect: "sound",
              name: "Звук і музика",
              score: 9.5,
              comment: null,
            },
            {
              aspect: "visuals",
              name: "Візуальна складова",
              score: 10,
              comment: "Every frame is a painting.",
            },
          ],
        },
      ],
    });
  });

  test("критерій 12: рев'ю на сторінці тайтлу — новіші за часом публікації перші, не за id", async () => {
    const author = async (name) => registerAndLogin(ctx.app, name);
    const early = await author("earlyone");
    const late = await author("lateone");
    // Рев'ю з меншим id публікується пізніше.
    const first = await createReview(ctx.app, late, {
      title_id: SEED.titles.dune,
      score: 6,
    });
    const second = await createReview(ctx.app, early, {
      title_id: SEED.titles.dune,
      score: 7,
    });
    assert.ok(first.id < second.id);
    ctx.clock.advance(60_000);
    await publish(ctx.app, early, second.id);
    ctx.clock.advance(60_000);
    await publish(ctx.app, late, first.id);

    const page = await api(ctx.app, "GET", `/api/titles/${SEED.titles.dune}`);
    assert.deepEqual(ids(page.body.reviews), [
      first.id,
      second.id,
      SEED.reviews.bobDune, // однаковий час публікації — більший id першим
      SEED.reviews.aliceDune,
    ]);
  });

  test("критерій 12: сторінка неіснуючого тайтлу — 404", async () => {
    const res = await api(ctx.app, "GET", "/api/titles/999");
    assert.equal(res.status, 404);
    assert.equal(res.body.error, "not_found");
  });

  describe("критерій 13: список за аспектом", () => {
    let app;
    let rater2;
    let draftId;
    beforeEach(async () => {
      // Окремий застосунок без початкових даних: лише підготовлені оцінки атмосфери.
      ({ app } = await makeApp({ seed: false }));
      const a = await registerAndLogin(app, "rater1");
      const b = await registerAndLogin(app, "rater2");
      rater2 = b;
      const t = {};
      for (const id of [
        "film-dune-2021",
        "film-dune-1984",
        "film-arrival-2016",
        "game-celeste-2018",
        "game-outer-wilds-2019",
      ]) {
        t[id] = (await importTitle(app, a, id)).id;
      }
      const rate = async (token, titleId, score, { draft = false } = {}) => {
        const r = await createReview(app, token, {
          title_id: titleId,
          score: 5,
          aspects: [{ aspect: "atmosphere", score }],
        });
        if (!draft) assert.equal((await publish(app, token, r.id)).status, 200);
        return r;
      };
      // Середня 8 у чотирьох тайтлів (Arrival — з двох оцінок), Outer Wilds — 9.
      await rate(a, t["film-dune-2021"], 8);
      await rate(a, t["film-dune-1984"], 8);
      await rate(a, t["film-arrival-2016"], 7.5);
      await rate(b, t["film-arrival-2016"], 8.5);
      await rate(a, t["game-celeste-2018"], 8);
      await rate(a, t["game-outer-wilds-2019"], 9);
      // Чернетка не враховується.
      draftId = (await rate(b, t["game-outer-wilds-2019"], 1, { draft: true }))
        .id;
    });
    afterEach(() => app.close());

    const row = (i) => [i.title.name, i.title.year, i.average, i.ratings];

    test("критерій 13: за спаданням середньої; рівні — за назвою без регістру, потім роком", async () => {
      const res = await api(app, "GET", "/api/rankings/atmosphere");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.aspect, {
        key: "atmosphere",
        name: "Атмосфера",
      });
      assert.deepEqual(res.body.items.map(row), [
        ["Outer Wilds", 2019, 9, 1],
        ["Arrival", 2016, 8, 2],
        ["celeste", 2018, 8, 1],
        ["Dune", 1984, 8, 1],
        ["Dune", 2021, 8, 1],
      ]);
      assert.equal(res.body.total, 5);
      assert.equal(res.body.limit, 20);
      assert.equal(res.body.offset, 0);
    });

    test("критерій 11: чернетка не впливає на список за аспектом", async () => {
      const outerWilds = async () =>
        (await api(app, "GET", "/api/rankings/atmosphere")).body.items.find(
          (i) => i.title.name === "Outer Wilds",
        );
      // Чернетка rater2 з оцінкою 1 не враховується ні в середній, ні в кількості.
      assert.deepEqual(
        [(await outerWilds()).average, (await outerWilds()).ratings],
        [9, 1],
      );
      // Після публікації та сама оцінка враховується: отже, раніше її справді не було.
      assert.equal((await publish(app, rater2, draftId)).status, 200);
      const after = await outerWilds();
      assert.deepEqual([after.average, after.ratings], [5, 2]);
    });

    test("критерій 13: пагінація limit/offset; limit за замовчуванням 20, межі 1 і 100", async () => {
      const res = await api(
        app,
        "GET",
        "/api/rankings/atmosphere?limit=2&offset=1",
      );
      assert.equal(res.status, 200);
      assert.deepEqual(
        res.body.items.map((i) => i.title.name),
        ["Arrival", "celeste"],
      );
      assert.equal(res.body.total, 5);
      assert.equal(
        (await api(app, "GET", "/api/rankings/atmosphere?limit=100")).status,
        200,
      );
      assert.equal(
        (await api(app, "GET", "/api/rankings/atmosphere?limit=1")).body.items
          .length,
        1,
      );
    });

    for (const query of ["limit=0", "limit=101", "offset=-1", "limit=abc"]) {
      test(`критерій 13: ${query} — 400`, async () => {
        const res = await api(app, "GET", `/api/rankings/atmosphere?${query}`);
        assert.equal(res.status, 400);
        assert.equal(res.body.error, "bad_request");
      });
    }

    test("критерій 13: невідомий аспект — 404; аспект без оцінок — порожній список", async () => {
      const unknown = await api(app, "GET", "/api/rankings/nope");
      assert.equal(unknown.status, 404);
      assert.equal(unknown.body.error, "not_found");
      const empty = await api(app, "GET", "/api/rankings/dialogue");
      assert.equal(empty.status, 200);
      assert.deepEqual([empty.body.items, empty.body.total], [[], 0]);
    });
  });

  test("критерій 13: однакові середня, назва без регістру й рік — за внутрішнім id", async () => {
    const twin = (external_id, name, year) => ({
      external_id,
      type: "film",
      name,
      year,
      poster_url: null,
      description: null,
      genres: [],
    });
    const source = createFakeSource({
      titles: [
        ...FAKE_SOURCE_TITLES,
        twin("film-twin-b", "TWIN", 2020),
        twin("film-twin-a", "Twin", 2020),
        twin("film-twin-c", "twin", 2019),
      ],
    });
    const { app } = await makeApp({ seed: false, source });
    try {
      const token = await registerAndLogin(app, "twinrater");
      const idOf = {};
      // Порядок імпорту задає id: b < a < c.
      for (const ext of ["film-twin-b", "film-twin-a", "film-twin-c"]) {
        idOf[ext] = (await importTitle(app, token, ext)).id;
      }
      // Оцінки — в іншому порядку (a, c, b), щоб порядок вставки не збігався з порядком id.
      for (const ext of ["film-twin-a", "film-twin-c", "film-twin-b"]) {
        const r = await createReview(app, token, {
          title_id: idOf[ext],
          score: 5,
          aspects: [{ aspect: "pacing", score: 6 }],
        });
        assert.equal((await publish(app, token, r.id)).status, 200);
      }
      assert.ok(idOf["film-twin-b"] < idOf["film-twin-a"]);
      const res = await api(app, "GET", "/api/rankings/pacing");
      assert.deepEqual(
        res.body.items.map((i) => [i.title.id, i.title.name, i.title.year]),
        [
          [idOf["film-twin-c"], "twin", 2019], // раніший рік, хоч id більший
          [idOf["film-twin-b"], "TWIN", 2020], // та сама назва й рік — менший id першим
          [idOf["film-twin-a"], "Twin", 2020],
        ],
      );
    } finally {
      await app.close();
    }
  });

  test("критерій 13: кириличні назви, що відрізняються лише регістром, — рівні, далі за id", async () => {
    const film = (external_id, name) => ({
      external_id,
      type: "film",
      name,
      year: 2020,
      poster_url: null,
      description: null,
      genres: [],
    });
    const source = createFakeSource({
      titles: [
        ...FAKE_SOURCE_TITLES,
        film("film-cyr-lower", "яблуко"),
        film("film-cyr-upper", "ЯБЛУКО"),
        film("film-cyr-other", "абрикос"),
      ],
    });
    const { app } = await makeApp({ seed: false, source });
    try {
      const token = await registerAndLogin(app, "cyrrater");
      const idOf = {};
      // Порядок імпорту задає id: «яблуко» < «ЯБЛУКО» < «абрикос».
      for (const ext of [
        "film-cyr-lower",
        "film-cyr-upper",
        "film-cyr-other",
      ]) {
        idOf[ext] = (await importTitle(app, token, ext)).id;
        const r = await createReview(app, token, {
          title_id: idOf[ext],
          score: 5,
          aspects: [{ aspect: "pacing", score: 6 }],
        });
        assert.equal((await publish(app, token, r.id)).status, 200);
      }
      const res = await api(app, "GET", "/api/rankings/pacing");
      // Якби регістр кирилиці враховувався, «ЯБЛУКО» стояло б перед «абрикос»,
      // а «яблуко» — після нього.
      assert.deepEqual(
        res.body.items.map((i) => [i.title.id, i.title.name]),
        [
          [idOf["film-cyr-other"], "абрикос"],
          [idOf["film-cyr-lower"], "яблуко"], // та сама назва без регістру — менший id першим
          [idOf["film-cyr-upper"], "ЯБЛУКО"],
        ],
      );
    } finally {
      await app.close();
    }
  });

  test("сценарій 9: профіль — опубліковані рев'ю автора без оцінок аспектів, новіші перші, і профіль смаку", async () => {
    const res = await api(ctx.app, "GET", "/api/users/ALICE");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, { name: "alice" });
    // Однаковий час публікації в початкових даних — новіші (більший id) перші.
    assert.deepEqual(ids(res.body.reviews), [6, 5, 4, 1]);
    assert.ok(res.body.reviews.every((r) => r.status === "published"));
    assert.ok(
      res.body.reviews.every((r) => !("aspects" in r)),
      "profile reviews have no aspect ratings",
    );
    assert.deepEqual(res.body.taste[0], {
      aspect: "plot",
      name: "Сюжет",
      n: 3,
      r: 0.5,
      small_sample: true,
      explanation: "помірно",
    });
    assert.ok(
      res.body.taste.slice(1).every((t) => t.r === null),
      "the rest has too few pairs",
    );
    const missing = await api(ctx.app, "GET", "/api/users/nobody");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error, "not_found");
  });
});
