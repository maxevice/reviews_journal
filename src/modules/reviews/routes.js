// Маршрути `reviews` (docs/api.md, сценарії 3–6). Тут — межа API: шкала 1–10 ↔ 2–20 (ADR 0010).
import { SCORE_SCHEMA, toHalfPoints } from "../shared/index.js";
import { presentReview } from "./present.js";

export const TEXT_MAX = 10_000;
export const ASPECT_COMMENT_MAX = 2_500;
export const REWATCH_COMMENT_MAX = 1_000;

const nullableText = (maxLength) => ({ type: ["string", "null"], maxLength });

const aspectsSchema = {
  type: "array",
  maxItems: 20,
  items: {
    type: "object",
    required: ["aspect"],
    additionalProperties: false,
    properties: {
      aspect: { type: "string", maxLength: 50 },
      score: SCORE_SCHEMA,
      comment: nullableText(ASPECT_COMMENT_MAX),
    },
  },
};

const idParams = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer", minimum: 1 } },
};

/** Оцінки з шкали API (1–10) у півоцінки; відсутні поля лишаються відсутніми. */
function scoresToHalfPoints(body) {
  const out = { ...body };
  if (Object.hasOwn(out, "score")) out.score = toHalfPoints(out.score);
  if (out.aspects) {
    out.aspects = out.aspects.map((a) =>
      Object.hasOwn(a, "score") ? { ...a, score: toHalfPoints(a.score) } : a,
    );
  }
  return out;
}

export function reviewsRoutes({ service, authenticate }) {
  return async function plugin(app) {
    app.addHook("preHandler", authenticate);

    app.post(
      "/api/reviews",
      {
        schema: {
          body: {
            type: "object",
            required: ["title_id"],
            additionalProperties: false,
            properties: {
              title_id: { type: "integer", minimum: 1 },
              score: SCORE_SCHEMA,
              text: nullableText(TEXT_MAX),
              aspects: aspectsSchema,
            },
          },
        },
      },
      async (request, reply) => {
        const review = await service.create(scoresToHalfPoints(request.body));
        return reply.status(201).send(presentReview(review));
      },
    );

    app.get("/api/me/reviews", async () => ({
      reviews: (await service.listMine()).map((r) => presentReview(r)),
    }));

    app.post(
      "/api/reviews/:id/publish",
      { schema: { params: idParams } },
      async (request) =>
        presentReview(await service.publish(request.params.id)),
    );

    app.patch(
      "/api/reviews/:id",
      {
        schema: {
          params: idParams,
          body: {
            type: "object",
            additionalProperties: false,
            properties: {
              score: SCORE_SCHEMA,
              text: nullableText(TEXT_MAX),
              rewatch: { type: "boolean" },
              rewatch_comment: nullableText(REWATCH_COMMENT_MAX),
              aspects: aspectsSchema,
            },
          },
        },
      },
      async (request) =>
        presentReview(
          await service.update(
            request.params.id,
            scoresToHalfPoints(request.body ?? {}),
          ),
        ),
    );

    app.delete(
      "/api/reviews/:id",
      { schema: { params: idParams } },
      async (request, reply) => {
        await service.remove(request.params.id);
        return reply.status(204).send();
      },
    );
  };
}
