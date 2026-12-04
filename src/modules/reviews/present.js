// Рев'ю для відповіді API: оцінки переводяться на шкалу 1–10 (ADR 0010).
import { fromHalfPoints } from "../shared/index.js";

export function presentReview(r, { aspects = true, title = true } = {}) {
  const out = {
    id: r.id,
    author: r.author_name,
    ...(title ? { title: r.title } : {}),
    status: r.status,
    score: fromHalfPoints(r.score),
    text: r.text,
    rewatch: r.rewatch,
    rewatch_comment: r.rewatch_comment,
    created_at: r.created_at,
    updated_at: r.updated_at,
    published_at: r.published_at,
  };
  if (aspects) {
    out.aspects = r.aspects.map((a) => ({
      aspect: a.aspect,
      name: a.name,
      score: fromHalfPoints(a.score),
      comment: a.comment,
    }));
  }
  return out;
}
