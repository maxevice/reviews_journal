// Репозиторій `catalog` у пам'яті (етап A). Таблиці: titles, genres, title_genres (docs/er.md).

function withGenres(t, title) {
  const genres = [];
  for (const link of t.get("title_genres").values()) {
    if (link.title_id === title.id)
      genres.push(t.get("genres").get(link.genre_id).name);
  }
  genres.sort();
  return { ...title, genres };
}

function findBySource(t, source, externalId) {
  for (const title of t.get("titles").values()) {
    if (title.source === source && title.external_id === externalId)
      return title;
  }
  return null;
}

export function createCatalogMemoryRepository(db) {
  return {
    /** SELECT COUNT(*) FROM titles. */
    countTitles() {
      return db.exec("SELECT COUNT(*) FROM titles", (t) => ({
        count: t.get("titles").size,
      })).count;
    },

    /** Тайтл із жанрами за парою «джерело + зовнішній id» або `null`. */
    findTitleBySource(source, externalId) {
      return db.exec(
        "SELECT titles + genres WHERE source = ? AND external_id = ?",
        (t) => {
          const title = findBySource(t, source, externalId);
          return title ? withGenres(t, title) : null;
        },
      );
    },

    /** Тайтл із жанрами за id або `null` — один запит. */
    getTitle(id) {
      return db.exec("SELECT titles + genres WHERE id = ?", (t) => {
        const title = t.get("titles").get(id);
        return title ? withGenres(t, title) : null;
      });
    },

    /**
     * Транзакція: INSERT titles … ON CONFLICT DO NOTHING, SELECT id, жанри.
     * Повертає `{ title, created }`; за конфлікту — наявний тайтл.
     */
    insertTitle(data) {
      return db.transaction(() => {
        const inserted = db.exec(
          "INSERT INTO titles ON CONFLICT (source, external_id) DO NOTHING",
          (t) => {
            if (findBySource(t, data.source, data.external_id)) return 0;
            const id = t.nextId("titles");
            t.get("titles").set(id, {
              id,
              source: data.source,
              external_id: data.external_id,
              type: data.type,
              name: data.name,
              year: data.year,
              poster_url: data.poster_url,
              description: data.description,
              created_at: data.created_at,
            });
            return 1;
          },
        );
        const { id } = db.exec(
          "SELECT id FROM titles WHERE source = ? AND external_id = ?",
          (t) => ({ id: findBySource(t, data.source, data.external_id).id }),
        );
        if (inserted === 1 && data.genres.length > 0) {
          db.exec("INSERT INTO genres, title_genres", (t) => {
            const genres = t.get("genres");
            for (const name of data.genres) {
              let genre = [...genres.values()].find((g) => g.name === name);
              if (!genre) {
                genre = { id: t.nextId("genres"), name };
                genres.set(genre.id, genre);
              }
              t.get("title_genres").set(`${id}:${genre.id}`, {
                title_id: id,
                genre_id: genre.id,
              });
            }
            return data.genres.length;
          });
        }
        const title = db.exec("SELECT titles + genres WHERE id = ?", (t) =>
          withGenres(t, t.get("titles").get(id)),
        );
        return { title, created: inserted === 1 };
      });
    },
  };
}
