// Starts a disposable database and an API for the browser tests. Nothing here touches development data.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../../api', import.meta.url));
let database = process.env.TEST_DATABASE_URL;
let server;
if (!database) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const port = await new Promise((resolve) => { const probe = createServer().listen(0, () => { const { port: free } = probe.address(); probe.close(() => resolve(free)); }); });
  const databaseDir = mkdtempSync(join(tmpdir(), 'finora-e2e-'));
  // Playwright ends this process without warning on Windows, so global-teardown.ts stops the database.
  writeFileSync(join(tmpdir(), 'finora-e2e-current'), databaseDir);
  server = new EmbeddedPostgres({ databaseDir, user: 'finora', password: 'finora', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  await server.initialise();
  await server.start();
  await server.createDatabase('finora_e2e');
  database = `postgresql://finora:finora@localhost:${port}/finora_e2e`;
}
const env = {
  ...process.env, NODE_ENV: 'test', DATABASE_URL: database, API_PORT: '4100', WEB_ORIGIN: 'http://localhost:3100', JWT_ACCESS_SECRET: 'e2e-secret-that-is-long-enough-for-hs256',
  RATE_LIMIT_ENABLED: 'false', LOG_LEVEL: 'silent', ANTHROPIC_API_KEY: '', REDIS_URL: '', SMTP_URL: '', COOKIE_SECURE: 'false',
};
execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: api, env, stdio: 'inherit' });
const child = spawn(process.execPath, ['dist/main.js'], { cwd: api, env, stdio: 'inherit' });
const stop = async () => { child.kill(); await server?.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => { void server?.stop().then(() => process.exit(code ?? 1)); });
