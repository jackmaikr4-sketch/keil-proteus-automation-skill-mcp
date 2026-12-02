import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { allowed, config, ROOT, ARTIFACTS, id, exclusive, delay } from '../src/common.js';
import { spawn } from 'node:child_process';
test('locks reclaim exited owners, preserve live/invalid owners, wait and release on errors', async () => {
  const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
  const deadPid = child.pid;
  await new Promise<void>((r) => child.once('close', () => r()));
  assert.ok(deadPid);
  const key = 'test-' + id(),
    lock = path.join(ARTIFACTS, key + '.lock');
  try {
    await fs.writeFile(lock, JSON.stringify({ pid: deadPid }));
    assert.equal(await exclusive(key, async () => 42), 42);
    await fs.writeFile(lock, JSON.stringify({ pid: process.pid }));
    await assert.rejects(
      exclusive(key, async () => 0),
      /busy/,
    );
    await fs.writeFile(lock, 'bad');
    await assert.rejects(
      exclusive(key, async () => 0),
      /busy/,
    );
    assert.equal(await fs.readFile(lock, 'utf8'), 'bad');
    await fs.unlink(lock);
    let ready!: () => void;
    const started = new Promise<void>((r) => (ready = r));
    const first = exclusive(key, async () => {
      ready();
      await delay(300);
    });
    await started;
    await assert.rejects(
      exclusive(key, async () => 0, { waitMs: 30 }),
      /busy/,
    );
    const second = exclusive(key, async () => 7, { waitMs: 2000 });
    await first;
    assert.equal(await second, 7);
    await assert.rejects(
      exclusive(key, async () => {
        throw new Error('task failed');
      }),
      /task failed/,
    );
    assert.equal(await exclusive(key, async () => 8), 8);
  } finally {
    await fs.unlink(lock).catch(() => {});
  }
});
test('allowed skips absent roots but still denies escapes and reports all absent', async () => {
  const roots = config.allowedRoots;
  try {
    config.allowedRoots = [path.join(ROOT, 'absent-' + id()), path.join(ROOT, 'src')];
    assert.equal(
      await allowed(path.join(ROOT, 'src/common.ts')),
      await fs.realpath(path.join(ROOT, 'src/common.ts')),
    );
    await assert.rejects(allowed(path.join(ROOT, 'package.json')), /outside/);
    config.allowedRoots = config.allowedRoots.slice(0, 1);
    await assert.rejects(allowed(path.join(ROOT, 'package.json')), /No existing allowedRoots/);
  } finally {
    config.allowedRoots = roots;
  }
});
