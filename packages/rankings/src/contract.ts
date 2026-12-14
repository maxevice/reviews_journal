// Контракт бібліотеки rankings (ADR 0030): дані, порти й фабрика.
// Усі порти синхронні: оновлення агрегатів виконується всередині транзакції `reviews`.
// Оцінки - цілі півоцінки 2-20 (ADR 0010); перетворення шкали - справа застосунку.

/** Копія полів тайтлу, яку зберігає таблиця агрегатів (ADR 0009, 0029). */
export interface Title {
  readonly id: number;
  readonly name: string;
  readonly year: number | null;
  readonly type: string;
  readonly poster_url: string | null;
}

/** Аспект з довідника. */
export interface Aspect {
  readonly key: string;
  readonly name: string;
}

/** Оцінка аспекту в рев'ю; `score: null` - аспект лише прокоментовано, в агрегати не йде. */
export interface AspectScore {
  readonly aspect: string;
  readonly score: number | null;
}

/** Стан опублікованого рев'ю, з якого складаються агрегати. */
export interface PublishedReview {
  readonly title: Title;
  readonly aspects: readonly AspectScore[];
}

/**
 * Зміна агрегату пари аспект-тайтл від одного рев'ю: `ratings` - -1, 0 або +1,
 * `scoreSum` - на скільки змінилась сума оцінок. `nameKey` - назва в нижньому регістрі,
 * за нею (після середньої) впорядковано список.
 */
export interface AggregateChange {
  readonly aspect: string;
  readonly title: Title;
  readonly nameKey: string;
  readonly ratings: number;
  readonly scoreSum: number;
}

/** Збережений агрегат пари аспект-тайтл: `avgScore` = сума оцінок / `ratings`. */
export interface AggregateRow {
  readonly title: Title;
  readonly avgScore: number;
  readonly ratings: number;
}

/**
 * Порт сховища агрегатів. Реалізацію дає застосунок (SQL-сховище модуля `rankings`),
 * тести - сховище в пам'яті.
 */
export interface AggregateStore {
  /**
   * Сторінка агрегатів аспекту в порядку списку: середня за спаданням, далі `nameKey`,
   * рік (без року - першим), id тайтлу.
   */
  page(aspect: string, limit: number, offset: number): AggregateRow[];
  /** Скільки тайтлів має хоч одну оцінку аспекту. */
  count(aspect: string): number;
  /**
   * Додає зміни до суми й кількості оцінок пар аспект-тайтл: пари, якої ще немає,
   * створює; пару, у якої кількість оцінок стала 0, видаляє (рядків без оцінок
   * не зберігає). Зміну без нової оцінки (`ratings` <= 0) для пари, якої немає,
   * пропускає: відняти нічого, а рядок з нулем чи від'ємною кількістю не зберігається.
   * Так буває лише тоді, коли агрегати вже розійшлися з рев'ю (наприклад, рев'ю змінила
   * стара версія застосунку на тому самому файлі БД, ADR 0005).
   * Усе - одним атомарним кроком у поточній транзакції.
   */
  apply(changes: readonly AggregateChange[]): void;
}

/** Порт довідника аспектів: аспект за ключем або `null`. */
export interface AspectCatalog {
  get(key: string): Aspect | null;
}

/** Залежності фабрики. */
export interface RankingsDeps {
  readonly store: AggregateStore;
  readonly aspects: AspectCatalog;
}

/** Пагінація списку. */
export interface PageRequest {
  readonly limit?: number;
  readonly offset?: number;
}

/** Рядок списку: `avgHalf` - середня оцінка аспекту на шкалі 2-20. */
export interface RankingItem {
  readonly title: Title;
  readonly avgHalf: number;
  readonly ratings: number;
}

/** Сторінка списку за аспектом. */
export interface RankingPage {
  readonly aspect: Aspect;
  readonly items: RankingItem[];
  readonly total: number;
}

/** Те, що повертає фабрика. */
export interface Rankings {
  /** Сторінка списку або `null`, якщо аспекту немає в довіднику. */
  list(aspectKey: string, page?: PageRequest): RankingPage | null;
  /**
   * Опубліковане рев'ю змінилось: `before` - яким воно було, `after` - яким стало;
   * `null` - рев'ю не опубліковане або його немає. Викликається в транзакції зміни рев'ю.
   */
  applyReviewChange(
    before: PublishedReview | null,
    after: PublishedReview | null,
  ): void;
}
