// `npm run load:data`: окремий файл БД для виміру (spec, розділ 4, Т29; ADR 0027).
// Дані пишуть репозиторії модулів через їхній публічний вхід, в одній транзакції,
// з фіксованим зерном: повторний запуск дає ті самі дані. Файл не комітиться.
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createRankings } from "@reviews-journal/rankings";
import { createCatalogRepository } from "../../src/modules/catalog/index.js";
import { createRankingsRepository } from "../../src/modules/rankings/index.js";
import { createReviewsRepository } from "../../src/modules/reviews/index.js";
import {
  buildIndexes,
  createDb,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  updateData,
} from "../../src/modules/shared/index.js";
import {
  createUsersRepository,
  createUsersService,
} from "../../src/modules/users/index.js";
import {
  applies,
  ASPECT_PROBABILITY,
  createRandom,
  FULL_VOLUME,
  LOAD_PASSWORD,
  PUBLISHED_SHARE,
  randomInt,
  titlesByType,
  titleType,
  userName,
} from "./dataset.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const DEFAULT_DB = path.join(ROOT, "perf", "data", "load.db");
const DEFAULT_SEED = 27;

// Фіксований час: created_at і published_at не залежать від моменту запуску.
const EPOCH = Date.UTC(2024, 0, 1);
const MINUTE = 60_000;
const at = (minutes) => new Date(EPOCH + minutes * MINUTE).toISOString();

const GENRES = {
  film: ["Drama", "Comedy", "Thriller", "Sci-Fi", "Horror", "Romance"],
  series: ["Drama", "Comedy", "Crime", "Fantasy", "Documentary", "Mystery"],
  game: ["RPG", "Action", "Strategy", "Puzzle", "Platformer", "Shooter"],
};
const WORDS = [
  "Silent",
  "Lost",
  "Iron",
  "Last",
  "Hidden",
  "Broken",
  "Golden",
  "Northern",
  "Echo",
  "River",
  "Night",
  "Garden",
  "Signal",
  "Harbor",
  "Ember",
  "Atlas",
];

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Хеш спільного пароля рахує сервіс `users` (ADR 0027): `register` з репозиторієм-перехоплювачем,
 * що лише запам'ятовує хеш. Сіль випадкова, тож хеш різний між запусками — див. `checksum`.
 */
async function hashPassword() {
  let passwordHash;
  const service = createUsersService({
    repo: {
      insertUser(user) {
        passwordHash = user.passwordHash;
        return { id: 0, name: user.name };
      },
    },
    clock: { now: () => new Date(EPOCH) },
  });
  await service.register({ name: "probe", password: LOAD_PASSWORD });
  return passwordHash;
}

/** `k` різних чисел з [0, n) — частковим тасуванням Фішера–Єйтса. */
function sample(random, pool, k) {
  for (let i = 0; i < k; i += 1) {
    const j = i + randomInt(random, pool.length - i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, k);
}

const clampScore = (v) => Math.min(20, Math.max(2, v));

/**
 * Генерує дані в порожній файл `file` (наявний перезаписується).
 * @param {{ file: string, users: number, titles: number, reviews: number, seed?: number }} options
 * @returns {Promise<object>} опис даних — те саме, що пишеться в `<file>.json`
 */
export async function generate({
  file,
  users,
  titles,
  reviews,
  seed = DEFAULT_SEED,
}) {
  if (reviews > users * titles) {
    throw new Error("more reviews than (user, title) pairs");
  }
  mkdirSync(path.dirname(file), { recursive: true });
  for (const suffix of ["", "-wal", "-shm", ".json"]) {
    rmSync(file + suffix, { force: true });
  }

  const passwordHash = await hashPassword();
  const database = openDatabase(file);
  let published;
  try {
    migrateDatabase(database);
    const db = createDb(database);
    // Публікація змінює агрегати списку за аспектом через бібліотеку rankings, як у
    // застосунку (src/app.js, ADR 0030): файл одразу має заповнені агрегати (Т39).
    const repos = {
      users: createUsersRepository(db),
      catalog: createCatalogRepository(db),
    };
    const rankings = createRankings({
      store: createRankingsRepository(db),
      aspects: { get: (key) => repos.reviews.getAspect(key) },
    });
    repos.reviews = createReviewsRepository(db, {
      applyReviewChange: rankings.applyReviewChange,
    });
    await runInProcessContext("load-data", silentLogger, async () => {
      published = db.transaction(() =>
        fill(repos, { users, titles, reviews, seed, passwordHash }),
      );
      // Індекси й оновлення даних — як на старті сервера (ADR 0026): у файлі вже є все,
      // тож сервер під час виміру нічого не будує.
      await buildIndexes(database);
      await updateData(database);
    });
  } finally {
    database.close();
  }

  const { counts, checksum: sum } = checksum(file);
  const aspects = readAspects(file);
  const meta = {
    volume: { users, titles, reviews, seed },
    titlesByType: titlesByType(titles),
    aspects,
    counts,
    published,
    checksum: sum,
  };
  writeFileSync(`${file}.json`, `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

function fill(repos, { users, titles, reviews, seed, passwordHash }) {
  const random = createRandom(seed);

  const userIds = [];
  for (let i = 0; i < users; i += 1) {
    const user = repos.users.insertUser({
      name: userName(i),
      passwordHash,
      createdAt: at(i),
    });
    userIds.push(user);
  }

  const titleRefs = [];
  for (let i = 0; i < titles; i += 1) {
    const id = i + 1;
    const type = titleType(id);
    const genres = sample(random, [...GENRES[type]], 1 + randomInt(random, 3));
    const name = `${WORDS[randomInt(random, WORDS.length)]} ${WORDS[randomInt(random, WORDS.length)]} ${id}`;
    const { title } = repos.catalog.insertTitle({
      source: "load",
      external_id: `load-${id}`,
      type,
      name,
      year: 1970 + randomInt(random, 56),
      poster_url: null,
      description: `Generated ${type} ${id}`,
      created_at: at(i),
      genres,
    });
    if (title.id !== id) {
      throw new Error(`titles table is not empty: got id ${title.id}`);
    }
    titleRefs.push(title);
  }

  const aspectList = [...repos.reviews.aspects().values()];
  const titlePool = titleRefs.map((_, i) => i);
  let index = 0;
  let published = 0;
  for (let u = 0; u < users; u += 1) {
    // Рев'ю порівну між користувачами; перші `reviews % users` отримують на одне більше.
    const count = Math.floor(reviews / users) + (u < reviews % users ? 1 : 0);
    const author = userIds[u];
    for (const t of sample(random, titlePool, count)) {
      const title = titleRefs[t];
      const score = 2 + randomInt(random, 19);
      const aspects = aspectList
        .filter((a) => applies(a.applies_to, title.type))
        .filter(() => random() < ASPECT_PROBABILITY)
        .map((a) => ({
          aspect: a.key,
          score: clampScore(score - 4 + randomInt(random, 9)),
          comment: null,
        }));
      const created = users + index;
      const id = repos.reviews.createReview({
        authorId: author.id,
        authorName: author.name,
        title,
        score,
        text: `Review ${index + 1} of ${title.name}`,
        aspects,
        now: at(created),
      });
      // Рівно 90% опубліковані: кожне десяте рев'ю лишається чернеткою (spec, розділ 4).
      if ((index + 1) % Math.round(1 / (1 - PUBLISHED_SHARE)) !== 0) {
        published += repos.reviews.publishReview(
          id,
          author.id,
          at(created + 30),
        );
      }
      index += 1;
    }
  }
  return published;
}

/** Довідник аспектів з файлу: `[{ key, applies_to }]`. */
function readAspects(file) {
  const database = openDatabase(file);
  try {
    return database
      .prepare("SELECT key, applies_to FROM aspects ORDER BY key")
      .all()
      .map((a) => ({ key: a.key, applies_to: a.applies_to }));
  } finally {
    database.close();
  }
}

/**
 * Кількість рядків і контрольна сума всіх таблиць: кожна таблиця за назвою, рядки за rowid.
 * `password_hash` не входить: сервіс `users` солить хеш випадково, тож він різний між
 * запусками, хоча пароль той самий (ai/task-5-questions.md).
 */
export function checksum(file) {
  const database = openDatabase(file);
  try {
    const hash = createHash("sha256");
    const counts = {};
    const tables = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map((t) => t.name);
    for (const table of tables) {
      const rows = database
        .prepare(`SELECT * FROM "${table}" ORDER BY rowid`)
        .all();
      counts[table] = rows.length;
      hash.update(`${table}\n`);
      for (const row of rows) {
        const { password_hash: _secret, ...rest } = row;
        void _secret;
        hash.update(`${JSON.stringify(rest)}\n`);
      }
    }
    return { counts, checksum: hash.digest("hex") };
  } finally {
    database.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: "string", default: DEFAULT_DB },
      users: { type: "string", default: String(FULL_VOLUME.users) },
      titles: { type: "string", default: String(FULL_VOLUME.titles) },
      reviews: { type: "string", default: String(FULL_VOLUME.reviews) },
      seed: { type: "string", default: String(DEFAULT_SEED) },
    },
  });
  const started = Date.now();
  const meta = await generate({
    file: path.resolve(values.out),
    users: Number(values.users),
    titles: Number(values.titles),
    reviews: Number(values.reviews),
    seed: Number(values.seed),
  });
  console.log(
    `Дані для виміру: ${path.resolve(values.out)} за ${((Date.now() - started) / 1000).toFixed(1)} с`,
  );
  console.log(JSON.stringify(meta.counts));
  console.log(`Контрольна сума: ${meta.checksum}`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
