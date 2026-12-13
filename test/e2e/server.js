// Спільне для smoke і E2E: `src/server.js` окремим процесом (standards/checks.md, № 7; Т10).
// Мутаційне тестування ці тести не запускає: мутант вмикається лише в процесі тестів (ADR 0022).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../../src/server.js", import.meta.url));
const TIMEOUT_MS = 15_000;

/** Запускає сервер з чистим оточенням: лише змінні, передані тестом. */
export function startServer(env) {
  const base = { ...process.env };
  for (const key of [
    "DB_PATH",
    "PORT",
    "HOST",
    "SEED",
    "LOG_LEVEL",
    "RENDER_GIT_COMMIT",
  ]) {
    delete base[key];
  }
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
  return {
    child,
    exited,
    output: () => output,
    /** Зупиняє процес і чекає завершення. */
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
    },
  };
}

export function withTimeout(promise, what, output) {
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
export function listeningUrl(server) {
  const wait = new Promise((resolve, reject) => {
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
    onData();
    server.exited.then((code) =>
      reject(
        new Error(
          `Server exited with code ${code} before listening:\n${server.output()}`,
        ),
      ),
    );
  });
  return withTimeout(wait, "server to listen", server.output);
}

/** Рядки логу сервера (pino, JSON) — без рядків, що не є JSON. */
export function logLines(server) {
  return server
    .output()
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line));
}
