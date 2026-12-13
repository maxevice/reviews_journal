// Спільне для тестів API (spec, розділ 6). Тести ті самі для етапів A і B (Т3, ADR 0015):
// на етапі B змінюється лише вибір сховища тут.
import { buildApp } from "../src/app.js";
import { createFakeSource } from "../src/modules/catalog/index.js";
import {
  buildIndexes,
  createDb,
  ctx,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  updateData,
} from "../src/modules/shared/index.js";

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Усі три кроки змін БД, як на старті src/server.js (ADR 0014, 0026): міграції структури,
 * індекси, оновлення даних. Повертає те саме з'єднання.
 * @param {import("node:sqlite").DatabaseSync} database
 */
export async function migrateAll(database) {
  migrateDatabase(database);
  await runInProcessContext("test", silentLogger, async () => {
    await buildIndexes(database);
    await updateData(database);
  });
  return database;
}

/**
 * Робоча обгортка нової БД `:memory:` з усіма міграціями (ADR 0014, 0015, 0026):
 * кожен тест отримує власну порожню БД.
 */
export async function createTestDatabase() {
  return createDb(await migrateAll(openDatabase(":memory:")));
}

const TABLE_NAME = /^[a-z_]+$/;

/**
 * Тестова обгортка БД (docs/architecture.md): робоча обгортка не має методів лише для тестів.
 * Додає імітацію збою (Т2, Т4), лічильник SQL-запитів (Т6) і читання таблиць
 * (критерії 1, 4, 10). Тести підставляють її в `buildApp` замість робочої.
 */
export function createTestStorage(inner) {
  let failWhen = null;
  let queries = 0;

  function through(kind, query) {
    queries += 1;
    if (failWhen?.(query.text)) {
      const err = new Error(`Injected failure: ${query.text}`);
      ctx().log.debug({ db: query.text, err: err.message }, "db query failed");
      throw err;
    }
    return inner[kind](query);
  }

  return {
    get: (query) => through("get", query),
    all: (query) => through("all", query),
    run: (query) => through("run", query),
    transaction: (fn) => inner.transaction(fn),
    close: () => inner.close(),
    /** Імітація збою: запити, для тексту яких `predicate(text)` істинний, падають. */
    failOn(predicate) {
      failWhen = predicate;
    },
    /** Кількість SQL-запитів (без BEGIN/COMMIT). */
    get queryCount() {
      return queries;
    },
    /** Усі рядки таблиці за порядком rowid; не рахується як запит і не логується. */
    rows(table) {
      if (!TABLE_NAME.test(table)) throw new Error(`Bad table name "${table}"`);
      return runInProcessContext("test", silentLogger, () =>
        inner.all({ text: `SELECT * FROM ${table}`, params: [] }),
      );
    },
  };
}

const storageByApp = new WeakMap();

export const START = "2026-01-01T00:00:00.000Z";

/** Годинник, який тест пересуває вручну (критерій 2). */
export function createTestClock(start = START) {
  let ms = Date.parse(start);
  return {
    now: () => new Date(ms),
    advance(delta) {
      ms += delta;
    },
  };
}

/**
 * Застосунок для одного тесту. `logs` — розібрані рядки логу (Т1);
 * `storage` — тестова обгортка сховища.
 * Початкові дані (seed) — як у src/*\/seed.js, з часом START.
 */
export async function makeApp({
  seed = true,
  logLevel = "silent",
  source = createFakeSource(),
} = {}) {
  const clock = createTestClock();
  const logs = [];
  const storage = createTestStorage(await createTestDatabase());
  const app = buildApp({
    db: storage,
    source,
    clock,
    seed,
    logger: {
      level: logLevel,
      stream: { write: (line) => logs.push(JSON.parse(line)) },
    },
  });
  storageByApp.set(app, storage);
  await app.ready();
  return { app, source, clock, logs, storage };
}

/** HTTP-запит через `fastify.inject`; `{ status, body, headers }`. */
export async function api(app, method, url, { token, body, headers } = {}) {
  const res = await app.inject({
    method,
    url,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { payload: body } : {}),
  });
  return {
    status: res.statusCode,
    body: res.body ? JSON.parse(res.body) : null,
    headers: res.headers,
  };
}

// Паролі користувачів із початкових даних (src/modules/users/seed.js).
export const SEED_PASSWORDS = {
  alice: "alice-password",
  bob: "bob-password",
  carol: "carol-password",
};

// id із початкових даних: тайтли й рев'ю створюються в порядку seed-файлів.
export const SEED = {
  titles: { dune: 1, arrival: 2, dark: 3, hades: 4 },
  reviews: {
    aliceDune: 1,
    bobDune: 2,
    carolDuneDraft: 3,
    aliceArrival: 4,
    aliceDark: 5,
    aliceHades: 6,
    bobHades: 7,
    bobDarkDraft: 8,
  },
};

export async function login(app, name, password = SEED_PASSWORDS[name]) {
  const res = await api(app, "POST", "/api/login", {
    body: { name, password },
  });
  if (res.status !== 200) throw new Error(`login ${name}: ${res.status}`);
  return res.body.token;
}

export async function registerAndLogin(app, name, password = "secret-pass") {
  const res = await api(app, "POST", "/api/register", {
    body: { name, password },
  });
  if (res.status !== 201) throw new Error(`register ${name}: ${res.status}`);
  return login(app, name, password);
}

export async function importTitle(app, token, externalId) {
  const res = await api(app, "POST", "/api/titles/import", {
    token,
    body: { source: "static", external_id: externalId },
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`import ${externalId}: ${res.status}`);
  }
  return res.body;
}

export async function createReview(app, token, body) {
  const res = await api(app, "POST", "/api/reviews", { token, body });
  if (res.status !== 201) {
    throw new Error(`create review: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export async function publish(app, token, id) {
  return api(app, "POST", `/api/reviews/${id}/publish`, { token });
}

export async function myReviews(app, token) {
  const res = await api(app, "GET", "/api/me/reviews", { token });
  return res.body.reviews;
}

/** Рядки таблиці сховища — для перевірок, які spec робить «запитом до БД». */
export function tableRows(app, table) {
  return storageByApp.get(app).rows(table);
}
