// Правило відповідності аспекту типу тайтлу (docs/er.md: screen = фільм і серіал).
// Сам довідник аспектів заповнює міграція (migrations/0001-init.sql, ADR 0014);
// сервіс читає його через репозиторій.

/** Чи підходить аспект тайтлу цього типу. */
export function aspectAppliesTo(aspect, titleType) {
  if (aspect.applies_to === "all") return true;
  if (aspect.applies_to === "game") return titleType === "game";
  return titleType === "film" || titleType === "series";
}
