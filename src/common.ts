import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ARTIFACTS = path.join(ROOT, 'artifacts');
export const config = JSON.parse(
  await fs.readFile(process.env.EDA_MCP_CONFIG || path.join(ROOT, 'config.json'), 'utf8'),
) as {
  keilExe: string;
  proteusExe: string;
  allowedRoots: string[];
  buildTimeoutMs: number;
  desktopTimeoutMs: number;
};
await fs.mkdir(ARTIFACTS, { recursive: true });
export async function allowed(file: string): Promise<string> {
  if (!path.isAbsolute(file)) throw new Error('Absolute path required');
  const real = await fs.realpath(file);
  let roots = 0;
  for (const root of config.allowedRoots) {
    let rr: string;
    try {
      rr = await fs.realpath(root);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw e;
    }
    roots++;
    const rel = path.relative(rr, real);
    if (rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)))
      return real;
  }
  if (!roots) throw new Error('No existing allowedRoots directories; check configuration');
  throw new Error('Path is outside allowedRoots (including symlink resolution)');
}
export const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
export const id = () => randomUUID();
export const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function run(
  exe: string,
  args: string[],
  timeout = 30000,
  cwd = ROOT,
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd, windowsHide: true, shell: false });
    let stdout = '',
      stderr = '',
      timedOut = false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (x) => {
      stdout += x.toString('utf8');
    });
    child.stderr.on('data', (x) => {
      stderr += x.toString('utf8');
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut });
    });
  });
}
export async function launch(exe: string, args: string[], cwd = ROOT) {
  await fs.access(exe);
  return new Promise<number | undefined>((resolve, reject) => {
    const child = spawn(exe, args, {
      cwd,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      shell: false,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(child.pid);
    });
  });
}
export async function record(kind: string, value: unknown) {
  const file = path.join(ARTIFACTS, `${kind}-${id()}.json`);
  await fs.writeFile(file, JSON.stringify(value, null, 2));
  return file;
}
export function processGone(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH';
  }
}
async function reclaim(lock: string) {
  // Serialize reapers; otherwise two observers could delete a newly acquired lock.
  const guard = lock + '.reap';
  let g;
  try {
    g = await fs.open(guard, 'wx');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw e;
  }
  try {
    let text: string;
    try {
      text = await fs.readFile(lock, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return true;
      throw e;
    }
    let owner;
    try {
      owner = JSON.parse(text);
    } catch {
      return false;
    }
    if (!processGone(owner.pid)) return false;
    if ((await fs.readFile(lock, 'utf8')) !== text) return false;
    await fs.unlink(lock);
    return true;
  } finally {
    await g.close();
    await fs.unlink(guard);
  }
}
export async function exclusive<T>(
  key: string,
  fn: () => Promise<T>,
  options: { waitMs?: number } = {},
): Promise<T> {
  if (!/^[a-zA-Z0-9_-]+$/.test(key)) throw new Error('Invalid lock key');
  const waitMs = options.waitMs ?? 0;
  if (!Number.isFinite(waitMs) || waitMs < 0) throw new Error('Invalid waitMs');
  const lock = path.join(ARTIFACTS, `${key}.lock`),
    deadline = Date.now() + waitMs;
  let f;
  while (!f) {
    try {
      f = await fs.open(lock, 'wx');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (await reclaim(lock)) {
        try {
          f = await fs.open(lock, 'wx');
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        }
      }
      if (!f) {
        if (Date.now() >= deadline)
          throw new Error(`${key} busy; live, unknown or unrecoverable lock owner`);
        await delay(Math.min(200, deadline - Date.now()));
      }
    }
  }
  const token = id();
  try {
    await f.writeFile(JSON.stringify({ pid: process.pid, token, time: new Date().toISOString() }));
    return await fn();
  } finally {
    await f.close();
    // Never release another owner's replacement lock.
    try {
      const owner = JSON.parse(await fs.readFile(lock, 'utf8'));
      if (owner.token === token) await fs.unlink(lock);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
}
