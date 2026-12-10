// Чиста логіка профілю смаку (docs/taste-profile.md; ADR 0004): без HTTP і сховища.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  computeTasteProfile,
  explain,
  ranks,
  spearman,
} from "../../src/modules/taste/index.js";

const pairs = (aspect, name, list) =>
  list.map(([aspect_score, overall]) => ({
    aspect,
    name,
    overall,
    aspect_score,
  }));

describe("taste", () => {
  test("сценарій 9 (docs/taste-profile.md): однакові значення отримують середній ранг", () => {
    assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
    assert.deepEqual(ranks([5, 5, 5]), [2, 2, 2]);
  });

  test("сценарій 9 (docs/taste-profile.md): Спірмен: прямий, зворотний зв'язок, недостатньо даних", () => {
    assert.equal(spearman([1, 2, 3], [2, 4, 9]), 1);
    assert.equal(spearman([1, 2, 3], [9, 4, 2]), -1);
    assert.equal(spearman([1, 2], [1, 2]), null, "n < 3");
    assert.equal(spearman([5, 5, 5], [1, 2, 3]), null, "no spread in aspect");
    assert.equal(spearman([1, 2, 3], [7, 7, 7]), null, "no spread in overall");
  });

  test("сценарій 9 (docs/taste-profile.md): пояснення за порогами", () => {
    assert.equal(explain(0.7), "сильно впливає");
    assert.equal(explain(0.69), "помірно");
    assert.equal(explain(0.4), "помірно");
    assert.equal(explain(0.39), "слабко");
    assert.equal(explain(0.1), "слабко");
    assert.equal(explain(0.09), "практично не впливає");
    assert.equal(explain(-0.09), "практично не впливає");
    assert.match(explain(-0.1), /^зворотний зв'язок/);
  });

  test("сценарій 9 (docs/taste-profile.md): мала вибірка при n < 10, без позначки при n ≥ 10", () => {
    const series = (n) => Array.from({ length: n }, (_, i) => [2 + i, 2 + i]);
    const [nine] = computeTasteProfile(pairs("plot", "Сюжет", series(9)));
    assert.deepEqual([nine.n, nine.r, nine.small_sample], [9, 1, true]);
    const [ten] = computeTasteProfile(pairs("plot", "Сюжет", series(10)));
    assert.deepEqual([ten.n, ten.r, ten.small_sample], [10, 1, false]);
  });

  test("сценарій 9 (docs/taste-profile.md): порядок: за спаданням r, рівні за назвою, «недостатньо даних» наприкінці", () => {
    const profile = computeTasteProfile([
      ...pairs("sound", "Звук і музика", [
        [2, 2],
        [4, 4],
        [6, 6],
      ]),
      ...pairs("plot", "Сюжет", [
        [2, 2],
        [4, 4],
        [6, 6],
      ]),
      ...pairs("pacing", "Темп", [
        [2, 6],
        [4, 4],
        [6, 2],
      ]),
      ...pairs("visuals", "Візуальна складова", [[2, 2]]),
      ...pairs("acting", "Акторська гра", [
        [5, 5],
        [5, 6],
        [5, 7],
      ]),
    ]);
    assert.deepEqual(
      profile.map((p) => [p.aspect, p.r]),
      [
        ["sound", 1],
        ["plot", 1],
        ["pacing", -1],
        ["acting", null],
        ["visuals", null],
      ],
    );
    assert.equal(profile[3].explanation, "недостатньо даних");
  });
});
