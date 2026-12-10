// Т8: модуль `taste` — чиста логіка профілю смаку (docs/taste-profile.md; ADR 0004),
// без HTTP і сховища. Покриття гілок модуля — 100% (`npm run test:unit`).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  computeTasteProfile,
  createTasteService,
  explain,
  ranks,
  spearman,
} from "../../src/modules/taste/index.js";

const STRONG = "сильно впливає";
const MODERATE = "помірно";
const WEAK = "слабко";
const NONE = "практично не впливає";
const INVERSE =
  "зворотний зв'язок: чим вища оцінка аспекту, тим нижча загальна";
const INSUFFICIENT = "недостатньо даних";

/** Пари одного аспекту з колонок оцінок: `aspectScores[i]` ↔ `overall[i]`. */
const pairs = (aspect, name, aspectScores, overall) =>
  aspectScores.map((aspect_score, i) => ({
    aspect,
    name,
    overall: overall[i],
    aspect_score,
  }));

/** Ряд 2, 3, … довжини n — для прямого зв'язку r = 1. */
const series = (n) => Array.from({ length: n }, (_, i) => 2 + i);

// Набори, де сире r по інший бік порогу, ніж округлене до сотих
// (docs/taste-profile.md: пояснення й порядок — від округленого значення).
const ROUNDING = {
  // сире 0,6957 → 0,70
  up70: [
    [10, 2, 16, 9, 20, 10],
    [3, 2, 18, 10, 12, 13],
  ],
  // сире 0,3971 → 0,40
  up40: [
    [13, 20, 12, 12, 14, 5],
    [8, 18, 18, 4, 17, 15],
  ],
  // сире 0,0953 → 0,10
  up10: [
    [18, 15, 16, 18, 16, 16, 15],
    [16, 5, 20, 13, 18, 15, 16],
  ],
  // сире −0,0964 → −0,10
  downMinus10: [
    [2, 8, 7, 9, 14, 17, 6, 6],
    [20, 7, 20, 11, 6, 5, 3, 4],
  ],
  // сире −0,0031 → 0 (а не −0)
  minusZero: [
    [9, 4, 19, 7, 5, 6, 10, 10, 9, 8],
    [20, 8, 10, 14, 13, 12, 4, 15, 10, 13],
  ],
  // сире рівно 0,7
  exact70: [
    [5, 8, 11, 14, 4],
    [7, 17, 19, 16, 2],
  ],
};

describe("Т8: профіль смаку (docs/taste-profile.md)", () => {
  describe("ранги", () => {
    test("ранги відповідають позиціям входу, не відсортованим значенням", () => {
      assert.deepEqual(ranks([30, 10, 20]), [3, 1, 2]);
      assert.deepEqual(ranks([]), []);
      assert.deepEqual(ranks([7]), [1]);
    });

    test("однакові оцінки отримують середній ранг — на початку, всередині й наприкінці", () => {
      assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
      assert.deepEqual(ranks([5, 5, 5]), [2, 2, 2]);
      assert.deepEqual(ranks([4, 4, 9]), [1.5, 1.5, 3]);
      assert.deepEqual(ranks([9, 1, 9]), [2.5, 1, 2.5]);
      assert.deepEqual(ranks([3, 3, 1, 1, 2]), [4.5, 4.5, 1.5, 1.5, 3]);
    });
  });

  describe("кореляція Спірмена", () => {
    test("прямий і зворотний монотонний зв'язок — ±1 незалежно від відстаней", () => {
      assert.equal(spearman([1, 2, 3], [2, 4, 9]), 1);
      assert.equal(spearman([1, 2, 3], [9, 4, 2]), -1);
    });

    test("значення між −1 і 1 рахується як Пірсон на рангах", () => {
      // Σd² = 4, n = 5: 1 − 6·4 / (5·24) = 0,8
      assert.ok(
        Math.abs(spearman([1, 2, 3, 4, 5], [2, 1, 4, 3, 5]) - 0.8) < 1e-12,
      );
      // ранги x [1, 2,5, 2,5, 4] проти [1, 2, 3, 4]: 4,5 / √22,5
      const tied = spearman([1, 2, 2, 3], [1, 2, 3, 4]);
      assert.ok(Math.abs(tied - 4.5 / Math.sqrt(22.5)) < 1e-12);
    });

    test("симетрична: порядок аргументів не впливає", () => {
      const [x, y] = ROUNDING.up70;
      assert.equal(spearman(x, y), spearman(y, x));
    });

    test("n < 3 — недостатньо даних, n = 3 — вже рахується", () => {
      assert.equal(spearman([], []), null);
      assert.equal(spearman([1], [1]), null);
      assert.equal(spearman([1, 2], [1, 2]), null);
      assert.equal(spearman([1, 2, 3], [1, 2, 3]), 1);
    });

    test("немає розкиду хоча б однієї з оцінок — недостатньо даних", () => {
      assert.equal(spearman([5, 5, 5], [1, 2, 3]), null, "aspect");
      assert.equal(spearman([1, 2, 3], [7, 7, 7]), null, "overall");
      assert.equal(spearman([4, 4, 4], [7, 7, 7]), null, "both");
    });

    test("розкид лише в одній оцінці з кількох — уже розкид", () => {
      // ранги [1,5, 1,5, 3] проти [1, 2, 3]: 1,5 / √3
      const r = spearman([5, 5, 6], [1, 2, 3]);
      assert.ok(Math.abs(r - 1.5 / Math.sqrt(3)) < 1e-12);
      assert.equal(
        spearman([1, 2, 3], [6, 5, 5]),
        spearman([6, 5, 5], [1, 2, 3]),
      );
    });
  });

  describe("пояснення", () => {
    test("кожен поріг — включно з того боку, що в документі", () => {
      assert.equal(explain(1), STRONG);
      assert.equal(explain(0.7), STRONG);
      assert.equal(explain(0.69), MODERATE);
      assert.equal(explain(0.4), MODERATE);
      assert.equal(explain(0.39), WEAK);
      assert.equal(explain(0.1), WEAK);
      assert.equal(explain(0.09), NONE);
      assert.equal(explain(0), NONE);
      assert.equal(explain(-0.09), NONE);
      assert.equal(explain(-0.1), INVERSE);
      assert.equal(explain(-1), INVERSE);
    });
  });

  describe("профіль", () => {
    test("аспекти без жодної пари відсутні; порожній вхід — порожній профіль", () => {
      assert.deepEqual(computeTasteProfile([]), []);
      const profile = computeTasteProfile(
        pairs("plot", "Сюжет", [2, 4, 6], [2, 4, 6]),
      );
      assert.deepEqual(
        profile.map((p) => p.aspect),
        ["plot"],
      );
    });

    test("n < 3 чи без розкиду — «недостатньо даних» без значення й без позначки", () => {
      const profile = computeTasteProfile([
        ...pairs("plot", "Сюжет", [4, 8], [4, 8]),
        ...pairs("acting", "Акторська гра", [5, 5, 5], [5, 6, 7]),
      ]);
      assert.deepEqual(profile, [
        {
          aspect: "acting",
          name: "Акторська гра",
          n: 3,
          r: null,
          small_sample: null,
          explanation: INSUFFICIENT,
        },
        {
          aspect: "plot",
          name: "Сюжет",
          n: 2,
          r: null,
          small_sample: null,
          explanation: INSUFFICIENT,
        },
      ]);
    });

    test("3 ≤ n < 10 — значення з позначкою «мала вибірка»; n ≥ 10 — без позначки", () => {
      for (const [n, small] of [
        [3, true],
        [9, true],
        [10, false],
        [11, false],
      ]) {
        const [row] = computeTasteProfile(
          pairs("plot", "Сюжет", series(n), series(n)),
        );
        assert.deepEqual(
          row,
          {
            aspect: "plot",
            name: "Сюжет",
            n,
            r: 1,
            small_sample: small,
            explanation: STRONG,
          },
          `n = ${n}`,
        );
      }
    });

    test("пари групуються за аспектом, а не за порядком входу", () => {
      const mixed = [
        { aspect: "plot", name: "Сюжет", overall: 2, aspect_score: 2 },
        { aspect: "pacing", name: "Темп", overall: 2, aspect_score: 6 },
        { aspect: "plot", name: "Сюжет", overall: 4, aspect_score: 4 },
        { aspect: "pacing", name: "Темп", overall: 4, aspect_score: 4 },
        { aspect: "plot", name: "Сюжет", overall: 6, aspect_score: 6 },
        { aspect: "pacing", name: "Темп", overall: 6, aspect_score: 2 },
      ];
      assert.deepEqual(
        computeTasteProfile(mixed).map((p) => [p.aspect, p.n, p.r]),
        [
          ["plot", 3, 1],
          ["pacing", 3, -1],
        ],
      );
    });

    test("r округлено до сотих", () => {
      const [row] = computeTasteProfile(
        pairs("plot", "Сюжет", [1, 2, 3, 4, 5], [2, 1, 4, 3, 5]),
      );
      assert.equal(row.r, 0.8);
      const [x, y] = ROUNDING.up70;
      const [rounded] = computeTasteProfile(pairs("plot", "Сюжет", x, y));
      assert.equal(rounded.r, 0.7);
    });

    test("пояснення рахується від округленого r, а не від сирого", () => {
      const cases = [
        ["up70", 0.7, STRONG], // сире 0,6957 — «помірно»
        ["up40", 0.4, MODERATE], // сире 0,3971 — «слабко»
        ["up10", 0.1, WEAK], // сире 0,0953 — «практично не впливає»
        ["downMinus10", -0.1, INVERSE], // сире −0,0964 — «практично не впливає»
      ];
      for (const [key, r, explanation] of cases) {
        const [x, y] = ROUNDING[key];
        const [row] = computeTasteProfile(pairs("plot", "Сюжет", x, y));
        assert.deepEqual([row.r, row.explanation], [r, explanation], key);
      }
    });

    test("значення, що округлюється до нуля з мінусом, — 0, а не −0", () => {
      const [x, y] = ROUNDING.minusZero;
      const [row] = computeTasteProfile(pairs("plot", "Сюжет", x, y));
      assert.ok(Object.is(row.r, 0), `r = ${row.r}`);
      assert.equal(row.explanation, NONE);
      assert.equal(JSON.stringify(row.r), "0");
    });

    test("порядок: за спаданням округленого r; рівні — за назвою; «недостатньо даних» — наприкінці за назвою", () => {
      const input = [
        ...pairs("visuals", "Візуальна складова", [2], [2]),
        ...pairs("pacing", "Темп", [2, 4, 6], [6, 4, 2]),
        // сире 0,6957 і рівно 0,7 після округлення рівні — порядок за назвою
        ...pairs("sound", "Звук і музика", ...ROUNDING.up70),
        ...pairs("acting", "Акторська гра", [5, 5, 5], [5, 6, 7]),
        ...pairs("world", "Світ", ...ROUNDING.exact70),
        ...pairs("plot", "Сюжет", [2, 4, 6], [2, 4, 6]),
        ...pairs("atmosphere", "Атмосфера", [2, 4], [2, 4]),
        ...pairs("humor", "Гумор", [1, 2, 3, 4, 5], [2, 1, 4, 3, 5]),
      ];
      const expected = [
        ["plot", 1],
        ["humor", 0.8],
        ["sound", 0.7],
        ["world", 0.7],
        ["pacing", -1],
        ["acting", null],
        ["atmosphere", null],
        ["visuals", null],
      ];
      const order = (list) =>
        computeTasteProfile(list).map((p) => [p.aspect, p.r]);
      assert.deepEqual(order(input), expected);
      // Порядок не залежить від порядку входу: компаратор бачить кожну пару стану в обох позиціях.
      assert.deepEqual(order([...input].reverse()), expected);
    });

    test("назви порівнюються за українською абеткою, а не за кодами символів — і для «недостатньо даних»", () => {
      // Кодові точки: «Ґ» (U+0490) і «І» (U+0406) не там, де в абетці.
      const profile = computeTasteProfile([
        ...pairs("d", "Дія", [1, 2, 3], [1, 2, 3]),
        ...pairs("g", "Ґанок", [1, 2, 3], [1, 2, 3]),
        ...pairs("i", "Інтрига", [1, 2, 3], [1, 2, 3]),
        ...pairs("v", "Вага", [1, 2, 3], [1, 2, 3]),
        ...pairs("i2", "Іскра", [1, 2], [1, 2]),
        ...pairs("g2", "Ґудзик", [1, 2], [1, 2]),
        ...pairs("d2", "Дим", [1, 2], [1, 2]),
      ]);
      assert.deepEqual(
        profile.map((p) => p.name),
        ["Вага", "Ґанок", "Дія", "Інтрига", "Ґудзик", "Дим", "Іскра"],
      );
    });
  });

  describe("сервіс", () => {
    test("бере пари автора з `reviews` і будує з них профіль", async () => {
      const asked = [];
      const reviews = {
        async tastePairs(authorId) {
          asked.push(authorId);
          return pairs("plot", "Сюжет", [2, 4, 6], [2, 4, 6]);
        },
      };
      const profile = await createTasteService({ reviews }).profileFor(42);
      assert.deepEqual(asked, [42]);
      assert.deepEqual(profile, [
        {
          aspect: "plot",
          name: "Сюжет",
          n: 3,
          r: 1,
          small_sample: true,
          explanation: STRONG,
        },
      ]);
    });
  });
});
