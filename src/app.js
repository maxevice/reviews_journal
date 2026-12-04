import Fastify, { LogController } from "fastify";
import {
  catalogRoutes,
  createCatalogMemoryRepository,
  createCatalogService,
  createFakeSource,
  SEED_TITLES,
} from "./modules/catalog/index.js";
import { createPagesService, pagesRoutes } from "./modules/pages/index.js";
import { createRankingsService } from "./modules/rankings/index.js";
import {
  createReviewsMemoryRepository,
  createReviewsService,
  reviewsRoutes,
  SEED_REVIEWS,
} from "./modules/reviews/index.js";
import {
  createMemoryDb,
  ctx,
  errorHandler,
  genRequestId,
  createRequestLogger,
  notFoundHandler,
  runInProcessContext,
  runInRequestContext,
  systemClock,
} from "./modules/shared/index.js";
import { createTasteService } from "./modules/taste/index.js";
import {
  createAuthenticate,
  createUsersMemoryRepository,
  createUsersService,
  SEED_USERS,
  usersRoutes,
} from "./modules/users/index.js";

/**
 * Єдина точка вибору реалізації репозиторіїв (ADR 0012).
 * Етап A — "memory"; етап B додає сюди "sqlite", маршрути й сервіси не змінюються.
 * `storage` — обгортка сховища, через яку йдуть усі операції (логування з `bp`, транзакції);
 * тести підставляють свою обгортку з методами лише для тестів (docs/architecture.md).
 */
function createRepositories(kind, storage) {
  if (kind === "memory") {
    return {
      users: createUsersMemoryRepository(storage),
      catalog: createCatalogMemoryRepository(storage),
      reviews: createReviewsMemoryRepository(storage),
    };
  }
  throw new Error(`Unknown repositories implementation "${kind}"`);
}

/**
 * Початкові дані через сервіси, тож однакові для будь-якої реалізації репозиторіїв.
 * Лише в порожню БД (docs/architecture.md): інакше нічого не робить.
 */
async function loadSeed({ users, catalog, reviews }) {
  if ((await users.count()) > 0 || (await catalog.count()) > 0) {
    ctx().log.info("seed skipped: database is not empty");
    return;
  }
  const authors = new Map();
  for (const u of SEED_USERS) authors.set(u.name, await users.register(u));
  const titleIds = new Map();
  for (const t of SEED_TITLES) {
    const { title } = await catalog.importTitle(t);
    titleIds.set(t.external_id, title.id);
  }
  for (const r of SEED_REVIEWS) {
    ctx().user = authors.get(r.author);
    const review = await reviews.create({
      ...r.body,
      title_id: titleIds.get(r.external_id),
    });
    if (r.publish) await reviews.publish(review.id);
    if (r.patch) await reviews.update(review.id, r.patch);
  }
  ctx().user = null;
  ctx().log.info("seed loaded");
}

/**
 * Складає застосунок без запуску сервера.
 * @param {object} options
 * @param {import('node:sqlite').DatabaseSync} [options.db] БД; на етапі A лише закривається разом із застосунком
 * @param {{ exec: Function, transaction: Function, close: Function }} [options.storage]
 *   обгортка сховища для репозиторіїв; за замовчуванням — нове сховище в пам'яті
 * @param {boolean | object} [options.logger]
 * @param {"memory"} [options.repositories] реалізація репозиторіїв
 * @param {object} [options.source] адаптер зовнішнього джерела (ADR 0011)
 * @param {{ now(): Date }} [options.clock]
 * @param {boolean} [options.seed] завантажити початкові дані (лише явно й лише в порожню БД)
 */
export function buildApp({
  db,
  storage = createMemoryDb(),
  logger = true,
  repositories = "memory",
  source = createFakeSource(),
  clock = systemClock,
  seed = false,
} = {}) {
  const app = Fastify({
    logger,
    genReqId: genRequestId,
    childLoggerFactory: createRequestLogger,
    logController: new LogController({ requestIdLogLabel: "bp" }),
    // Невідомі поля відхиляються з 400, а не відкидаються мовчки.
    ajv: { customOptions: { removeAdditional: false } },
  });

  const repos = createRepositories(repositories, storage);

  const users = createUsersService({ repo: repos.users, clock });
  const catalog = createCatalogService({ repo: repos.catalog, source, clock });
  const reviews = createReviewsService({ repo: repos.reviews, catalog, clock });
  const rankings = createRankingsService({ reviews });
  const taste = createTasteService({ reviews });
  const pages = createPagesService({
    catalog,
    users,
    reviews,
    rankings,
    taste,
  });
  const authenticate = createAuthenticate(users);

  // docs/api.md: невідоме поле в рядку запиту — 400. Маршрут без власної схеми
  // рядка запиту не приймає жодного параметра. Хук стоїть до реєстрації маршрутів.
  app.addHook("onRoute", (route) => {
    route.schema ??= {};
    route.schema.querystring ??= {
      type: "object",
      additionalProperties: false,
    };
  });
  app.addHook("onRequest", (request, reply, done) =>
    runInRequestContext(request, done),
  );
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  app.get("/health", async () => ({ status: "ok" }));
  app.register(usersRoutes({ service: users, authenticate }));
  app.register(catalogRoutes({ service: catalog, authenticate }));
  app.register(reviewsRoutes({ service: reviews, authenticate }));
  app.register(pagesRoutes({ service: pages }));

  app.addHook("onReady", async () => {
    await runInProcessContext("startup", app.log, async () => {
      repos.reviews.init();
      if (seed) await loadSeed({ users, catalog, reviews });
    });
  });

  app.addHook("onClose", async () => {
    storage.close();
    db?.close();
  });

  return app;
}
