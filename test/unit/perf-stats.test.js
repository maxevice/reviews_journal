// Т30: перцентилі, медіана й розкид повторів на наперед відомих числах.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  endpointMetrics,
  median,
  percentile,
  spread,
  summarize,
} from "../../scripts/perf/stats.js";

const oneToHundred = Array.from({ length: 100 }, (_, i) => i + 1);

describe("статистика звіту навантаження", () => {
  test("Т30: перцентиль найближчого рангу на 1…100 — саме число перцентиля", () => {
    const shuffled = [...oneToHundred].reverse();
    assert.equal(percentile(shuffled, 50), 50);
    assert.equal(percentile(shuffled, 95), 95);
    assert.equal(percentile(shuffled, 99), 99);
    assert.equal(percentile(shuffled, 100), 100);
    assert.equal(percentile(shuffled, 0), 1);
  });

  test("Т30: перцентиль — завжди одне з виміряних значень, без інтерполяції", () => {
    const values = [10, 20, 30, 40];
    assert.equal(percentile(values, 50), 20);
    assert.equal(percentile(values, 51), 30);
    assert.equal(percentile(values, 99), 40);
    assert.equal(percentile([7.5], 95), 7.5);
  });

  test("Т30: перцентиль порожнього виміру — null", () => {
    assert.equal(percentile([], 50), null);
  });

  test("Т30: медіана — середній елемент; для парної кількості — середнє двох", () => {
    assert.equal(median([5, 1, 3]), 3);
    assert.equal(median([4, 1, 3, 2]), 2.5);
    assert.equal(median([42]), 42);
    assert.equal(median([]), null);
  });

  test("Т30: розкид повторів — медіана, мінімум, максимум; null не враховується", () => {
    assert.deepEqual(spread([12, 10, 30, 11, 13]), {
      median: 12,
      min: 10,
      max: 30,
    });
    assert.deepEqual(spread([null, 4, 2]), { median: 3, min: 2, max: 4 });
    assert.deepEqual(spread([null]), { median: null, min: null, max: null });
  });

  test("Т30: показники ендпоінта — запити за секунду, перцентилі 2xx, помилки", () => {
    const m = endpointMetrics(
      { latencies: oneToHundred, responses: 103, non2xx: 3, connErrors: 2 },
      2,
    );
    assert.equal(m.rps, 51.5);
    assert.equal(m.p50, 50);
    assert.equal(m.p95, 95);
    assert.equal(m.p99, 99);
    assert.equal(m.errors, 5);
  });

  test("Т30: зведення повторів — кожен показник окремо", () => {
    const repeats = [
      { rps: 100, p50: 5, p95: 9, p99: 12, errors: 0 },
      { rps: 120, p50: 4, p95: 8, p99: 20, errors: 2 },
      { rps: 90, p50: 6, p95: 10, p99: 11, errors: 1 },
    ];
    assert.deepEqual(summarize(repeats), {
      rps: { median: 100, min: 90, max: 120 },
      p50: { median: 5, min: 4, max: 6 },
      p95: { median: 9, min: 8, max: 10 },
      p99: { median: 12, min: 11, max: 20 },
      errors: { median: 1, min: 0, max: 2 },
    });
  });
});
