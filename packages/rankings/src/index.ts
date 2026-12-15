// Єдиний вхід бібліотеки @reviews-journal/rankings (ADR 0029-0031): контракт і фабрика.
// Бібліотека не імпортує нічого, крім власних файлів.
export type {
  AggregateChange,
  AggregateRow,
  AggregateStore,
  Aspect,
  AspectCatalog,
  AspectScore,
  PageRequest,
  PublishedReview,
  RankingItem,
  RankingPage,
  Rankings,
  RankingsDeps,
  Title,
} from "./contract.ts";
export { nameKey, reviewChanges } from "./changes.ts";
export { createRankings, DEFAULT_LIMIT, MAX_LIMIT } from "./rankings.ts";
