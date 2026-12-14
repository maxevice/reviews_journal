// `npm run profile -- --scenario <назва>`: CPU-профіль сервера, поки йде сценарій (spec, Т33;
// ADR 0027). Сервер — один процес з `--cpu-prof` на весь сценарій, один повтор кожної групи;
// профіль пишеться під час штатного завершення процесу.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { topSelfTime, topToMarkdown } from "./cpuprofile.js";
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
import { SCENARIOS } from "./scenarios.js";
import { startServer } from "./server.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

async function main() {
  const args = parseCommon();
  if (!args.scenario) throw new Error("потрібен --scenario <назва>");
  const scenario = SCENARIOS[args.scenario];
  const kind = scenario.perEndpoint ? "endpoints" : "default";
  const warmup = args.overrides.warmup ?? DEFAULTS.warmup;
  const duration = args.overrides.duration ?? DEFAULTS.duration[kind];

  const dataMeta = readDataMeta(args.db);
  const sha = headSha();
  const dirty = dirtyFiles();
  const profDir = mkdtempSync(path.join(tmpdir(), "reviews-journal-prof-"));
  const server = await startServer({
    dbFile: args.db,
    sha,
    nodeArgs: [
      "--cpu-prof",
      `--cpu-prof-dir=${profDir}`,
      "--cpu-prof-name=server.cpuprofile",
    ],
  });
  let servedSha;
  try {
    servedSha = await server.version();
    for (const group of scenario.groups) {
      console.log(`${args.scenario}/${group.name}`);
      await runRepeat({
        group,
        dataMeta,
        dbFile: args.db,
        sha,
        warmup,
        duration,
        server,
      });
    }
  } finally {
    const { exitCode, stderr } = await server.stop();
    if (exitCode !== 0) {
      throw new Error(`сервер завершився з кодом ${exitCode}:\n${stderr}`);
    }
  }

  const [file] = readdirSync(profDir).filter((f) => f.endsWith(".cpuprofile"));
  if (!file) throw new Error(`профіль не записано в ${profDir}`);
  mkdirSync(args.out, { recursive: true });
  const base = path.join(args.out, `profile-${args.scenario}`);
  copyFileSync(path.join(profDir, file), `${base}.cpuprofile`);
  rmSync(profDir, { recursive: true, force: true });

  const profile = JSON.parse(readFileSync(`${base}.cpuprofile`, "utf8"));
  const top = topSelfTime(profile, { root: ROOT, limit: 15 });
  const run = describeRun({ dataMeta, sha: servedSha, dirty });
  const md = topToMarkdown(top, {
    title: `CPU-профіль: ${scenario.title} (\`${args.scenario}\`)`,
    meta: [
      `Коміт (\`GET /version\`): \`${run.sha}\`${run.dirty ? " — **є незакомічені зміни**" : ""}`,
      `Node ${run.node}; ${run.cpu.model}, ядер: ${run.cpu.cores}`,
      `Дані: ${run.data.users} користувачів, ${run.data.titles} тайтлів, ${run.data.reviews} рев'ю, ${run.data.aspectRatings} оцінок аспектів`,
      `Сценарій: ${scenario.groups.length > 1 ? `групи ${scenario.groups.map((g) => g.name).join(", ")} по черзі в одному процесі, ` : ""}прогрів ${warmup} с, вимір ${duration} с на групу; профіль охоплює весь процес, від старту до завершення`,
    ],
  });
  writeFileSync(`${base}.md`, await formatted(`${base}.md`, md));
  console.log(md);
  console.log(
    `Профіль: ${base}.cpuprofile (Chrome DevTools → Performance → Load profile)`,
  );
}

await main();
