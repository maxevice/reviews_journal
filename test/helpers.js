// Спільне для тестів API (spec, розділ 6). Тести ті самі для етапів A і B (Т3).
import { buildApp } from "../src/app.js";
import { createFakeSource } from "../src/modules/catalog/index.js";
import {
  createMemoryDb,
  runInProcessContext,
} from "../src/modules/shared/index.js";

/**
 * Єдина точка вибору реалізації репозиторіїв для тестів:
 * `REPOSITORIES=memory` (етап A, за замовчуванням) або `sqlite` (етап B).
 */
export const REPOSITORIES = process.env.REPOSITORIES ?? "memory";

/** Робоча обгортка сховища для обраної реалізації. */
function createStorage(kind) {
  if (kind === "memory") return createMemoryDb();
  throw new Error(`Unknown repositories implementation "${kind}"`);
}

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Тестова обгортка сховища (docs/architecture.md): робоча обгортка не має методів лише для тестів.
 * Додає імітацію збою (Т4), лічильник запитів (Т6) і читання таблиць (критерії 1, 4, 10).
 */
export function createTestStorage(inner) {
  let failWhen = null;
  let queries = 0;
  return {
    exec(sql, fn) {
      queries += 1;
      if (failWhen?.(sql)) {
        // Збій усередині робочої обгортки: він логується з bp і відкочує транзакцію.
        return inner.exec(sql, () => {
          throw new Error(`Injected failure: ${sql}`);
        });
      }
      return inner.exec(sql, fn);
    },
    transaction: (fn) => inner.transaction(fn),
    close: () => inner.close(),
    /** Імітація збою: операції, для яких `predicate(sql)` істинний, падають. */
    failOn(predicate) {
      failWhen = predicate;
    },
    get queryCount() {
      return queries;
    },
    /** Усі рядки таблиці; не рахується як запит і не логується. */
    rows(table) {
      return runInProcessContext("test", silentLogger, () =>
        inner.exec(`SELECT * FROM ${table}`, (t) => [...t.get(table).values()]),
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
export async function makeApp({ seed = true, logLevel = "silent" } = {}) {
  const source = createFakeSource();
  const clock = createTestClock();
  const logs = [];
  const storage = createTestStorage(createStorage(REPOSITORIES));
  const app = buildApp({
    repositories: REPOSITORIES,
    storage,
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
