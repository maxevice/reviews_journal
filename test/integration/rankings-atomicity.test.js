// Т38: якщо агрегати оновити не вдалося, рев'ю теж не змінюється (ADR 0028, 0030).
// Замість бібліотеки репозиторію `reviews` підставлено порт, що кидає помилку; після спроби
// публікації, редагування й видалення таблиці рев'ю, аспектів і агрегатів — такі самі, як були.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createReviewsRepository,
  createReviewsService,
} from "../../src/modules/reviews/index.js";
import { createCatalogService } from "../../src/modules/catalog/index.js";
import { as, createWorld, fill } from "./rankings-setup.js";
import { useTempDir } from "./temp-db.js";
import { createTestClock } from "../helpers.js";

const temp = useTempDir("rankings-atomicity");

const TABLES = [
  "reviews",
  "review_aspects",
  "review_titles",
  "ranking_aggregates",
];

function snapshot(database) {
  return Object.fromEntries(
    TABLES.map((t) => [
      t,
      database.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all(),
    ]),
  );
}

test("Т38: порт агрегатів кидає помилку — публікація, редагування й видалення нічого не змінюють", async () => {
  const world = await createWorld(temp.file("atomic.sqlite"));
  try {
    const {
      users: [author],
      titles: [film],
    } = await fill(world, { users: 1, titles: 3 });
    const game = await as(null, () => world.repos.catalog.getTitle(3));
    assert.equal(game.type, "game");

    // Стан до спроби — справжньою бібліотекою: опубліковане рев'ю й чернетка.
    const { published, draft } = await as(author, async () => {
      const p = await world.reviews.create({
        title_id: film.id,
        score: 14,
        aspects: [
          { aspect: "plot", score: 16 },
          { aspect: "pacing", score: 8 },
        ],
      });
      await world.reviews.publish(p.id);
      const d = await world.reviews.create({
        title_id: game.id,
        score: 10,
        aspects: [{ aspect: "gameplay", score: 12 }],
      });
      return { published: p, draft: d };
    });
    const before = snapshot(world.database);
    assert.equal(before.ranking_aggregates.length, 2);

    // Той самий файл БД, але порт бібліотеки підмінено: кидає помилку.
    const failure = new Error("rankings port failed");
    let calls = 0;
    const failing = createReviewsService({
      repo: createReviewsRepository(world.db, {
        applyReviewChange() {
          calls += 1;
          throw failure;
        },
      }),
      catalog: createCatalogService({
        repo: world.repos.catalog,
        source: null,
        clock: createTestClock(),
      }),
      clock: createTestClock(),
    });

    const attempts = {
      publish: () => failing.publish(draft.id),
      update: () =>
        failing.update(published.id, {
          score: 4,
          text: "changed",
          aspects: [
            { aspect: "plot", score: 2 },
            { aspect: "pacing", score: null, comment: null },
          ],
        }),
      remove: () => failing.remove(published.id),
    };
    for (const [name, attempt] of Object.entries(attempts)) {
      await assert.rejects(() => as(author, attempt), failure, name);
      assert.deepEqual(snapshot(world.database), before, name);
    }
    assert.equal(calls, 3);
  } finally {
    world.close();
  }
});

test("Т38: репозиторій `reviews` без порту агрегатів не створюється", async () => {
  const world = await createWorld(temp.file("no-port.sqlite"));
  try {
    assert.throws(() => createReviewsRepository(world.db, {}), TypeError);
  } finally {
    world.close();
  }
});
