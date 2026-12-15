// Сервер для виміру (ADR 0027): свіжа копія згенерованої БД → новий процес `src/server.js`
// з модулем-зондом. Генератор навантаження й сервер — різні процеси.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SERVER = path.join(ROOT, "src", "server.js");
const PROBE = pathToFileURL(
  fileURLToPath(new URL("probe.js", import.meta.url)),
).href;
const READY_TIMEOUT_MS = 30_000;
const EXIT_TIMEOUT_MS = 30_000;

/** Вільний порт: сервер застосунку отримує його через `PORT`. */
async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

/**
 * Запускає сервер на свіжій копії `dbFile`.
 * @param {object} options
 * @param {string} options.dbFile згенерована БД (не змінюється)
 * @param {string} options.sha SHA для `GET /version` (`RENDER_GIT_COMMIT`)
 * @param {string[]} [options.nodeArgs] додаткові прапорці Node (`--cpu-prof` …)
 * @param {Record<string, string>} [options.env] додаткові змінні (`LOG_LEVEL` …)
 * @param {number | "ignore"} [options.stdout] куди писати лог сервера (дескриптор файлу)
 */
export async function startServer({
  dbFile,
  sha,
  nodeArgs = [],
  env = {},
  stdout = "ignore",
}) {
  const dir = mkdtempSync(path.join(tmpdir(), "reviews-journal-perf-"));
  const db = path.join(dir, "load.db");
  copyFileSync(dbFile, db);
  const probeOut = path.join(dir, "probe.json");
  const port = await freePort();

  const base = { ...process.env };
  for (const key of ["DB_PATH", "PORT", "HOST", "SEED", "LOG_LEVEL"]) {
    delete base[key];
  }
  const child = spawn(
    process.execPath,
    [...nodeArgs, "--import", PROBE, SERVER],
    {
      cwd: dir,
      env: {
        ...base,
        DB_PATH: db,
        PORT: String(port),
        HOST: "127.0.0.1",
        RENDER_GIT_COMMIT: sha,
        PERF_PROBE_OUT: probeOut,
        ...env,
      },
      stdio: ["ignore", stdout, "pipe", "ipc"],
    },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  let exitCode;
  exited.then((code) => (exitCode = code));

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    if (exitCode !== undefined) {
      throw new Error(
        `server exited with ${exitCode} before ready:\n${stderr}`,
      );
    }
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) break;
    } catch {
      // ще не слухає
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(
        `server is not ready in ${READY_TIMEOUT_MS} ms:\n${stderr}`,
      );
    }
    await sleep(50);
  }

  async function command(message, reply) {
    const answer = reply
      ? new Promise((resolve) =>
          child.on("message", (m) => m === reply && resolve()),
        )
      : null;
    child.send(message);
    await answer;
  }

  return {
    url,
    dir,
    /** `GET /version`: SHA, яким стартував сервер (ADR 0027). */
    async version() {
      return (await (await fetch(`${url}/version`)).json()).sha;
    },
    /** Початок виміру ресурсів. */
    startProbe: () => command("start"),
    /** Кінець виміру ресурсів: показники зонда. */
    async stopProbe() {
      await command("stop", "stopped");
      return JSON.parse(readFileSync(probeOut, "utf8"));
    },
    /** Штатне завершення (профіль `--cpu-prof` пишеться лише так); копія БД видаляється. */
    async stop() {
      if (exitCode === undefined) {
        child.send("exit");
        const timer = setTimeout(() => child.kill(), EXIT_TIMEOUT_MS);
        await exited;
        clearTimeout(timer);
      }
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 });
      return { exitCode, stderr };
    },
  };
}
