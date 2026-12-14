// Зведення `.cpuprofile` (формат V8, той самий, що читає Chrome DevTools): функції з
// найбільшим власним часом (self time) — час семплів, у яких функція була на вершині стека.

/** Службові вузли V8, що не є функціями застосунку чи Node, але показують роботу. */
const IDLE = "(idle)";

/**
 * @param {{ nodes: object[], samples: number[], timeDeltas: number[], startTime: number, endTime: number }} profile
 * @param {{ root?: string, limit?: number }} [options] `root` — префікс шляху, що скорочується
 * @returns {{ totalMs: number, idleMs: number, top: { name: string, location: string, selfMs: number, share: number }[] }}
 */
export function topSelfTime(profile, { root = "", limit = 15 } = {}) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  const selfUs = new Map();
  // timeDeltas[i] — час від попереднього семпла; він приписується семплу i (як у DevTools).
  profile.samples.forEach((id, i) => {
    selfUs.set(id, (selfUs.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });

  const byFunction = new Map();
  let idleUs = 0;
  for (const [id, us] of selfUs) {
    const { callFrame } = nodes.get(id);
    if (callFrame.functionName === IDLE) {
      idleUs += us;
      continue;
    }
    const location = callFrame.url
      ? `${shorten(callFrame.url, root)}:${callFrame.lineNumber + 1}:${callFrame.columnNumber + 1}`
      : "";
    const name = callFrame.functionName || "(anonymous)";
    const key = `${name}\u0000${location}`;
    const entry = byFunction.get(key) ?? { name, location, us: 0 };
    entry.us += us;
    byFunction.set(key, entry);
  }

  const totalUs = profile.endTime - profile.startTime;
  const top = [...byFunction.values()]
    .sort((a, b) => b.us - a.us)
    .slice(0, limit)
    .map((f) => ({
      name: f.name,
      location: f.location,
      selfMs: f.us / 1000,
      share: f.us / totalUs,
    }));
  return { totalMs: totalUs / 1000, idleMs: idleUs / 1000, top };
}

function shorten(url, root) {
  let s = url;
  try {
    s = decodeURIComponent(url);
  } catch {
    // лишаємо як є
  }
  s = s.replace(/^file:\/\/\/?/, "").replaceAll("\\", "/");
  const r = root.replaceAll("\\", "/").replace(/\/?$/, "/");
  if (r !== "/" && s.toLowerCase().startsWith(r.toLowerCase())) {
    return s.slice(r.length);
  }
  return s;
}

/** Текст топу: Markdown-таблиця. */
export function topToMarkdown({ totalMs, idleMs, top }, { title, meta }) {
  const lines = [
    `# ${title}`,
    "",
    "Згенеровано `npm run profile` (spec, Т33; ADR 0027). Власний час (self time) — час семплів, коли функція була на вершині стека; простій циклу подій `(idle)` не входить у перелік.",
    "",
    ...meta.map((m) => `- ${m}`),
    `- Тривалість профілю: ${(totalMs / 1000).toFixed(1)} с, з них простій ${(idleMs / 1000).toFixed(1)} с`,
    "",
    "| # | Функція | Де | Власний час, мс | Частка профілю |",
    "| --- | --- | --- | --- | --- |",
    ...top.map(
      (f, i) =>
        `| ${i + 1} | \`${f.name}\` | ${f.location ? `\`${f.location}\`` : "—"} | ${f.selfMs.toFixed(0)} | ${(f.share * 100).toFixed(1)}% |`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}
