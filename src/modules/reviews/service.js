// Сервіс `reviews`: чернетка, публікація, редагування, видалення (spec, сценарії 3–6)
// і функції читання для `rankings`, `taste`, `pages` (ADR 0003, 0009).
// Оцінки на вході й виході сервісу — півоцінки 2–20; перетворення — на межі API (ADR 0010).
import {
  ConflictError,
  ctx,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../shared/index.js";
import { aspectAppliesTo } from "./aspects.js";

/**
 * Перевіряє аспекти щодо довідника й типу тайтлу; повертає `[{ aspect, score, comment }]`.
 * @param {Map<string, { applies_to: string }>} known довідник аспектів
 */
function normalizeAspects(input, titleType, known) {
  const seen = new Set();
  return input.map(({ aspect, score = null, comment = null }) => {
    const def = known.get(aspect);
    // docs/errors.md: посилання в тілі на неіснуючий аспект — 400, не 404.
    if (!def) throw new ValidationError(`Unknown aspect "${aspect}"`);
    if (!aspectAppliesTo(def, titleType)) {
      throw new ValidationError(
        `Aspect "${aspect}" does not apply to ${titleType}`,
        "aspect_not_applicable",
      );
    }
    if (seen.has(aspect)) {
      throw new ValidationError(`Aspect "${aspect}" is repeated`);
    }
    seen.add(aspect);
    return { aspect, score, comment };
  });
}

const has = (obj, key) => Object.hasOwn(obj, key);

export function createReviewsService({ repo, catalog, clock }) {
  /** 404, якщо рев'ю немає; 403, якщо чуже. */
  function assertOwn(review, id) {
    if (!review) throw new NotFoundError(`Review ${id} not found`);
    if (review.author_id !== ctx().user.id) {
      throw new ForbiddenError("Only the author can change this review");
    }
    return review;
  }

  /** Рев'ю поточного користувача без аспектів — для перевірки й злиття змін. */
  async function ownReview(id) {
    return assertOwn(await repo.findReview(id), id);
  }

  return {
    /** Нове рев'ю — завжди чернетка (сценарій 3). */
    async create({
      title_id: titleId,
      score = null,
      text = null,
      aspects = [],
    }) {
      const user = ctx().user;
      const title = await catalog.getTitle(titleId);
      // docs/errors.md: посилання в тілі на неіснуючий тайтл — 400, не 404.
      if (!title) throw new ValidationError(`Unknown title ${titleId}`);
      const normalized = normalizeAspects(
        aspects,
        title.type,
        await repo.aspects(),
      ).filter((a) => a.score !== null || a.comment !== null);
      const id = await repo.createReview({
        authorId: user.id,
        authorName: user.name,
        title,
        score,
        text,
        aspects: normalized,
        now: clock.now().toISOString(),
      });
      if (id === null) {
        throw new ConflictError(
          "You already have a review for this title",
          "review_exists",
        );
      }
      return repo.getReview(id);
    },

    /** Публікація (сценарій 4): умовний UPDATE, причину нуля змін з'ясовує SELECT. */
    async publish(id) {
      const user = ctx().user;
      const changed = await repo.publishReview(
        id,
        user.id,
        clock.now().toISOString(),
      );
      const review = await repo.getReview(id);
      if (changed === 1) return review;
      if (!review) throw new NotFoundError(`Review ${id} not found`);
      if (review.author_id !== user.id) {
        throw new ForbiddenError("Only the author can publish this review");
      }
      if (review.status === "published") return review;
      throw new ValidationError(
        "A review needs an overall score to publish",
        "score_required",
      );
    },

    /** Редагування (сценарій 5): часткова зміна, аспекти — upsert. */
    async update(id, patch) {
      const review = await ownReview(id);
      const published = review.status === "published";
      const next = {
        score: has(patch, "score") ? patch.score : review.score,
        text: has(patch, "text") ? patch.text : review.text,
        rewatch: has(patch, "rewatch") ? patch.rewatch : review.rewatch,
        rewatch_comment: has(patch, "rewatch_comment")
          ? patch.rewatch_comment
          : review.rewatch_comment,
      };
      if (published && next.score === null) {
        throw new ValidationError(
          "A published review needs an overall score",
          "score_required",
        );
      }
      if (!published && (next.rewatch || next.rewatch_comment !== null)) {
        throw new ValidationError(
          "Rewatch is available only after publishing",
          "rewatch_not_allowed",
        );
      }
      if (!next.rewatch) {
        if (has(patch, "rewatch_comment") && patch.rewatch_comment !== null) {
          throw new ValidationError("Rewatch comment requires rewatch: true");
        }
        next.rewatch_comment = null; // зняття прапорця видаляє коментар
      }
      const aspects = normalizeAspects(
        patch.aspects ?? [],
        review.title.type,
        await repo.aspects(),
      );
      await repo.updateReview(id, next, aspects, clock.now().toISOString());
      return repo.getReview(id);
    },

    /** Видалення назавжди разом з оцінками аспектів (сценарій 6). */
    async remove(id) {
      // Умовний DELETE (як публікація в docs/er.md): причину нуля змін з'ясовує SELECT.
      const deleted = await repo.deleteReview(id, ctx().user.id);
      if (deleted === 0) assertOwn(await repo.findReview(id), id);
    },

    /** Власні рев'ю разом із чернетками. */
    async listMine() {
      return repo.listByAuthor(ctx().user.id);
    },

    // Читання для інших модулів (лише опубліковане).
    async listPublishedForTitle(titleId) {
      return repo.listPublishedForTitle(titleId);
    },
    async listPublishedByAuthor(authorId) {
      return repo.listPublishedByAuthor(authorId);
    },
    async aspectRanking(aspect, { limit, offset }) {
      return repo.aspectRanking(aspect, limit, offset);
    },
    async tastePairs(authorId) {
      return repo.tastePairs(authorId);
    },
    async getAspect(key) {
      return repo.getAspect(key);
    },
  };
}
