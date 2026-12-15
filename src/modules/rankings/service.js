// Сервіс `rankings`: список тайтлів за аспектом (spec, сценарій 8). Логіку й контракт
// дає бібліотека rankings (ADR 0029); модуль перекладає «аспект не знайдено» в 404.
import { NotFoundError } from "../shared/index.js";

/** @param {{ rankings: import("@reviews-journal/rankings").Rankings }} deps */
export function createRankingsService({ rankings }) {
  return {
    /** `{ aspect, items: [{ title, avg_half, ratings }], total }`; невідомий аспект — 404. */
    async list(aspectKey, { limit, offset } = {}) {
      const page = rankings.list(aspectKey, { limit, offset });
      if (page === null) {
        throw new NotFoundError(`Aspect "${aspectKey}" not found`);
      }
      return {
        aspect: page.aspect,
        items: page.items.map((i) => ({
          title: i.title,
          avg_half: i.avgHalf,
          ratings: i.ratings,
        })),
        total: page.total,
      };
    },
  };
}
