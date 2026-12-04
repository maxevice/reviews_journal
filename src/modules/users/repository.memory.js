// Репозиторій `users` у пам'яті (етап A). Таблиці: users, sessions (docs/er.md).
// Етап B замінює цей файл реалізацією на SQLite з тим самим інтерфейсом.

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase(); // COLLATE NOCASE

export function createUsersMemoryRepository(db) {
  return {
    /** SELECT COUNT(*) FROM users. */
    countUsers() {
      return db.exec("SELECT COUNT(*) FROM users", (t) => ({
        count: t.get("users").size,
      })).count;
    },

    /** INSERT users; `null`, якщо ім'я вже зайняте (UNIQUE NOCASE). */
    insertUser({ name, passwordHash, createdAt }) {
      return db.exec("INSERT INTO users", (t) => {
        const users = t.get("users");
        for (const u of users.values()) if (sameName(u.name, name)) return null;
        const id = t.nextId("users");
        users.set(id, {
          id,
          name,
          password_hash: passwordHash,
          created_at: createdAt,
        });
        return { id, name };
      });
    },

    /** Користувач з хешем пароля для входу. */
    findUserByName(name) {
      return db.exec("SELECT users WHERE name = ?", (t) => {
        for (const u of t.get("users").values()) {
          if (sameName(u.name, name)) return u;
        }
        return null;
      });
    },

    insertSession({ userId, tokenHash, createdAt, expiresAt }) {
      return db.exec("INSERT INTO sessions", (t) => {
        const id = t.nextId("sessions");
        t.get("sessions").set(id, {
          id,
          user_id: userId,
          token_hash: tokenHash,
          created_at: createdAt,
          expires_at: expiresAt,
        });
        return 1;
      });
    },

    /** Сесія + користувач за хешем токена, де `expires_at > now`. */
    findSessionUser(tokenHash, now) {
      return db.exec(
        "SELECT sessions JOIN users WHERE token_hash = ? AND expires_at > ?",
        (t) => {
          for (const s of t.get("sessions").values()) {
            if (s.token_hash === tokenHash && s.expires_at > now) {
              const u = t.get("users").get(s.user_id);
              return u ? { id: u.id, name: u.name } : null;
            }
          }
          return null;
        },
      );
    },

    deleteSession(tokenHash) {
      return db.exec("DELETE FROM sessions WHERE token_hash = ?", (t) => {
        const sessions = t.get("sessions");
        for (const [id, s] of sessions) {
          if (s.token_hash === tokenHash) {
            sessions.delete(id);
            return 1;
          }
        }
        return 0;
      });
    },
  };
}
