// Smoke-тест: застосунок стартує, відкриває БД, відповідає на простий запит;
// без робочої БД завершується з кодом 1 (spec, критерій 8; standards/checks.md, № 7).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../../src/server.js", import.meta.url));
const TIMEOUT_MS = 15_000;

let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-smoke-"));
});

after(async () => {
  // Якщо --test-name-pattern відфільтрував усі тести файлу, before не виконувався.
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** Запускає сервер з чистим оточенням: лише змінні, передані тестом. */
function startServer(env) {
  const base = { ...process.env };
  for (const key of ["DB_PATH", "PORT", "HOST", "SEED"]) delete base[key];
  const child = spawn(process.execPath, [SERVER], {
    env: { ...base, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const exited = new Promise((resolve) =>
    child.on("exit", (code) => resolve(code)),
  );
  return { child, exited, output: () => output };
}

function withTimeout(promise, what, output) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(`Timed out waiting for ${what}. Output:\n${output()}`),
        ),
      TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Чекає рядок логу Fastify «Server listening at …» і повертає адресу. */
function listeningUrl(server) {
  return new Promise((resolve, reject) => {
    const onData = () => {
      const match = server
        .output()
        .match(/Server listening at (http:\/\/[^\s"]+)/);
      if (match) {
        server.child.stdout.off("data", onData);
        resolve(match[1]);
      }
    };
    server.child.stdout.on("data", onData);
    server.exited.then((code) =>
      reject(
        new Error(
          `Server exited with code ${code} before listening:\n${server.output()}`,
        ),
      ),
    );
  });
}

describe("smoke", () => {
  test("GET /health returns 200 with a working database", async () => {
    const server = startServer({
      DB_PATH: path.join(dir, "smoke.sqlite"),
      PORT: "0",
    });
    try {
      const url = await withTimeout(
        listeningUrl(server),
        "server to listen",
        server.output,
      );
      const res = await fetch(`${url}/health`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: "ok" });
    } finally {
      server.child.kill();
      await server.exited;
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
