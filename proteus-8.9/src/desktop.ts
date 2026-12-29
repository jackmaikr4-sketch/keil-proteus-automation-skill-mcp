import fs from 'node:fs/promises';
import path from 'node:path';
import { PersistentHelper, HELPER_TIMEOUT } from './helper.js';
import { ROOT, ARTIFACTS, config, run, id } from './common.js';
export type Control = {
  name: string;
  automationId: string;
  type: string;
  class: string;
  value: string | null;
  enabled: boolean;
  offscreen: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type Inspection = {
  pid: number;
  title: string;
  bounds: { x: number; y: number; width: number; height: number };
  controls: Control[];
};
let helper: PersistentHelper | undefined;
export function closeDesktopHelper() {
  helper?.close();
  helper = undefined;
}
process.once('exit', closeDesktopHelper);
process.once('beforeExit', closeDesktopHelper);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    closeDesktopHelper();
    process.exit(0);
  });
export async function desktop(
  action: string,
  args: Record<string, unknown> = {},
  app = 'proteus',
): Promise<any> {
  const started = Date.now(),
    input = { action, app, ...args };
  let v: any;
  const mode = process.env.EDA_MCP_HELPER === 'oneshot' ? 'oneshot' : 'persistent';
  if (mode === 'oneshot') {
    const request = Buffer.from(JSON.stringify(input)).toString('base64');
    const r = await run(
      'powershell.exe',
      [
        '-NoProfile',
        '-STA',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(ROOT, 'scripts', 'desktop.ps1'),
        '-Request',
        request,
      ],
      config.desktopTimeoutMs,
    );
    if (r.timedOut) throw new Error(HELPER_TIMEOUT);
    try {
      v = JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(
        `Desktop helper failed (exit ${r.code}): ${r.stderr.slice(0, 1000)} stdout=${r.stdout.slice(0, 500)}`,
      );
    }
    if (r.code !== 0 || v.error) throw new Error(v.error || r.stderr);
  } else {
    helper ??= new PersistentHelper('powershell.exe', [
      '-NoProfile',
      '-STA',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(ROOT, 'scripts', 'desktop.ps1'),
      '-Persistent',
      '-ParentPid',
      String(process.pid),
    ]);
    v = await helper.request(input, config.desktopTimeoutMs);
    if (v?.error) throw new Error(v.error);
  }
  if (v && !Array.isArray(v)) {
    v.helperElapsedMs = Date.now() - started;
    v.helperMode = mode;
  }
  return v;
}
export const inspect = (
  pid?: number,
  scope?: 'dialogs' | 'export' | 'devices' | 'fields',
): Promise<Inspection> =>
  desktop('inspect', { pid, scope }).catch((err: unknown) => {
    // A transient Qt window may disappear during enumeration. Refresh only
    // this read, once, and only when pinned to the original process.
    if (!pid || !(err instanceof Error) || !err.message.startsWith('STALE_UIA:')) throw err;
    return desktop('inspect', { pid, scope });
  });
const snapshots = new Map<
  string,
  { pid: number; title: string; bounds: Inspection['bounds']; time: number; path: string }
>();
export function snapshotTarget(snapshotId: string) {
  const s = snapshots.get(snapshotId);
  if (!s || Date.now() - s.time > 60000) throw new Error('Screenshot expired; capture again');
  return s;
}
export async function screenshot(
  pid?: number,
  maximize = false,
  captureMode: 'screen' | 'window' = 'screen',
) {
  const snapshotId = id();
  const output = path.join(ARTIFACTS, `screen-${snapshotId}.png`);
  const r = await desktop('screenshot', { pid, output, maximize, captureMode });
  const now = Date.now();
  for (const [key, old] of snapshots) if (now - old.time > 60000) snapshots.delete(key);
  snapshots.set(snapshotId, {
    pid: r.pid,
    title: r.title,
    bounds: r.bounds,
    time: now,
    path: output,
  });
  return { ...r, snapshotId };
}
export type BatchAction =
  | { kind: 'click'; x: number; y: number; button?: 'left' | 'right'; double?: boolean }
  | { kind: 'escape' };
export function validateBatch(actions: BatchAction[], bounds: Inspection['bounds']) {
  if (!actions.length || actions.length > 24) throw new Error('Expected 1..24 actions');
  for (const a of actions) {
    if (a.kind === 'escape') continue;
    if (
      a.kind !== 'click' ||
      !Number.isInteger(a.x) ||
      !Number.isInteger(a.y) ||
      a.x < 0 ||
      a.y < 0 ||
      a.x >= bounds.width ||
      a.y >= bounds.height
    )
      throw new Error('Coordinates outside application window');
  }
}
export async function batch(
  snapshotId: string,
  actions: BatchAction[],
  settleMs = 60,
  preview = false,
) {
  const s = snapshotTarget(snapshotId);
  validateBatch(actions, s.bounds);
  if (!Number.isInteger(settleMs) || settleMs < 20 || settleMs > 1000)
    throw new Error('Invalid settleMs');
  if (preview) return { inputSent: false, preview: true, actions };
  snapshots.delete(snapshotId);
  const result = await desktop('batch', {
    pid: s.pid,
    actions,
    settleMs,
    expectedX: s.bounds.x,
    expectedY: s.bounds.y,
    expectedWidth: s.bounds.width,
    expectedHeight: s.bounds.height,
  });
  // A partial sequence must never be retried automatically.
  try {
    return { ...result, screenshot: await screenshot(s.pid) };
  } catch (e) {
    return { ...result, captureError: String(e) };
  }
}
export async function click(
  snapshotId: string,
  x: number,
  y: number,
  button = 'left',
  double = false,
  inspectAfter = false,
) {
  const s = snapshotTarget(snapshotId);
  snapshots.delete(snapshotId);
  const result = await desktop('click', {
    pid: s.pid,
    x,
    y,
    button,
    double,
    expectedX: s.bounds.x,
    expectedY: s.bounds.y,
    expectedWidth: s.bounds.width,
    expectedHeight: s.bounds.height,
  });
  if (!inspectAfter) return result;
  return { ...result, after: await inspect(s.pid) };
}
export const keys = (keys: string, pid?: number) => desktop('keys', { keys, pid });
export const selector = (c: Control) => ({
  name: c.name || undefined,
  automationId: c.automationId || undefined,
  type: c.type,
});
