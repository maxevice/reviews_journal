import { buildApp } from "./app.js";
import {
  buildIndexes,
  createDb,
  ctx,
  loadConfig,
  migrateDatabase,
  openDatabase,
  runInProcessContext,
  updateData,
} from "./modules/shared/index.js";

// Точка входу. Порядок старту (ADR 0026): міграції структури → сервер приймає запити →
// індекси → оновлення даних. Будь-яка помилка до прийому запитів (немає DB_PATH,
// БД не відкривається, SELECT 1 не проходить, міграція падає, схема новіша за код)
// завершує процес із кодом 1 (docs/architecture.md; ADR 0005, 0014).
let app;
let database;
try {
  const config = loadConfig();
  database = openDatabase(config.dbPath);
  app = buildApp({
    db: createDb(database),
    logger: { level: config.logLevel },
    seed: config.seed,
    sha: config.sha,
  });
  // Міграції структури — до прийому запитів, зі своїм bp `startup-<uuid>` (ADR 0012, 0014).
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

// Сервер уже відповідає; помилки цих кроків лише логуються (ADR 0026).
await runInProcessContext("startup", app.log, async () => {
  await buildIndexes(database);
  await updateData(database);
});
