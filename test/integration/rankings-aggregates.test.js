// Т37: агрегати списку за аспектом не розходяться з рев'ю. Випадкові операції з фіксованим
// зерном через сервіс `reviews` (чернетка, публікація, редагування загальної оцінки й оцінок
// аспектів, прибраний аспект, видалення); після кожної список з агрегатів порівнюється
// з перерахунком за старим запитом з docs/er.md — і склад, і порядок, і середня.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError } from "../../src/modules/shared/index.js";
import {
  as,
  aspectKeys,
  createWorld,
  fill,
  listed,
  recomputed,
} from "./rankings-setup.js";
import { useTempDir } from "./temp-db.js";

const temp = useTempDir("rankings-aggregates");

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

const STEPS = 400;

test("Т37: після кожної з випадкових операцій агрегати дорівнюють перерахунку", async () => {
  const world = await createWorld(temp.file("random.sqlite"));
  try {
    const random = createRandom(37);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const score = () => 2 + Math.floor(random() * 19);
    const { users, titles } = await fill(world, { users: 4, titles: 9 });
    const aspects = await as(null, () => [
      ...world.repos.reviews.aspects().values(),
    ]);
    const keys = aspectKeys(world.database);
    const applicable = (title) =>
      aspects.filter(
        (a) =>
          a.applies_to === "all" ||
          (a.applies_to === "game") === (title.type === "game"),
      );
    // Рев'ю, які зараз є: id → { author, title }.
    const reviews = new Map();
    const done = new Map();
    const count = (op) => done.set(op, (done.get(op) ?? 0) + 1);

    /** Випадкові аспекти: оцінка, лише коментар або (для редагування) прибраний. */
    const randomAspects = (title, { removing }) =>
      applicable(title)
        .filter(() => random() < 0.5)
        .map((a) => {
          const kind = random();
          if (removing && kind < 0.2) {
            return { aspect: a.key, score: null, comment: null };
          }
          if (kind < 0.35) return { aspect: a.key, score: null, comment: "c" };
          return { aspect: a.key, score: score(), comment: null };
        });

    for (let step = 0; step < STEPS; step += 1) {
      const op = random();
      const author = pick(users);
      const own = [...reviews].filter(([, r]) => r.author === author);
      try {
        await as(author, async () => {
          if (op < 0.3 || own.length === 0) {
            const title = pick(titles);
            const created = await world.reviews.create({
              title_id: title.id,
              score: random() < 0.9 ? score() : null,
              aspects: randomAspects(title, { removing: false }),
            });
            reviews.set(created.id, { author, title });
            count("create");
          } else if (op < 0.55) {
            await world.reviews.publish(pick(own)[0]);
            count("publish");
          } else if (op < 0.75) {
            const [id, { title }] = pick(own);
            const patch = { aspects: randomAspects(title, { removing: true }) };
            if (random() < 0.5) patch.score = score();
            await world.reviews.update(id, patch);
            count("update");
          } else if (op < 0.85) {
            // Лише загальна оцінка й текст: агрегати не змінюються.
            await world.reviews.update(pick(own)[0], {
              score: score(),
              text: `step ${step}`,
            });
            count("update-score");
          } else {
            const [id] = pick(own);
            await world.reviews.remove(id);
            reviews.delete(id);
            count("remove");
          }
        });
      } catch (err) {
        // Відмова сервісу (повторне рев'ю на тайтл, публікація без оцінки) — теж операція:
        // агрегати після неї мають лишитися правильними.
        if (!(err instanceof AppError)) throw err;
        count(`rejected ${err.code}`);
      }

      for (const aspect of keys) {
        assert.deepEqual(
          await as(null, () => listed(world.rankings, aspect)),
          recomputed(world.database, aspect),
          `крок ${step}, аспект ${aspect}`,
        );
      }
    }

    // Кожен вид операції справді траплявся, і агрегатів не порожньо.
    for (const op of [
      "create",
      "publish",
      "update",
      "update-score",
      "remove",
    ]) {
      assert.ok(done.get(op) > 10, `${op}: ${done.get(op)}`);
    }
    const stored = world.database
      .prepare("SELECT COUNT(*) AS n FROM ranking_aggregates")
      .get().n;
    assert.ok(stored > 10, `рядків агрегатів: ${stored}`);
  } finally {
    world.close();
  }
});
