// Сервіс `catalog`: пошук у джерелі, копія тайтлу в каталог, читання каталогу (spec, сценарій 2).
import {
  BadGatewayError,
  NotFoundError,
  ValidationError,
} from "../shared/index.js";

export const TITLE_TYPES = ["film", "series", "game"];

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

export function createCatalogService({ repo, source, clock }) {
  return {
    async search(q, type) {
      return source.search(q, type);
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

      const data = await source.fetchTitle(externalId);
      if (!data) {
        throw new NotFoundError(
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
