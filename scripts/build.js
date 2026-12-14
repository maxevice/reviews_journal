// «Збірка»: кожен модуль має публічний вхід, кожен файл у src/ імпортується без помилок,
// версія Node у Dockerfile збігається з .node-version, типи бібліотеки rankings і
// SQL-сховища, що реалізує її порт, перевіряє `tsc --noEmit` (spec, критерій 1, Т41, Т42;
// ADR 0024, 0031; standards/checks.md, № 8).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { nodeVersionMismatch } from "./node-version.js";

const MODULES = [
  "users",
  "catalog",
  "reviews",
  "rankings",
  "taste",
  "pages",
  "shared",
];
const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const src = path.join(root, "src");
const modulesDir = path.join(src, "modules");
// Точка входу запускає сервер при імпорті, тож її лише перевіряємо на синтаксис.
const ENTRY = path.join(src, "server.js");

const errors = [];

const mismatch = nodeVersionMismatch(
  readFileSync(path.join(root, "Dockerfile"), "utf8"),
  readFileSync(path.join(root, ".node-version"), "utf8"),
);
if (mismatch) errors.push(mismatch);

const actual = readdirSync(modulesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
for (const name of MODULES.filter((m) => !actual.includes(m))) {
  errors.push(`відсутній модуль ${name}`);
}
for (const name of actual.filter((m) => !MODULES.includes(m))) {
  errors.push(`невідомий модуль ${name} (не описаний у docs/architecture.md)`);
}
for (const name of MODULES.filter((m) => actual.includes(m))) {
  if (!existsSync(path.join(modulesDir, name, "index.js"))) {
    errors.push(`модуль ${name} не має публічного входу index.js`);
  }
}

const files = readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && d.name.endsWith(".js"))
  .map((d) => path.join(d.parentPath, d.name))
  .sort();

for (const file of files) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (file === ENTRY) {
    const res = spawnSync(process.execPath, ["--check", file], {
      encoding: "utf8",
    });
    if (res.status !== 0) errors.push(`${rel}: ${res.stderr.trim()}`);
    continue;
  }
  try {
    await import(pathToFileURL(file).href);
  } catch (err) {
    errors.push(`${rel}: ${err.message}`);
  }
}

// Типи: бібліотека з тестами типів, потім JS-реалізація порту (`// @ts-check`, ADR 0031).
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
for (const project of ["packages/rankings/tsconfig.json", "tsconfig.json"]) {
  const res = spawnSync(process.execPath, [tsc, "--noEmit", "-p", project], {
    cwd: root,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    errors.push(`tsc -p ${project}:\n${(res.stdout + res.stderr).trim()}`);
  }
}

if (errors.length > 0) {
  console.error("Збірка не пройшла:");
  for (const e of errors) console.error(`  ${e}`);
  process.exitCode = 1;
} else {
  console.log(
    `Збірка пройшла: ${MODULES.length} модулів, ${files.length} файлів, типи бібліотеки rankings.`,
  );
}
