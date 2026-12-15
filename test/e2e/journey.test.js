// Т10: повний шлях користувача через HTTP на `src/server.js`, запущеному окремим процесом
// на файлі БД: від реєстрації до виходу (сценарії 1–9, docs/spec-task-2.md), потім
// перезапуск на тому самому файлі — дані лишаються, міграції вдруге не застосовуються.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, test } from "node:test";
import { listeningUrl, logLines, startServer, withTimeout } from "./server.js";

let dir;
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "reviews-journal-e2e-"));
});
after(async () => {
  // Якщо --test-name-pattern відфільтрував усі тести файлу, before не виконувався.
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** HTTP-клієнт одного запущеного сервера: `{ status, body }`. */
function client(url) {
  return async (method, route, { token, body } = {}) => {
    const res = await fetch(`${url}${route}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

/** Перевіряє статус і повертає тіло; у повідомленні — тіло відповіді. */
async function expect(status, pending) {
  const res = await pending;
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}

const migrationsLogged = (server) =>
  logLines(server).filter((l) => l.msg === "database migrated");

describe("Т10: E2E", () => {
  test("Т10: від реєстрації до виходу; після перезапуску дані лишаються, міграції не повторюються", async () => {
    const file = path.join(dir, "journey.sqlite");
    const env = { DB_PATH: file, PORT: "0", LOG_LEVEL: "info" };
    const password = "eve-secret-1";

    // ---- Перший запуск: порожній файл, без початкових даних (Т7).
    const first = startServer(env);
    let saved;
    try {
      const call = client(await listeningUrl(first));
      assert.deepEqual(await expect(200, call("GET", "/health")), {
        status: "ok",
      });
      assert.deepEqual(
        migrationsLogged(first).map((l) => l.migrations),
        [["0001-init.sql", "0002-ranking-aggregates.sql"]],
      );

      // Сценарій 1: акаунт.
      const user = await expect(
        201,
        call("POST", "/api/register", { body: { name: "eve", password } }),
      );
      assert.equal(user.name, "eve");
      const { token } = await expect(
        200,
        call("POST", "/api/login", { body: { name: "eve", password } }),
      );
      assert.ok(token);

      // Сценарій 2: пошук у джерелі й копія в каталозі.
      const search = await expect(
        200,
        call("GET", "/api/catalog/search?q=dune", { token }),
      );
      assert.ok(
        search.results.some((r) => r.external_id === "film-dune-1984"),
        JSON.stringify(search),
      );
      const importTitle = (external_id) =>
        expect(
          201,
          call("POST", "/api/titles/import", {
            token,
            body: { source: "static", external_id },
          }),
        );
      const dune = await importTitle("film-dune-1984");
      const severance = await importTitle("series-severance-2022");
      const arrival = await importTitle("film-arrival-2016");
      assert.deepEqual(
        [dune.name, dune.year, dune.type],
        ["Dune", 1984, "film"],
      );

      // Сценарій 3: чернетка з аспектами, видна лише автору.
      const draft = await expect(
        201,
        call("POST", "/api/reviews", {
          token,
          body: {
            title_id: dune.id,
            text: "Дивний, але цікавий",
            aspects: [
              { aspect: "plot", score: 5, comment: "Заплутано" },
              { aspect: "acting", score: 7 },
            ],
          },
        }),
      );
      assert.equal(draft.status, "draft");
      const hidden = await expect(200, call("GET", `/api/titles/${dune.id}`));
      assert.deepEqual(hidden.reviews, []);

      // Сценарії 4–5: публікація лише з оцінкою.
      const noScore = await expect(
        400,
        call("POST", `/api/reviews/${draft.id}/publish`, { token }),
      );
      assert.equal(noScore.error, "score_required");
      await expect(
        200,
        call("PATCH", `/api/reviews/${draft.id}`, {
          token,
          body: { score: 6 },
        }),
      );
      const published = await expect(
        200,
        call("POST", `/api/reviews/${draft.id}/publish`, { token }),
      );
      assert.equal(published.status, "published");
      assert.ok(published.published_at);

      for (const [title, score, plot] of [
        [severance, 8, 7],
        [arrival, 9, 10],
      ]) {
        const review = await expect(
          201,
          call("POST", "/api/reviews", {
            token,
            body: {
              title_id: title.id,
              score,
              aspects: [{ aspect: "plot", score: plot }],
            },
          }),
        );
        await expect(
          200,
          call("POST", `/api/reviews/${review.id}/publish`, { token }),
        );
      }

      // Сценарій 7: сторінка тайтлу.
      const page = await expect(200, call("GET", `/api/titles/${dune.id}`));
      assert.equal(page.title.id, dune.id);
      assert.equal(page.reviews.length, 1);
      const [onPage] = page.reviews;
      assert.deepEqual(
        [onPage.author, onPage.status, onPage.score, onPage.text],
        ["eve", "published", 6, "Дивний, але цікавий"],
      );
      assert.deepEqual(
        onPage.aspects.map((a) => [a.aspect, a.score, a.comment]),
        [
          ["acting", 7, null],
          ["plot", 5, "Заплутано"],
        ],
      );

      // Сценарій 8: список за аспектом.
      const ranking = await expect(200, call("GET", "/api/rankings/plot"));
      assert.deepEqual(ranking.aspect, { key: "plot", name: "Сюжет" });
      assert.equal(ranking.total, 3);
      assert.deepEqual(
        ranking.items.map((i) => [i.title.name, i.average, i.ratings]),
        [
          ["Arrival", 10, 1],
          ["Severance", 7, 1],
          ["Dune", 5, 1],
        ],
      );

      // Сценарій 9: профіль і профіль смаку.
      const profile = await expect(200, call("GET", "/api/users/eve"));
      assert.deepEqual(profile.user, { name: "eve" });
      assert.deepEqual(
        profile.reviews.map((r) => r.title.name),
        ["Arrival", "Severance", "Dune"],
      );
      assert.ok(profile.reviews.every((r) => !("aspects" in r)));
      assert.deepEqual(profile.taste, [
        {
          aspect: "plot",
          name: "Сюжет",
          n: 3,
          r: 1,
          small_sample: true,
          explanation: "сильно впливає",
        },
        {
          aspect: "acting",
          name: "Акторська гра",
          n: 1,
          r: null,
          small_sample: null,
          explanation: "недостатньо даних",
        },
      ]);

      // Сценарій 1: вихід робить токен недійсним.
      await expect(200, call("GET", "/api/me/reviews", { token }));
      await expect(204, call("POST", "/api/logout", { token }));
      await expect(401, call("GET", "/api/me/reviews", { token }));

      saved = { token, dune, page, ranking, profile };
    } finally {
      await first.stop();
    }

    // ---- Перезапуск на тому самому файлі.
    const second = startServer(env);
    try {
      const call = client(await listeningUrl(second));
      assert.deepEqual(migrationsLogged(second), []);

      assert.deepEqual(
        await expect(200, call("GET", `/api/titles/${saved.dune.id}`)),
        saved.page,
      );
      assert.deepEqual(
        await expect(200, call("GET", "/api/rankings/plot")),
        saved.ranking,
      );
      assert.deepEqual(
        await expect(200, call("GET", "/api/users/eve")),
        saved.profile,
      );
      // Вихід теж зберігся; пароль — той самий.
      await expect(401, call("GET", "/api/me/reviews", { token: saved.token }));
      const { token } = await expect(
        200,
        call("POST", "/api/login", { body: { name: "eve", password } }),
      );
      const mine = await expect(200, call("GET", "/api/me/reviews", { token }));
      assert.equal(mine.reviews.length, 3);
    } finally {
      await second.stop();
    }

    const db = new DatabaseSync(file);
    try {
      assert.equal(db.prepare("PRAGMA user_version").get().user_version, 2);
    } finally {
      db.close();
    }
  });

  test("Т10: сервер на файлі зі схемою, новішою за код, завершується з кодом 1", async () => {
    const file = path.join(dir, "newer.sqlite");
    const db = new DatabaseSync(file);
    db.exec("PRAGMA user_version = 99");
    db.close();

    const server = startServer({ DB_PATH: file, PORT: "0" });
    const code = await withTimeout(
      server.exited,
      "server to exit",
      server.output,
    );
    assert.equal(code, 1, server.output());
    assert.match(server.output(), /Startup failed: .*newer than the code/);
  });
});
