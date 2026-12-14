// Т29: `npm run load:data` генерує БД заданого обсягу; повторний запуск дає ті самі дані.
// Т39: згенерована БД одразу має заповнені агрегати списку за аспектом.
// Генератор запускається окремим процесом, як `npm run load:data`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { openDatabase } from "../../src/modules/shared/index.js";
import { aspectKeys, recomputed } from "../integration/rankings-setup.js";

const SCRIPT = fileURLToPath(
  new URL("../../scripts/perf/data.js", import.meta.url),
);
const VOLUME = { users: 12, titles: 30, reviews: 120 };

let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-load-data-"));
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function generate(name) {
  const file = path.join(dir, name);
  execFileSync(process.execPath, [
    SCRIPT,
    "--out",
    file,
    "--users",
    String(VOLUME.users),
    "--titles",
    String(VOLUME.titles),
    "--reviews",
    String(VOLUME.reviews),
  ]);
  return JSON.parse(await readFile(`${file}.json`, "utf8"));
}

describe("дані для виміру", () => {
  test("Т29: дві генерації — однакові кількість рядків і контрольна сума", async () => {
    const first = await generate("first.db");
    const second = await generate("second.db");
    assert.deepEqual(second.counts, first.counts);
    assert.equal(second.checksum, first.checksum);
    assert.match(first.checksum, /^[0-9a-f]{64}$/);
  });

  test("Т29: обсяг — заданий; тайтли порівну за типами; аспекти оцінено", async () => {
    const meta = await generate("volume.db");
    assert.equal(meta.counts.users, VOLUME.users);
    assert.equal(meta.counts.titles, VOLUME.titles);
    assert.equal(meta.counts.reviews, VOLUME.reviews);
    assert.equal(meta.published, VOLUME.reviews * 0.9);
    assert.deepEqual(meta.titlesByType, { film: 10, series: 10, game: 10 });
    // Кожен застосовний аспект з імовірністю 0,7: на тайтл 9 (фільм, серіал) чи 10 (гра)
    // аспектів, тож у середньому близько 6,5 оцінки на рев'ю.
    const perReview = meta.counts.review_aspects / VOLUME.reviews;
    assert.ok(perReview > 5.5 && perReview < 7.5, `${perReview}`);
  });

  test("Т39: агрегати згенерованої БД збігаються з перерахунком за запитом з docs/er.md", async () => {
    const file = path.join(dir, "aggregates.db");
    const meta = await generate("aggregates.db");
    assert.ok(meta.counts.ranking_aggregates > 0);
    const database = openDatabase(file);
    try {
      for (const aspect of aspectKeys(database)) {
        const stored = database
          .prepare(
            `SELECT title_id, name, year, type, poster_url, avg_score, ratings
             FROM ranking_aggregates WHERE aspect = ?
             ORDER BY avg_score DESC, name_key, year, title_id`,
          )
          .all(aspect)
          .map((r) => Object.values(r));
        assert.deepEqual(stored, recomputed(database, aspect), aspect);
      }
    } finally {
      database.close();
    }
  });
});
