// Правила зміни агрегатів (ADR 0028, 0029): як зміна опублікованого рев'ю змінює суму
// й кількість оцінок кожного аспекту.
import type { AggregateChange, PublishedReview, Title } from "./contract.ts";

const MIN_SCORE = 2;
const MAX_SCORE = 20;

/** Ключ для порядку списку: назва без урахування регістру (docs/er.md, `name_key`). */
export function nameKey(name: string): string {
  return name.toLowerCase();
}

/** Оцінені аспекти рев'ю: Map(аспект → оцінка); аспект без оцінки не враховується. */
function scoresOf(review: PublishedReview | null): Map<string, number> {
  const scores = new Map<string, number>();
  if (review === null) return scores;
  const seen = new Set<string>();
  for (const { aspect, score } of review.aspects) {
    if (seen.has(aspect)) {
      throw new RangeError(`Aspect "${aspect}" is repeated in a review`);
    }
    seen.add(aspect);
    if (score === null) continue;
    if (!Number.isInteger(score) || score < MIN_SCORE || score > MAX_SCORE) {
      throw new RangeError(
        `Score of "${aspect}" must be an integer ${MIN_SCORE}-${MAX_SCORE}, got ${score}`,
      );
    }
    scores.set(aspect, score);
  }
  return scores;
}

/** Тайтл зміни: рев'ю не переходить на інший тайтл. */
function titleOf(
  before: PublishedReview | null,
  after: PublishedReview | null,
): Title | null {
  if (before && after && before.title.id !== after.title.id) {
    throw new RangeError(
      `A review cannot move from title ${before.title.id} to ${after.title.id}`,
    );
  }
  return (after ?? before)?.title ?? null;
}

/**
 * Зміни агрегатів від того, що опубліковане рев'ю було `before`, а стало `after`.
 * Аспект, оцінка якого не змінилась, змін не дає. Порядок - за ключем аспекту.
 */
export function reviewChanges(
  before: PublishedReview | null,
  after: PublishedReview | null,
): AggregateChange[] {
  const title = titleOf(before, after);
  if (title === null) return [];
  const was = scoresOf(before);
  const now = scoresOf(after);
  const aspects = [...new Set([...was.keys(), ...now.keys()])].sort();
  const changes: AggregateChange[] = [];
  for (const aspect of aspects) {
    const old = was.get(aspect);
    const next = now.get(aspect);
    if (old === next) continue;
    changes.push({
      aspect,
      title,
      nameKey: nameKey(title.name),
      ratings: (next === undefined ? 0 : 1) - (old === undefined ? 0 : 1),
      scoreSum: (next ?? 0) - (old ?? 0),
    });
  }
  return changes;
}
