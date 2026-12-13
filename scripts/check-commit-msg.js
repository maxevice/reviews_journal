// Повідомлення коміту за conventional commits (standards/checks.md, № 4).
// Hook commit-msg: `check-commit-msg.js <файл повідомлення>`.
// CI: `check-commit-msg.js --range <base>..<head>` — кожен коміт діапазону (коміти PR).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const TYPES = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
];
// <тип>(<scope>)?!?: <опис>; scope без дужок і переносів рядка.
const PATTERN = new RegExp(
  String.raw`^(${TYPES.join("|")})(\([^()\r\n]+\))?!?: \S.*$`,
);
// Повідомлення, які генерує сам git при злитті.
const GIT_GENERATED =
  /^Merge (branch|remote-tracking branch|pull request|tag|commit) /;

/** Перший змістовний рядок повідомлення (без коментарів git). */
function headerOf(message) {
  return (
    message
      .split(/\r?\n/)
      .find((line) => line.trim() !== "" && !line.startsWith("#")) ?? ""
  );
}

const valid = (header) => PATTERN.test(header) || GIT_GENERATED.test(header);

function explain() {
  console.error(
    'Формат: <тип>(<scope>)?!?: <опис>, наприклад "feat(reviews): add draft publishing"',
  );
  console.error(`Типи: ${TYPES.join(", ")}`);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const [first, second] = process.argv.slice(2);

if (first === "--range") {
  if (!/^[^.\s]+\.\.[^.\s]+$/.test(second ?? "")) {
    console.error(
      "Usage: node scripts/check-commit-msg.js --range <base>..<head>",
    );
    process.exit(2);
  }
  const shas = git("rev-list", "--reverse", second).split("\n").filter(Boolean);
  const bad = shas
    .map((sha) => [sha, headerOf(git("log", "-1", "--format=%B", sha))])
    .filter(([, header]) => !valid(header));
  if (bad.length > 0) {
    console.error("Повідомлення комітів не відповідають conventional commits:");
    for (const [sha, header] of bad) {
      console.error(`  ${sha.slice(0, 7)} "${header}"`);
    }
    explain();
    process.exitCode = 1;
  } else {
    console.log(
      `Повідомлення ${shas.length} комітів у ${second} — conventional commits.`,
    );
  }
} else if (first) {
  const header = headerOf(readFileSync(first, "utf8"));
  if (!valid(header)) {
    console.error(
      `Коміт відхилено: повідомлення не відповідає conventional commits: "${header}"`,
    );
    explain();
    process.exitCode = 1;
  }
} else {
  console.error("Usage: node scripts/check-commit-msg.js <commit-msg-file>");
  console.error(
    "       node scripts/check-commit-msg.js --range <base>..<head>",
  );
  process.exit(2);
}
