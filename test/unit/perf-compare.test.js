// Т45: `npm run perf:compare` — пороги ADR 0028 і порівнянність звітів на наперед відомих числах.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkThresholds,
  mismatches,
  toMarkdown,
} from "../../scripts/perf/compare.js";

const stat = (median) => ({ median, min: median, max: median });
const metrics = ({ rps, p99 }) => ({
  rps: stat(rps),
  p50: stat(p99 / 2),
  p95: stat(p99 * 0.9),
  p99: stat(p99),
  errors: stat(0),
});

function report({ readRps, rankingP99, cores = 12, reviews = 200000 }) {
  return {
    meta: {
      sha: "abc",
      dirty: false,
      startedAt: "2026-12-15T00:00:00.000Z",
      node: "v26.13.1",
      cpu: { model: "cpu", cores },
      data: {
        users: 2000,
        titles: 20000,
        reviews,
        published: 180000,
        aspectRatings: 1306737,
      },
    },
    scenarios: [
      {
        name: "read",
        title: "Н1",
        perEndpoint: false,
        groups: [
          {
            name: "read",
            summary: {
              endpoints: { ranking: metrics({ rps: readRps / 5, p99: 40 }) },
              total: metrics({ rps: readRps, p99: 40 }),
            },
          },
        ],
      },
      {
        name: "endpoints",
        title: "Н4",
        perEndpoint: true,
        groups: [
          {
            name: "ranking",
            summary: {
              endpoints: { ranking: metrics({ rps: 500, p99: rankingP99 }) },
              total: metrics({ rps: 500, p99: rankingP99 }),
            },
          },
        ],
      },
    ],
  };
}

test("Т45: пороги — p99 списку ≤ 50 мс включно і Н1 ≥ 150 запитів/с включно", () => {
  const pass = (r) => checkThresholds(r).map((t) => t.pass);
  assert.deepEqual(pass(report({ readRps: 150, rankingP99: 50 })), [
    true,
    true,
  ]);
  assert.deepEqual(pass(report({ readRps: 149.9, rankingP99: 50.1 })), [
    false,
    false,
  ]);
});

test("Т45: інша машина чи інший обсяг даних — звіти не порівнянні", () => {
  const before = report({ readRps: 6, rankingP99: 11000 });
  assert.deepEqual(
    mismatches(before, report({ readRps: 300, rankingP99: 5 })),
    [],
  );
  assert.deepEqual(
    mismatches(
      before,
      report({ readRps: 300, rankingP99: 5, cores: 8, reviews: 10 }),
    ),
    ["ядра: 12 → 8", "рев'ю: 200000 → 10"],
  );
});

test("Т45: таблиця до/після — кожен сценарій, коефіцієнт зміни і PASS/FAIL", () => {
  const md = toMarkdown(
    report({ readRps: 6, rankingP99: 11000 }),
    report({ readRps: 300, rankingP99: 5 }),
  );
  assert.match(md, /## Н1 \(`read`\)/);
  assert.match(md, /## Н4 \(`endpoints`\)/);
  assert.match(md, /\| \*\*усього\*\* \| 6\.0 → 300\.0 \(×50\)/);
  assert.match(md, /11000\.00 → 5\.00 \(×2200\)/);
  assert.equal(md.match(/\| PASS \|/g).length, 2);
});
