// Довідник аспектів (spec, розділ 4; docs/er.md, таблиця `aspects`): 13 рядків,
// 9 для фільмів і серіалів (all + screen), 10 для ігор (all + game).
// Склад — рішення етапу A, див. ai/stage-a-questions.md.
export const ASPECTS = [
  { key: "plot", name: "Сюжет", applies_to: "all" },
  { key: "characters", name: "Персонажі", applies_to: "all" },
  { key: "visuals", name: "Візуальна складова", applies_to: "all" },
  { key: "sound", name: "Звук і музика", applies_to: "all" },
  { key: "atmosphere", name: "Атмосфера", applies_to: "all" },
  { key: "pacing", name: "Темп", applies_to: "all" },
  { key: "acting", name: "Акторська гра", applies_to: "screen" },
  { key: "directing", name: "Режисура", applies_to: "screen" },
  { key: "dialogue", name: "Діалоги", applies_to: "screen" },
  { key: "gameplay", name: "Геймплей", applies_to: "game" },
  { key: "level_design", name: "Дизайн рівнів", applies_to: "game" },
  { key: "controls", name: "Керування", applies_to: "game" },
  { key: "replayability", name: "Реіграбельність", applies_to: "game" },
];

/** Чи підходить аспект тайтлу цього типу. */
export function aspectAppliesTo(aspect, titleType) {
  if (aspect.applies_to === "all") return true;
  if (aspect.applies_to === "game") return titleType === "game";
  return titleType === "film" || titleType === "series";
}
