// `npm run perf:compare` (spec, Т45; ADR 0028): таблиця до/після за звітами `npm run load`
// у perf/baseline/ і perf/after/ по всіх сценаріях і PASS/FAIL для двох порогів ADR 0028:
// у Н4 p99 списку за аспектом не більше 50 мс; Н1 тримає не менше 150 запитів/с.
// Пише perf/after/compare.md; код виходу 1, якщо поріг не виконано чи звіти не порівнянні.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { formatted } from "./report.js";
import { ENDPOINTS } from "./scenarios.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export const THRESHOLDS = {
  rankingP99Ms: 50,
  readRps: 150,
};

/** Медіани показників групи: `{ endpoint | "total" → { rps, p50, p95, p99, errors } }`. */
function medians(group) {
  const pick = (s) =>
    Object.fromEntries(
      ["rps", "p50", "p95", "p99", "errors"].map((k) => [
        k,
        s[k]?.median ?? null,
      ]),
    );
  const rows = Object.fromEntries(
    Object.entries(group.summary.endpoints).map(([e, s]) => [e, pick(s)]),
  );
  rows.total = pick(group.summary.total);
  return rows;
}

/** `{ "<сценарій>/<група>" → медіани }` зі звіту навантаження. */
function byGroup(report) {
  const out = new Map();
  for (const scenario of report.scenarios) {
    for (const group of scenario.groups) {
      out.set(`${scenario.name}/${group.name}`, {
        scenario,
        group: group.name,
        rows: medians(group),
      });
    }
  }
  return out;
}

/**
 * Чи порівнянні звіти: та сама машина (процесор, ядра, Node) і ті самі дані (обсяг, кількість
 * оцінок аспектів). Контрольна сума даних різна: після змін у файлі є таблиця агрегатів.
 * @returns {string[]} розбіжності
 */
export function mismatches(before, after) {
  const facts = (r) => ({
    процесор: r.meta.cpu.model,
    ядра: r.meta.cpu.cores,
    Node: r.meta.node,
    користувачі: r.meta.data.users,
    тайтли: r.meta.data.titles,
    "рев'ю": r.meta.data.reviews,
    опубліковано: r.meta.data.published,
    "оцінки аспектів": r.meta.data.aspectRatings,
  });
  const a = facts(before);
  const b = facts(after);
  return Object.keys(a)
    .filter((k) => a[k] !== b[k])
    .map((k) => `${k}: ${a[k]} → ${b[k]}`);
}

/** Пороги ADR 0028 за звітом «після»: `[{ name, value, limit, pass }]`. */
export function checkThresholds(after) {
  const groups = byGroup(after);
  const ranking = groups.get("endpoints/ranking")?.rows.ranking?.p99 ?? null;
  const read = groups.get("read/read")?.rows.total?.rps ?? null;
  return [
    {
      name: `Н4: p99 \`${ENDPOINTS.ranking}\` ≤ ${THRESHOLDS.rankingP99Ms} мс`,
      value: ranking,
      unit: "мс",
      pass: ranking !== null && ranking <= THRESHOLDS.rankingP99Ms,
    },
    {
      name: `Н1: ≥ ${THRESHOLDS.readRps} запитів/с`,
      value: read,
      unit: "запитів/с",
      pass: read !== null && read >= THRESHOLDS.readRps,
    },
  ];
}

const num = (v, digits) =>
  v === null || v === undefined ? "—" : v.toFixed(digits);

/** «до → після (×коефіцієнт)»; для часу коефіцієнт — у скільки разів менше. */
function change(before, after, { digits, lowerIsBetter }) {
  if (before === null || after === null) {
    return `${num(before, digits)} → ${num(after, digits)}`;
  }
  const factor = lowerIsBetter ? before / after : after / before;
  const sign = factor >= 1 ? "×" : "÷";
  const shown = factor >= 1 ? factor : 1 / factor;
  return `${num(before, digits)} → ${num(after, digits)} (${sign}${shown.toFixed(shown >= 10 ? 0 : 1)})`;
}

export function toMarkdown(before, after) {
  const was = byGroup(before);
  const now = byGroup(after);
  const thresholds = checkThresholds(after);
  const diff = mismatches(before, after);
  const lines = [
    "# Порівняння до/після",
    "",
    "Згенеровано `npm run perf:compare` (spec, Т45; ADR 0028) зі звітів `npm run load`. Кожне число — медіана повторів. «×» — у скільки разів краще (для запитів/с — більше, для часу — менше), «÷» — у скільки разів гірше.",
    "",
    `- До: \`${before.meta.sha}\`${before.meta.dirty ? " (з незакоміченими змінами)" : ""}, ${before.meta.startedAt}`,
    `- Після: \`${after.meta.sha}\`${after.meta.dirty ? " (з незакоміченими змінами)" : ""}, ${after.meta.startedAt}`,
    `- Машина: ${after.meta.cpu.model}, ядер: ${after.meta.cpu.cores}, Node ${after.meta.node}`,
    `- Дані: ${after.meta.data.users} користувачів, ${after.meta.data.titles} тайтлів, ${after.meta.data.reviews} рев'ю, ${after.meta.data.aspectRatings} оцінок аспектів`,
    diff.length === 0
      ? "- Машина й дані ті самі."
      : `- **Звіти не порівнянні:** ${diff.join("; ")}`,
    "",
    "## Пороги ADR 0028",
    "",
    "| Поріг | Після | Результат |",
    "| --- | --- | --- |",
    ...thresholds.map(
      (t) =>
        `| ${t.name} | ${num(t.value, 2)} ${t.unit} | ${t.pass ? "PASS" : "**FAIL**"} |`,
    ),
  ];
  for (const scenario of after.scenarios) {
    lines.push(
      "",
      `## ${scenario.title} (\`${scenario.name}\`)`,
      "",
      "| Ендпоінт | Запитів/с | p50, мс | p95, мс | p99, мс | Помилки |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const group of scenario.groups) {
      const key = `${scenario.name}/${group.name}`;
      const a = was.get(key)?.rows ?? {};
      const b = now.get(key).rows;
      const names = [
        ...Object.keys(ENDPOINTS).filter((e) => b[e]),
        ...(scenario.perEndpoint ? [] : ["total"]),
      ];
      for (const e of names) {
        const x = a[e] ?? {};
        const y = b[e];
        const label = e === "total" ? "**усього**" : `\`${ENDPOINTS[e]}\``;
        lines.push(
          `| ${label} | ${change(x.rps ?? null, y.rps, { digits: 1, lowerIsBetter: false })} | ${change(x.p50 ?? null, y.p50, { digits: 2, lowerIsBetter: true })} | ${change(x.p95 ?? null, y.p95, { digits: 2, lowerIsBetter: true })} | ${change(x.p99 ?? null, y.p99, { digits: 2, lowerIsBetter: true })} | ${num(x.errors ?? null, 0)} → ${num(y.errors, 0)} |`,
        );
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const { values } = parseArgs({
    options: {
      before: { type: "string", default: path.join(ROOT, "perf", "baseline") },
      after: { type: "string", default: path.join(ROOT, "perf", "after") },
    },
  });
  const read = (dir) =>
    JSON.parse(readFileSync(path.join(path.resolve(dir), "load.json"), "utf8"));
  const before = read(values.before);
  const after = read(values.after);
  const markdown = toMarkdown(before, after);
  const out = path.join(path.resolve(values.after), "compare.md");
  writeFileSync(out, await formatted(out, markdown));
  console.log(markdown);
  console.log(`Записано: ${out}`);
  const failed =
    checkThresholds(after).some((t) => !t.pass) ||
    mismatches(before, after).length > 0;
  if (failed) process.exitCode = 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
