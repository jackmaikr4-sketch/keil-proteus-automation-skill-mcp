import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBatch } from '../src/desktop.js';
const bounds = { x: -9, y: -9, width: 100, height: 100 };
test('batch accepts window-relative coordinates and Escape', () => {
  assert.doesNotThrow(() =>
    validateBatch([{ kind: 'click', x: 0, y: 99 }, { kind: 'escape' }], bounds),
  );
});
test('batch rejects out-of-window, fractional and oversized input before dispatch', () => {
  for (const x of [-1, 100, 1.5, NaN])
    assert.throws(() => validateBatch([{ kind: 'click', x, y: 2 }], bounds));
  assert.throws(() => validateBatch([], bounds));
  assert.throws(() =>
    validateBatch(
      Array.from({ length: 25 }, () => ({ kind: 'escape' })),
      bounds,
    ),
  );
});
