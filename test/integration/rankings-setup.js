// Спільне для тестів агрегатів списку за аспектом (Т37–Т40): застосунок без HTTP, зібраний
// як у src/app.js (ADR 0030), і перерахунок списку за старим запитом з docs/er.md — еталон.
import { createRankings } from "@reviews-journal/rankings";
import {
  createCatalogRepository,
  createCatalogService,
  createFakeSource,
} from "../../src/modules/catalog/index.js";
import {
  createRankingsRepository,
  createRankingsService,
} from "../../src/modules/rankings/index.js";
import {
  createReviewsRepository,
  createReviewsService,
} from "../../src/modules/reviews/index.js";
import {
  createDb,
  ctx,
  openDatabase,
  runInProcessContext,
} from "../../src/modules/shared/index.js";
import { createUsersRepository } from "../../src/modules/users/index.js";
import { createTestClock, migrateAll } from "../helpers.js";

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/** Виконує `fn` від імені користувача `user` (як запит з токеном) у контексті процесу. */
export function as(user, fn) {
  return runInProcessContext("test", silentLogger, async () => {
    ctx().user = user;
    return fn();
  });
}

/** Перерахунок з оцінок — запит з docs/er.md, «Список за аспектом» (еталон Т37, Т39). */
const RECOMPUTE = `
  SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url,
         AVG(ra.score) AS avg_score, COUNT(*) AS ratings
  FROM review_aspects ra
  JOIN reviews r        ON r.id = ra.review_id AND r.status = 'published'
  JOIN review_titles rt ON rt.title_id = r.title_id
  WHERE ra.aspect = ? AND ra.score IS NOT NULL
  GROUP BY rt.title_id
  ORDER BY avg_score DESC, unicode_lower(rt.name), rt.year, rt.title_id
  LIMIT ? OFFSET ?`;

/** Увесь список аспекту за перерахунком: `[[id, назва, рік, тип, постер, середня, кількість]]`. */
export function recomputed(database, aspect) {
  return database
    .prepare(RECOMPUTE)
    .all(aspect, -1, 0)
    .map((r) => [
      r.title_id,
      r.name,
      r.year,
      r.type,
      r.poster_url,
      r.avg_score,
      r.ratings,
    ]);
}

/** Увесь список аспекту з агрегатів через бібліотеку — той самий вигляд, що `recomputed`. */
export async function listed(rankings, aspect) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const page = await rankings.list(aspect, { limit: 100, offset });
    rows.push(
      ...page.items.map((i) => [
        i.title.id,
        i.title.name,
        i.title.year,
        i.title.type,
        i.title.poster_url,
        i.avg_half,
        i.ratings,
      ]),
    );
    if (offset + 100 >= page.total) {
      if (rows.length !== page.total) {
        throw new Error(`total ${page.total}, listed ${rows.length}`);
      }
      return rows;
    }
  }
}

/** Ключі всіх аспектів довідника. */
export function aspectKeys(database) {
  return database
    .prepare("SELECT key FROM aspects ORDER BY key")
    .all()
    .map((a) => a.key);
}

/**
 * Файл БД з усіма кроками змін і модулі, з'єднані як у src/app.js.
 * `applyReviewChange` — підміна порту бібліотеки (Т38); за замовчуванням — бібліотека.
 */
export async function createWorld(file, { applyReviewChange } = {}) {
  const database = await migrateAll(openDatabase(file));
  const db = createDb(database);
  const repos = {
    users: createUsersRepository(db),
    catalog: createCatalogRepository(db),
  };
  const library = createRankings({
    store: createRankingsRepository(db),
    aspects: { get: (key) => repos.reviews.getAspect(key) },
  });
  repos.reviews = createReviewsRepository(db, {
    applyReviewChange: applyReviewChange ?? library.applyReviewChange,
  });
  const clock = createTestClock();
  const catalog = createCatalogService({
    repo: repos.catalog,
    source: createFakeSource(),
    clock,
  });
  return {
    database,
    db,
    repos,
    reviews: createReviewsService({ repo: repos.reviews, catalog, clock }),
    rankings: createRankingsService({ rankings: library }),
    close: () => db.close(),
  };
}

/** Користувачі й тайтли напряму через репозиторії; назви — з рівними без регістру й кирилицею. */
export async function fill(world, { users = 4, titles = 8 } = {}) {
  const names = ["Dune", "dune", "DUNE", "Яблуко", "яблуко", "Arrival"];
  const types = ["film", "series", "game"];
  return as(null, () => {
    const userList = [];
    for (let i = 0; i < users; i += 1) {
      userList.push(
        world.repos.users.insertUser({
          name: `rater${i}`,
          passwordHash: "h",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      );
    }
    const titleList = [];
    for (let i = 0; i < titles; i += 1) {
      const { title } = world.repos.catalog.insertTitle({
        source: "test",
        external_id: `t-${i}`,
        type: types[i % types.length],
        name: names[i % names.length],
        year: i % 4 === 0 ? null : 2000 + (i % 3),
        poster_url: i % 2 === 0 ? null : `https://example.test/${i}.jpg`,
        description: null,
        created_at: "2026-01-01T00:00:00.000Z",
        genres: [],
      });
      titleList.push(title);
    }
    return { users: userList, titles: titleList };
  });
}
