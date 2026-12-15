// Звіт навантаження у JSON і Markdown (spec, Т30–Т32). Файли форматує Prettier, як решту
// репозиторію: звіт у `perf/` проходить `npm run format:check` без правок руками.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as prettier from "prettier";
import { ENDPOINTS } from "./scenarios.js";

const ms = (v) => (v === null || v === undefined ? "—" : v.toFixed(2));
const rps = (v) => (v === null || v === undefined ? "—" : v.toFixed(1));
const int = (v) =>
  v === null || v === undefined ? "—" : String(Math.round(v));
const pct = (v) =>
  v === null || v === undefined ? "—" : `${(v * 100).toFixed(0)}%`;
const mb = (v) =>
  v === null || v === undefined ? "—" : (v / 1024 / 1024).toFixed(0);

/** «медіана (мін–макс)» (spec, Т30). */
const cell = (s, f) =>
  s.median === null ? "—" : `${f(s.median)} (${f(s.min)}–${f(s.max)})`;

const label = (endpoint) => `\`${ENDPOINTS[endpoint] ?? endpoint}\``;

function metricsRow(name, s) {
  return `| ${name} | ${cell(s.rps, rps)} | ${cell(s.p50, ms)} | ${cell(s.p95, ms)} | ${cell(s.p99, ms)} | ${cell(s.errors, int)} |`;
}

function scenarioMarkdown(scenario, settings) {
  const kind = scenario.perEndpoint ? "endpoints" : "default";
  const lines = [
    `## ${scenario.title} (\`${scenario.name}\`)`,
    "",
    `Повторів: ${settings.repeats[kind]}; прогрів ${settings.warmupSeconds} с, вимір ${settings.durationSeconds[kind]} с; вимір починається, коли сервер відповів на всі запити прогріву; таймаут запиту ${settings.requestTimeoutSeconds} с.`,
    "",
    "| Ендпоінт | Запитів/с | p50, мс | p95, мс | p99, мс | Помилки |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const group of scenario.groups) {
    const { summary } = group;
    for (const endpoint of Object.keys(ENDPOINTS)) {
      if (summary.endpoints[endpoint]) {
        lines.push(metricsRow(label(endpoint), summary.endpoints[endpoint]));
      }
    }
    if (!scenario.perEndpoint) {
      lines.push(metricsRow("**усього**", summary.total));
    }
  }
  lines.push(
    "",
    "Ресурси сервера за кожен повтор:",
    "",
    "| Група | Повтор | CPU user, мс | CPU system, мс | CPU / тривалість | CPU на запит, мс | Затримка циклу p50 / p99 / макс, мс | RSS початок / кінець / макс, МБ |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const group of scenario.groups) {
    group.repeats.forEach((r, i) => {
      const { cpu, eventLoopDelayMs: d, rssBytes: m } = r.resources;
      lines.push(
        `| ${group.name} | ${i + 1} | ${int(cpu.userMs)} | ${int(cpu.systemMs)} | ${pct(cpu.share)} | ${cpu.perRequestMs === null ? "—" : cpu.perRequestMs.toFixed(3)} | ${ms(d.p50)} / ${ms(d.p99)} / ${ms(d.max)} | ${mb(m.start)} / ${mb(m.end)} / ${mb(m.max)} |`,
      );
    });
  }
  return lines.join("\n");
}

export function toMarkdown(report) {
  const { meta } = report;
  const lines = [
    "# Звіт навантаження",
    "",
    "Згенеровано `npm run load` (spec, Т30–Т32; ADR 0027). Кожне число — медіана повторів, у дужках мінімум і максимум. Перцентилі — з часу відповідей 2xx; помилки — відповіді не 2xx і обриви з'єднання. Затримка циклу подій «—» — за вимір `monitorEventLoopDelay` не записав жодного семпла (цикл заблоковано майже весь вимір).",
    "",
    `- Коміт (\`GET /version\`): \`${meta.sha}\`${meta.dirty ? " — **є незакомічені зміни**" : ""}`,
    `- Node ${meta.node}, ${meta.platform}`,
    `- Процесор: ${meta.cpu.model}, ядер: ${meta.cpu.cores}`,
    `- Дані: ${meta.data.users} користувачів, ${meta.data.titles} тайтлів (фільми ${meta.data.titlesByType.film}, серіали ${meta.data.titlesByType.series}, ігри ${meta.data.titlesByType.game}), ${meta.data.reviews} рев'ю (опубліковано ${meta.data.published}), ${meta.data.aspectRatings} оцінок аспектів`,
    `- Час: ${meta.startedAt} — ${meta.finishedAt}`,
  ];
  if (meta.dirty) {
    lines.push("", "Незакомічені зміни:", "", "```", ...meta.dirtyFiles, "```");
  }
  for (const scenario of report.scenarios) {
    lines.push("", scenarioMarkdown(scenario, report.settings));
  }
  return `${lines.join("\n")}\n`;
}

/** Відформатований текст: Prettier з налаштуваннями репозиторію. */
export async function formatted(file, text) {
  const options = (await prettier.resolveConfig(file)) ?? {};
  return prettier.format(text, { ...options, filepath: file });
}

/** Пише `<base>.json` і `<base>.md` у `dir`; повертає шляхи. */
export async function writeReport(report, dir, base) {
  mkdirSync(dir, { recursive: true });
  const json = path.join(dir, `${base}.json`);
  const md = path.join(dir, `${base}.md`);
  writeFileSync(json, await formatted(json, JSON.stringify(report)));
  writeFileSync(md, await formatted(md, toMarkdown(report)));
  return { json, md };
}
