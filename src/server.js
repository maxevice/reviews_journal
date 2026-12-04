import { buildApp } from "./app.js";
import { loadConfig, openDatabase } from "./modules/shared/index.js";

// Точка входу. Будь-яка помилка старту (немає DB_PATH, БД не відкривається,
// SELECT 1 не проходить) завершує процес із кодом 1 (spec, критерій 8; ADR 0005).
try {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  const app = buildApp({ db, seed: config.seed });
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  console.error(`Startup failed: ${err.message}`);
  process.exit(1);
}
