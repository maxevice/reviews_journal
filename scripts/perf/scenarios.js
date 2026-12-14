// Сценарії навантаження Н1–Н4 (spec, розділ 5) для autocannon (ADR 0027).
// Частина сценарію — один екземпляр autocannon: кількість з'єднань і запити. Кожен запит
// записує в контекст з'єднання `endpoint`, за яким відповідь потрапляє в рядок звіту.
import {
  applies,
  createRandom,
  LOAD_PASSWORD,
  randomInt,
  titleType,
  userName,
} from "./dataset.js";

/** Ендпоінти звіту: ключ → підпис (docs/api.md). */
export const ENDPOINTS = {
  title: "GET /api/titles/:id",
  profile: "GET /api/users/:name",
  ranking: "GET /api/rankings/:aspect",
  draft: "POST /api/reviews",
  edit: "PATCH /api/reviews/:id",
  publish: "POST /api/reviews/:id/publish",
  own: "GET /api/me/reviews",
  login: "POST /api/login",
};

const READ_MIX = [
  ["title", 0.5],
  ["profile", 0.3],
  ["ranking", 0.2],
];
const READ_CONNECTIONS = 20;
const AUTHOR_CONNECTIONS = 5;
const LOGIN_CONNECTIONS = 5;
const ENDPOINT_CONNECTIONS = 10;
const RANKING_PAGE = 20; // limit за замовчуванням (docs/api.md)
const JSON_HEADERS = { "content-type": "application/json" };

/** Оцінка на шкалі API: 1–10 з кроком 0,5. */
const apiScore = (random) => (2 + randomInt(random, 19)) / 2;

/** Анонімне читання; `only` — один ендпоінт (Н4), інакше суміш 50/30/20 (Н1). */
function readRequest(meta, random, only) {
  const { users, titles } = meta.volume;
  const applicable = {
    all: titles,
    screen: meta.titlesByType.film + meta.titlesByType.series,
    game: meta.titlesByType.game,
  };
  function pick() {
    if (only) return only;
    const r = random();
    let acc = 0;
    for (const [endpoint, share] of READ_MIX) {
      acc += share;
      if (r < acc) return endpoint;
    }
    return READ_MIX.at(-1)[0];
  }
  return {
    method: "GET",
    setupRequest(req, context) {
      const endpoint = pick();
      context.endpoint = endpoint;
      let path;
      if (endpoint === "title") {
        path = `/api/titles/${1 + randomInt(random, titles)}`;
      } else if (endpoint === "profile") {
        path = `/api/users/${userName(randomInt(random, users))}`;
      } else {
        const aspect = meta.aspects[randomInt(random, meta.aspects.length)];
        const pages = Math.max(
          1,
          Math.floor(applicable[aspect.applies_to] / RANKING_PAGE),
        );
        path = `/api/rankings/${aspect.key}?offset=${randomInt(random, pages) * RANKING_PAGE}`;
      }
      return { ...req, path };
    },
  };
}

function loginRequest(meta, random) {
  return {
    method: "POST",
    setupRequest(req, context) {
      context.endpoint = "login";
      const name = userName(randomInt(random, meta.volume.users));
      return {
        ...req,
        path: "/api/login",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name, password: LOAD_PASSWORD }),
      };
    },
  };
}

/**
 * Автор: входить один раз до прогріву (spec, Н2) і читає свої рев'ю, щоб нові чернетки
 * не впиралися в UNIQUE (автор, тайтл). Стан живе між прогрівом і виміром.
 */
function createAuthor(meta, index, count, random) {
  const step = Math.max(1, Math.floor(meta.volume.users / count));
  const author = {
    name: userName((index * step) % meta.volume.users),
    token: null,
    reviewIds: [],
    reviewed: new Set(),
    next: 0,
  };
  author.setup = async (url) => {
    const login = await fetch(`${url}/api/login`, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ name: author.name, password: LOAD_PASSWORD }),
    });
    if (!login.ok) throw new Error(`login ${author.name}: ${login.status}`);
    author.token = (await login.json()).token;
    const own = await fetch(`${url}/api/me/reviews`, {
      headers: { authorization: `Bearer ${author.token}` },
    });
    const { reviews } = await own.json();
    // Чернетки першими: публікація окремо (Н4) спершу справді публікує.
    reviews.sort(
      (a, b) => (a.status === "draft" ? 0 : 1) - (b.status === "draft" ? 0 : 1),
    );
    author.reviewIds = reviews.map((r) => r.id);
    for (const r of reviews) author.reviewed.add(r.title.id);
  };
  author.headers = (extra = {}) => ({
    authorization: `Bearer ${author.token}`,
    ...extra,
  });
  /** Тайтл, на який у автора ще немає рев'ю. */
  author.newTitle = () => {
    // Тайтли скінчилися (лише на крихітній БД тестів): повтор дасть 409, і він
    // потрапить у помилки звіту, а не зупинить прогін.
    if (author.reviewed.size >= meta.volume.titles) {
      return 1 + randomInt(random, meta.volume.titles);
    }
    for (;;) {
      const id = 1 + randomInt(random, meta.volume.titles);
      if (!author.reviewed.has(id)) {
        author.reviewed.add(id);
        return id;
      }
    }
  };
  author.nextOwn = () => {
    const id = author.reviewIds[author.next % author.reviewIds.length];
    author.next += 1;
    return id ?? 0;
  };
  return author;
}

function draftBody(meta, random, titleId) {
  const type = titleType(titleId);
  const aspects = meta.aspects
    .filter((a) => applies(a.applies_to, type))
    .filter(() => random() < 0.7)
    .map((a) => ({ aspect: a.key, score: apiScore(random) }));
  return JSON.stringify({
    title_id: titleId,
    score: apiScore(random),
    text: "Load test draft",
    aspects,
  });
}

const editBody = (random) =>
  JSON.stringify({
    text: "Load test edit",
    aspects: [{ aspect: "plot", score: apiScore(random) }],
  });

function draftRequest(meta, random, author, onCreated) {
  return {
    method: "POST",
    setupRequest(req, context) {
      context.endpoint = "draft";
      return {
        ...req,
        path: "/api/reviews",
        headers: author.headers(JSON_HEADERS),
        body: draftBody(meta, random, author.newTitle()),
      };
    },
    onResponse(status, body, context) {
      if (status === 201) {
        const { id } = JSON.parse(body);
        context.reviewId = id;
        onCreated?.(id);
      }
    },
  };
}

function editRequest(random, author, reviewId) {
  return {
    method: "PATCH",
    setupRequest(req, context) {
      context.endpoint = "edit";
      return {
        ...req,
        path: `/api/reviews/${reviewId(context)}`,
        headers: author.headers(JSON_HEADERS),
        body: editBody(random),
      };
    },
  };
}

function publishRequest(author, reviewId) {
  return {
    method: "POST",
    setupRequest(req, context) {
      context.endpoint = "publish";
      return {
        ...req,
        path: `/api/reviews/${reviewId(context)}/publish`,
        headers: author.headers(),
      };
    },
  };
}

function ownRequest(author) {
  return {
    method: "GET",
    setupRequest(req, context) {
      context.endpoint = "own";
      return { ...req, path: "/api/me/reviews", headers: author.headers() };
    },
  };
}

/** Коло автора (Н2): чернетка → редагування → публікація → власні рев'ю. */
function cyclePart(meta, index, count, seed) {
  const random = createRandom(seed);
  const author = createAuthor(meta, index, count, random);
  const created = (context) => context.reviewId ?? 0;
  return {
    connections: 1,
    setup: author.setup,
    requests: [
      draftRequest(meta, random, author),
      editRequest(random, author, created),
      publishRequest(author, created),
      ownRequest(author),
    ],
  };
}

/** Один ендпоінт автора окремо (Н4): кожне з'єднання — свій автор. */
function authorEndpointPart(meta, endpoint, index, count, seed) {
  const random = createRandom(seed);
  const author = createAuthor(meta, index, count, random);
  const own = () => author.nextOwn();
  const request = {
    draft: () => draftRequest(meta, random, author),
    edit: () => editRequest(random, author, own),
    publish: () => publishRequest(author, own),
    own: () => ownRequest(author),
  }[endpoint]();
  return { connections: 1, setup: author.setup, requests: [request] };
}

const readPart = (meta, connections, seed, only) => ({
  connections,
  requests: [readRequest(meta, createRandom(seed), only)],
});

const loginPart = (meta, connections, seed) => ({
  connections,
  requests: [loginRequest(meta, createRandom(seed))],
});

function authorParts(meta) {
  return [
    ...Array.from({ length: AUTHOR_CONNECTIONS }, (_, i) =>
      cyclePart(meta, i, AUTHOR_CONNECTIONS, 200 + i),
    ),
    loginPart(meta, LOGIN_CONNECTIONS, 300),
  ];
}

/**
 * Сценарії: кожен — список груп; група — окремий процес сервера на кожен повтор.
 * У Н4 кожен ендпоінт — своя група (spec: «кожен ендпоінт сам»).
 * `parts(meta)` створює частини заново на кожен повтор: свіжа БД — нові сесії й стан.
 */
export const SCENARIOS = {
  read: {
    title: "Н1. Читання",
    groups: [
      {
        name: "read",
        parts: (meta) => [readPart(meta, READ_CONNECTIONS, 100)],
      },
    ],
  },
  author: {
    title: "Н2. Робота автора",
    groups: [{ name: "author", parts: authorParts }],
  },
  mixed: {
    title: "Н3. Типовий день",
    groups: [
      {
        name: "mixed",
        parts: (meta) => [
          readPart(meta, READ_CONNECTIONS, 100),
          ...authorParts(meta),
        ],
      },
    ],
  },
  endpoints: {
    title: "Н4. Окремі ендпоінти",
    perEndpoint: true,
    groups: Object.keys(ENDPOINTS).map((endpoint) => ({
      name: endpoint,
      parts(meta) {
        if (["title", "profile", "ranking"].includes(endpoint)) {
          return [readPart(meta, ENDPOINT_CONNECTIONS, 100, endpoint)];
        }
        if (endpoint === "login") {
          return [loginPart(meta, ENDPOINT_CONNECTIONS, 300)];
        }
        return Array.from({ length: ENDPOINT_CONNECTIONS }, (_, i) =>
          authorEndpointPart(meta, endpoint, i, ENDPOINT_CONNECTIONS, 400 + i),
        );
      },
    })),
  },
};

export const SCENARIO_NAMES = Object.keys(SCENARIOS);
