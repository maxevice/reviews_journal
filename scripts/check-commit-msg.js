// Повідомлення коміту за conventional commits (standards/checks.md, № 4).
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

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/check-commit-msg.js <commit-msg-file>");
  process.exit(2);
}

const header =
  readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((line) => line.trim() !== "" && !line.startsWith("#")) ?? "";

if (!PATTERN.test(header) && !GIT_GENERATED.test(header)) {
  console.error(
    `Коміт відхилено: повідомлення не відповідає conventional commits: "${header}"`,
  );
  console.error(
    'Формат: <тип>(<scope>)?!?: <опис>, наприклад "feat(reviews): add draft publishing"',
  );
  console.error(`Типи: ${TYPES.join(", ")}`);
  process.exitCode = 1;
}
