import { setTimeout as sleep } from 'node:timers/promises';
// Only read predicates are retried. Mutating actions must be issued once by callers.
export async function pollState<T>(
  read: () => Promise<T>,
  ready: (value: T) => boolean,
  timeoutMs: number,
  intervalMs = 25,
) {
  const deadline = performance.now() + timeoutMs;
  while (true) {
    const value = await read();
    if (ready(value)) return { value, matched: true };
    const remaining = deadline - performance.now();
    if (remaining <= 0) return { value, matched: false };
    await sleep(Math.min(intervalMs, remaining));
  }
}
