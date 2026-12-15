// Статистика звіту навантаження (spec, Т30): перцентилі, медіана, розкид повторів.

/**
 * Перцентиль методом найближчого рангу: найменше значення, не менше за яке `p`% усіх.
 * Значення — завжди одне з виміряних, без інтерполяції. Порожній масив — `null`.
 * @param {number[]} values
 * @param {number} p від 0 до 100
 */
export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(rank, 1)) - 1];
}

/** Медіана: середній елемент; для парної кількості — середнє двох середніх. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Число звіту з повторів: медіана, поруч мінімум і максимум (spec, Т30).
 * `null` у повторі (наприклад, перцентиль без жодної відповіді) не враховується.
 * @param {(number | null)[]} values
 * @returns {{ median: number | null, min: number | null, max: number | null }}
 */
export function spread(values) {
  const known = values.filter((v) => v !== null && v !== undefined);
  if (known.length === 0) return { median: null, min: null, max: null };
  return {
    median: median(known),
    min: Math.min(...known),
    max: Math.max(...known),
  };
}

/**
 * Показники одного ендпоінта за один вимір.
 * @param {{ latencies: number[], responses: number, non2xx: number, connErrors: number }} raw
 *   `latencies` — час відповідей 2xx, мс
 * @param {number} seconds тривалість виміру
 */
export function endpointMetrics(raw, seconds) {
  return {
    requests: raw.responses,
    rps: raw.responses / seconds,
    p50: percentile(raw.latencies, 50),
    p95: percentile(raw.latencies, 95),
    p99: percentile(raw.latencies, 99),
    errors: raw.non2xx + raw.connErrors,
    non2xx: raw.non2xx,
    connErrors: raw.connErrors,
  };
}

const METRICS = ["rps", "p50", "p95", "p99", "errors"];

/** Зведення повторів: кожен показник — `spread` по повторах. */
export function summarize(repeats) {
  return Object.fromEntries(
    METRICS.map((m) => [m, spread(repeats.map((r) => r?.[m] ?? null))]),
  );
}
