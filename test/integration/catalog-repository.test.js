// Репозиторій `catalog` на файлі БД: повторний імпорт (ADR 0017). Через API два одночасні
// імпорти — гонка, але на рівні репозиторію це детерміновано: insertTitle двічі з тими самими
// даними — другий виклик натрапляє на ON CONFLICT DO NOTHING.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createCatalogRepository } from "../../src/modules/catalog/index.js";
import { inProcessContext, openMigratedFile, useTempDir } from "./temp-db.js";

const temp = useTempDir("catalog");

const DUNE = {
  source: "static",
  external_id: "film-dune-2021",
  type: "film",
  name: "Dune",
  year: 2021,
  poster_url: null,
  description: null,
  genres: ["Sci-Fi", "Drama"],
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("catalog repository", () => {
  test("ADR 0017: другий insertTitle тих самих даних повертає наявний тайтл з created: false і не падає", async () => {
    const storage = await openMigratedFile(temp.file("insert-twice.sqlite"));
    try {
      inProcessContext(() => {
        const repo = createCatalogRepository(storage);
        const first = repo.insertTitle(DUNE);
        assert.equal(first.created, true);
        assert.deepEqual(first.title.genres, ["Drama", "Sci-Fi"]);

        const second = repo.insertTitle({
          ...DUNE,
          created_at: "2026-01-02T00:00:00.000Z",
        });
        assert.equal(second.created, false);
        assert.deepEqual(second.title, first.title);
      });
      assert.equal(storage.rows("titles").length, 1);
      assert.equal(storage.rows("title_genres").length, 2);
    } finally {
      storage.close();
    }
  });
});
