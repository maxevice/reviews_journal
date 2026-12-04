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

/**
 * `genReqId` для Fastify: `bp` завжди генерує сервер (ADR 0012).
 * Вхідний `X-Request-Id` не стає `bp`, інакше різні запити могли б мати однаковий `bp`.
 */
export function genRequestId() {
  return randomUUID();
}

const CLIENT_REQUEST_ID_MAX = 128;

/**
 * `childLoggerFactory` для Fastify: логер запиту з `bp` і, якщо клієнт його надіслав,
 * окремим полем `client_request_id` — вхідним `X-Request-Id`, обрізаним до 128 символів.
 */
export function createRequestLogger(logger, bindings, opts, rawReq) {
  const incoming = rawReq.headers["x-request-id"];
  const extra =
    typeof incoming === "string" && incoming !== ""
      ? { client_request_id: incoming.slice(0, CLIENT_REQUEST_ID_MAX) }
      : {};
  return logger.child({ ...bindings, ...extra }, opts);
}
