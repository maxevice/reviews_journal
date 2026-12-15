// Фабрика бібліотеки (ADR 0030): сховище й довідник аспектів - параметрами.
import "node:fs";
import { reviewChanges } from "./changes.ts";
import type {
  PageRequest,
  PublishedReview,
  RankingPage,
  Rankings,
  RankingsDeps,
} from "./contract.ts";

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

function checkPage({ limit = DEFAULT_LIMIT, offset = 0 }: PageRequest): {
  limit: number;
  offset: number;
} {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`limit must be an integer 1-${MAX_LIMIT}`);
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new RangeError("offset must be a non-negative integer");
  }
  return { limit, offset };
}

export function createRankings({ store, aspects }: RankingsDeps): Rankings {
  return {
    list(aspectKey: string, page: PageRequest = {}): RankingPage | null {
      const { limit, offset } = checkPage(page);
      const aspect = aspects.get(aspectKey);
      if (aspect === null) return null;
      const items = store.page(aspect.key, limit, offset).map((row) => ({
        title: row.title,
        avgHalf: row.avgScore,
        ratings: row.ratings,
      }));
      return { aspect, items, total: store.count(aspect.key) };
    },

    applyReviewChange(
      before: PublishedReview | null,
      after: PublishedReview | null,
    ): void {
      const changes = reviewChanges(before, after);
      if (changes.length > 0) store.apply(changes);
    },
  };
}
