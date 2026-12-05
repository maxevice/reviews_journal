// Маршрути `catalog` (docs/api.md, сценарій 2).
import { presentTitle, TITLE_TYPES } from "./service.js";

export function catalogRoutes({ service, authenticate }) {
  return async function plugin(app) {
    app.get(
      "/api/catalog/search",
      {
        preHandler: authenticate,
        schema: {
          querystring: {
            type: "object",
            required: ["q"],
            additionalProperties: false,
            properties: {
              q: { type: "string", minLength: 1, maxLength: 200 },
              type: { type: "string", enum: TITLE_TYPES },
            },
          },
        },
      },
      async (request) => ({
        results: await service.search(request.query.q, request.query.type),
      }),
    );

    app.post(
      "/api/titles/import",
      {
        preHandler: authenticate,
        schema: {
          body: {
            type: "object",
            required: ["source", "external_id"],
            additionalProperties: false,
            properties: {
              source: { type: "string", minLength: 1, maxLength: 50 },
              external_id: { type: "string", minLength: 1, maxLength: 200 },
            },
          },
        },
      },
      async (request, reply) => {
        const { title, created } = await service.importTitle(request.body);
        return reply.status(created ? 201 : 200).send(presentTitle(title));
      },
    );
  };
}
