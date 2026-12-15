// Прогін сценарію (spec, розділ 5; ADR 0027): кожен повтор — свіжа копія БД → новий процес
// сервера → прогрів → вимір. Перцентилі рахуються з часу кожної відповіді: у підсумку
// autocannon немає p95 і розбивки за ендпоінтами (ai/task-5-decisions.md).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism, cpus, platform, release } from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import autocannon from "autocannon";
import { SCENARIOS } from "./scenarios.js";
import { startServer } from "./server.js";
import { endpointMetrics, spread, summarize } from "./stats.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Тривалості й повтори за spec, розділ 5. */
export const DEFAULTS = {
  warmup: 5,
  // Таймаут запиту в autocannon (за замовчуванням 10 с). Черга до списку за аспектом —
  // ~10 с, і з 10 с autocannon рвав би з'єднання й слав новий запит, поки сервер ще робить
  // старий: обрив і зайва робота — артефакт генератора, а не сервера.
  timeoutSeconds: 60,
  duration: { default: 30, endpoints: 15 },
  repeats: { default: 5, endpoints: 3 },
};

const git = (...args) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

/** SHA поточного коміту; сервер стартує з ним (spec, Т31). */
export const headSha = () => git("rev-parse", "HEAD");

/**
 * Незакомічені зміни поза `perf/`: звіти й дані виміру лежать там і самі код не змінюють
 * (ai/task-5-decisions.md).
 */
export function dirtyFiles() {
  const out = git(
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--",
    ".",
    ":(exclude)perf",
  );
  return out === "" ? [] : out.split("\n");
}

/** Опис даних, записаний генератором поруч із файлом БД. */
export function readDataMeta(dbFile) {
  const metaFile = `${dbFile}.json`;
  if (!existsSync(dbFile) || !existsSync(metaFile)) {
    throw new Error(
      `немає даних для виміру ${dbFile}; спершу npm run load:data`,
    );
  }
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const missing = [
    "volume",
    "titlesByType",
    "aspects",
    "counts",
    "published",
  ].filter((key) => meta[key] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `опис даних ${metaFile} застарів (немає ${missing.join(", ")}); перегенеруй: npm run load:data`,
    );
  }
  return meta;
}

/** Що саме міряли (spec, Т31): машина, Node, дані, коміт. */
export function describeRun({ dataMeta, sha, dirty }) {
  const cpuList = cpus();
  return {
    sha,
    dirty: dirty.length > 0,
    dirtyFiles: dirty,
    node: process.version,
    platform: `${platform()} ${release()}`,
    cpu: {
      model: cpuList[0]?.model.trim() ?? "unknown",
      cores: cpuList.length,
    },
    availableParallelism: availableParallelism(),
    data: {
      users: dataMeta.counts.users,
      titles: dataMeta.counts.titles,
      titlesByType: dataMeta.titlesByType,
      reviews: dataMeta.counts.reviews,
      published: dataMeta.published,
      aspectRatings: dataMeta.counts.review_aspects,
      checksum: dataMeta.checksum,
    },
  };
}

/** Сирі показники за ендпоінтами під час виміру. */
function createCollector() {
  const byEndpoint = new Map();
  const seen = new WeakSet();
  let attributedErrors = 0;
  const slot = (endpoint) => {
    let s = byEndpoint.get(endpoint);
    if (!s) {
      s = { latencies: [], responses: 0, non2xx: 0, connErrors: 0 };
      byEndpoint.set(endpoint, s);
    }
    return s;
  };
  const endpointOf = (client) => client.requestIterator.context.endpoint;
  return {
    byEndpoint,
    /**
     * Ендпоінт, на який пішов запит: рядок є в повторі, навіть якщо за вимір не прийшло
     * жодної відповіді (тоді 0 запитів за секунду, перцентилів немає).
     */
    sent(endpoint) {
      slot(endpoint);
    },
    get attributedErrors() {
      return attributedErrors;
    },
    /** Відповідь: клієнт — з'єднання autocannon; його контекст знає ендпоінт запиту. */
    response(client, status, time) {
      if (!seen.has(client)) {
        seen.add(client);
        // Обрив чи таймаут autocannon повідомляє без з'єднання; слухач на самому
        // з'єднанні знає, який запит був у дорозі.
        const fail = () => {
          slot(endpointOf(client)).connErrors += 1;
          attributedErrors += 1;
        };
        client.on("connError", fail);
        client.on("timeout", fail);
      }
      const s = slot(endpointOf(client));
      s.responses += 1;
      if (status >= 200 && status < 300) s.latencies.push(time);
      else s.non2xx += 1;
    },
  };
}

// Прогрів довше за це (запити прогріву + їхні відповіді) — помилка: сервер завис.
const DRAIN_LIMIT_S = 300;

/**
 * Прогрів (spec, розділ 5): `seconds` з'єднання шлють запити, далі нових запитів не шлють і
 * чекають відповіді на запит у дорозі. Прогін закінчується, коли сервер відповів на всі
 * запити прогріву, — лише тоді починається вимір. Інакше сервер доробляв би чергу прогріву
 * вже під час виміру: для списку за аспектом це до ~10 с (10 з'єднань × ~1 с).
 * autocannon закриває з'єднання, коли кількість його відповідей досягла `responseMax`
 * (параметр `maxConnectionRequests`); тут `responseMax` виставляється на межі прогріву —
 * рівним кількості вже надісланих запитів.
 */
export function runWarmup(url, part, seconds) {
  return new Promise((resolve, reject) => {
    let draining = false;
    const clients = new Set();
    const finishAfterInFlight = (client) => {
      client.responseMax = client.reqsMade;
    };
    const instance = autocannon(
      {
        url,
        connections: part.connections,
        timeout: DEFAULTS.timeoutSeconds,
        duration: seconds + DRAIN_LIMIT_S,
        requests: part.requests,
      },
      (err, result) => {
        clearTimeout(timer);
        if (err) return reject(err);
        if (result.duration >= seconds + DRAIN_LIMIT_S - 1) {
          return reject(
            new Error(`прогрів не завершився за ${DRAIN_LIMIT_S} с після межі`),
          );
        }
        resolve(result);
      },
    );
    // Відповідь — подія з'єднання; autocannon викликає її до того, як шле наступний запит.
    instance.on("response", (client) => {
      if (draining) finishAfterInFlight(client);
      else clients.add(client);
    });
    // З'єднання, що ще не отримало жодної відповіді, має один запит у дорозі; воно закриється
    // після своєї першої відповіді через гілку `draining` вище.
    const timer = setTimeout(() => {
      draining = true;
      for (const client of clients) finishAfterInFlight(client);
    }, seconds * 1000);
  });
}

function runPart(url, part, seconds, collector) {
  return new Promise((resolve, reject) => {
    const instance = autocannon(
      {
        url,
        connections: part.connections,
        timeout: DEFAULTS.timeoutSeconds,
        duration: seconds,
        requests: collector
          ? part.requests.map((r) => ({
              ...r,
              setupRequest(req, context) {
                const out = r.setupRequest(req, context);
                collector.sent(context.endpoint);
                return out;
              },
            }))
          : part.requests,
      },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
    if (collector) {
      instance.on("response", (client, status, _bytes, time) =>
        collector.response(client, status, time),
      );
    }
  });
}

/**
 * Один повтор групи: свій сервер (або спільний `server`), підготовка частин, прогрів, вимір.
 * @returns {Promise<{ endpoints: object, total: object, resources: object }>}
 */
export async function runRepeat({
  group,
  dataMeta,
  dbFile,
  sha,
  warmup,
  duration,
  server: shared,
  serverOptions = {},
}) {
  const server =
    shared ?? (await startServer({ dbFile, sha, ...serverOptions }));
  try {
    const servedSha = await server.version();
    const parts = group.parts(dataMeta);
    for (const part of parts) await part.setup?.(server.url);
    if (warmup > 0) {
      await Promise.all(parts.map((p) => runWarmup(server.url, p, warmup)));
    }
    const collector = createCollector();
    await server.startProbe();
    const started = performance.now();
    const results = await Promise.all(
      parts.map((p) => runPart(server.url, p, duration, collector)),
    );
    const seconds = (performance.now() - started) / 1000;
    const probe = await server.stopProbe();

    const endpoints = {};
    const all = { latencies: [], responses: 0, non2xx: 0, connErrors: 0 };
    for (const [endpoint, raw] of collector.byEndpoint) {
      endpoints[endpoint] = endpointMetrics(raw, seconds);
      for (const t of raw.latencies) all.latencies.push(t);
      all.responses += raw.responses;
      all.non2xx += raw.non2xx;
      all.connErrors += raw.connErrors;
    }
    // Обриви, що сталися на з'єднанні до його першої відповіді, ендпоінту не приписати.
    const instanceErrors = results.reduce((n, r) => n + r.errors, 0);
    all.connErrors += Math.max(0, instanceErrors - collector.attributedErrors);
    const total = endpointMetrics(all, seconds);
    const cpuMs = probe.cpu.userMs + probe.cpu.systemMs;
    return {
      sha: servedSha,
      seconds,
      endpoints,
      total,
      resources: {
        cpu: {
          userMs: probe.cpu.userMs,
          systemMs: probe.cpu.systemMs,
          share: cpuMs / probe.durationMs,
          perRequestMs: total.requests > 0 ? cpuMs / total.requests : null,
        },
        eventLoopDelayMs: probe.eventLoopDelayMs,
        rssBytes: probe.rssBytes,
        probeDurationMs: probe.durationMs,
      },
    };
  } finally {
    if (!shared) await server.stop();
  }
}

/** Зведення повторів групи: кожен показник — медіана, мінімум, максимум (spec, Т30). */
export function summarizeGroup(repeats) {
  const names = [...new Set(repeats.flatMap((r) => Object.keys(r.endpoints)))];
  const pick = (f) => repeats.map(f);
  return {
    total: summarize(pick((r) => r.total)),
    endpoints: Object.fromEntries(
      names.map((n) => [n, summarize(pick((r) => r.endpoints[n]))]),
    ),
    resources: {
      cpuShare: spread(pick((r) => r.resources.cpu.share)),
      cpuPerRequestMs: spread(pick((r) => r.resources.cpu.perRequestMs)),
      eventLoopP99Ms: spread(pick((r) => r.resources.eventLoopDelayMs.p99)),
      rssMaxBytes: spread(pick((r) => r.resources.rssBytes.max)),
    },
  };
}

/**
 * Прогін сценаріїв. `onProgress` отримує рядки для консолі.
 * @param {object} options
 * @param {string[]} options.scenarios назви сценаріїв
 * @param {string} options.dbFile
 * @param {{ warmup?: number, duration?: number, repeats?: number }} [options.overrides]
 */
export async function runScenarios({
  scenarios,
  dbFile,
  overrides = {},
  onProgress = () => {},
}) {
  const dataMeta = readDataMeta(dbFile);
  const sha = headSha();
  const dirty = dirtyFiles();
  const startedAt = new Date().toISOString();
  const settings = {
    warmupSeconds: overrides.warmup ?? DEFAULTS.warmup,
    requestTimeoutSeconds: DEFAULTS.timeoutSeconds,
    durationSeconds: {
      default: overrides.duration ?? DEFAULTS.duration.default,
      endpoints: overrides.duration ?? DEFAULTS.duration.endpoints,
    },
    repeats: {
      default: overrides.repeats ?? DEFAULTS.repeats.default,
      endpoints: overrides.repeats ?? DEFAULTS.repeats.endpoints,
    },
  };
  const out = [];
  const servedShas = new Set();
  for (const name of scenarios) {
    const scenario = SCENARIOS[name];
    const kind = scenario.perEndpoint ? "endpoints" : "default";
    const groups = [];
    for (const group of scenario.groups) {
      const repeats = [];
      for (let i = 0; i < settings.repeats[kind]; i += 1) {
        onProgress(
          `${name}/${group.name}: повтор ${i + 1} з ${settings.repeats[kind]}`,
        );
        const repeat = await runRepeat({
          group,
          dataMeta,
          dbFile,
          sha,
          warmup: settings.warmupSeconds,
          duration: settings.durationSeconds[kind],
        });
        servedShas.add(repeat.sha);
        repeats.push(repeat);
      }
      groups.push({
        name: group.name,
        repeats,
        summary: summarizeGroup(repeats),
      });
    }
    out.push({
      name,
      title: scenario.title,
      perEndpoint: !!scenario.perEndpoint,
      groups,
    });
  }
  if (servedShas.size > 1) {
    throw new Error(`сервер повернув різні SHA: ${[...servedShas].join(", ")}`);
  }
  return {
    meta: {
      ...describeRun({ dataMeta, sha: [...servedShas][0] ?? sha, dirty }),
      startedAt,
      finishedAt: new Date().toISOString(),
    },
    settings,
    scenarios: out,
  };
}
