// Форма даних для виміру (spec, розділ 4; ADR 0027): спільне для генератора й сценаріїв
// навантаження, щоб сценарій знав імена, пароль і типи тайтлів, не читаючи БД.

/** Обсяг даних для виміру за spec, розділ 4. */
export const FULL_VOLUME = { users: 2000, titles: 20000, reviews: 200000 };

/** Один пароль у всіх користувачів (ADR 0027). */
export const LOAD_PASSWORD = "load-password-0027";

/** Частка опублікованих рев'ю і ймовірність оцінки кожного застосовного аспекту (spec, розділ 4). */
export const PUBLISHED_SHARE = 0.9;
export const ASPECT_PROBABILITY = 0.7;

export const TITLE_TYPES = ["film", "series", "game"];

/** Ім'я користувача з номером `i` (0…users-1): `user00001`… */
export const userName = (i) => `user${String(i + 1).padStart(5, "0")}`;

/**
 * Тип тайтлу з id (тайтли вставляються в порожню таблицю, id — 1…titles):
 * по черзі фільм, серіал, гра — порівну (spec, розділ 4).
 */
export const titleType = (id) => TITLE_TYPES[(id - 1) % TITLE_TYPES.length];

/** Скільки тайтлів кожного типу при `titles` тайтлах. */
export function titlesByType(titles) {
  const counts = { film: 0, series: 0, game: 0 };
  for (let i = 0; i < TITLE_TYPES.length; i += 1) {
    counts[TITLE_TYPES[i]] = Math.floor(
      (titles - i + TITLE_TYPES.length - 1) / TITLE_TYPES.length,
    );
  }
  return counts;
}

/** Чи підходить аспект типу тайтлу (docs/er.md: screen — фільм і серіал). */
export function applies(appliesTo, type) {
  if (appliesTo === "all") return true;
  if (appliesTo === "game") return type === "game";
  return type === "film" || type === "series";
}

/**
 * Генератор псевдовипадкових чисел з фіксованим зерном (mulberry32): та сама послідовність
 * на будь-якій машині й версії Node, на відміну від `Math.random`.
 * @returns {() => number} число в [0, 1)
 */
export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ціле в [0, n). */
export const randomInt = (random, n) => Math.floor(random() * n);
