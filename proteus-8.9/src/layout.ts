import { z } from 'zod/v3';
import type { BatchAction } from './desktop.js';

const xy = z.tuple([z.number().finite(), z.number().finite()]);
const row = {
  count: z.number().int().min(1).max(12),
  start: xy,
  step: xy,
};

export const layout = z
  .array(
    z.discriminatedUnion('kind', [
      z
        .object({ kind: z.literal('place'), ...row, select: xy.optional(), pickup: xy.optional() })
        .strict(),
      z
        .object({
          kind: z.literal('wire'),
          ...row,
          end: xy,
          endStep: xy,
          bend: z.enum(['horizontal', 'vertical']).optional(),
        })
        .strict(),
    ]),
  )
  .min(1)
  .max(12);

const pin = z.string().regex(/^[^\s.]+\.[^\s]+$/);
export const signalPairs = z
  .array(z.tuple([pin, pin]))
  .min(1)
  .max(12);

export function validateSignalPlan(
  groups: z.infer<typeof layout>,
  pairs: z.infer<typeof signalPairs>,
) {
  if (
    groups.some((g) => g.kind !== 'wire') ||
    groups.reduce((n, g) => n + g.count, 0) !== pairs.length
  )
    throw new Error('Require one signal pair per wire and no placements');
  const pins = pairs.flat().map((p) => p.toUpperCase());
  if (new Set(pins).size !== pins.length) throw new Error('Independent signals cannot reuse a pin');
  const points = new Set<string>();
  const actions = expandLayout(groups);
  for (const a of actions) {
    if (a.kind !== 'click') continue;
    const key = `${a.x},${a.y}`;
    if (points.has(key)) throw new Error('Independent signals cannot reuse an endpoint or bend');
    points.add(key);
  }
  return actions;
}

// Always round from the original anchor, never accumulate fractional grid errors.
export function expandLayout(groups: z.infer<typeof layout>): BatchAction[] {
  const actions: BatchAction[] = [];
  function point([x, y]: number[], [dx, dy] = [0, 0], i = 0) {
    return { kind: 'click' as const, x: Math.round(x + i * dx), y: Math.round(y + i * dy) };
  }
  const key = (p: ReturnType<typeof point>) => `${p.x},${p.y}`;
  const occupied = new Set<string>();
  const pickups = new Set<string>();
  for (const g of groups) {
    if (g.kind === 'place' && g.select) actions.push(point(g.select));
    for (let i = 0; i < g.count; i++) {
      const a = point(g.start, g.step, i);
      if (g.kind === 'place') {
        if (occupied.has(key(a))) throw new Error('Duplicate placement position');
        occupied.add(key(a));
        // A separate blank pickup point starts preview mode. Otherwise keep the guarded pair.
        const pickup = g.pickup ? point(g.pickup) : { ...a };
        if (g.pickup) pickups.add(key(pickup));
        actions.push(pickup, a);
      } else {
        const b = point(g.end, g.endStep, i);
        if (key(a) === key(b)) throw new Error('Wire endpoints coincide');
        actions.push(a);
        if (g.bend && a.x !== b.x && a.y !== b.y) {
          actions.push(g.bend === 'vertical' ? { ...a, y: b.y } : { ...a, x: b.x });
        }
        actions.push(b);
      }
    }
    if (g.kind === 'place') actions.push({ kind: 'escape' });
  }
  for (const pos of pickups)
    if (occupied.has(pos)) throw new Error('Pickup point overlaps a placement');
  if (actions.length > 24) throw new Error('Layout exceeds 24 actions; split into smaller groups');
  return actions;
}
