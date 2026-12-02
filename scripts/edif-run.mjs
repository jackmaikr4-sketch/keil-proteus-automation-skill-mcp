// Usage: node scripts/edif-run.mjs <pid> <file.edf> <DEVICE1,DEVICE2,...> <REF1,REF2,...>
import { execFileSync } from 'node:child_process';
import { desktop, inspect } from '../dist/src/desktop.js';
import { menus, exportNetlist } from '../dist/src/proteus.js';
const [pid, file, devs, refs] = [
  Number(process.argv[2]),
  process.argv[3],
  (process.argv[4] || '').split(',').filter(Boolean),
  (process.argv[5] || '').split(',').filter(Boolean),
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function dialogs() {
  const s = await inspect(pid);
  return { s, d: s.controls.filter((c) => c.class === '#32770' && c.enabled) };
}
async function answer(pattern, buttonName) {
  const { s, d } = await dialogs();
  if (!d.length) return null;
  const text = s.controls
    .filter((c) => c.class === 'Static')
    .map((c) => c.name)
    .join(' ');
  if (!pattern.test(text + ' ' + d.map((x) => x.name).join(' ')))
    throw new Error('Unexpected dialog: ' + d.map((x) => x.name) + ' ' + text);
  const b = s.controls.find(
    (c) => c.class === 'Button' && c.enabled && !c.offscreen && buttonName.test(c.name),
  );
  if (!b) throw new Error('Button not found in dialog: ' + text);
  await desktop('invoke', { pid, automationId: b.automationId, class: 'Button', name: b.name });
  await wait(800);
  return text;
}
// Qt importer button sits at a fixed offset from the window's bottom-right corner.
async function importerButton() {
  const s = await inspect(pid);
  const b = s.bounds;
  return desktop('batch', {
    pid,
    actions: [{ kind: 'click', x: b.width - 72, y: b.height - 59 }],
    settleMs: 300,
    expectedX: b.x,
    expectedY: b.y,
    expectedWidth: b.width,
    expectedHeight: b.height,
  });
}
// EDIF_RESUME=1: importer already finished placing; start from the Close click.
if (!process.env.EDIF_RESUME) {
  const m = await menus(pid);
  const imp = m.find((x) => /Import &ECAD/.test(x.name));
  await desktop('menu', { pid, command: imp.command });
  await wait(1200);
  if (!(await inspect(pid)).controls.some((c) => c.automationId === '1148')) {
    const saved = await answer(/保存|save/i, /否|No/);
    if (saved) log('declined save prompt');
    await wait(800);
  }
  log(
    JSON.stringify(
      await desktop('set_value', { pid, automationId: '1148', class: 'Edit', value: file }),
    ),
  );
  await desktop('invoke', { pid, automationId: '1', class: 'Button' });
  await wait(3000);
  await desktop('screenshot', {
    pid,
    output: process.cwd() + '\\artifacts\\edif-parse.png',
    captureMode: 'window',
  });
  log('continue', JSON.stringify(await importerButton()));
  await wait(4000);
  await desktop('screenshot', {
    pid,
    output: process.cwd() + '\\artifacts\\edif-place.png',
    captureMode: 'window',
  });
}
log('close', JSON.stringify(await importerButton()));
await wait(1500);
const acc = await answer(/accept|接受/i, /是|Yes/);
if (acc) log('accepted partial import:', acc.replace(/\s+/g, ' '));
await wait(1000);
for (const dev of devs) {
  execFileSync('powershell', ['-NoProfile', '-Command', `Set-Clipboard -Value '${dev}'`]);
  const mm = await menus(pid);
  const pick = mm.find((x) => /Pick Parts/.test(x.name));
  await desktop('menu', { pid, command: pick.command });
  await wait(1500);
  await desktop('keys', { pid, keys: '^a' });
  await desktop('keys', { pid, keys: '^v' });
  await wait(2500);
  await desktop('keys', { pid, keys: '{ENTER}' });
  await wait(1500);
  const t = await answer(new RegExp(`'${dev.replace(/[-.]/g, '\\$&')}'`), /是|Yes/);
  log('replace', dev, t ? 'updated' : 'no prompt (already library version or not in design)');
  await desktop('keys', { pid, keys: '{ESC}' });
  await wait(300);
}
for (const ref of refs) {
  const mm = await menus(pid);
  const f = mm.find((x) => /查找并编辑元件|Find.*Edit Component/i.test(x.name));
  await desktop('menu', { pid, command: f.command });
  await wait(800);
  await desktop('set_value', { pid, automationId: '257', class: 'Edit', value: `{${ref}}` });
  await desktop('invoke', { pid, automationId: '1', class: 'Button' });
  await wait(900);
  const { s } = await dialogs();
  const e = s.controls.find((c) => c.automationId === '257' && c.class === 'Edit' && c.enabled);
  if (e && e.value === `{${ref}}`) {
    await desktop('set_value', { pid, automationId: '257', class: 'Edit', value: ref });
    await desktop('invoke', { pid, automationId: '1', class: 'Button' });
    log('renamed', ref);
  } else {
    const left = (await dialogs()).d.length;
    if (left) await desktop('invoke', { pid, automationId: '2', class: 'Button' });
    log('rename skipped', ref, e && e.value);
  }
  await wait(500);
}
const n = await exportNetlist(pid);
console.log(JSON.stringify({ parts: n.parts, nets: n.nets, sdf: n.sdfPath }));
