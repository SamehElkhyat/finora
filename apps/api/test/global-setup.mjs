import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

/** Starts a throwaway PostgreSQL server, unless TEST_DATABASE_URL points at one (as in CI). */
export default async function setup() {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const port = await freePort();
    const server = new EmbeddedPostgres({ databaseDir: mkdtempSync(join(tmpdir(), 'finora-test-')), user: 'finora', password: 'finora', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
    await server.initialise();
    await server.start();
    await server.createDatabase('finora_test');
    globalThis.__finoraTestDb = server;
    url = `postgresql://finora:finora@localhost:${port}/finora_test`;
  }
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: url, JWT_ACCESS_SECRET: 'test-secret-that-is-long-enough-for-hs256', RATE_LIMIT_ENABLED: 'false', LOG_LEVEL: 'silent',
    WEB_ORIGIN: 'http://localhost:3000', ANTHROPIC_API_KEY: '', REDIS_URL: '', SMTP_URL: '',
  });
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'pipe', env: process.env });
}
