// Межі модулів — docs/architecture.md, ADR 0003, 0004; межі бібліотеки rankings — ADR 0029, 0031.
// Кожен модуль імпортує інші лише через їхній публічний вхід (index.js)
// і лише в дозволеному напрямі; `shared` доступний усім і не імпортує жоден модуль.
import tseslint from "typescript-eslint";

const MODULES = [
  "users",
  "catalog",
  "reviews",
  "rankings",
  "taste",
  "pages",
  "shared",
];

// Від кого залежить модуль (крім `shared`, який доступний усім, окрім себе самого).
const DEPENDS_ON = {
  users: [],
  catalog: [],
  reviews: ["catalog", "users"],
  // `rankings` і `reviews` не імпортують один одного: їх з'єднує src/app.js (ADR 0030).
  rankings: [],
  taste: ["reviews"],
  pages: ["catalog", "users", "reviews", "rankings", "taste"],
  shared: [],
};

// Підключення до БД, яке `taste` не може імпортувати з `shared` (ADR 0004).
const SHARED_DB_EXPORTS = [
  "openDatabase",
  "migrateDatabase",
  "buildIndexes",
  "updateData",
  "createDb",
  "sql",
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Імпорт модуля `name` з іншого модуля: `../name`, `../../name/...` тощо.
const moduleImport = (name) => `^(\\.\\./)+${escape(name)}(/.*)?$`;
// Те саме, але в обхід публічного входу.
const deepImport = (name) => `^(\\.\\./)+${escape(name)}(/(?!index\\.js$).*)?$`;

// Імпорт src/app.js чи src/server.js з файлу модуля: щонайменше два рівні вгору
// (`../../app.js` з кореня модуля, `../../../app.js` з підпапки).
const ENTRY_POINT_IMPORT = `^(\\.\\./){2,}(app|server)\\.js$`;

const NODE_GLOBALS = Object.fromEntries(
  [
    "AbortController",
    "AbortSignal",
    "Buffer",
    "URL",
    "URLSearchParams",
    "clearTimeout",
    "console",
    "fetch",
    "process",
    "setTimeout",
    "structuredClone",
  ].map((name) => [name, "readonly"]),
);

// `node:sqlite` імпортують лише репозиторії й `shared/db` (docs/architecture.md, ADR 0013).
const SQLITE_ALLOWED = (name) =>
  name === "shared"
    ? ["src/modules/shared/db.js"]
    : [`src/modules/${name}/repository.js`];
const SQLITE_IMPORT = {
  name: "node:sqlite",
  message:
    "`node:sqlite` імпортують лише репозиторії й `shared/db` (docs/architecture.md, ADR 0013).",
};

// Бібліотеку rankings імпортують лише src/app.js і модуль `rankings`; `reviews` отримує
// її функцію параметром фабрики (docs/architecture.md, ADR 0030).
const RANKINGS_LIBRARY = "@reviews-journal/rankings";
const LIBRARY_IMPORT = {
  name: RANKINGS_LIBRARY,
  message:
    "Бібліотеку rankings імпортують лише src/app.js і модуль `rankings` (docs/architecture.md, ADR 0030).",
};

function rulesForModule(name) {
  const allowed = name === "shared" ? [] : [...DEPENDS_ON[name], "shared"];
  const forbidden = MODULES.filter((m) => m !== name && !allowed.includes(m));

  const patterns = [
    ...forbidden.map((m) => ({
      regex: moduleImport(m),
      message: `Модуль \`${name}\` не може залежати від \`${m}\` (docs/architecture.md).`,
    })),
    ...allowed.map((m) => ({
      regex: deepImport(m),
      message: `Імпортуй \`${m}\` лише через його публічний вхід \`${m}/index.js\` (ADR 0003).`,
    })),
  ];

  // Точки входу (src/app.js, src/server.js) лежать поза модулями; модулі їх не імпортують.
  patterns.push({
    regex: ENTRY_POINT_IMPORT,
    message:
      "Модуль не імпортує `src/app.js` чи `src/server.js` (docs/architecture.md).",
  });

  const paths = name === "rankings" ? [] : [LIBRARY_IMPORT];
  if (name === "taste") {
    patterns.push({
      regex: `^(\\.\\./)+shared/index\\.js$`,
      importNames: SHARED_DB_EXPORTS,
      message: "`taste` — чиста логіка без доступу до БД (ADR 0004).",
    });
    for (const p of ["fastify", "node:sqlite", "node:http", "node:https"]) {
      paths.push({
        name: p,
        message: "`taste` — чиста логіка без HTTP і БД (ADR 0004).",
      });
    }
    patterns.push({
      regex: "^fastify/",
      message: "`taste` — чиста логіка без HTTP і БД (ADR 0004).",
    });
  }

  const files = [`src/modules/${name}/**/*.js`];
  const sqliteFiles = SQLITE_ALLOWED(name);
  const withoutSqlite = paths.some((p) => p.name === "node:sqlite")
    ? paths
    : [...paths, SQLITE_IMPORT];
  return [
    {
      files,
      ignores: sqliteFiles,
      rules: {
        "no-restricted-imports": ["error", { paths: withoutSqlite, patterns }],
      },
    },
    {
      files: sqliteFiles,
      rules: { "no-restricted-imports": ["error", { paths, patterns }] },
    },
  ];
}

export default [
  // Згенероване Stryker (ADR 0022): звіти й пісочниця з копією проєкту.
  { ignores: ["reports/", ".stryker-tmp/"] },
  // TypeScript — лише в бібліотеці rankings (ADR 0031); типи перевіряє `tsc` у `npm run build`.
  {
    files: ["**/*.ts"],
    languageOptions: { parser: tseslint.parser, sourceType: "module" },
    plugins: { "@typescript-eslint": tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: { "@typescript-eslint/no-unused-vars": "error" },
  },
  // Бібліотека імпортує лише власні файли: ні `node:`, ні src/, ні інших пакетів (ADR 0029).
  {
    files: ["packages/rankings/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\./[\\w-]+(/[\\w-]+)*\\.ts$)",
              message:
                "Бібліотека rankings імпортує лише власні файли (`./<файл>.ts`): ні `node:`, ні src/, ні інших пакетів (ADR 0029).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: NODE_GLOBALS,
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "no-undef": "error",
      "no-unused-vars": "error",
    },
  },
  // src/app.js збирає застосунок: може імпортувати публічний вхід будь-якого модуля
  // (docs/architecture.md).
  {
    files: ["src/app.js"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [SQLITE_IMPORT],
          patterns: [
            {
              regex: `^\\./modules/[^/]+/(?!index\\.js$).+$`,
              message:
                "Імпортуй модуль лише через його публічний вхід `index.js` (ADR 0003).",
            },
            {
              regex: `^\\./server\\.js$`,
              message:
                "`src/app.js` не імпортує точку входу `src/server.js` (docs/architecture.md).",
            },
          ],
        },
      ],
    },
  },
  // src/server.js — точка входу: з коду проєкту імпортує лише src/app.js і публічний вхід
  // `shared` (docs/architecture.md).
  {
    files: ["src/server.js"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [SQLITE_IMPORT],
          patterns: [
            {
              regex: `^\\.(?!/app\\.js$|/modules/shared/index\\.js$)`,
              message:
                "`src/server.js` імпортує з проєкту лише `./app.js` і `./modules/shared/index.js` (docs/architecture.md).",
            },
          ],
        },
      ],
    },
  },
  ...MODULES.flatMap(rulesForModule),
];
