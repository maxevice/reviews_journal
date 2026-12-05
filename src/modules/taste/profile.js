// Профіль смаку — чиста функція (ADR 0004; docs/taste-profile.md).
// Вхід: пари [{ aspect, name, overall, aspect_score }] з опублікованих рев'ю автора.
// Шкала оцінок на кореляцію не впливає (ADR 0010).

export const INSUFFICIENT = "недостатньо даних";
export const SMALL_SAMPLE_N = 10;
const MIN_N = 3;

/** Ранги з середнім рангом для однакових значень (1-based). */
export function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const result = new Array(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j += 1;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) result[order[k][1]] = avg;
    i = j + 1;
  }
  return result;
}

function pearson(x, y) {
  const n = x.length;
  const mx = x.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

const hasSpread = (values) => values.some((v) => v !== values[0]);

/** Рангова кореляція Спірмена або `null`, якщо даних недостатньо. */
export function spearman(x, y) {
  if (x.length < MIN_N || !hasSpread(x) || !hasSpread(y)) return null;
  return pearson(ranks(x), ranks(y));
}

/** Текстове пояснення значення r (docs/taste-profile.md, «Пояснення»). */
export function explain(r) {
  if (r >= 0.7) return "сильно впливає";
  if (r >= 0.4) return "помірно";
  if (r >= 0.1) return "слабко";
  if (r > -0.1) return "практично не впливає";
  return "зворотний зв'язок: чим вища оцінка аспекту, тим нижча загальна";
}

/**
 * Профіль: [{ aspect, name, n, r, small_sample, explanation }].
 * r округлено до сотих; пояснення й порядок — за округленим значенням.
 */
export function computeTasteProfile(pairs) {
  const byAspect = new Map();
  for (const p of pairs) {
    const entry = byAspect.get(p.aspect) ?? {
      name: p.name,
      overall: [],
      aspect: [],
    };
    entry.overall.push(p.overall);
    entry.aspect.push(p.aspect_score);
    byAspect.set(p.aspect, entry);
  }

  const rows = [...byAspect].map(([aspect, e]) => {
    const n = e.overall.length;
    const raw = spearman(e.aspect, e.overall);
    if (raw === null) {
      return {
        aspect,
        name: e.name,
        n,
        r: null,
        small_sample: false,
        explanation: INSUFFICIENT,
      };
    }
    const r = Math.round(raw * 100) / 100 || 0; // без −0
    return {
      aspect,
      name: e.name,
      n,
      r,
      small_sample: n < SMALL_SAMPLE_N,
      explanation: explain(r),
    };
  });

  const byName = (a, b) => a.name.localeCompare(b.name, "uk");
  return rows.sort((a, b) => {
    if (a.r === null && b.r === null) return byName(a, b);
    if (a.r === null) return 1; // «недостатньо даних» — наприкінці
    if (b.r === null) return -1;
    return b.r - a.r || byName(a, b);
  });
}
