// Сервіс `taste`: бере пари оцінок через `reviews` і передає в чисту функцію (ADR 0004).
import { computeTasteProfile } from "./profile.js";

export function createTasteService({ reviews }) {
  return {
    async profileFor(authorId) {
      return computeTasteProfile(await reviews.tastePairs(authorId));
    },
  };
}
