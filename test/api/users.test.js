// Сценарій 1: акаунт (spec, критерії 1–3).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { RESERVED_NAMES } from "../../src/modules/users/index.js";
import {
  api,
  login,
  makeApp,
  registerAndLogin,
  SEED,
  tableRows,
} from "../helpers.js";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

describe("users", () => {
  let ctx;
  before(async () => {
    ctx = await makeApp();
  });
  after(() => ctx.app.close());

  test("критерій 1: реєстрація створює користувача, у сховищі лише хеш пароля", async () => {
    const password = "my-secret-password";
    const res = await api(ctx.app, "POST", "/api/register", {
      body: { name: "dave", password },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body).sort(), ["id", "name"]);
    assert.equal(res.body.name, "dave");

    const row = tableRows(ctx.app, "users").find((u) => u.name === "dave");
    assert.ok(row, "user row exists");
    assert.notEqual(row.password_hash, password);
    assert.ok(!row.password_hash.includes(password));
    assert.ok(
      !JSON.stringify(tableRows(ctx.app, "users")).includes(password),
      "password is not stored anywhere in users",
    );
  });

  test("критерій 2: токен з входу працює, після виходу — 401", async () => {
    const token = await registerAndLogin(ctx.app, "erin");

    assert.equal(
      (await api(ctx.app, "GET", "/api/me/reviews", { token })).status,
      200,
    );
    const created = await api(ctx.app, "POST", "/api/reviews", {
      token,
      body: { title_id: SEED.titles.dune },
    });
    assert.equal(created.status, 201);

    const out = await api(ctx.app, "POST", "/api/logout", { token });
    assert.equal(out.status, 204);

    const again = await api(ctx.app, "GET", "/api/me/reviews", { token });
    assert.equal(again.status, 401);
    assert.equal(again.body.error, "unauthorized");
    assert.equal(
      (await api(ctx.app, "POST", "/api/logout", { token })).status,
      401,
    );
  });

  test("критерій 2: без токена чи з вигаданим токеном — 401", async () => {
    assert.equal((await api(ctx.app, "GET", "/api/me/reviews")).status, 401);
    assert.equal(
      (await api(ctx.app, "GET", "/api/me/reviews", { token: "nope" })).status,
      401,
    );
  });

  test("критерій 2: прострочений токен — 401", async () => {
    const { app, clock } = await makeApp();
    try {
      const token = await login(app, "alice");
      clock.advance(WEEK_MS - 1);
      assert.equal(
        (await api(app, "GET", "/api/me/reviews", { token })).status,
        200,
      );
      clock.advance(1);
      assert.equal(
        (await api(app, "GET", "/api/me/reviews", { token })).status,
        401,
      );
    } finally {
      await app.close();
    }
  });

  test("критерій 2: неправильний пароль чи невідоме ім'я — 401, однаковий для обох випадків", async () => {
    const responses = [];
    for (const body of [
      { name: "alice", password: "wrong" },
      { name: "nobody", password: "whatever" },
    ]) {
      const res = await api(ctx.app, "POST", "/api/login", { body });
      assert.equal(res.status, 401);
      const { bp, ...rest } = res.body;
      assert.ok(bp);
      responses.push(rest);
    }
    assert.deepEqual(responses[0], responses[1]);
    assert.equal(responses[0].error, "unauthorized");
  });

  // spec, розділ 4: список зарезервованих імен.
  const SPEC_RESERVED = [
    "login",
    "logout",
    "register",
    "api",
    "admin",
    "version",
    "health",
    "titles",
    "users",
    "reviews",
    "rankings",
    "settings",
  ];

  test("критерій 3: список зарезервованих імен у коді збігається зі spec", () => {
    assert.deepEqual([...RESERVED_NAMES].sort(), [...SPEC_RESERVED].sort());
  });

  for (const name of SPEC_RESERVED) {
    test(`критерій 3: зарезервоване ім'я "${name}" — 400 name_reserved`, async () => {
      const res = await api(ctx.app, "POST", "/api/register", {
        body: { name, password: "secret-pass" },
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error, "name_reserved");
    });
  }

  test("критерій 3: зарезервоване ім'я в іншому регістрі (Admin) — 400 name_reserved", async () => {
    const res = await api(ctx.app, "POST", "/api/register", {
      body: { name: "Admin", password: "secret-pass" },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "name_reserved");
  });

  test("критерій 3: ім'я, що відрізняється лише регістром (Bob / bob), — 409", async () => {
    const before = tableRows(ctx.app, "users").length;
    const res = await api(ctx.app, "POST", "/api/register", {
      body: { name: "Bob", password: "secret-pass" },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "name_taken");
    assert.equal(tableRows(ctx.app, "users").length, before);
  });

  test("критерій 3: межі пароля — 7 і 129 символів 400, 8 і 128 приймаються", async () => {
    const register = (name, password) =>
      api(ctx.app, "POST", "/api/register", { body: { name, password } });
    const short = await register("pass7", "p".repeat(7));
    assert.equal(short.status, 400);
    assert.equal(short.body.error, "bad_request");
    assert.equal((await register("pass129", "p".repeat(129))).status, 400);
    assert.equal(
      tableRows(ctx.app, "users").some((u) => /^pass(7|129)$/.test(u.name)),
      false,
      "rejected users are not stored",
    );

    for (const [name, length] of [
      ["pass8", 8],
      ["pass128", 128],
    ]) {
      const password = "Ї".repeat(length); // будь-які символи, довжина в символах
      assert.equal((await register(name, password)).status, 201, name);
      assert.ok(await login(ctx.app, name, password), `${name} can log in`);
    }
  });

  test("критерій 3: ім'я поза форматом (2 символи, кирилиця, 21 символ) — 400, межі 3 і 20 приймаються", async () => {
    for (const name of ["ab", "кирило", "a".repeat(21), "with space"]) {
      const res = await api(ctx.app, "POST", "/api/register", {
        body: { name, password: "secret-pass" },
      });
      assert.equal(res.status, 400, name);
      assert.equal(res.body.error, "bad_request");
    }
    for (const name of ["abc", "A1b2C3d4E5f6G7h8I9j0"]) {
      const res = await api(ctx.app, "POST", "/api/register", {
        body: { name, password: "secret-pass" },
      });
      assert.equal(res.status, 201, name);
    }
  });
});
