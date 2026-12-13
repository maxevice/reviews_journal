// Вхід для користувача, чий хеш пароля записано не у форматі `scrypt$<сіль>$<хеш>`
// (ADR 0016) — наприклад, іншою версією застосунку. Через API такого хешу не створити,
// тож рядок пишеться у файл БД напряму. Неправильні облікові дані — 401 (критерій 2).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../../src/app.js";
import {
  migrateDatabase,
  openDatabase,
} from "../../src/modules/shared/index.js";
import { api } from "../helpers.js";
import { openMigratedFile, useTempDir } from "./temp-db.js";

const temp = useTempDir("users");

describe("users", () => {
  test("критерій 2: хеш пароля іншої схеми — вхід 401 з будь-яким паролем, сесії немає", async () => {
    const file = temp.file("foreign-hash.sqlite");
    const database = openDatabase(file);
    migrateDatabase(database);
    database.exec(`
      INSERT INTO users (name, password_hash, created_at)
      VALUES ('legacy', 'bcrypt$c2FsdA==$aGFzaA==', '2026-01-01T00:00:00.000Z')`);
    database.close();

    const storage = await openMigratedFile(file);
    const app = buildApp({ db: storage, logger: false });
    await app.ready();
    try {
      for (const password of ["secret-pass", "hash", ""]) {
        const res = await api(app, "POST", "/api/login", {
          body: { name: "legacy", password },
        });
        assert.equal(res.status, 401, JSON.stringify(password));
        assert.equal(res.body.error, "unauthorized");
      }
      assert.deepEqual(storage.rows("sessions"), []);
    } finally {
      await app.close();
    }
  });
});
