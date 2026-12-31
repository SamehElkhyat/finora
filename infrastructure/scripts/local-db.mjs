// Runs a real PostgreSQL server from ./.data for development without Docker.
// Usage: pnpm db:local   (keep it running; Ctrl+C stops it)
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const databaseDir = resolve(process.env.LOCAL_DB_DIR ?? '.data/postgres');
const port = Number(process.env.LOCAL_DB_PORT ?? 54339);
const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'finora',
  password: 'finora',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

const isNew = !existsSync(resolve(databaseDir, 'PG_VERSION'));
if (isNew) await pg.initialise();
await pg.start();
if (isNew) await pg.createDatabase('finora');
console.log(`PostgreSQL ready: postgresql://finora:finora@localhost:${port}/finora`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
