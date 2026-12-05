// Перетворення шкал оцінок — єдине місце (ADR 0010).
// API: 1–10 з кроком 0,5. Зберігання й обчислення: цілі півоцінки 2–20.

/** JSON Schema оцінки на вході API; `null` — оцінки немає. */
export const SCORE_SCHEMA = {
  type: ["number", "null"],
  minimum: 1,
  maximum: 10,
  multipleOf: 0.5,
};

/** 7.5 → 15; `null`/`undefined` → `null`. */
export function toHalfPoints(score) {
  return score == null ? null : Math.round(score * 2);
}

/** 15 → 7.5; `null` → `null`. */
export function fromHalfPoints(half) {
  return half == null ? null : half / 2;
}

/** Середнє на шкалі 2–20 → 1–10, округлене до сотих. */
export function averageFromHalfPoints(avgHalf) {
  return Math.round((avgHalf / 2) * 100) / 100;
}
