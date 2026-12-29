import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandLayout, layout, signalPairs, validateSignalPlan } from '../src/layout.js';
import { validateBatch } from '../src/desktop.js';
import { deviceItems } from '../src/proteus.js';
import type { Inspection } from '../src/desktop.js';
test('device list returns visible window-relative centers, fails closed on missing windows', () => {
  const s = {
    bounds: { x: -9, y: -9 },
    controls: [
      { type: 'ControlType.Window', enabled: true },
      {
        type: 'ControlType.ListItem',
        name: 'res',
        enabled: true,
        offscreen: false,
        x: 40,
        y: 260,
        width: 117,
        height: 16,
      },
      { type: 'ControlType.ListItem', name: 'hidden', enabled: true, offscreen: true },
    ],
  } as Inspection;
  assert.deepEqual(deviceItems(s), [{ name: 'RES', x: 108, y: 277 }]);
  s.controls[0].enabled = false;
  assert.throws(() => deviceItems(s), /Unexpected dialog/);
  assert.throws(() => deviceItems({ ...s, controls: [] }), /verify application window/);
});

const row = {
  kind: 'wire',
  start: [1285, 597],
  step: [-142, 0],
  end: [1454, 738],
  endStep: [0, 19],
  count: 8,
};
const bounds = { x: -9, y: -9, width: 1938, height: 1098 };
const plan = (...groups: unknown[]) => expandLayout(layout.parse(groups));
test('verified batches reject mismatched counts, shared pins and overlapping coordinates before input', () => {
  const two = layout.parse([{ ...row, count: 2 }]);
  const pairs = signalPairs.parse([
    ['R1.2', 'D1.A'],
    ['R2.2', 'D2.A'],
  ]);
  assert.doesNotThrow(() => validateSignalPlan(two, pairs));
  assert.throws(() => validateSignalPlan(two, pairs.slice(1)), /one signal pair/);
  assert.throws(() => validateSignalPlan(two, [pairs[0], ['r1.2', 'D2.A']]), /reuse a pin/);
  assert.throws(
    () => validateSignalPlan(layout.parse([{ ...row, count: 2, step: [0, 0] }]), pairs),
    /reuse an endpoint/,
  );
  assert.throws(
    () =>
      validateSignalPlan(
        layout.parse([{ kind: 'place', count: 2, start: [1, 2], step: [2, 3] }]),
        pairs,
      ),
    /no placements/,
  );
  assert.throws(() => signalPairs.parse([['U1', 'D1.A']]));
});
test('eight LED cathodes fan out to P1.0 through P1.7 in one batch', () => {
  const actions = plan(row);
  validateBatch(actions, bounds);
  assert.equal(actions.length, 16);
  assert.deepEqual(actions.slice(-2), [
    { kind: 'click', x: 291, y: 597 },
    { kind: 'click', x: 1454, y: 871 },
  ]);
});
test('row placement preserves guarded clicks, selector and Escape; rounds only once', () => {
  const actions = plan({
    kind: 'place',
    select: [75, 357],
    count: 8,
    start: [291, 398],
    step: [141.6, 0],
  });
  assert.equal(actions.length, 18);
  assert.deepEqual(actions[0], { kind: 'click', x: 75, y: 357 });
  assert.deepEqual(actions[15], { kind: 'click', x: 1282, y: 398 });
  assert.deepEqual(actions[15], actions[16]);
  assert.deepEqual(actions[17], { kind: 'escape' });
});
test('invalid or oversized rows fail before any input', () => {
  assert.throws(() => plan(row, row), /24 actions/);
  assert.throws(() => plan({ ...row, end: row.start }), /coincide/);
  assert.throws(() => plan({ kind: 'place', count: 2, start: [1, 2], step: [0, 0] }), /Duplicate/);
  assert.throws(() => validateBatch(plan({ ...row, step: [-200, 0] }), bounds), /outside/);
  assert.throws(() => plan({ ...row, count: 0 }));
  assert.throws(() => plan({ ...row, step: [1] }));
});

test('a reusable pickup point starts each preview without moving the target', () => {
  const g = { kind: 'place', count: 2, start: [100, 200], step: [50, 0], pickup: [80, 150] };
  assert.deepEqual(plan(g), [
    { kind: 'click', x: 80, y: 150 },
    { kind: 'click', x: 100, y: 200 },
    { kind: 'click', x: 80, y: 150 },
    { kind: 'click', x: 150, y: 200 },
    { kind: 'escape' },
  ]);
  assert.throws(() => plan(g, { ...g, count: 1, start: [80, 150] }), /Pickup point/);
  assert.throws(() => validateBatch(plan({ ...g, pickup: [-1, 0] }), bounds), /outside/);
});

test('manual right angle routes fit eight pairs and omit a redundant corner', () => {
  const a = plan({ ...row, bend: 'vertical' });
  assert.equal(a.length, 24);
  assert.deepEqual(a[1], { kind: 'click', x: 1285, y: 738 });
  assert.deepEqual(a[22], { kind: 'click', x: 291, y: 871 });
  assert.deepEqual(plan({ ...row, bend: 'horizontal' })[1], { kind: 'click', x: 1454, y: 597 });
  assert.equal(plan({ ...row, count: 1, bend: 'vertical', end: [1285, 800] }).length, 2);
  assert.throws(() => plan({ ...row, count: 9, bend: 'vertical' }), /24 actions/);
});
