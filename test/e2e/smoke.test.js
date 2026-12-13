// Smoke-тест: застосунок стартує, відкриває БД, відповідає на простий запит;
// без робочої БД завершується з кодом 1 (spec, критерій 8; standards/checks.md, № 7).
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { listeningUrl, startServer, withTimeout } from "./server.js";

let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-smoke-"));
});

after(async () => {
  // Якщо --test-name-pattern відфільтрував усі тести файлу, before не виконувався.
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("smoke", () => {
  test("GET /health returns 200 with a working database", async () => {
    const server = startServer({
      DB_PATH: path.join(dir, "smoke.sqlite"),
      PORT: "0",
    });
    try {
      const url = await listeningUrl(server);
      const res = await fetch(`${url}/health`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: "ok" });
    } finally {
      await server.stop();
    }
  });

  test("Т24: GET /version returns RENDER_GIT_COMMIT, or unknown without it", async () => {
    const cases = [
      [{ RENDER_GIT_COMMIT: "0123456789abcdef" }, "0123456789abcdef"],
      [{}, "unknown"],
    ];
    for (const [env, sha] of cases) {
      const server = startServer({
        DB_PATH: path.join(dir, `version-${sha}.sqlite`),
        PORT: "0",
        ...env,
      });
      try {
        const url = await listeningUrl(server);
        const res = await fetch(`${url}/version`);
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { sha });
      } finally {
        await server.stop();
      }
    }
  });

  const failures = [
    ["DB_PATH is not set", () => ({})],
    [
      "the database file cannot be opened",
      () => ({ DB_PATH: path.join(dir, "missing", "x.sqlite") }),
    ],
    [
      "SELECT 1 fails",
      async () => {
        const file = path.join(dir, "not-a-database.sqlite");
        await writeFile(
          file,
          "this is a text file, not a SQLite database. ".repeat(10),
        );
        return { DB_PATH: file };
      },
    ],
  ];

  for (const [name, makeEnv] of failures) {
    test(`exits with code 1 when ${name}`, async () => {
      const server = startServer({ ...(await makeEnv()), PORT: "0" });
      const code = await withTimeout(
        server.exited,
        "server to exit",
        server.output,
      );
      assert.equal(
        code,
        1,
        `expected exit code 1, output:\n${server.output()}`,
      );
      assert.match(server.output(), /Startup failed:/);
    });
  }
});
