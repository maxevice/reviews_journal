// `npm run load [-- --scenario <назва>]`: прогін Н1–Н4 і звіт у `perf/` (spec, Т30–Т32).
// Параметри для короткого прогону (тест): --repeats, --duration, --warmup, --db, --out.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_DB } from "./data.js";
import { writeReport } from "./report.js";
import { runScenarios } from "./runner.js";
import { SCENARIO_NAMES } from "./scenarios.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const DEFAULT_OUT = path.join(ROOT, "perf");

/** Спільні параметри `load`, `profile`, `explain`. */
export function parseCommon(argv = process.argv.slice(2), extra = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      scenario: { type: "string" },
      db: { type: "string", default: DEFAULT_DB },
      out: { type: "string", default: DEFAULT_OUT },
      repeats: { type: "string" },
      duration: { type: "string" },
      warmup: { type: "string" },
      ...extra,
    },
  });
  if (values.scenario && !SCENARIO_NAMES.includes(values.scenario)) {
    throw new Error(
      `невідомий сценарій "${values.scenario}"; є: ${SCENARIO_NAMES.join(", ")}`,
    );
  }
  const number = (v) => (v === undefined ? undefined : Number(v));
  return {
    ...values,
    db: path.resolve(values.db),
    out: path.resolve(values.out),
    overrides: {
      repeats: number(values.repeats),
      duration: number(values.duration),
      warmup: number(values.warmup),
    },
  };
}

async function main() {
  const args = parseCommon();
  const scenarios = args.scenario ? [args.scenario] : SCENARIO_NAMES;
  const report = await runScenarios({
    scenarios,
    dbFile: args.db,
    overrides: args.overrides,
    onProgress: (line) => console.log(line),
  });
  const base = args.scenario ? `load-${args.scenario}` : "load";
  const files = await writeReport(report, args.out, base);
  console.log(`Звіт: ${files.md}, ${files.json}`);
  if (report.meta.dirty) {
    console.log("Увага: є незакомічені зміни, звіт це позначає.");
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
