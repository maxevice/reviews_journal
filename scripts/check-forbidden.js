// Заборонені файли: `.env`, `*.db`, `*.sqlite`, `node_modules/` (standards/checks.md, № 3).
// Hook pre-commit: без аргументів — файли коміту, що створюється.
// CI: `--range <base>..<head>` — файли кожного коміту діапазону (коміти PR; spec, Т19):
// файл, доданий в одному коміті й видалений у наступному, лишається в історії.
import { commitFiles, commitsIn, isRange, stagedFiles } from "./git-staged.js";

function reason(file) {
  const parts = file.split("/");
  const name = parts.at(-1);
  if (parts.includes("node_modules")) return "node_modules/";
  if ((name === ".env" || name.startsWith(".env.")) && name !== ".env.example")
    return ".env";
  if (/\.(db|sqlite)$/i.test(name)) return "файл БД";
  return null;
}

const forbidden = (files) =>
  files.map((file) => [file, reason(file)]).filter(([, r]) => r);

const [first, range] = process.argv.slice(2);

if (first === "--range") {
  if (!isRange(range)) {
    console.error(
      "Usage: node scripts/check-forbidden.js --range <base>..<head>",
    );
    process.exit(2);
  }
  const shas = commitsIn(range);
  const bad = shas.flatMap((sha) =>
    forbidden(commitFiles(sha)).map(([file, r]) => [sha, file, r]),
  );
  if (bad.length > 0) {
    console.error(
      "Коміти містять заборонені файли (standards/checks.md, № 3):",
    );
    for (const [sha, file, r] of bad) {
      console.error(`  ${sha.slice(0, 7)} ${file}  (${r})`);
    }
    console.error(
      "Файл лишається в історії, навіть якщо пізніший коміт його видалив: перепиши коміти гілки без нього.",
    );
    process.exitCode = 1;
  } else {
    console.log(`Заборонених файлів у ${shas.length} комітах ${range} немає.`);
  }
} else if (first) {
  console.error(
    "Usage: node scripts/check-forbidden.js [--range <base>..<head>]",
  );
  process.exit(2);
} else {
  const found = forbidden(stagedFiles());
  if (found.length > 0) {
    console.error(
      "Коміт відхилено: заборонені файли (standards/checks.md, № 3):",
    );
    for (const [file, r] of found) console.error(`  ${file}  (${r})`);
    console.error("Прибери їх з індексу: git rm --cached <файл>");
    process.exitCode = 1;
  }
}
