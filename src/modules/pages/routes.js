// Маршрути `pages` (docs/api.md, сценарії 7–9), анонімні.
import { presentTitle } from "../catalog/index.js";
import { DEFAULT_LIMIT, MAX_LIMIT } from "../rankings/index.js";
import { presentReview } from "../reviews/index.js";
import { averageFromHalfPoints } from "../shared/index.js";

export function pagesRoutes({ service }) {
  return async function plugin(app) {
    app.get(
      "/api/titles/:id",
      {
        schema: {
          params: {
            type: "object",
            required: ["id"],
            properties: { id: { type: "integer", minimum: 1 } },
          },
        },
      },
      async (request) => {
        const page = await service.titlePage(request.params.id);
        return {
          title: presentTitle(page.title),
          reviews: page.reviews.map((r) => presentReview(r, { title: false })),
        };
      },
    );

    app.get(
      "/api/rankings/:aspect",
      {
        schema: {
          params: {
            type: "object",
            required: ["aspect"],
            properties: { aspect: { type: "string", maxLength: 50 } },
          },
          querystring: {
            type: "object",
            additionalProperties: false,
            properties: {
              limit: {
                type: "integer",
                minimum: 1,
                maximum: MAX_LIMIT,
                default: DEFAULT_LIMIT,
              },
              offset: { type: "integer", minimum: 0, default: 0 },
            },
          },
        },
      },
      async (request) => {
        const { limit, offset } = request.query;
        const page = await service.rankingPage(request.params.aspect, {
          limit,
          offset,
        });
        return {
          aspect: { key: page.aspect.key, name: page.aspect.name },
          items: page.items.map((i) => ({
            title: i.title,
            average: averageFromHalfPoints(i.avg_half),
            ratings: i.ratings,
          })),
          total: page.total,
          limit,
          offset,
        };
      },
    );

    app.get(
      "/api/users/:name",
      {
        schema: {
          params: {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string", maxLength: 20 } },
          },
        },
      },
      async (request) => {
        const page = await service.profilePage(request.params.name);
        return {
          user: { name: page.user.name },
          reviews: page.reviews.map((r) =>
            presentReview(r, { aspects: false }),
          ),
          taste: page.taste,
        };
      },
    );
  };
}
