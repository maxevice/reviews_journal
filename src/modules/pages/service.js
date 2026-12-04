// Сервіс `pages`: складає сторінки з публічних функцій інших модулів, нічого не зберігає
// і не містить бізнес-логіки (ADR 0009).
import { NotFoundError } from "../shared/index.js";

export function createPagesService({
  catalog,
  users,
  reviews,
  rankings,
  taste,
}) {
  return {
    /** Сторінка тайтлу: тайтл із жанрами + опубліковані рев'ю з аспектами (сценарій 7). */
    async titlePage(id) {
      const title = await catalog.getTitle(id);
      if (!title) throw new NotFoundError(`Title ${id} not found`);
      const list = await reviews.listPublishedForTitle(id);
      return { title, reviews: list };
    },

    /** Список за аспектом (сценарій 8). */
    async rankingPage(aspect, page) {
      return rankings.list(aspect, page);
    },

    /** Профіль: опубліковані рев'ю + профіль смаку (сценарій 9). */
    async profilePage(name) {
      const user = await users.findByName(name);
      if (!user) throw new NotFoundError(`User "${name}" not found`);
      const list = await reviews.listPublishedByAuthor(user.id);
      const profile = await taste.profileFor(user.id);
      return { user, reviews: list, taste: profile };
    },
  };
}
