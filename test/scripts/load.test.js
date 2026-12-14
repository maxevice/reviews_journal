// Т30–Т32: короткий прогін `npm run load` (1 повтор по 1 с) на маленькій БД; у звіті —
// показники кожного ендпоінта, SHA поточного коміту й ресурси сервера.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const script = (name) => path.join(ROOT, "scripts", "perf", name);

const EXPECTED = {
  read: { read: ["title", "profile", "ranking"] },
  author: { author: ["draft", "edit", "publish", "own", "login"] },
  mixed: {
    mixed: [
      "title",
      "profile",
      "ranking",
      "draft",
      "edit",
      "publish",
      "own",
      "login",
    ],
  },
  endpoints: Object.fromEntries(
    [
      "title",
      "profile",
      "ranking",
      "draft",
      "edit",
      "publish",
      "own",
      "login",
    ].map((e) => [e, [e]]),
  ),
};

let dir;
let report;
let markdown;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-load-"));
  const db = path.join(dir, "small.db");
  execFileSync(process.execPath, [
    script("data.js"),
    ...["--out", db, "--users", "20", "--titles", "300", "--reviews", "400"],
  ]);
  execFileSync(process.execPath, [
    script("load.js"),
    ...["--db", db, "--out", dir],
    ...["--repeats", "1", "--duration", "1", "--warmup", "0"],
  ]);
  report = JSON.parse(await readFile(path.join(dir, "load.json"), "utf8"));
  markdown = await readFile(path.join(dir, "load.md"), "utf8");
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);

describe("звіт навантаження", () => {
  test("Т30: усі сценарії; по кожному ендпоінту — запити/с, p50, p95, p99, помилки: медіана, мін, макс", () => {
    assert.deepEqual(
      report.scenarios.map((s) => s.name),
      Object.keys(EXPECTED),
    );
    for (const scenario of report.scenarios) {
      const groups = EXPECTED[scenario.name];
      assert.deepEqual(
        scenario.groups.map((g) => g.name),
        Object.keys(groups),
      );
      for (const group of scenario.groups) {
        assert.equal(group.repeats.length, 1);
        const rows = { ...group.summary.endpoints, total: group.summary.total };
        assert.deepEqual(
          Object.keys(group.summary.endpoints).sort(),
          [...groups[group.name]].sort(),
          `${scenario.name}/${group.name}`,
        );
        for (const [endpoint, row] of Object.entries(rows)) {
          for (const metric of ["rps", "p50", "p95", "p99", "errors"]) {
            for (const stat of ["median", "min", "max"]) {
              assert.ok(
                isNumber(row[metric][stat]),
                `${scenario.name}/${group.name}/${endpoint}: ${metric}.${stat}`,
              );
            }
          }
          assert.ok(row.rps.median > 0, `${endpoint}: rps`);
        }
      }
    }
    for (const heading of [
      "Запитів/с",
      "p50, мс",
      "p95, мс",
      "p99, мс",
      "Помилки",
    ]) {
      assert.ok(markdown.includes(heading), heading);
    }
  });

  test("Т31: SHA у звіті — з GET /version і збігається з git rev-parse HEAD; машина й дані описані", () => {
    const head = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    assert.equal(report.meta.sha, head);
    for (const s of report.scenarios) {
      for (const g of s.groups) {
        for (const r of g.repeats) assert.equal(r.sha, head);
      }
    }
    assert.equal(typeof report.meta.dirty, "boolean");
    assert.equal(report.meta.node, process.version);
    assert.ok(report.meta.cpu.model.length > 0);
    assert.ok(report.meta.cpu.cores > 0);
    assert.deepEqual(
      [
        report.meta.data.users,
        report.meta.data.titles,
        report.meta.data.reviews,
      ],
      [20, 300, 400],
    );
    assert.ok(markdown.includes(head));
  });

  test("Т32: на кожен повтор — CPU, його частка й на запит, затримка циклу подій, RSS; усе більше за нуль", () => {
    for (const s of report.scenarios) {
      for (const g of s.groups) {
        for (const r of g.repeats) {
          const { cpu, eventLoopDelayMs, rssBytes } = r.resources;
          const where = `${s.name}/${g.name}`;
          for (const [name, value] of Object.entries({
            "cpu.userMs": cpu.userMs,
            "cpu.systemMs": cpu.systemMs,
            "cpu.share": cpu.share,
            "cpu.perRequestMs": cpu.perRequestMs,
            "eventLoop.p50": eventLoopDelayMs.p50,
            "eventLoop.p99": eventLoopDelayMs.p99,
            "eventLoop.max": eventLoopDelayMs.max,
            "rss.start": rssBytes.start,
            "rss.end": rssBytes.end,
            "rss.max": rssBytes.max,
          })) {
            assert.ok(
              isNumber(value) && value > 0,
              `${where}: ${name} = ${value}`,
            );
          }
          assert.ok(
            rssBytes.max >= rssBytes.start && rssBytes.max >= rssBytes.end,
          );
        }
      }
    }
  });
});
