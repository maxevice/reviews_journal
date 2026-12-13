import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const nulList = (out) => out.split("\0").filter(Boolean);

/** Шляхи файлів, доданих у коміт (додані, змінені, перейменовані; без видалених). */
export function stagedFiles() {
  return nulList(
    git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"),
  );
}

// Діапазон для CI: `<base>..<head>`, обидва кінці — без крапок і пробілів.
const RANGE = /^[^.\s]+\.\.[^.\s]+$/;

/** Чи схожий аргумент на діапазон `<base>..<head>`. */
export const isRange = (value) => RANGE.test(value ?? "");

/** SHA комітів діапазону `<base>..<head>` від старого до нового (коміти PR у CI). */
export function commitsIn(range) {
  return git("rev-list", "--reverse", range).split("\n").filter(Boolean);
}

/**
 * Файли, які коміт додав чи змінив (без видалених), відносно першого батька;
 * для першого коміту репозиторію — усі його файли. Merge-коміт порожній:
 * його зміни вже є в комітах, які він зливає.
 */
export function commitFiles(sha) {
  return nulList(
    git(
      "diff-tree",
      "--root",
      "--no-commit-id",
      "--name-only",
      "-r",
      "--diff-filter=ACMR",
      "-z",
      sha,
    ),
  );
}
