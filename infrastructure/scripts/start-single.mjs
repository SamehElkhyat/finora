// Applies migrations, then runs the API and the web app in one container. If either stops, both stop, so the host restarts them.
import { spawn, spawnSync } from 'node:child_process';

const webOrigin = process.env.WEB_ORIGIN || process.env.RENDER_EXTERNAL_URL;
if (!webOrigin) throw new Error('Set WEB_ORIGIN to the public address of the app');
const env = { ...process.env, WEB_ORIGIN: webOrigin };

// Migrations hold a lock on their connection, which Neon's pooled address does not support, so they use the direct one.
const directUrl = process.env.DATABASE_URL?.replace(/(@[^/@]*)-pooler(\.[^/@]*neon\.tech)/, '$1$2');
const migration = spawnSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { cwd: 'api', env: { ...env, DATABASE_URL: directUrl }, stdio: 'inherit' });
if (migration.status !== 0) process.exit(migration.status ?? 1);

const children = [
  // Only the web app is public. It forwards /api/v1 to the API inside the container.
  spawn(process.execPath, ['dist/main.js'], { cwd: 'api', env: { ...env, API_HOST: '127.0.0.1', API_PORT: '4000' }, stdio: 'inherit' }),
  spawn(process.execPath, ['apps/web/server.js'], { cwd: 'web', env: { NODE_ENV: 'production', HOSTNAME: '0.0.0.0', PORT: process.env.PORT || '10000' }, stdio: 'inherit' }),
];

let isStopping = false;
let running = children.length;
const stop = (code) => {
  if (isStopping) return;
  isStopping = true;
  process.exitCode = code;
  children.forEach((child) => child.kill('SIGTERM'));
};
for (const child of children) {
  child.on('error', (error) => { console.error(error); stop(1); });
  child.on('exit', (code) => { running -= 1; stop(code || 1); if (running === 0) process.exit(); });
}
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
