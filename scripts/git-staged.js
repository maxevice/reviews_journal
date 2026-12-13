import { execFileSync } from "node:child_process";

/** Шляхи файлів, доданих у коміт (додані, змінені, перейменовані; без видалених). */
export function stagedFiles() {
  const out = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
    {
      encoding: "utf8",
    },
  );
  return out.split("\0").filter(Boolean);
}

/** Усі файли репозиторію (індекс), для перевірки в CI. */
export function trackedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}
