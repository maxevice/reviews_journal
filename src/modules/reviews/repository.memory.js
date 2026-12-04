// Репозиторій `reviews` у пам'яті (етап A).
// Таблиці: review_titles, reviews, review_aspects, aspects (docs/er.md).
// Оцінки тут — цілі півоцінки 2–20 (ADR 0010).
import { ASPECTS } from "./aspects.js";

function titleCopy(t, titleId) {
  const rt = t.get("review_titles").get(titleId);
  return {
    id: rt.title_id,
    name: rt.name,
    year: rt.year,
    type: rt.type,
    poster_url: rt.poster_url,
  };
}

function reviewRow(t, r) {
  return { ...r, rewatch: r.rewatch === 1, title: titleCopy(t, r.title_id) };
}

function aspectsOf(t, reviewIds) {
  const ids = new Set(reviewIds);
  const names = t.get("aspects");
  const byReview = new Map(reviewIds.map((id) => [id, []]));
  for (const ra of t.get("review_aspects").values()) {
    if (ids.has(ra.review_id)) {
      byReview.get(ra.review_id).push({
        aspect: ra.aspect,
        name: names.get(ra.aspect).name,
        score: ra.score,
        comment: ra.comment,
      });
    }
  }
  for (const list of byReview.values()) {
    list.sort((a, b) => (a.aspect < b.aspect ? -1 : 1));
  }
  return byReview;
}

// ORDER BY published_at DESC, id DESC
const newestPublishedFirst = (a, b) =>
  a.published_at === b.published_at
    ? b.id - a.id
    : a.published_at < b.published_at
      ? 1
      : -1;

function upsertAspects(t, reviewId, aspects) {
  const table = t.get("review_aspects");
  for (const a of aspects) {
    const key = `${reviewId}:${a.aspect}`;
    if (a.score === null && a.comment === null) table.delete(key);
    else
      table.set(key, {
        review_id: reviewId,
        aspect: a.aspect,
        score: a.score,
        comment: a.comment,
      });
  }
  return aspects.length;
}

export function createReviewsMemoryRepository(db) {
  const repo = {
    /** «Міграція» довідника аспектів. */
    init() {
      db.exec("INSERT INTO aspects", (t) => {
        const table = t.get("aspects");
        for (const a of ASPECTS) table.set(a.key, { ...a });
        return ASPECTS.length;
      });
    },

    /**
     * Транзакція: INSERT review_titles … ON CONFLICT DO NOTHING, INSERT reviews, аспекти.
     * Повертає id або `null`, якщо рев'ю на цю пару (автор, тайтл) уже є.
     */
    createReview({ authorId, authorName, title, score, text, aspects, now }) {
      try {
        return db.transaction(() => {
          db.exec(
            "INSERT INTO review_titles ON CONFLICT (title_id) DO NOTHING",
            (t) => {
              const table = t.get("review_titles");
              if (table.has(title.id)) return 0;
              table.set(title.id, {
                title_id: title.id,
                name: title.name,
                year: title.year,
                type: title.type,
                poster_url: title.poster_url,
              });
              return 1;
            },
          );
          const { lastInsertRowid: id } = db.exec(
            "INSERT INTO reviews",
            (t) => {
              const reviews = t.get("reviews");
              for (const r of reviews.values()) {
                if (r.author_id === authorId && r.title_id === title.id) {
                  throw Object.assign(
                    new Error("UNIQUE (author_id, title_id)"),
                    {
                      code: "UNIQUE",
                    },
                  );
                }
              }
              const newId = t.nextId("reviews");
              reviews.set(newId, {
                id: newId,
                author_id: authorId,
                author_name: authorName,
                title_id: title.id,
                status: "draft",
                score,
                text,
                rewatch: 0,
                rewatch_comment: null,
                created_at: now,
                updated_at: now,
                published_at: null,
              });
              return { changes: 1, lastInsertRowid: newId };
            },
          );
          if (aspects.length > 0) {
            db.exec("INSERT INTO review_aspects", (t) =>
              upsertAspects(t, id, aspects),
            );
          }
          return id;
        });
      } catch (err) {
        if (err.code === "UNIQUE") return null;
        throw err;
      }
    },

    /** Рев'ю з копією тайтлу й аспектами або `null`. */
    getReview(id) {
      return db.exec(
        "SELECT reviews JOIN review_titles + review_aspects WHERE id = ?",
        (t) => {
          const r = t.get("reviews").get(id);
          if (!r) return null;
          return { ...reviewRow(t, r), aspects: aspectsOf(t, [id]).get(id) };
        },
      );
    },

    /** Транзакція: UPDATE reviews + upsert аспектів (оцінка й коментар `null` — видалити). */
    updateReview(id, fields, aspects, now) {
      db.transaction(() => {
        db.exec("UPDATE reviews SET … WHERE id = ?", (t) => {
          const r = t.get("reviews").get(id);
          Object.assign(r, {
            score: fields.score,
            text: fields.text,
            rewatch: fields.rewatch ? 1 : 0,
            rewatch_comment: fields.rewatch_comment,
            updated_at: now,
          });
          return 1;
        });
        if (aspects.length > 0) {
          db.exec("INSERT INTO review_aspects ON CONFLICT DO UPDATE", (t) =>
            upsertAspects(t, id, aspects),
          );
        }
      });
    },

    /** Умовний UPDATE з docs/er.md; кількість змінених рядків (0 або 1). */
    publishReview(id, authorId, now) {
      return db.exec(
        "UPDATE reviews SET status = 'published' WHERE id = ? AND author_id = ? AND status = 'draft' AND score IS NOT NULL",
        (t) => {
          const r = t.get("reviews").get(id);
          if (
            !r ||
            r.author_id !== authorId ||
            r.status !== "draft" ||
            r.score === null
          ) {
            return 0;
          }
          Object.assign(r, {
            status: "published",
            published_at: now,
            updated_at: now,
          });
          return 1;
        },
      );
    },

    /** DELETE reviews, аспекти каскадом. */
    deleteReview(id) {
      return db.exec("DELETE FROM reviews WHERE id = ?", (t) => {
        if (!t.get("reviews").delete(id)) return 0;
        const aspects = t.get("review_aspects");
        for (const [key, ra] of aspects) {
          if (ra.review_id === id) aspects.delete(key);
        }
        return 1;
      });
    },

    /** Усі рев'ю автора разом із чернетками, з аспектами; новіші перші. */
    listByAuthor(authorId) {
      const reviews = db.exec(
        "SELECT reviews JOIN review_titles WHERE author_id = ?",
        (t) =>
          [...t.get("reviews").values()]
            .filter((r) => r.author_id === authorId)
            .sort((a, b) => b.id - a.id)
            .map((r) => reviewRow(t, r)),
      );
      return attachAspects(reviews);
    },

    /** Опубліковані рев'ю автора з копією тайтлу, без аспектів (docs/er.md, сценарій 9). */
    listPublishedByAuthor(authorId) {
      return db.exec(
        "SELECT reviews JOIN review_titles WHERE author_id = ? AND status = 'published'",
        (t) =>
          [...t.get("reviews").values()]
            .filter((r) => r.author_id === authorId && r.status === "published")
            .sort(newestPublishedFirst)
            .map((r) => reviewRow(t, r)),
      );
    },

    /** Опубліковані рев'ю тайтлу з аспектами: два запити. */
    listPublishedForTitle(titleId) {
      const reviews = db.exec(
        "SELECT reviews JOIN review_titles WHERE title_id = ? AND status = 'published'",
        (t) =>
          [...t.get("reviews").values()]
            .filter((r) => r.title_id === titleId && r.status === "published")
            .sort(newestPublishedFirst)
            .map((r) => reviewRow(t, r)),
      );
      return attachAspects(reviews);
    },

    /**
     * Список за аспектом (docs/er.md): агрегат + COUNT.
     * `avg_half` — середнє на шкалі 2–20.
     */
    aspectRanking(aspect, limit, offset) {
      const collect = (t) => {
        const byTitle = new Map();
        for (const ra of t.get("review_aspects").values()) {
          if (ra.aspect !== aspect || ra.score === null) continue;
          const r = t.get("reviews").get(ra.review_id);
          if (r.status !== "published") continue;
          const g = byTitle.get(r.title_id) ?? { sum: 0, count: 0 };
          g.sum += ra.score;
          g.count += 1;
          byTitle.set(r.title_id, g);
        }
        return byTitle;
      };
      const items = db.exec(
        "SELECT review_aspects JOIN reviews JOIN review_titles GROUP BY title_id ORDER BY avg DESC, lower(name), year, title_id LIMIT ? OFFSET ?",
        (t) => {
          const rows = [...collect(t)].map(([titleId, g]) => ({
            title: titleCopy(t, titleId),
            sum: g.sum,
            ratings: g.count,
          }));
          rows.sort((a, b) => {
            const byAvg = b.sum * a.ratings - a.sum * b.ratings;
            if (byAvg !== 0) return byAvg;
            const an = a.title.name.toLowerCase();
            const bn = b.title.name.toLowerCase();
            if (an !== bn) return an < bn ? -1 : 1;
            if (a.title.year !== b.title.year) {
              if (a.title.year === null) return -1; // NULL першим, як у SQLite
              if (b.title.year === null) return 1;
              return a.title.year - b.title.year;
            }
            return a.title.id - b.title.id;
          });
          return rows.slice(offset, offset + limit).map((row) => ({
            title: row.title,
            avg_half: row.sum / row.ratings,
            ratings: row.ratings,
          }));
        },
      );
      const total = db.exec(
        "SELECT COUNT(DISTINCT title_id) FROM review_aspects JOIN reviews WHERE aspect = ?",
        (t) => ({ total: collect(t).size }),
      ).total;
      return { items, total };
    },

    /** Пари (оцінка аспекту, загальна оцінка) з опублікованих рев'ю автора (docs/er.md). */
    tastePairs(authorId) {
      return db.exec(
        "SELECT reviews JOIN review_aspects JOIN aspects WHERE author_id = ? AND status = 'published'",
        (t) => {
          const pairs = [];
          for (const ra of t.get("review_aspects").values()) {
            if (ra.score === null) continue;
            const r = t.get("reviews").get(ra.review_id);
            if (
              r.author_id !== authorId ||
              r.status !== "published" ||
              r.score === null
            ) {
              continue;
            }
            pairs.push({
              aspect: ra.aspect,
              name: t.get("aspects").get(ra.aspect).name,
              overall: r.score,
              aspect_score: ra.score,
            });
          }
          return pairs;
        },
      );
    },

    /** Аспект за ключем або `null`. */
    getAspect(key) {
      return db.exec(
        "SELECT aspects WHERE key = ?",
        (t) => t.get("aspects").get(key) ?? null,
      );
    },
  };

  /** Аспекти для списку рев'ю одним запитом `IN (…)`. */
  function attachAspects(reviews) {
    if (reviews.length === 0) return reviews;
    const ids = reviews.map((r) => r.id);
    const byReview = db.exec(
      "SELECT review_aspects JOIN aspects WHERE review_id IN (…)",
      (t) => Object.fromEntries(aspectsOf(t, ids)),
    );
    return reviews.map((r) => ({ ...r, aspects: byReview[r.id] }));
  }

  return repo;
}
