// Контекст запиту: `bp`, логер з `bp`, користувач (ADR 0012).
// Ресурси сюди не кладуться — їх отримують фабрики в src/app.js.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

const als = new AsyncLocalStorage();

/** Контекст поточного запиту чи процесу. Поза `als.run` — помилка (ADR 0012). */
export function ctx() {
  const store = als.getStore();
  if (!store) {
    throw new Error("ctx() called outside of a request context (ADR 0012)");
  }
  return store;
}

const requestStores = new WeakMap();

/**
 * Запускає `fn` у контексті HTTP-запиту з `bp` = id запиту Fastify.
 * Викликається в `onRequest` і повторно в `preValidation`: розбір тіла запиту
 * продовжується в асинхронному контексті сокета, тож контекст відновлюється тим самим об'єктом.
 */
export function runInRequestContext(request, fn) {
  let store = requestStores.get(request);
  if (!store) {
    store = { bp: request.id, log: request.log, user: null };
    requestStores.set(request, store);
  }
  return als.run(store, fn);
}

/** Запускає процес поза HTTP (старт, початкові дані) зі своїм `bp`, напр. `startup-<uuid>`. */
export function runInProcessContext(kind, logger, fn) {
  const bp = `${kind}-${randomUUID()}`;
  return als.run({ bp, log: logger.child({ bp }), user: null }, fn);
}

const REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** `genReqId` для Fastify: вхідний `X-Request-Id`, якщо він безпечний, інакше UUID. */
export function genRequestId(req) {
  const incoming = req.headers["x-request-id"];
  return typeof incoming === "string" && REQUEST_ID.test(incoming)
    ? incoming
    : randomUUID();
}
