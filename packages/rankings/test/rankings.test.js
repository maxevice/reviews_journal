// Т43: бібліотека rankings тестується без БД і без застосунку: сховище - у пам'яті.
// Правила агрегатів (ADR 0028, 0029) і сторінка списку через публічний вхід пакета.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  createRankings,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  nameKey,
  reviewChanges,
} from "@reviews-journal/rankings";
import { createMemoryStore } from "./memory-store.ts";

const ASPECTS = {
  plot: { key: "plot", name: "Сюжет" },
  pacing: { key: "pacing", name: "Темп" },
  gameplay: { key: "gameplay", name: "Геймплей" },
};
const aspects = { get: (key) => ASPECTS[key] ?? null };

const title = (id, name, year = 2020, type = "film") => ({
  id,
  name,
  year,
  type,
  poster_url: null,
});
const review = (t, scores) => ({
  title: t,
  aspects: Object.entries(scores).map(([aspect, score]) => ({
    aspect,
    score,
  })),
});

function setup() {
  const store = createMemoryStore();
  return { store, rankings: createRankings({ store, aspects }) };
}

const row = (i) => [i.title.id, i.avgHalf, i.ratings];

describe("Т43: зміни агрегатів від опублікованого рев'ю", () => {
  const dune = title(1, "Dune");

  test("публікація додає по одній оцінці кожному оціненому аспекту", () => {
    assert.deepEqual(
      reviewChanges(null, review(dune, { plot: 16, pacing: 9 })),
      [
        {
          aspect: "pacing",
          title: dune,
          nameKey: "dune",
          ratings: 1,
          scoreSum: 9,
        },
        {
          aspect: "plot",
          title: dune,
          nameKey: "dune",
          ratings: 1,
          scoreSum: 16,
        },
      ],
    );
  });

  test("видалення забирає оцінки; редагування - лише різницю", () => {
    assert.deepEqual(
      reviewChanges(review(dune, { plot: 16 }), null).map((c) => [
        c.aspect,
        c.ratings,
        c.scoreSum,
      ]),
      [["plot", -1, -16]],
    );
    assert.deepEqual(
      reviewChanges(
        review(dune, { plot: 16, pacing: 9, gameplay: 4 }),
        review(dune, { plot: 10, pacing: 9, gameplay: null }),
      ).map((c) => [c.aspect, c.ratings, c.scoreSum]),
      // pacing не змінився - змін немає; gameplay лишився з коментарем без оцінки.
      [
        ["gameplay", -1, -4],
        ["plot", 0, -6],
      ],
    );
  });

  test("аспект лише з коментарем і рев'ю, якого не було й немає, змін не дають", () => {
    assert.deepEqual(reviewChanges(null, review(dune, { plot: null })), []);
    assert.deepEqual(reviewChanges(null, null), []);
  });

  test("неправильний стан рев'ю - RangeError, а не тихо зіпсовані агрегати", () => {
    assert.throws(
      () =>
        reviewChanges(null, {
          title: dune,
          aspects: [
            { aspect: "plot", score: 4 },
            { aspect: "plot", score: 6 },
          ],
        }),
      RangeError,
    );
    for (const score of [1, 21, 7.5, Number.NaN]) {
      assert.throws(
        () => reviewChanges(null, review(dune, { plot: score })),
        RangeError,
        String(score),
      );
    }
    assert.throws(
      () =>
        reviewChanges(
          review(dune, { plot: 4 }),
          review(title(2, "Arrival"), { plot: 4 }),
        ),
      RangeError,
    );
  });

  test("назва для порядку - у нижньому регістрі, кирилиця теж", () => {
    assert.equal(nameKey("ЯБЛУКО Dune"), "яблуко dune");
  });
});

describe("Т43: список за аспектом на сховищі в пам'яті", () => {
  test("невідомий аспект - null; аспект без оцінок - порожня сторінка", () => {
    const { rankings } = setup();
    assert.equal(rankings.list("nope"), null);
    assert.deepEqual(rankings.list("plot"), {
      aspect: ASPECTS.plot,
      items: [],
      total: 0,
    });
  });

  test("порядок: середня за спаданням, назва без регістру, рік (без року - першим), id", () => {
    const { rankings } = setup();
    const titles = [
      title(1, "Dune", 2021),
      title(2, "dune", 1984),
      title(3, "Arrival", 2016),
      title(4, "DUNE", null),
      title(5, "Dune", 2021),
      title(6, "Zeta", 2000),
    ];
    for (const t of titles) {
      rankings.applyReviewChange(
        null,
        review(t, { plot: t.id === 6 ? 18 : 12 }),
      );
    }
    rankings.applyReviewChange(
      null,
      review(title(6, "Zeta", 2000), { plot: 6 }),
    );
    // Zeta: (18 + 6) / 2 = 12 - рівна з іншими, тож іде за назвою, останньою.
    assert.deepEqual(rankings.list("plot").items.map(row), [
      [3, 12, 1],
      [4, 12, 1],
      [2, 12, 1],
      [1, 12, 1],
      [5, 12, 1],
      [6, 12, 2],
    ]);
  });

  test("пагінація: limit і offset; за замовчуванням 20; межі 1 і 100", () => {
    const { rankings } = setup();
    for (let id = 1; id <= 25; id += 1) {
      rankings.applyReviewChange(
        null,
        review(title(id, `T${String(id).padStart(2, "0")}`), { plot: 10 }),
      );
    }
    assert.equal(DEFAULT_LIMIT, 20);
    assert.equal(MAX_LIMIT, 100);
    const first = rankings.list("plot");
    assert.equal(first.items.length, 20);
    assert.equal(first.total, 25);
    const page = rankings.list("plot", { limit: 2, offset: 3 });
    assert.deepEqual(
      page.items.map((i) => i.title.id),
      [4, 5],
    );
    assert.equal(rankings.list("plot", { limit: 100 }).items.length, 25);
    for (const bad of [
      { limit: 0 },
      { limit: 101 },
      { limit: 1.5 },
      { offset: -1 },
      { offset: 0.5 },
    ]) {
      assert.throws(() => rankings.list("plot", bad), RangeError);
    }
  });

  test("остання оцінка пари зникає - рядка немає; оцінка без змін сховище не чіпає", () => {
    const { store, rankings } = setup();
    const dune = title(1, "Dune");
    rankings.applyReviewChange(null, review(dune, { plot: 10, pacing: 8 }));
    rankings.applyReviewChange(
      review(dune, { plot: 10, pacing: 8 }),
      review(dune, { plot: 10 }),
    );
    assert.deepEqual(
      store.rows().map((r) => [r.aspect, r.ratings, r.scoreSum]),
      [["plot", 1, 10]],
    );
    let calls = 0;
    const counting = {
      ...store,
      apply: (changes) => {
        calls += 1;
        store.apply(changes);
      },
    };
    createRankings({ store: counting, aspects }).applyReviewChange(
      review(dune, { plot: 10 }),
      review(dune, { plot: 10 }),
    );
    assert.equal(calls, 0);
    rankings.applyReviewChange(review(dune, { plot: 10 }), null);
    assert.deepEqual(store.rows(), []);
    assert.equal(rankings.list("plot").total, 0);
  });

  test("зміна без нової оцінки для пари, якої ще немає, пропускається (ADR 0026)", () => {
    const { store, rankings } = setup();
    rankings.applyReviewChange(review(title(1, "Dune"), { plot: 10 }), null);
    assert.deepEqual(store.rows(), []);
  });
});

/** mulberry32: випадкові числа з фіксованим зерном. */
function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("Т43: після випадкових публікацій, редагувань і видалень агрегати дорівнюють перерахунку", () => {
  const random = createRandom(43);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const { store, rankings } = setup();
  const titles = [1, 2, 3, 4].map((id) => title(id, `Title ${id}`));
  const published = new Map(); // id рев'ю → стан
  let nextId = 1;
  const randomReview = (t) =>
    review(
      t,
      Object.fromEntries(
        Object.keys(ASPECTS)
          .filter(() => random() < 0.7)
          .map((a) => [
            a,
            random() < 0.2 ? null : 2 + Math.floor(random() * 19),
          ]),
      ),
    );

  for (let step = 0; step < 500; step += 1) {
    const op = random();
    if (op < 0.4 || published.size === 0) {
      const r = randomReview(pick(titles));
      rankings.applyReviewChange(null, r);
      published.set(nextId++, r);
    } else if (op < 0.75) {
      const id = pick([...published.keys()]);
      const r = randomReview(published.get(id).title);
      rankings.applyReviewChange(published.get(id), r);
      published.set(id, r);
    } else {
      const id = pick([...published.keys()]);
      rankings.applyReviewChange(published.get(id), null);
      published.delete(id);
    }

    const expected = new Map();
    for (const r of published.values()) {
      for (const { aspect, score } of r.aspects) {
        if (score === null) continue;
        const k = `${aspect}/${r.title.id}`;
        const e = expected.get(k) ?? { ratings: 0, scoreSum: 0 };
        expected.set(k, {
          ratings: e.ratings + 1,
          scoreSum: e.scoreSum + score,
        });
      }
    }
    const actual = new Map(
      store
        .rows()
        .map((s) => [
          `${s.aspect}/${s.title.id}`,
          { ratings: s.ratings, scoreSum: s.scoreSum },
        ]),
    );
    assert.deepEqual([...actual].sort(), [...expected].sort(), `крок ${step}`);
  }
});
