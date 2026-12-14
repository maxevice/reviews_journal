// Порядок старту src/server.js (ADR 0026; docs/architecture.md): міграції структури →
// сервер приймає запити → індекси → оновлення даних. Індекс, що не створився (Т26),
// лише логується: процес не завершується й відповідає далі. Кроки окремо — test/integration/startup-steps.test.js.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import {
  migrateDatabase,
  openDatabase,
} from "../../src/modules/shared/index.js";
import { listeningUrl, logLines, startServer, withTimeout } from "./server.js";

let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-startup-"));
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** Чекає рядок логу, що задовольняє `predicate`. */
function waitForLog(server, predicate, what) {
  const wait = new Promise((resolve) => {
    const check = () => {
      const line = logLines(server).find(predicate);
      if (line) {
        server.child.stdout.off("data", check);
        resolve(line);
      }
    };
    server.child.stdout.on("data", check);
    check();
  });
  return withTimeout(wait, what, server.output);
}

const position = (server, predicate) => logLines(server).findIndex(predicate);
const listening = (l) => /^Server listening at /.test(l.msg);

describe("старт сервера", () => {
  test("Т26: індекси будуються після того, як сервер почав відповідати", async () => {
    const server = startServer({
      DB_PATH: path.join(dir, "order.sqlite"),
      PORT: "0",
    });
    try {
      const url = await listeningUrl(server);
      const built = (l) => l.msg === "indexes migrations applied";
      const line = await waitForLog(server, built, "indexes step");
      assert.deepEqual(line.migrations, [
        "0001-reviews-title-status.sql",
        "0002-review-aspects-aspect.sql",
        "0003-ranking-aggregates-order.sql",
      ]);
      assert.match(line.bp, /^startup-/);
      assert.ok(
        position(server, listening) < position(server, built),
        server.output(),
      );
      // Міграції структури — до прийому запитів.
      assert.ok(
        position(server, (l) => l.msg === "database migrated") <
          position(server, listening),
      );
      assert.equal((await fetch(`${url}/health`)).status, 200);
    } finally {
      await server.stop();
    }
  });

  test("Т26: індекс не створився — помилка в лозі, процес працює й відповідає", async () => {
    const file = path.join(dir, "index-fails.sqlite");
    const db = openDatabase(file);
    migrateDatabase(db);
    // Назву індексу зайняла таблиця: CREATE INDEX IF NOT EXISTS падає.
    db.exec("CREATE TABLE reviews_title_status (x)");
    db.close();

    const server = startServer({ DB_PATH: file, PORT: "0" });
    try {
      const url = await listeningUrl(server);
      const error = await waitForLog(
        server,
        (l) => l.msg === "indexes migration failed",
        "index error",
      );
      assert.equal(error.level, 50);
      assert.equal(error.migration, "0001-reviews-title-status.sql");
      assert.match(error.bp, /^startup-/);
      await waitForLog(
        server,
        (l) => l.msg === "indexes migrations applied",
        "the other index",
      );

      assert.equal(server.child.exitCode, null);
      const res = await fetch(`${url}/health`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: "ok" });
    } finally {
      await server.stop();
    }
  });
});
