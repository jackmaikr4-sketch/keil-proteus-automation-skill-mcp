import fs from 'node:fs/promises';
import path from 'node:path';
import {
  allowed,
  config,
  launch,
  record,
  hash,
  id,
  run,
  processGone,
  ARTIFACTS,
} from './common.js';
import {
  desktop,
  inspect,
  screenshot,
  Control,
  Inspection,
  batch,
  snapshotTarget,
} from './desktop.js';
import { expandLayout, validateSignalPlan } from './layout.js';
import { pollState } from './poll.js';
import { checkArtifact } from './keil.js';
import { hasProgram } from './pdsprj.js';
type Menu = { name: string; path: string; command: number; enabled: boolean; checked: boolean };
const menuPatterns = {
  find: /查找并编辑元件|Find.*Edit Component/i,
  start: /^开始仿真|^Run Simulation|^Start Simulation/i,
  pause: /^暂停仿真|^Pause (?:Simulation|VSM Debugging)/i,
  stop: /^停止仿真|^Stop (?:Simulation|VSM Debugging)/i,
  save: /^保存工程|^Save Project/i,
};
// Win32 menu text keeps the & accelerator markers, which would break the name patterns.
export const plainMenus = (m: Menu[]) => m.map((x) => ({ ...x, name: x.name.replace(/&/g, '') }));
export const menus = async (pid?: number): Promise<Menu[]> =>
  plainMenus(await desktop('menus', { pid }));
export function deviceItems(s: Inspection) {
  noDialog(s);
  return s.controls
    .filter((c) => c.type === 'ControlType.ListItem' && c.enabled && !c.offscreen)
    .map((c) => ({
      name: c.name.toUpperCase(),
      x: Math.round(c.x - s.bounds.x + c.width / 2),
      y: Math.round(c.y - s.bounds.y + c.height / 2),
    }));
}
export async function pickDevices(pid: number, devices: string[]) {
  const requested = [...new Set(devices.map((d) => d.toUpperCase()))];
  let s = await inspect(pid, 'devices');
  let items = deviceItems(s);
  const current = await menus(pid);
  const pick = current.filter(
    (m) => m.enabled && /^(Pick Parts|选择器件|选择元件)(\t|$)/i.test(m.name.replace(/&/g, '')),
  );
  if (stateFromMenus(current) !== 'stopped' || pick.length !== 1)
    throw new Error('Need a stopped schematic with one enabled Pick Parts command');
  const added: string[] = [];
  const unique = (name: string) => items.filter((item) => item.name === name).length === 1;
  for (const device of requested) {
    if (unique(device)) continue;
    try {
      await desktop('menu', { pid, command: pick[0].command });
      await desktop('pick_input', { pid, device });
      const after = await pollState(
        () => inspect(pid, 'devices'),
        // The list can repaint shortly after the picker closes.
        (v) => dialogsClosed(v) && deviceItems(v).some((item) => item.name === device),
        2500,
        80,
      );
      if (!dialogsClosed(after.value) || after.value.title !== s.title)
        throw new Error('Unexpected dialog or schematic title change');
      s = after.value;
      items = deviceItems(s);
      if (!unique(device))
        throw new Error('Requested model not uniquely visible in the device list');
      added.push(device);
    } catch (e) {
      return {
        verified: false,
        added,
        failed: device,
        error: String(e),
        note: 'Inspect before continuing. Do not replay automatically.',
      };
    }
  }
  return { verified: requested.every(unique), added, items, bounds: s.bounds };
}
export function stateFromMenus(m: Menu[]) {
  const pause = m.find((x) => menuPatterns.pause.test(x.name)),
    stop = m.find((x) => menuPatterns.stop.test(x.name)),
    start = m.find((x) => menuPatterns.start.test(x.name));
  if (!pause || !stop || !start) return 'unknown';
  if (stop.enabled && pause.enabled) return 'running';
  if (stop.enabled && !pause.enabled) return 'paused';
  if (!stop.enabled && start.enabled) return 'stopped';
  return 'unknown';
}
async function menu(action: keyof typeof menuPatterns, pid?: number, current?: Menu[]) {
  const all = current ?? (await menus(pid));
  let matches = all.filter((x) => menuPatterns[action].test(x.name));
  // F12 runs the loaded firmware. Ctrl+F12 starts the VSM Studio build/debug flow.
  if (action === 'start') {
    const run = all.filter((x) => /^运行仿真(?:\t|$)|^Run Simulation(?:\t|$)/i.test(x.name));
    if (run.length === 1) matches = run;
  }
  if (matches.length !== 1 || !matches[0].enabled)
    throw new Error(`Cannot uniquely access enabled ${action} menu`);
  return desktop('menu', { pid, command: matches[0].command });
}
export function noDialog(s: Inspection) {
  if (
    s.controls.some((c) => c.class === '#32770' && c.enabled) ||
    s.controls.find((c) => c.type === 'ControlType.Window')?.enabled === false
  )
    throw new Error('Unexpected dialog open; inspect and resolve before continuing');
  if (!s.controls.some((c) => c.type === 'ControlType.Window'))
    throw new Error('Unable to verify application window');
}
async function set(c: Control, value: string, pid: number) {
  const r = await desktop('set_value', {
    pid,
    automationId: c.automationId,
    class: c.class,
    value,
  });
  if (!r.verified) throw new Error('Control value readback failed');
}
function dialogsClosed(s: Inspection) {
  try {
    noDialog(s);
    return true;
  } catch {
    return false;
  }
}
function dialogIdentity(s: Inspection) {
  return s.controls
    .filter((c) => c.class === '#32770' && c.enabled)
    .map((c) => c.name)
    .join('|');
}
async function ok(pid: number, ready: (s: Inspection) => boolean = dialogsClosed) {
  await desktop('invoke', { pid, automationId: '1', class: 'Button' });
  const r = await pollState(() => inspect(pid, 'fields'), ready, 2500);
  if (!r.matched) throw new Error('Dialog transition unverified; inspect before continuing');
  return r.value;
}
async function cancel(pid: number) {
  await desktop('invoke', { pid, automationId: '2', class: 'Button' });
  const r = await pollState(() => inspect(pid, 'dialogs'), dialogsClosed, 2500);
  noDialog(r.value);
}
export async function componentOpen(ref: string, pid?: number) {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(ref)) throw new Error('Invalid component reference');
  const before = await inspect(pid, 'dialogs');
  noDialog(before);
  const current = await menus(before.pid);
  if (stateFromMenus(current) !== 'stopped')
    throw new Error('Stop simulation before editing components');
  await menu('find', before.pid, current);
  const find = (
    await pollState(
      () => inspect(before.pid, 'export'),
      (s) => s.controls.some((c) => c.automationId === '257' && c.class === 'Edit' && c.enabled),
      2500,
    )
  ).value;
  const input = find.controls.find(
    (c) => c.automationId === '257' && c.class === 'Edit' && c.enabled,
  );
  if (!input) throw new Error('Find component dialog not recognized');
  await set(input, ref, before.pid);
  const result = await ok(before.pid, (s) => dialogIdentity(s) !== dialogIdentity(find));
  const reference = result.controls.find(
    (c) => c.automationId === '257' && c.class === 'Edit' && c.enabled,
  );
  if (reference?.value !== ref) throw new Error('Component reference could not be verified');
  return result;
}
export function property(s: Inspection, label: RegExp) {
  // The Program File editor sits in a Static container that repeats the label text,
  // so require one unique input to the right of a label instead of one unique label.
  const labels = s.controls.filter(
    (c) => c.class === 'Static' && c.enabled && !c.offscreen && label.test(c.name || ''),
  );
  if (!labels.length) throw new Error('Property label not found');
  const inputs = s.controls.filter(
    (c) =>
      c.class === 'Edit' &&
      c.enabled &&
      !c.offscreen &&
      labels.some((l) => Math.abs(c.y - l.y) < 8 && c.x >= l.x + l.width - 5),
  );
  if (inputs.length !== 1) throw new Error('Property input not uniquely found');
  return inputs[0];
}
export async function setFirmware(
  ref: string,
  buildId: string,
  clockHz?: number,
  pid?: number,
  projectFile?: string,
) {
  const initial = await inspect(pid, 'dialogs');
  const project = await allowed(projectFile || projects.get(initial.pid) || '');
  if (!initial.title.includes(path.basename(project, path.extname(project))))
    throw new Error('Project title does not match requested project');
  const artifact = await checkArtifact(buildId);
  let s = await componentOpen(ref, pid);
  await set(property(s, /Program File|程序文件/i), artifact.path, s.pid);
  if (clockHz !== undefined)
    await set(property(s, /Clock Frequency|时钟频率/i), String(clockHz), s.pid);
  await ok(s.pid);
  s = await componentOpen(ref, s.pid);
  const actual = property(s, /Program File|程序文件/i).value;
  const clock = property(s, /Clock Frequency|时钟频率/i).value;
  const resolved = actual ? path.resolve(path.dirname(project), actual) : '';
  const verified =
    resolved.toLowerCase() === artifact.path.toLowerCase() &&
    (clockHz === undefined || Number(clock) === clockHz);
  await cancel(s.pid);
  const result = {
    verified,
    component: ref,
    buildId,
    artifact,
    project,
    actualProgramFile: actual,
    resolvedProgramFile: resolved,
    clockHz: clock,
    pid: s.pid,
  };
  const receipt = await record('firmware', result);
  if (!verified) throw new Error('Firmware property verification failed: ' + receipt);
  projects.set(s.pid, project);
  firmware.set(s.pid, { project, hex: artifact.path });
  return { ...result, receipt };
}
export async function simulation(action: 'start' | 'pause' | 'stop' | 'status', pid?: number) {
  let s = await inspect(pid, 'dialogs');
  noDialog(s);
  let m = await menus(s.pid);
  const before = stateFromMenus(m);
  if (action !== 'status') {
    const expected = action === 'start' ? 'running' : action === 'pause' ? 'paused' : 'stopped';
    if (before !== expected) {
      await menu(action, s.pid, m);
      const status = await pollState(
        async () => {
          const next = await inspect(s.pid, 'dialogs');
          return { s: next, m: await menus(s.pid) };
        },
        (v) => !dialogsClosed(v.s) || stateFromMenus(v.m) === expected,
        800,
      );
      s = status.value.s;
      m = status.value.m;
      if (!dialogsClosed(s)) s = await inspect(s.pid);
    }
  }
  const state = dialogsClosed(s) ? stateFromMenus(m) : 'unknown';
  const expected =
    action === 'status'
      ? state
      : action === 'start'
        ? 'running'
        : action === 'pause'
          ? 'paused'
          : 'stopped';
  const shot = await screenshot(s.pid);
  const result = {
    action,
    state,
    verified: state !== 'unknown' && state === expected,
    pid: s.pid,
    screenshot: shot,
    controls: s.controls.filter(
      (c) => c.class === '#32770' || /error|错误|warning|警告/i.test(c.name || ''),
    ),
    evidence: 'native_menu_enable_state',
  };
  return { ...result, receipt: await record('simulation', result) };
}
const testedVersions = /^8\.9\./;
export const isTestedVersion = (version: string) => testedVersions.test(version);
// Proteus 8.x releases share one default install directory, so the path cannot identify the version.
export async function proteusVersion(exe: string) {
  const quoted = exe.replace(/'/g, "''");
  const r = await run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `(Get-Item -LiteralPath '${quoted}').VersionInfo.FileVersion`,
  ]);
  const version = r.code === 0 && r.stdout.trim() ? r.stdout.trim() : null;
  return { version, testedVersion: version !== null && isTestedVersion(version) };
}
const projects = new Map<number, string>();
const firmware = new Map<number, { project: string; hex: string }>();
export async function openProteus(file: string) {
  file = await allowed(file);
  if (!/\.(pdsprj|dsn)$/i.test(file)) throw new Error('Expected Proteus project');
  const pid = await launch(config.proteusExe, [file], path.dirname(file));
  const opened = await pollState(
    async () => {
      try {
        try {
          return await inspect(pid, 'dialogs');
        } catch (e) {
          if (!/Expected one visible .*found 0/.test(String(e))) throw e;
          // While the launched process is alive its window is still loading. Another window
          // may show a same-named project, so only fall back after a hand-off has exited.
          if (pid !== undefined && !processGone(pid)) return null;
          return await inspect(undefined, 'dialogs');
        }
      } catch (e) {
        if (/Expected one visible .*found 0/.test(String(e))) return null;
        throw e;
      }
    },
    (s) => !!s?.title?.includes(path.basename(file, path.extname(file))),
    // Cold starts can spend more than eight seconds loading Proteus before the title appears.
    30000,
    100,
  );
  if (opened.matched && opened.value) {
    projects.set(opened.value.pid, file);
    return {
      file,
      pid: opened.value.pid,
      verified: true,
      title: opened.value.title,
      verification: 'window_title_after_launch',
    };
  }
  return { file, pid, verified: false, note: 'Project launch requested; inspect UI for dialogs.' };
}
export async function saveProject(file: string, pid?: number) {
  file = await allowed(file);
  const s = await inspect(pid, 'dialogs');
  noDialog(s);
  if (projects.get(s.pid) !== file)
    throw new Error(
      'Open this exact project or verify its firmware through this MCP session before saving',
    );
  if (!s.title.includes(path.basename(file, path.extname(file))))
    throw new Error('Active project title changed');
  const old = await fs.stat(file);
  const backup = file + '.bak.' + id();
  await fs.copyFile(file, backup);
  // Component properties reach ROOT.CDB one save late, so a single save silently drops
  // the latest Program File and clock. Save twice, then check the file itself.
  let written = true;
  let previous = old.mtimeMs;
  for (let pass = 0; pass < 2 && written; pass++) {
    await menu('save', s.pid);
    const saved = await pollState(
      async () => ({ after: await inspect(s.pid, 'dialogs'), st: await fs.stat(file) }),
      (v) => !dialogsClosed(v.after) || v.st.mtimeMs !== previous,
      3000,
    );
    written = dialogsClosed(saved.value.after) && saved.value.st.mtimeMs !== previous;
    previous = saved.value.st.mtimeMs;
  }
  const data = await fs.readFile(file);
  const loaded = firmware.get(s.pid);
  const firmwarePersisted =
    written && loaded?.project === file && /\.pdsprj$/i.test(file)
      ? hasProgram(data, file, loaded.hex)
      : null;
  const verified = written && firmwarePersisted !== false;
  return {
    file,
    backup,
    verified,
    firmwarePersisted,
    sha256: hash(data),
    note: verified
      ? 'File timestamp changed after both saves'
      : written
        ? 'Saved, but the project file does not contain the loaded HEX path'
        : 'Save requested; file timestamp unchanged or dialog present',
  };
}
export async function logs(pid?: number) {
  const s = await inspect(pid);
  return {
    pid: s.pid,
    source: 'accessible_window_text',
    complete: false,
    lines: s.controls.map((c) => c.value || c.name).filter(Boolean),
    note: 'Custom rendered simulation log may require opening it and taking a screenshot.',
  };
}

export { parseSdf } from './netlist.js';
import { parseSdf, exportMenu, verifyConnections } from './netlist.js';
export async function exportNetlist(pid?: number, output?: string) {
  // Export to a unique staging file so a stale existing file cannot pass validation.
  const sdfPath = path.join(ARTIFACTS, `netlist-${id()}.SDF`);
  let destination = sdfPath;
  if (output) {
    if (!path.isAbsolute(output) || path.extname(output).toLowerCase() !== '.sdf')
      throw new Error('Output must be an absolute .SDF path');
    const parent = await allowed(path.dirname(output));
    destination = path.join(parent, path.basename(output));
    try {
      destination = await allowed(destination);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  const initial = await inspect(pid, 'dialogs');
  noDialog(initial);
  pid = initial.pid;
  const selected = exportMenu(await menus(pid));
  await desktop('menu', { pid, command: selected.command });
  async function control(automationId: string, value?: string, expectedExportPath?: string) {
    // Keep the dialog check and the action in a single helper request. Never retry input.
    const r = await desktop(value === undefined ? 'invoke' : 'set_value', {
      pid,
      scope: 'export',
      dialogPattern: 'netlist|网表|网络表|export|导出|保存|save',
      expectedExportPath,
      automationId,
      class: value === undefined ? 'Button' : 'Edit',
      value,
    });
    if (value !== undefined && !r.verified) throw new Error('Export path readback failed');
  }
  for (const button of ['513', '1025', '1']) await control(button);
  await control('1148', sdfPath);
  await control('1', undefined, sdfPath);
  noDialog(await inspect(pid, 'dialogs'));
  let candidate: Buffer | undefined;
  let parsed: ReturnType<typeof parseSdf> | undefined;
  let parseError: string | undefined;
  let stableSince = 0;
  const complete = await pollState(
    async () => {
      let current: Buffer;
      try {
        current = await fs.readFile(sdfPath);
        if (!candidate?.equals(current)) {
          parsed = parseSdf(current);
          candidate = current;
          stableSince = Date.now();
        }
        parseError = undefined;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code && (e as NodeJS.ErrnoException).code !== 'ENOENT')
          throw e;
        parseError = e instanceof Error && !('code' in e) ? e.message : undefined;
        candidate = undefined;
        return undefined;
      }
      return Date.now() - stableSince >= 200 ? current : undefined;
    },
    (v) => !!v,
    8000,
    25,
  );
  const data = complete.value;
  noDialog(await inspect(pid, 'dialogs'));
  if (!data && parseError) throw new Error(`Netlist export failed to parse: ${parseError}`);
  if (!data) throw new Error('Netlist export did not produce a complete stable SDF');
  if (!parsed || !candidate?.equals(data)) throw new Error('Unverified SDF data');
  if (destination !== sdfPath) {
    try {
      await fs.copyFile(destination, destination + '.bak.' + id());
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    await fs.copyFile(sdfPath, destination);
  }
  return { ...parsed, sdfPath: destination, sha256: hash(data) };
}

export async function verifyExportedConnections(
  pid: number | undefined,
  expected: { pins: string[] }[],
  strictSignals = false,
) {
  const netlist = await exportNetlist(pid);
  return {
    ...verifyConnections(netlist, expected, strictSignals),
    sdfPath: netlist.sdfPath,
    sha256: netlist.sha256,
  };
}

export async function wireAndVerify(
  snapshotId: string,
  groups: Parameters<typeof expandLayout>[0],
  pairs: [string, string][],
  settleMs: number,
  preview: boolean,
) {
  const actions = validateSignalPlan(groups, pairs);
  const target = snapshotTarget(snapshotId);
  const before = await inspect(target.pid);
  noDialog(before);
  if (
    !target.title ||
    before.title !== target.title ||
    stateFromMenus(await menus(target.pid)) !== 'stopped'
  )
    throw new Error('Need the same stopped schematic as the screenshot');
  const canvases = before.controls.filter(
    (c) => c.class === 'LX_APPLN_OwnDC' && c.automationId === '5' && c.enabled && !c.offscreen,
  );
  const canvas = canvases[0];
  if (
    canvases.length !== 1 ||
    actions.some((a) => {
      if (a.kind !== 'click') return true;
      const x = a.x + target.bounds.x,
        y = a.y + target.bounds.y;
      return (
        x < canvas.x ||
        x >= canvas.x + canvas.width ||
        y < canvas.y ||
        y >= canvas.y + canvas.height
      );
    })
  )
    throw new Error('Cannot verify all wire points inside the schematic canvas');
  const note = 'Inspect before continuing. Never replay automatically.';
  let result;
  try {
    result = await batch(snapshotId, actions, settleMs, preview);
  } catch (error) {
    if (preview) throw error;
    return { verified: false, error: String(error), note };
  }
  if (preview) return result;
  if (
    result.partial ||
    result.completed !== actions.length ||
    result.screenshot?.title !== target.title
  )
    return { ...result, verified: false, note };
  try {
    const check = await verifyExportedConnections(
      target.pid,
      pairs.map((pins) => ({ pins })),
      true,
    );
    return { ...result, ...check, ...(!check.verified ? { note } : {}) };
  } catch (error) {
    return { ...result, verified: false, verificationError: String(error), note };
  }
}
