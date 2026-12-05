// Репозиторій `catalog` на SQLite (ADR 0013, 0015, 0017).
// Таблиці: titles, genres, title_genres (docs/er.md).
import { sql } from "../shared/index.js";

// Тайтл із жанрами одним запитом: жанри — JSON-масивом.
const TITLE_WITH_GENRES = sql`
  SELECT t.id, t.source, t.external_id, t.type, t.name, t.year, t.poster_url,
         t.description, t.created_at,
         (SELECT json_group_array(g.name)
          FROM title_genres tg JOIN genres g ON g.id = tg.genre_id
          WHERE tg.title_id = t.id) AS genres
  FROM titles t`;

function toTitle(row) {
  if (!row) return null;
  return { ...row, genres: JSON.parse(row.genres).sort() };
}

export function createCatalogRepository(db) {
  /** Тайтл із жанрами за id або `null` — один запит. */
  function getTitle(id) {
    return toTitle(db.get(sql`${TITLE_WITH_GENRES} WHERE t.id = ${id}`));
  }

  return {
    /** Кількість тайтлів у каталозі. */
    countTitles() {
      return db.get(sql`SELECT COUNT(*) AS count FROM titles`).count;
    },

    /** Тайтл із жанрами за парою «джерело + зовнішній id» або `null`. */
    findTitleBySource(source, externalId) {
      return toTitle(
        db.get(sql`
          ${TITLE_WITH_GENRES}
          WHERE t.source = ${source} AND t.external_id = ${externalId}`),
      );
    },

    getTitle,

    /**
     * Транзакція (docs/er.md, сценарій 2): INSERT … ON CONFLICT DO NOTHING, SELECT id, жанри.
     * Повертає `{ title, created }`; за конфлікту, зокрема одночасного, — наявний тайтл (ADR 0017).
     */
    insertTitle(data) {
      return db.transaction(() => {
        const { changes } = db.run(sql`
          INSERT INTO titles
            (source, external_id, type, name, year, poster_url, description, created_at)
          VALUES (${data.source}, ${data.external_id}, ${data.type}, ${data.name},
                  ${data.year}, ${data.poster_url}, ${data.description}, ${data.created_at})
          ON CONFLICT (source, external_id) DO NOTHING`);
        const { id } = db.get(sql`
          SELECT id FROM titles
          WHERE source = ${data.source} AND external_id = ${data.external_id}`);
        const created = changes === 1;
        if (created && data.genres.length > 0) {
          const names = JSON.stringify(data.genres);
          db.run(sql`
            INSERT INTO genres (name)
            SELECT value FROM json_each(${names}) WHERE true
            ON CONFLICT (name) DO NOTHING`);
          db.run(sql`
            INSERT INTO title_genres (title_id, genre_id)
            SELECT ${id}, g.id FROM genres g
            WHERE g.name IN (SELECT value FROM json_each(${names}))`);
        }
        return { title: getTitle(id), created };
      });
    },
  };
}
