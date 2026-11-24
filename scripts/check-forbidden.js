// Заборонені у коміті файли: `.env`, `*.db`, `*.sqlite`, `node_modules/` (standards/checks.md, № 3).
import { stagedFiles } from "./git-staged.js";

function reason(file) {
  const parts = file.split("/");
  const name = parts.at(-1);
  if (parts.includes("node_modules")) return "node_modules/";
  if ((name === ".env" || name.startsWith(".env.")) && name !== ".env.example")
    return ".env";
  if (/\.(db|sqlite)$/i.test(name)) return "файл БД";
  return null;
}

const found = stagedFiles()
  .map((file) => [file, reason(file)])
  .filter(([, r]) => r);

if (found.length > 0) {
  console.error(
    "Коміт відхилено: заборонені файли (standards/checks.md, № 3):",
  );
  for (const [file, r] of found) console.error(`  ${file}  (${r})`);
  console.error("Прибери їх з індексу: git rm --cached <файл>");
  process.exitCode = 1;
}
