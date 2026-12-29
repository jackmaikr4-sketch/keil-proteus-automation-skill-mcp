import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ROOT } from '../src/common.js';
import { PersistentHelper, HELPER_TIMEOUT } from '../src/helper.js';
const create = () =>
  new PersistentHelper(process.execPath, [path.join(ROOT, 'tests/fixtures/helper-fixture.mjs')]);
test('helper serializes concurrent requests, preserves Unicode and reuses a process', async () => {
  const h = create();
  try {
    const [a, b] = await Promise.all([
      h.request({ action: 'slow', text: '中文' }, 3000),
      h.request({ action: 'echo' }, 3000),
    ]);
    assert.equal(a.echo, '中文');
    assert.equal(a.count, 1);
    assert.equal(b.count, 2);
    assert.equal(a.pid, b.pid);
  } finally {
    h.close();
  }
});
test('helper never retries failed input; timeout, exit and protocol faults restart next request', async () => {
  for (const [action, pattern] of [
    ['timeout', /Desktop operation timed out; helper restarted; UI state unknown/],
    ['crash', /exited/],
    ['malformed', /invalid JSON/],
    ['mismatch', /mismatch/],
  ] as const) {
    const h = create();
    try {
      const before = await h.request({ action: 'echo' }, 3000);
      await assert.rejects(h.request({ action }, action === 'timeout' ? 100 : 3000), pattern);
      const after = await h.request({ action: 'echo' }, 3000);
      assert.equal(after.count, 1);
      assert.notEqual(after.pid, before.pid);
    } finally {
      h.close();
    }
  }
});
test('closing helper cancels in-flight and queued work', async () => {
  const h = create();
  await h.request({ action: 'echo' }, 3000);
  const a = h.request({ action: 'timeout' }, 3000),
    b = h.request({ action: 'echo' }, 3000);
  const checked = Promise.all([assert.rejects(a, /closed/), assert.rejects(b, /closed/)]);
  setTimeout(() => h.close(), 20);
  await checked;
});
