import { createRankings } from "@reviews-journal/rankings";
import Fastify, { LogController } from "fastify";
import {
  catalogRoutes,
  createCatalogRepository,
  createCatalogService,
  createFakeSource,
  SEED_TITLES,
} from "./modules/catalog/index.js";
import { createPagesService, pagesRoutes } from "./modules/pages/index.js";
import {
  createRankingsRepository,
  createRankingsService,
} from "./modules/rankings/index.js";
import {
  createReviewsRepository,
  createReviewsService,
  reviewsRoutes,
  SEED_REVIEWS,
} from "./modules/reviews/index.js";
import {
  ctx,
  errorHandler,
  frameworkErrorHandler,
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
  createUsersRepository,
  createUsersService,
  SEED_USERS,
  usersRoutes,
} from "./modules/users/index.js";

/**
 * Єдина точка створення репозиторіїв (ADR 0012, 0015): усі — на SQLite.
 * `db` — обгортка БД з `shared`, через яку йде кожен запит (логування з `bp`, транзакції);
 * тести підставляють свою обгортку з методами лише для тестів (docs/architecture.md).
 *
 * Бібліотека rankings (ADR 0030): сховище — SQL-сховище модуля `rankings`, довідник
 * аспектів — репозиторій `reviews`; репозиторій `reviews` отримує `applyReviewChange`
 * і викликає його у своїх транзакціях. Порядок важливий: бібліотека створюється раніше
 * за репозиторій `reviews`, тож довідник звертається до нього лише під час виклику.
 */
function createRepositories(db) {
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
  return { repos, rankings };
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
 * @param {ReturnType<typeof import('./modules/shared/index.js').createDb>} options.db
 *   обгортка БД з застосованими міграціями; закривається разом із застосунком
 * @param {boolean | object} [options.logger]
 * @param {object} [options.source] адаптер зовнішнього джерела (ADR 0011)
 * @param {{ now(): Date }} [options.clock]
 * @param {boolean} [options.seed] завантажити початкові дані (лише явно й лише в порожню БД)
 * @param {string} [options.sha] SHA запущеного коміту для `GET /version` (з конфігурації)
 */
export function buildApp({
  db,
  logger = true,
  source = createFakeSource(),
  clock = systemClock,
  seed = false,
  sha = "unknown",
} = {}) {
  if (!db) throw new Error("buildApp: db is required");
  const app = Fastify({
    logger,
    genReqId: genRequestId,
    childLoggerFactory: createRequestLogger,
    logController: new LogController({ requestIdLogLabel: "bp" }),
    // Невідомі поля відхиляються з 400, а не відкидаються мовчки.
    ajv: { customOptions: { removeAdditional: false } },
    // Зламана адреса чи задовгий параметр — 400 у форматі docs/errors.md, а не формат Fastify.
    frameworkErrors: frameworkErrorHandler,
  });

  // docs/errors.md: тіло не JSON — 415. Fastify типово розбирає ще й text/plain.
  app.removeContentTypeParser("text/plain");

  const { repos, rankings: rankingsLibrary } = createRepositories(db);

  const users = createUsersService({ repo: repos.users, clock });
  const catalog = createCatalogService({ repo: repos.catalog, source, clock });
  const reviews = createReviewsService({ repo: repos.reviews, catalog, clock });
  const rankings = createRankingsService({ rankings: rankingsLibrary });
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
  app.get("/version", async () => ({ sha }));
  app.register(usersRoutes({ service: users, authenticate }));
  app.register(catalogRoutes({ service: catalog, authenticate }));
  app.register(reviewsRoutes({ service: reviews, authenticate }));
  app.register(pagesRoutes({ service: pages }));

  app.addHook("onReady", async () => {
    if (!seed) return;
    await runInProcessContext("startup", app.log, () =>
      loadSeed({ users, catalog, reviews }),
    );
  });

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}
const   x=1
