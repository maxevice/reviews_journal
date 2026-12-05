// Репозиторій `users` на SQLite (ADR 0013, 0015, 0016). Таблиці: users, sessions (docs/er.md).
import { sql } from "../shared/index.js";

export function createUsersRepository(db) {
  return {
    /** Кількість користувачів. */
    countUsers() {
      return db.get(sql`SELECT COUNT(*) AS count FROM users`).count;
    },

    /** INSERT users; `null`, якщо ім'я вже зайняте (UNIQUE COLLATE NOCASE). */
    insertUser({ name, passwordHash, createdAt }) {
      return db.get(sql`
        INSERT INTO users (name, password_hash, created_at)
        VALUES (${name}, ${passwordHash}, ${createdAt})
        ON CONFLICT (name) DO NOTHING
        RETURNING id, name`);
    },

    /** Користувач з хешем пароля для входу; ім'я без урахування регістру. */
    findUserByName(name) {
      return db.get(sql`
        SELECT id, name, password_hash, created_at FROM users WHERE name = ${name}`);
    },

    insertSession({ userId, tokenHash, createdAt, expiresAt }) {
      return db.run(sql`
        INSERT INTO sessions (user_id, token_hash, created_at, expires_at)
        VALUES (${userId}, ${tokenHash}, ${createdAt}, ${expiresAt})`).changes;
    },

    /** Сесія + користувач за хешем токена, де `expires_at > now` (ADR 0016). */
    findSessionUser(tokenHash, now) {
      return db.get(sql`
        SELECT u.id, u.name
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ${tokenHash} AND s.expires_at > ${now}`);
    },

    deleteSession(tokenHash) {
      return db.run(sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`)
        .changes;
    },
  };
}
