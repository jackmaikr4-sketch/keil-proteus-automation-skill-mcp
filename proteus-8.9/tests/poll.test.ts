import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollState } from '../src/poll.js';
test('poll reads immediately, exits on readiness, and reports timeout without claiming success', async () => {
  let count = 0;
  const immediate = await pollState(
    async () => ++count,
    (x) => x === 1,
    500,
  );
  assert.equal(count, 1);
  assert.equal(immediate.matched, true);
  count = 0;
  const later = await pollState(
    async () => ++count,
    (x) => x === 3,
    500,
    1,
  );
  assert.equal(later.value, 3);
  assert.equal(later.matched, true);
  const timeout = await pollState(async () => false, Boolean, 5, 1);
  assert.equal(timeout.matched, false);
});
test('poll never retries safety or protocol exceptions', async () => {
  let calls = 0;
  await assert.rejects(
    pollState(
      async () => {
        calls++;
        throw new Error('Unexpected dialog');
      },
      () => true,
      500,
    ),
    /Unexpected dialog/,
  );
  assert.equal(calls, 1);
});
