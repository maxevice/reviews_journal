// Маршрути `users` (docs/api.md, сценарій 1) і перевірка токена для інших модулів.
import { ctx, UnauthorizedError } from "../shared/index.js";
import {
  NAME_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "./service.js";

const credentials = {
  type: "object",
  required: ["name", "password"],
  additionalProperties: false,
  properties: {
    name: { type: "string", pattern: NAME_PATTERN },
    password: {
      type: "string",
      minLength: PASSWORD_MIN_LENGTH,
      maxLength: PASSWORD_MAX_LENGTH,
    },
  },
};

function bearerToken(request) {
  const header = request.headers.authorization;
  const match = typeof header === "string" && /^Bearer (\S+)$/.exec(header);
  return match ? match[1] : null;
}

/** preHandler «з токеном»: кладе користувача в контекст запиту, інакше 401. */
export function createAuthenticate(service) {
  return async function authenticate(request) {
    const token = bearerToken(request);
    const user = token ? await service.authenticate(token) : null;
    if (!user) throw new UnauthorizedError();
    ctx().user = user;
  };
}

export function usersRoutes({ service, authenticate }) {
  return async function plugin(app) {
    app.post(
      "/api/register",
      { schema: { body: credentials } },
      async (request, reply) => {
        const user = await service.register(request.body);
        return reply.status(201).send(user);
      },
    );

    app.post(
      "/api/login",
      {
        schema: {
          body: {
            ...credentials,
            properties: {
              ...credentials.properties,
              name: { type: "string", maxLength: 20 },
              // Мінімум на вході не перевіряється: неправильний пароль — 401, а не 400.
              password: { type: "string", maxLength: PASSWORD_MAX_LENGTH },
            },
          },
        },
      },
      async (request) => service.login(request.body),
    );

    app.post(
      "/api/logout",
      { preHandler: authenticate },
      async (request, reply) => {
        await service.logout(bearerToken(request));
        return reply.status(204).send();
      },
    );
  };
}
