import { buildApp } from "./app.js";
import {
  createDb,
  ctx,
  loadConfig,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
} from "./modules/shared/index.js";

// Точка входу. Будь-яка помилка старту (немає DB_PATH, БД не відкривається,
// SELECT 1 не проходить, міграція падає, схема новіша за код) завершує процес
// із кодом 1 (docs/architecture.md; ADR 0005, 0014).
try {
  const config = loadConfig();
  const database = openDatabase(config.dbPath);
  const app = buildApp({
    db: createDb(database),
    logger: { level: config.logLevel },
    seed: config.seed,
    sha: config.sha,
  });
  // Міграції — до прийому запитів, зі своїм bp `startup-<uuid>` (ADR 0012, 0014).
  runInProcessContext("startup", app.log, () => {
    const applied = migrateDatabase(database);
    if (applied.length > 0) {
      ctx().log.info({ migrations: applied }, "database migrated");
    }
  });
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  console.error(`Startup failed: ${err.message}`);
  process.exit(1);
}
