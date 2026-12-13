// Перевірки CI по комітах PR (spec, Т19; standards/checks.md, № 3–4): заборонені файли
// й повідомлення кожного коміту діапазону `<base>..<head>`. Скрипти запускаються окремим
// процесом у тимчасовому git-репозиторії, як у CI.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPTS = fileURLToPath(new URL("../../scripts/", import.meta.url));

let repo;
const git = (...args) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: repo, encoding: "utf8" },
  ).trim();

async function commit(message, { add = {}, remove = [] } = {}) {
  for (const [file, text] of Object.entries(add)) {
    await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
    await writeFile(path.join(repo, file), text);
    git("add", "-f", "--", file);
  }
  for (const file of remove) git("rm", "-q", "--", file);
  git("commit", "-q", "-m", message);
  return git("rev-parse", "HEAD");
}

function run(script, ...args) {
  const res = spawnSync(
    process.execPath,
    [path.join(SCRIPTS, script), ...args],
    {
      cwd: repo,
      encoding: "utf8",
    },
  );
  return { code: res.status, output: res.stdout + res.stderr };
}

const sha = {};

before(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "reviews-journal-ci-checks-"));
  git("init", "-q");
  sha.base = await commit("chore: init", { add: { "README.md": "x\n" } });
  sha.env = await commit("add env file", { add: { ".env": "KEY=secret\n" } });
  sha.unenv = await commit("fix: remove env", { remove: [".env"] });
  sha.clean = await commit("feat: add code", {
    add: { "src/a.js": "export {};\n", ".env.example": "KEY=\n" },
  });
  sha.db = await commit("feat: add data", {
    add: { "data/app.sqlite": "x", "node_modules/x/index.js": "x" },
  });
});

after(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
});

describe("CI: заборонені файли в кожному коміті PR", () => {
  test("Т19: файл, доданий в одному коміті й видалений у наступному, — CI червоний, хоча в останньому стані його немає", () => {
    assert.equal(git("ls-files", ".env"), "");
    const { code, output } = run(
      "check-forbidden.js",
      "--range",
      `${sha.base}..${sha.clean}`,
    );
    assert.equal(code, 1, output);
    assert.match(
      output,
      new RegExp(`${sha.env.slice(0, 7)} \\.env  \\(\\.env\\)`),
    );
    assert.doesNotMatch(output, /\.env\.example/);
  });

  test("Т19: файл БД і node_modules/ у коміті — CI червоний з назвою коміту й файлу", () => {
    const { code, output } = run(
      "check-forbidden.js",
      "--range",
      `${sha.clean}..${sha.db}`,
    );
    assert.equal(code, 1, output);
    assert.match(output, /data\/app\.sqlite {2}\(файл БД\)/);
    assert.match(output, /node_modules\/x\/index\.js {2}\(node_modules\/\)/);
  });

  test("Т19: коміти без заборонених файлів (видалення не рахується) — код 0", () => {
    const { code, output } = run(
      "check-forbidden.js",
      "--range",
      `${sha.env}..${sha.clean}`,
    );
    assert.equal(code, 0, output);
    assert.match(output, /у 2 комітах/);
  });

  test("неправильний діапазон — код 2", () => {
    assert.equal(run("check-forbidden.js", "--range", "HEAD").code, 2);
    assert.equal(run("check-forbidden.js", "--all").code, 2);
  });
});

describe("CI: повідомлення кожного коміту PR", () => {
  test("Т19: коміт не за conventional commits у діапазоні — CI червоний", () => {
    const { code, output } = run(
      "check-commit-msg.js",
      "--range",
      `${sha.base}..${sha.clean}`,
    );
    assert.equal(code, 1, output);
    assert.match(output, new RegExp(`${sha.env.slice(0, 7)} "add env file"`));
  });

  test("Т19: усі коміти діапазону за conventional commits — код 0", () => {
    const { code, output } = run(
      "check-commit-msg.js",
      "--range",
      `${sha.env}..${sha.db}`,
    );
    assert.equal(code, 0, output);
  });
});
