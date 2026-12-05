// Репозиторій `reviews` на SQLite (ADR 0013, 0015).
// Таблиці: review_titles, reviews, review_aspects, aspects (docs/er.md).
// Оцінки тут — цілі півоцінки 2–20 (ADR 0010).
import { sql } from "../shared/index.js";

const UNIQUE_CONSTRAINT = 2067; // SQLITE_CONSTRAINT_UNIQUE

/** Рядок `reviews JOIN review_titles` → рев'ю з копією тайтлу. */
function toReview(row) {
  return {
    id: row.id,
    author_id: row.author_id,
    author_name: row.author_name,
    title_id: row.title_id,
    status: row.status,
    score: row.score,
    text: row.text,
    rewatch: row.rewatch === 1,
    rewatch_comment: row.rewatch_comment,
    created_at: row.created_at,
    updated_at: row.updated_at,
    published_at: row.published_at,
    title: {
      id: row.title_id,
      name: row.title_name,
      year: row.title_year,
      type: row.title_type,
      poster_url: row.title_poster_url,
    },
  };
}

const REVIEW_COLUMNS = sql`
  r.id, r.author_id, r.author_name, r.title_id, r.status, r.score, r.text,
  r.rewatch, r.rewatch_comment, r.created_at, r.updated_at, r.published_at,
  rt.name AS title_name, rt.year AS title_year, rt.type AS title_type,
  rt.poster_url AS title_poster_url`;

/** Аспекти як JSON-параметр для `json_each` (один запит на будь-яку кількість). */
const aspectsJson = (aspects) =>
  JSON.stringify(
    aspects.map((a) => ({
      aspect: a.aspect,
      score: a.score,
      comment: a.comment,
    })),
  );

export function createReviewsRepository(db) {
  let aspectCache = null;

  /** Довідник аспектів: читається один раз — змінити його може лише міграція (ADR 0014). */
  function aspects() {
    aspectCache ??= new Map(
      db
        .all(sql`SELECT key, name, applies_to FROM aspects ORDER BY key`)
        .map((a) => [a.key, a]),
    );
    return aspectCache;
  }

  /** Аспекти рев'ю з `ids` одним запитом `IN (…)`: Map(review_id → [аспекти]). */
  function aspectsOf(ids) {
    const byReview = new Map(ids.map((id) => [id, []]));
    if (ids.length === 0) return byReview;
    const rows = db.all(sql`
      SELECT ra.review_id, ra.aspect, a.name, ra.score, ra.comment
      FROM review_aspects ra
      JOIN aspects a ON a.key = ra.aspect
      WHERE ra.review_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
      ORDER BY ra.review_id, ra.aspect`);
    for (const row of rows) {
      byReview.get(row.review_id).push({
        aspect: row.aspect,
        name: row.name,
        score: row.score,
        comment: row.comment,
      });
    }
    return byReview;
  }

  function withAspects(reviews) {
    const byReview = aspectsOf(reviews.map((r) => r.id));
    return reviews.map((r) => ({ ...r, aspects: byReview.get(r.id) }));
  }

  /** Рев'ю з копією тайтлу, без аспектів, або `null` — один запит. */
  function findReview(id) {
    const row = db.get(sql`
      SELECT ${REVIEW_COLUMNS}
      FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id
      WHERE r.id = ${id}`);
    return row ? toReview(row) : null;
  }

  /** Upsert аспектів; аспект з `score` і `comment` = null видаляється (docs/api.md). */
  function upsertAspects(reviewId, list) {
    db.run(sql`
      INSERT INTO review_aspects (review_id, aspect, score, comment)
      SELECT ${reviewId}, value ->> '$.aspect', value ->> '$.score', value ->> '$.comment'
      FROM json_each(${aspectsJson(list)})
      WHERE true
      ON CONFLICT (review_id, aspect)
      DO UPDATE SET score = excluded.score, comment = excluded.comment`);
    if (list.some((a) => a.score === null && a.comment === null)) {
      db.run(sql`
        DELETE FROM review_aspects
        WHERE review_id = ${reviewId} AND score IS NULL AND comment IS NULL`);
    }
  }

  return {
    /** Довідник аспектів: Map(key → { key, name, applies_to }). */
    aspects,

    /** Аспект за ключем або `null`. */
    getAspect(key) {
      return aspects().get(key) ?? null;
    },

    /**
     * Транзакція (docs/er.md, сценарій 3): копія тайтлу, рев'ю, аспекти.
     * Повертає id або `null`, якщо рев'ю на пару (автор, тайтл) уже є.
     */
    createReview({
      authorId,
      authorName,
      title,
      score,
      text,
      aspects: list,
      now,
    }) {
      try {
        return db.transaction(() => {
          db.run(sql`
            INSERT INTO review_titles (title_id, name, year, type, poster_url)
            VALUES (${title.id}, ${title.name}, ${title.year}, ${title.type}, ${title.poster_url})
            ON CONFLICT (title_id) DO NOTHING`);
          const { lastInsertRowid: id } = db.run(sql`
            INSERT INTO reviews (author_id, author_name, title_id, score, text, created_at, updated_at)
            VALUES (${authorId}, ${authorName}, ${title.id}, ${score}, ${text}, ${now}, ${now})`);
          if (list.length > 0) upsertAspects(id, list);
          return id;
        });
      } catch (err) {
        if (err.errcode === UNIQUE_CONSTRAINT) return null;
        throw err;
      }
    },

    findReview,

    /** Рев'ю з копією тайтлу й аспектами або `null`. */
    getReview(id) {
      const review = findReview(id);
      return review ? withAspects([review])[0] : null;
    },

    /** Транзакція (сценарій 5): UPDATE reviews + upsert аспектів. */
    updateReview(id, fields, list, now) {
      db.transaction(() => {
        db.run(sql`
          UPDATE reviews
          SET score = ${fields.score}, text = ${fields.text},
              rewatch = ${fields.rewatch ? 1 : 0},
              rewatch_comment = ${fields.rewatch_comment}, updated_at = ${now}
          WHERE id = ${id}`);
        if (list.length > 0) upsertAspects(id, list);
      });
    },

    /** Умовний UPDATE з docs/er.md; кількість змінених рядків (0 або 1). */
    publishReview(id, authorId, now) {
      return db.run(sql`
        UPDATE reviews
        SET status = 'published', published_at = ${now}, updated_at = ${now}
        WHERE id = ${id} AND author_id = ${authorId}
          AND status = 'draft' AND score IS NOT NULL`).changes;
    },

    /** Умовний DELETE свого рев'ю; аспекти — каскадом (ADR 0021). 0 або 1. */
    deleteReview(id, authorId) {
      return db.run(sql`
        DELETE FROM reviews WHERE id = ${id} AND author_id = ${authorId}`)
        .changes;
    },

    /** Усі рев'ю автора разом із чернетками, з аспектами; за id за спаданням. */
    listByAuthor(authorId) {
      const rows = db.all(sql`
        SELECT ${REVIEW_COLUMNS}
        FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id
        WHERE r.author_id = ${authorId}
        ORDER BY r.id DESC`);
      return withAspects(rows.map(toReview));
    },

    /** Опубліковані рев'ю автора з копією тайтлу, без аспектів; новіші перші. */
    listPublishedByAuthor(authorId) {
      return db
        .all(
          sql`
            SELECT ${REVIEW_COLUMNS}
            FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id
            WHERE r.author_id = ${authorId} AND r.status = 'published'
            ORDER BY r.published_at DESC, r.id DESC`,
        )
        .map(toReview);
    },

    /** Опубліковані рев'ю тайтлу з аспектами: два запити; новіші перші. */
    listPublishedForTitle(titleId) {
      const rows = db.all(sql`
        SELECT ${REVIEW_COLUMNS}
        FROM reviews r JOIN review_titles rt ON rt.title_id = r.title_id
        WHERE r.title_id = ${titleId} AND r.status = 'published'
        ORDER BY r.published_at DESC, r.id DESC`);
      return withAspects(rows.map(toReview));
    },

    /**
     * Список за аспектом (docs/er.md): агрегат + COUNT для пагінації.
     * `avg_half` — середнє на шкалі 2–20.
     */
    aspectRanking(aspect, limit, offset) {
      const rows = db.all(sql`
        SELECT rt.title_id, rt.name, rt.year, rt.type, rt.poster_url,
               AVG(ra.score) AS avg_score, COUNT(*) AS ratings
        FROM review_aspects ra
        JOIN reviews r        ON r.id = ra.review_id AND r.status = 'published'
        JOIN review_titles rt ON rt.title_id = r.title_id
        WHERE ra.aspect = ${aspect} AND ra.score IS NOT NULL
        GROUP BY rt.title_id
        ORDER BY avg_score DESC, unicode_lower(rt.name), rt.year, rt.title_id
        LIMIT ${limit} OFFSET ${offset}`);
      const { total } = db.get(sql`
        SELECT COUNT(DISTINCT r.title_id) AS total
        FROM review_aspects ra
        JOIN reviews r ON r.id = ra.review_id AND r.status = 'published'
        WHERE ra.aspect = ${aspect} AND ra.score IS NOT NULL`);
      const items = rows.map((row) => ({
        title: {
          id: row.title_id,
          name: row.name,
          year: row.year,
          type: row.type,
          poster_url: row.poster_url,
        },
        avg_half: row.avg_score,
        ratings: row.ratings,
      }));
      return { items, total };
    },

    /** Пари (оцінка аспекту, загальна оцінка) з опублікованих рев'ю автора (docs/er.md). */
    tastePairs(authorId) {
      return db.all(sql`
        SELECT ra.aspect, a.name, r.score AS overall, ra.score AS aspect_score
        FROM reviews r
        JOIN review_aspects ra ON ra.review_id = r.id AND ra.score IS NOT NULL
        JOIN aspects a         ON a.key = ra.aspect
        WHERE r.author_id = ${authorId} AND r.status = 'published' AND r.score IS NOT NULL`);
    },
  };
}
