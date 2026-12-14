// Т40: список за аспектом і `total` не перебирають оцінки. Запити, які застосунок справді
// виконує на `GET /api/rankings/:aspect`, перехоплюються; у плані кожного (`EXPLAIN QUERY PLAN`)
// лише пошук за індексом `ranking_aggregates` — без SCAN і без TEMP B-TREE (docs/er.md, ADR 0028).
// Якщо хтось поверне перерахунок з оцінок, у запитах з'явиться review_aspects, і тест упаде.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  createDb,
  openDatabase,
  runInProcessContext,
} from "../../src/modules/shared/index.js";
import { api, migrateAll } from "../helpers.js";
import { useTempDir } from "./temp-db.js";

const temp = useTempDir("rankings-plan");

const silentLogger = {
  child: () => silentLogger,
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/** Обгортка, що записує кожен запит читання (тексти й параметри). */
function recording(inner) {
  const queries = [];
  const record = (kind) => (query) => {
    queries.push(query);
    return inner[kind](query);
  };
  return {
    get: record("get"),
    all: record("all"),
    run: (query) => inner.run(query),
    transaction: (fn) => inner.transaction(fn),
    close: () => inner.close(),
    queries,
  };
}

// Пошук за індексом таблиці ranking_aggregates за аспектом. Сторінці потрібен саме
// ranking_aggregates_order — інакше порядок дав би TEMP B-TREE; для COUNT SQLite обирає
// вужчий індекс первинного ключа (aspect, title_id) — теж лише пошук (ai/task-5-decisions.md).
const SEARCH_BY_INDEX =
  /^SEARCH ranking_aggregates USING (COVERING )?INDEX (\w+) \(aspect=\?\)$/;

test("Т40: сторінка списку й total — лише пошук за індексом ranking_aggregates, без SCAN і TEMP B-TREE", async () => {
  const inner = createDb(
    await migrateAll(openDatabase(temp.file("plan.sqlite"))),
  );
  const db = recording(inner);
  const app = buildApp({ db, logger: false, seed: true });
  await app.ready();
  try {
    // Перший запит читає й кешує довідник аспектів; він до списку не належить.
    assert.equal((await api(app, "GET", "/api/rankings/plot")).status, 200);
    db.queries.length = 0;

    const res = await api(app, "GET", "/api/rankings/plot?limit=5&offset=1");
    assert.equal(res.status, 200);
    assert.ok(res.body.total > 0, "у seed є оцінки сюжету");

    // Рівно два запити: сторінка й COUNT — обидва лише до ranking_aggregates.
    assert.equal(db.queries.length, 2, JSON.stringify(db.queries));
    for (const query of db.queries) {
      assert.match(query.text, /\bFROM ranking_aggregates\b/);
      assert.doesNotMatch(query.text, /review_aspects|reviews\b|JOIN/);
      const plan = runInProcessContext("test", silentLogger, () =>
        inner.all({
          text: `EXPLAIN QUERY PLAN ${query.text}`,
          params: query.params,
        }),
      ).map((row) => row.detail);
      assert.ok(plan.length > 0, query.text);
      for (const detail of plan) {
        assert.match(detail, SEARCH_BY_INDEX, `${query.text}\n${plan}`);
        assert.doesNotMatch(detail, /SCAN|TEMP B-TREE/);
        if (/ORDER BY/.test(query.text)) {
          assert.equal(
            SEARCH_BY_INDEX.exec(detail)[2],
            "ranking_aggregates_order",
          );
        }
      }
    }
  } finally {
    await app.close();
  }
});
