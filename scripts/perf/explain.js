// `npm run explain`: кожен SQL-запит, виконаний під час Н4 (spec, Т34). Кількість викликів,
// рядків і час — з логу запитів з `bp` (рівень `debug`, ADR 0012); план — `EXPLAIN QUERY PLAN`
// на копії згенерованої БД; кількість рядків у таблицях запиту — там же.
// `EXPLAIN ANALYZE` у SQLite немає, тож план і реальний час беруться окремо.
import {
  closeSync,
  copyFileSync,
  createReadStream,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { openDatabase } from "../../src/modules/shared/index.js";
import { parseCommon } from "./load.js";
import { formatted } from "./report.js";
import {
  DEFAULTS,
  describeRun,
  dirtyFiles,
  headSha,
  readDataMeta,
  runRepeat,
} from "./runner.js";
import { ENDPOINTS, SCENARIOS } from "./scenarios.js";
import { median, percentile } from "./stats.js";

/**
 * Рядки `db query` / `db query failed` з логу сервера → статистика за текстом запиту.
 * Запити старту (`bp` = `startup-…`) не враховуються: це не робота під навантаженням.
 */
export async function collectQueries(logFile, endpoint, into = new Map()) {
  const lines = createInterface({ input: createReadStream(logFile) });
  for await (const line of lines) {
    if (!line.startsWith("{") || !line.includes('"db query')) continue;
    const entry = JSON.parse(line);
    if (entry.msg !== "db query" && entry.msg !== "db query failed") continue;
    if (typeof entry.bp === "string" && entry.bp.startsWith("startup-")) {
      continue;
    }
    let q = into.get(entry.db);
    if (!q) {
      q = { text: entry.db, endpoints: new Set(), rows: [], ms: [], failed: 0 };
      into.set(entry.db, q);
    }
    q.endpoints.add(endpoint);
    q.ms.push(entry.ms);
    if (entry.msg === "db query failed") q.failed += 1;
    else q.rows.push(entry.rows ?? entry.changes ?? 0);
  }
  return into;
}

/** Таблиці, які згадує запит: після FROM, JOIN, INTO, UPDATE. */
export function tablesOf(text, known) {
  const found = new Set();
  for (const m of text.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_]+)/gi)) {
    if (known.has(m[1])) found.add(m[1]);
  }
  return [...found];
}

/** План як дерево з відступами (рядки `EXPLAIN QUERY PLAN`: id, parent, detail). */
function planOf(database, text) {
  const rows = database.prepare(`EXPLAIN QUERY PLAN ${text}`).all();
  const depth = new Map([[0, -1]]);
  return rows.map((r) => {
    const d = (depth.get(r.parent) ?? -1) + 1;
    depth.set(r.id, d);
    return `${"  ".repeat(d)}${r.detail}`;
  });
}

const fmt = (v, digits = 3) => (v === null ? "—" : v.toFixed(digits));
const sum = (values) => values.reduce((a, b) => a + b, 0);
const oneLine = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export function toMarkdown(queries, { meta, settings }) {
  const lines = [
    "# Запити до БД під час Н4",
    "",
    "Згенеровано `npm run explain` (spec, Т34; ADR 0027). Виклики, рядки й час — з логу запитів з `bp` (рівень `debug`, ADR 0012), один повтор кожного ендпоінта Н4. Для запитів на запис «рядків» — змінено рядків. План — `EXPLAIN QUERY PLAN` на згенерованій БД; кількість рядків у таблицях — там же, до навантаження.",
    "",
    ...meta.map((m) => `- ${m}`),
    `- Прогрів ${settings.warmup} с, вимір ${settings.duration} с на ендпоінт; запити прогріву теж враховано`,
    "- «Прогін Н4» — ендпоінт, під час прогону якого виконано запит. Перед прогрівом кожне з'єднання автора один раз входить і читає власні рев'ю (spec, Н2), тому запити входу й `GET /api/me/reviews` є і в прогонах інших ендпоінтів автора",
    "",
    "## Зведення",
    "",
    "Відсортовано за сумарним часом.",
    "",
    "| # | Запит | Прогін Н4 | Викликів | Рядків, медіана | Час: медіана, мс | p99, мс | Сума, мс |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  queries.forEach((q, i) => {
    lines.push(
      `| ${i + 1} | \`${oneLine(q.text, 70).replaceAll("|", "\\|")}\` | ${q.endpoints.join(", ")} | ${q.calls} | ${q.rowsMedian ?? "—"} | ${fmt(q.msMedian)} | ${fmt(q.msP99)} | ${fmt(q.msTotal, 0)} |`,
    );
  });
  lines.push("", "## Запити");
  queries.forEach((q, i) => {
    lines.push(
      "",
      `### ${i + 1}. ${q.endpoints.join(", ")}`,
      "",
      "```sql",
      q.text,
      "```",
      "",
      `- Викликів: ${q.calls}${q.failed ? ` (з помилкою: ${q.failed})` : ""}`,
      `- Рядків за виклик: медіана ${q.rowsMedian ?? "—"}, максимум ${q.rowsMax ?? "—"}`,
      `- Час, мс: медіана ${fmt(q.msMedian)}, p99 ${fmt(q.msP99)}, сума ${fmt(q.msTotal, 0)}`,
      `- Таблиці: ${q.tables.map((t) => `\`${t.name}\` (${t.rows} рядків)`).join(", ") || "—"}`,
      "",
      "```text",
      ...q.plan,
      "```",
    );
  });
  return `${lines.join("\n")}\n`;
}

async function main() {
  const args = parseCommon();
  const scenario = SCENARIOS.endpoints;
  const warmup = args.overrides.warmup ?? DEFAULTS.warmup;
  const duration = args.overrides.duration ?? DEFAULTS.duration.endpoints;
  const dataMeta = readDataMeta(args.db);
  const sha = headSha();
  const dirty = dirtyFiles();
  const work = mkdtempSync(path.join(tmpdir(), "reviews-journal-explain-"));

  const raw = new Map();
  let servedSha;
  try {
    for (const group of scenario.groups) {
      console.log(`endpoints/${group.name}`);
      const logFile = path.join(work, `${group.name}.log`);
      const fd = openSync(logFile, "w");
      let repeat;
      try {
        repeat = await runRepeat({
          group,
          dataMeta,
          dbFile: args.db,
          sha,
          warmup,
          duration,
          serverOptions: { env: { LOG_LEVEL: "debug" }, stdout: fd },
        });
      } finally {
        closeSync(fd);
      }
      servedSha = repeat.sha;
      await collectQueries(logFile, ENDPOINTS[group.name], raw);
      rmSync(logFile, { force: true });
    }

    const copy = path.join(work, "plan.db");
    copyFileSync(args.db, copy);
    const database = openDatabase(copy);
    let queries;
    try {
      const tableRows = new Map(
        database
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
          )
          .all()
          .map(({ name }) => [
            name,
            database.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n,
          ]),
      );
      queries = [...raw.values()]
        .map((q) => ({
          text: q.text,
          endpoints: [...q.endpoints].sort(),
          calls: q.ms.length,
          failed: q.failed,
          rowsMedian: median(q.rows),
          rowsMax: q.rows.length ? Math.max(...q.rows) : null,
          msMedian: median(q.ms),
          msP99: percentile(q.ms, 99),
          msTotal: sum(q.ms),
          tables: tablesOf(q.text, tableRows).map((name) => ({
            name,
            rows: tableRows.get(name),
          })),
          plan: planOf(database, q.text),
        }))
        .sort((a, b) => b.msTotal - a.msTotal);
    } finally {
      database.close();
    }

    const run = describeRun({ dataMeta, sha: servedSha, dirty });
    const md = toMarkdown(queries, {
      meta: [
        `Коміт (\`GET /version\`): \`${run.sha}\`${run.dirty ? " — **є незакомічені зміни**" : ""}`,
        `Node ${run.node}; ${run.cpu.model}, ядер: ${run.cpu.cores}`,
        `Дані: ${run.data.users} користувачів, ${run.data.titles} тайтлів, ${run.data.reviews} рев'ю, ${run.data.aspectRatings} оцінок аспектів`,
      ],
      settings: { warmup, duration },
    });
    mkdirSync(args.out, { recursive: true });
    const file = path.join(args.out, "explain.md");
    writeFileSync(file, await formatted(file, md));
    console.log(md);
    console.log(`Звіт: ${file}`);
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 10 });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
