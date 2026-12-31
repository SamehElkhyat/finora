import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Stops the throwaway database by the process id PostgreSQL keeps in its own data directory. */
export default function teardown() {
  const pointer = join(tmpdir(), 'finora-e2e-current');
  if (!existsSync(pointer)) return;
  const pidFile = join(readFileSync(pointer, 'utf8'), 'postmaster.pid');
  rmSync(pointer);
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, 'utf8').split('\n')[0]);
  try {
    // On Windows a plain kill would orphan PostgreSQL's worker processes.
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(pid);
  } catch { /* It has already stopped. */ }
}
