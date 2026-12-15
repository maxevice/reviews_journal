// Сховище агрегатів у пам'яті для тестів бібліотеки (Т43): той самий порт, що й SQL-сховище
// застосунку, без БД. `rows()` - для перевірок; порту воно не належить.
import type {
  AggregateChange,
  AggregateRow,
  AggregateStore,
  Title,
} from "../src/index.ts";

interface Stored {
  aspect: string;
  title: Title;
  nameKey: string;
  ratings: number;
  scoreSum: number;
}

/**
 * Порядок як у SQLite (`BINARY`): рядки побайтово в UTF-8 - те саме, що за кодовими
 * точками (у UTF-16 JavaScript порівнює інакше для символів поза BMP).
 */
function compareText(a: string, b: string): number {
  const x = Array.from(a, (c) => c.codePointAt(0) ?? 0);
  const y = Array.from(b, (c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return x.length - y.length;
}

/** Рік без значення (NULL) - першим, як у SQLite. */
function compareYear(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a - b;
}

const avg = (s: Stored): number => s.scoreSum / s.ratings;

function compare(a: Stored, b: Stored): number {
  return (
    avg(b) - avg(a) ||
    compareText(a.nameKey, b.nameKey) ||
    compareYear(a.title.year, b.title.year) ||
    a.title.id - b.title.id
  );
}

export interface MemoryStore extends AggregateStore {
  rows(): Stored[];
}

export function createMemoryStore(): MemoryStore {
  const byKey = new Map<string, Stored>();
  const key = (aspect: string, titleId: number): string =>
    `${aspect}\u0000${titleId}`;

  return {
    page(aspect: string, limit: number, offset: number): AggregateRow[] {
      return [...byKey.values()]
        .filter((s) => s.aspect === aspect)
        .sort(compare)
        .slice(offset, offset + limit)
        .map((s) => ({ title: s.title, avgScore: avg(s), ratings: s.ratings }));
    },

    count(aspect: string): number {
      return [...byKey.values()].filter((s) => s.aspect === aspect).length;
    },

    apply(changes: readonly AggregateChange[]): void {
      for (const c of changes) {
        const k = key(c.aspect, c.title.id);
        const stored = byKey.get(k);
        if (!stored) {
          if (c.ratings <= 0) continue;
          byKey.set(k, {
            aspect: c.aspect,
            title: c.title,
            nameKey: c.nameKey,
            ratings: c.ratings,
            scoreSum: c.scoreSum,
          });
          continue;
        }
        stored.ratings += c.ratings;
        stored.scoreSum += c.scoreSum;
        if (stored.ratings === 0) byKey.delete(k);
      }
    },

    rows(): Stored[] {
      return [...byKey.values()].map((s) => ({ ...s }));
    },
  };
}
