// Сервіс `catalog`: пошук у джерелі, копія тайтлу в каталог, читання каталогу (spec, сценарій 2).
import {
  BadGatewayError,
  ServiceUnavailableError,
  ValidationError,
} from "../shared/index.js";

export const TITLE_TYPES = ["film", "series", "game"];

// docs/errors.md: джерело недоступне — таймаут ~5 с і 1–2 повтори, потім 503.
export const SOURCE_TIMEOUT_MS = 5000;
export const SOURCE_RETRIES = 2;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new ServiceUnavailableError("External source timed out")),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Звернення до джерела з таймаутом; недоступність (503) повторюється до `retries` разів.
 * Некоректна відповідь (502) не повторюється: повтор дасть те саме.
 */
async function callSource(fn, { timeoutMs, retries }) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await withTimeout(fn(), timeoutMs);
    } catch (err) {
      if (!(err instanceof ServiceUnavailableError) || attempt >= retries) {
        throw err;
      }
    }
  }
}

/** Відповідь джерела має бути придатною для копії, інакше 502. */
function checkSourceTitle(data) {
  const ok =
    data &&
    TITLE_TYPES.includes(data.type) &&
    typeof data.name === "string" &&
    data.name.length > 0 &&
    (data.year === null || Number.isInteger(data.year)) &&
    Array.isArray(data.genres);
  if (!ok) throw new BadGatewayError();
}

export function createCatalogService({
  repo,
  source,
  clock,
  sourceTimeoutMs = SOURCE_TIMEOUT_MS,
  sourceRetries = SOURCE_RETRIES,
}) {
  const policy = { timeoutMs: sourceTimeoutMs, retries: sourceRetries };
  return {
    /** Кількість тайтлів у каталозі (перевірка порожньої БД перед початковими даними). */
    async count() {
      return repo.countTitles();
    },

    async search(q, type) {
      return callSource(() => source.search(q, type), policy);
    },

    /**
     * Копія тайтлу з джерела. Наявний тайтл повертається без звернення до джерела,
     * тож він доступний і коли джерело лежить. `{ title, created }`.
     */
    async importTitle({ source: sourceName, external_id: externalId }) {
      if (sourceName !== source.name) {
        throw new ValidationError(
          `Unknown source "${sourceName}"`,
          "unknown_source",
        );
      }
      const existing = await repo.findTitleBySource(sourceName, externalId);
      if (existing) return { title: existing, created: false };

      const data = await callSource(
        () => source.fetchTitle(externalId),
        policy,
      );
      // docs/errors.md: тіло посилається на тайтл, якого немає (у джерелі), — 400.
      if (!data) {
        throw new ValidationError(
          `Title "${externalId}" not found in source "${sourceName}"`,
        );
      }
      checkSourceTitle(data);
      return repo.insertTitle({
        source: sourceName,
        external_id: externalId,
        type: data.type,
        name: data.name,
        year: data.year ?? null,
        poster_url: data.poster_url ?? null,
        description: data.description ?? null,
        genres: data.genres,
        created_at: clock.now().toISOString(),
      });
    },

    /** Тайтл із жанрами або `null`. */
    async getTitle(id) {
      return repo.getTitle(id);
    },
  };
}

/** Тайтл для відповіді API. */
export function presentTitle(t) {
  return {
    id: t.id,
    source: t.source,
    external_id: t.external_id,
    type: t.type,
    name: t.name,
    year: t.year,
    poster_url: t.poster_url,
    description: t.description,
    genres: t.genres,
  };
}
