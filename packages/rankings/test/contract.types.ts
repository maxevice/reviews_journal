// Тести типів (Т42): `tsc` перевіряє, що неправильна реалізація порту не проходить.
// Кожен `@ts-expect-error` - очікувана помилка компіляції; якщо `tsc` її пропустить,
// невикористана директива сама стане помилкою, і `npm run build` упаде.
import {
  createRankings,
  type AggregateStore,
  type AspectCatalog,
} from "../src/index.ts";
import { createMemoryStore } from "./memory-store.ts";

const aspects: AspectCatalog = {
  get: (key) => (key === "plot" ? { key, name: "Сюжет" } : null),
};

// Правильні реалізації портів.
createRankings({ store: createMemoryStore(), aspects });

// Сховище без `apply`.
const withoutApply = {
  page: () => [],
  count: () => 0,
};
// @ts-expect-error - `apply` обов'язковий
createRankings({ store: withoutApply, aspects });

// Асинхронне сховище: порти синхронні (ADR 0030).
const asyncStore = {
  page: async () => [],
  count: async () => 0,
  apply: async () => {},
};
// @ts-expect-error - Promise замість масиву й числа
createRankings({ store: asyncStore, aspects });

// Рядок сторінки без середньої.
const badRow: AggregateStore = {
  page: () => [
    // @ts-expect-error - `avgScore` обов'язковий
    {
      title: {
        id: 1,
        name: "Dune",
        year: 2021,
        type: "film",
        poster_url: null,
      },
      ratings: 1,
    },
  ],
  count: () => 0,
  apply: () => {},
};
void badRow;

// Довідник, що повертає `undefined` замість `null`.
const looseAspects = {
  get: (key: string) => (key === "plot" ? { key, name: "Сюжет" } : undefined),
};
// @ts-expect-error - невідомий аспект - `null`, не `undefined`
createRankings({ store: createMemoryStore(), aspects: looseAspects });
