// Сервіс `users`: реєстрація, вхід, вихід, перевірка токена (spec, сценарій 1).
import {
  createHash,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import {
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from "../shared/index.js";

const scrypt = promisify(scryptCb);

export const RESERVED_NAMES = [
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
  "me",
];

export const NAME_PATTERN = "^[A-Za-z0-9]{3,20}$";
// spec, розділ 4: пароль 8–128 символів, будь-які; токен живе 7 днів без продовження.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const KEY_LENGTH = 64;

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function verifyPassword(password, stored) {
  const [scheme, salt, expected] = stored.split("$");
  if (scheme !== "scrypt") return false;
  const key = await scrypt(password, Buffer.from(salt, "base64"), KEY_LENGTH);
  return timingSafeEqual(key, Buffer.from(expected, "base64"));
}

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

// Хеш-заглушка, щоб вхід з неіснуючим іменем тривав стільки ж, скільки з неправильним паролем.
const DUMMY_HASH = await hashPassword("dummy-password");

export function createUsersService({ repo, clock }) {
  return {
    /** Кількість користувачів (перевірка порожньої БД перед початковими даними). */
    async count() {
      return repo.countUsers();
    },

    async register({ name, password }) {
      if (RESERVED_NAMES.includes(name.toLowerCase())) {
        throw new ValidationError(
          `Name "${name}" is reserved`,
          "name_reserved",
        );
      }
      const passwordHash = await hashPassword(password);
      const user = await repo.insertUser({
        name,
        passwordHash,
        createdAt: clock.now().toISOString(),
      });
      if (!user) {
        throw new ConflictError(
          `Name "${name}" is already taken`,
          "name_taken",
        );
      }
      return user;
    },

    async login({ name, password }) {
      const user = await repo.findUserByName(name);
      const ok = await verifyPassword(
        password,
        user?.password_hash ?? DUMMY_HASH,
      );
      if (!user || !ok) throw new UnauthorizedError("Invalid name or password");
      const token = randomBytes(32).toString("base64url");
      const now = clock.now();
      const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
      await repo.insertSession({
        userId: user.id,
        tokenHash: hashToken(token),
        createdAt: now.toISOString(),
        expiresAt,
      });
      return { token, expires_at: expiresAt };
    },

    async logout(token) {
      await repo.deleteSession(hashToken(token));
    },

    /** Користувач за токеном або `null` (недійсний, прострочений, після виходу). */
    async authenticate(token) {
      return repo.findSessionUser(hashToken(token), clock.now().toISOString());
    },

    /** Публічні дані користувача за іменем (без урахування регістру) або `null`. */
    async findByName(name) {
      const user = await repo.findUserByName(name);
      return user ? { id: user.id, name: user.name } : null;
    },
  };
}
