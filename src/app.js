import Fastify from "fastify";

/**
 * Складає застосунок без запуску сервера.
 * @param {{ db: import('node:sqlite').DatabaseSync, logger?: boolean | object }} options
 */
export function buildApp({ db, logger = true }) {
  const app = Fastify({ logger });

  app.get("/health", async () => ({ status: "ok" }));

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}
