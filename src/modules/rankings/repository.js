// @ts-check
// SQL-сховище агрегатів списку за аспектом: реалізація порту `AggregateStore` бібліотеки
// rankings (ADR 0029, 0030). Таблиця `ranking_aggregates` (docs/er.md) належить модулю
// `rankings`; `tsc` у `npm run build` перевіряє, що сховище відповідає порту (ADR 0031).
import { sql } from "../shared/index.js";

/**
 * @typedef {import("@reviews-journal/rankings").AggregateStore} AggregateStore
 * @typedef {import("@reviews-journal/rankings").AggregateChange} AggregateChange
 * @typedef {{ text: string, params: unknown[] }} Query
 * @typedef {{
 *   get(query: Query): Record<string, any> | null,
 *   all(query: Query): Record<string, any>[],
 *   run(query: Query): { changes: number | bigint },
 * }} Db
 */

/** Зміни як JSON-параметр для `json_each`: один запит на будь-яку кількість пар. */
const changesJson = (/** @type {readonly AggregateChange[]} */ changes) =>
  JSON.stringify(
    changes.map((c) => ({
      aspect: c.aspect,
      title_id: c.title.id,
      ratings: c.ratings,
      score_sum: c.scoreSum,
      name: c.title.name,
      name_key: c.nameKey,
      year: c.title.year,
      type: c.title.type,
      poster_url: c.title.poster_url,
    })),
  );

/**
 * @param {Db} db обгортка БД з `shared` (транзакцію відкриває репозиторій `reviews`)
 * @returns {AggregateStore}
 */
export function createRankingsRepository(db) {
  /**
   * Нова оцінка пари (`ratings` > 0): upsert. Рядок-кандидат має `ratings` > 0, тож
   * проходить CHECK і тоді, коли стає оновленням наявного рядка.
   * @param {readonly AggregateChange[]} changes
   */
  function addRatings(changes) {
    db.run(sql`
      INSERT INTO ranking_aggregates
        (aspect, title_id, ratings, score_sum, avg_score, name, name_key, year, type, poster_url)
      SELECT value ->> '$.aspect', value ->> '$.title_id', value ->> '$.ratings',
             value ->> '$.score_sum',
             CAST(value ->> '$.score_sum' AS REAL) / (value ->> '$.ratings'),
             value ->> '$.name', value ->> '$.name_key', value ->> '$.year',
             value ->> '$.type', value ->> '$.poster_url'
      FROM json_each(${changesJson(changes)})
      WHERE true
      ON CONFLICT (aspect, title_id) DO UPDATE SET
        ratings = ratings + excluded.ratings,
        score_sum = score_sum + excluded.score_sum,
        avg_score = CAST(score_sum + excluded.score_sum AS REAL) / (ratings + excluded.ratings)`);
  }

  /**
   * Оцінку прибрано чи змінено (`ratings` <= 0): спершу видаляються пари, кількість яких
   * стала б 0 (CHECK не пропускає рядок з 0 навіть на мить), потім решта оновлюється.
   * Пари, якої немає, зміна не стосується (так описано в порту).
   * @param {readonly AggregateChange[]} changes
   */
  function changeRatings(changes) {
    const json = changesJson(changes);
    if (changes.some((c) => c.ratings < 0)) {
      db.run(sql`
        DELETE FROM ranking_aggregates
        WHERE rowid IN (
          SELECT a.rowid
          FROM json_each(${json}) c
          JOIN ranking_aggregates a
            ON a.aspect = c.value ->> '$.aspect' AND a.title_id = c.value ->> '$.title_id'
          WHERE a.ratings + (c.value ->> '$.ratings') <= 0)`);
    }
    db.run(sql`
      UPDATE ranking_aggregates AS a
      SET ratings = a.ratings + (c.value ->> '$.ratings'),
          score_sum = a.score_sum + (c.value ->> '$.score_sum'),
          avg_score = CAST(a.score_sum + (c.value ->> '$.score_sum') AS REAL)
                      / (a.ratings + (c.value ->> '$.ratings'))
      FROM json_each(${json}) c
      WHERE a.aspect = c.value ->> '$.aspect' AND a.title_id = c.value ->> '$.title_id'`);
  }

  return {
    page(aspect, limit, offset) {
      return db
        .all(
          sql`
            SELECT title_id, name, year, type, poster_url, avg_score, ratings
            FROM ranking_aggregates
            WHERE aspect = ${aspect}
            ORDER BY avg_score DESC, name_key, year, title_id
            LIMIT ${limit} OFFSET ${offset}`,
        )
        .map((row) => ({
          title: {
            id: row.title_id,
            name: row.name,
            year: row.year,
            type: row.type,
            poster_url: row.poster_url,
          },
          avgScore: row.avg_score,
          ratings: row.ratings,
        }));
    },

    count(aspect) {
      // COUNT(*) завжди повертає рядок.
      const row = /** @type {{ total: number }} */ (
        db.get(sql`
          SELECT COUNT(*) AS total FROM ranking_aggregates WHERE aspect = ${aspect}`)
      );
      return String(row.total);
    },

    apply(changes) {
      const added = changes.filter((c) => c.ratings > 0);
      const changed = changes.filter((c) => c.ratings <= 0);
      if (changed.length > 0) changeRatings(changed);
      if (added.length > 0) addRatings(added);
    },
  };
}
