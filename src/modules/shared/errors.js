// Помилки застосунку й один глобальний обробник (spec, розділ 5; Т2).
// Маршрути й сервіси лише кидають помилки; HTTP-відповідь формує тільки `errorHandler`.
// `code` — машинний код для клієнта (docs/errors.md); за замовчуванням — загальний для статусу.

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export class ValidationError extends AppError {
  constructor(message, code = "bad_request") {
    super(400, code, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(401, "unauthorized", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(403, "forbidden", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found", code = "not_found") {
    super(404, code, message);
  }
}

/** 409 завжди має предметний код (`review_exists`, `name_taken`; docs/errors.md). */
export class ConflictError extends AppError {
  constructor(message, code) {
    super(409, code, message);
  }
}

/** Зовнішнє джерело відповіло некоректно (Т5). */
export class BadGatewayError extends AppError {
  constructor(message = "External source returned an invalid response") {
    super(502, "bad_gateway", message);
  }
}

/** Зовнішнє джерело недоступне (Т5). */
export class ServiceUnavailableError extends AppError {
  constructor(message = "External source is unavailable") {
    super(503, "service_unavailable", message);
  }
}

// Коди для помилок самого Fastify (неправильний JSON, завеликий запит тощо).
// Коди 4xx від Fastify (docs/errors.md); для інших статусів — bad_request.
const CODE_BY_STATUS = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  413: "payload_too_large",
  415: "unsupported_media_type",
};

function describe(err) {
  if (err instanceof AppError) {
    return { status: err.status, error: err.code, message: err.message };
  }
  if (err.validation) {
    return { status: 400, error: "bad_request", message: err.message };
  }
  const status = err.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return {
      status,
      error: CODE_BY_STATUS[status] ?? "bad_request",
      message: err.message,
    };
  }
  return null;
}

/** Глобальний обробник: `{ error, message, bp }`; неочікувана помилка — 500 без деталей. */
export function errorHandler(err, request, reply) {
  const known = describe(err);
  if (known && known.status < 500) {
    request.log.info(
      { status: known.status, error: known.error, message: known.message },
      "request failed",
    );
  } else {
    request.log.error({ err }, "request failed");
  }
  const body = known ?? {
    status: 500,
    error: "internal_error",
    message: "Internal Server Error",
  };
  return reply
    .status(body.status)
    .send({ error: body.error, message: body.message, bp: request.id });
}

/**
 * Адреса, яку Fastify відхиляє ще до маршруту (зламане %-кодування, параметр довший
 * за `maxParamLength`), — некоректна адреса: 400 bad_request у тому самому форматі
 * (docs/errors.md). Без цього обробника Fastify відповідає власним форматом без `bp`.
 */
export function frameworkErrorHandler(err, request, reply) {
  return errorHandler(new ValidationError(err.message), request, reply);
}

/** Невідома адреса — 404 у тому самому форматі. */
export function notFoundHandler(request, reply) {
  return reply.status(404).send({
    error: "not_found",
    message: `Route ${request.method} ${request.url} not found`,
    bp: request.id,
  });
}
