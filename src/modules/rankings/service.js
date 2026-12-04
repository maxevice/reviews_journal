// Сервіс `rankings`: список тайтлів за аспектом (spec, сценарій 8).
// Агрегат рахує `reviews` одним запитом зі своєю копією тайтлів (ADR 0009).
import { NotFoundError } from "../shared/index.js";

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export function createRankingsService({ reviews }) {
  return {
    /** `{ aspect, items: [{ title, avg_half, ratings }], total }`; невідомий аспект — 404. */
    async list(aspectKey, { limit = DEFAULT_LIMIT, offset = 0 } = {}) {
      const aspect = await reviews.getAspect(aspectKey);
      if (!aspect) throw new NotFoundError(`Aspect "${aspectKey}" not found`);
      const { items, total } = await reviews.aspectRanking(aspectKey, {
        limit,
        offset,
      });
      return { aspect, items, total };
    },
  };
}
