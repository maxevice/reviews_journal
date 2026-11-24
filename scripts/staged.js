// Перевірки pre-commit для змінених файлів: `lint` або `format` (standards/checks.md, № 1–2).
// Читає файли з робочої копії, а не з індексу — див. «Відомі обмеження» в standards/checks.md.
import { readFile } from "node:fs/promises";
import { ESLint } from "eslint";
import * as prettier from "prettier";
import { stagedFiles } from "./git-staged.js";

async function lint(files) {
  const eslint = new ESLint();
  const targets = [];
  for (const file of files) {
    if (/\.[cm]?js$/.test(file) && !(await eslint.isPathIgnored(file)))
      targets.push(file);
  }
  if (targets.length === 0) return true;

  const results = await eslint.lintFiles(targets);
  const formatter = await eslint.loadFormatter("stylish");
  const output = await formatter.format(results);
  if (output) console.error(output);
  return results.every((r) => r.errorCount === 0);
}

async function format(files) {
  const unformatted = [];
  for (const file of files) {
    const info = await prettier.getFileInfo(file, {
      ignorePath: [".gitignore", ".prettierignore"],
    });
    if (info.ignored || !info.inferredParser) continue;
    const options = (await prettier.resolveConfig(file)) ?? {};
    const source = await readFile(file, "utf8");
    if (!(await prettier.check(source, { ...options, filepath: file })))
      unformatted.push(file);
  }
  if (unformatted.length > 0) {
    console.error(
      "Prettier: неформатовані файли (виправ `npx prettier --write <файл>`):",
    );
    for (const file of unformatted) console.error(`  ${file}`);
  }
  return unformatted.length === 0;
}

const checks = { lint, format };
const check = checks[process.argv[2]];
if (!check) {
  console.error(
    `Usage: node scripts/staged.js <${Object.keys(checks).join("|")}>`,
  );
  process.exit(2);
}
process.exitCode = (await check(stagedFiles())) ? 0 : 1;
