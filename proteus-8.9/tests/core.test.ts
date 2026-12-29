import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import iconv from 'iconv-lite';
import { ROOT, allowed, hash, run, ARTIFACTS, id } from '../src/common.js';
import { decode, sourceReplace, sourceRead, buildOutcome, checkArtifact } from '../src/keil.js';
import { stateFromMenus, plainMenus, noDialog, property, isTestedVersion } from '../src/proteus.js';
const testRoot = process.env.EDA_MCP_TEST_ROOT || path.join(ROOT, 'examples');
test('build errors, warnings and missing summary are distinguished', () => {
  assert.equal(buildOutcome(0, '0 Error(s), 0 Warning(s)', false).success, true);
  assert.equal(buildOutcome(1, '0 Error(s), 1 Warning(s)', false).success, true);
  assert.equal(buildOutcome(2, '1 Error(s), 0 Warning(s)', false).success, false);
  assert.equal(buildOutcome(0, '', false).success, false);
  assert.equal(buildOutcome(0, '0 Error(s), 0 Warning(s)', true).success, false);
});
test('unknown simulation state is not success', () => {
  assert.equal(stateFromMenus([]), 'unknown');
  const m = (pause: boolean, stop: boolean) => [
    { name: '开始仿真', enabled: true, command: 1, path: '', checked: false },
    { name: '暂停仿真', enabled: pause, command: 2, path: '', checked: false },
    { name: '停止仿真', enabled: stop, command: 3, path: '', checked: false },
  ];
  assert.equal(stateFromMenus(m(false, false)), 'stopped');
  assert.equal(stateFromMenus(m(true, true)), 'running');
  assert.equal(stateFromMenus(m(false, true)), 'paused');
});
test('English VSM Debugging menus and accelerator markers report the simulation state', () => {
  const m = (pause: boolean, stop: boolean) =>
    plainMenus([
      { name: '&Run Simulation\tF12', enabled: !stop, command: 1, path: '', checked: false },
      { name: '&Pause VSM Debugging', enabled: pause, command: 2, path: '', checked: false },
      { name: 'S&top VSM Debugging', enabled: stop, command: 3, path: '', checked: false },
    ]);
  assert.equal(stateFromMenus(m(false, false)), 'stopped');
  assert.equal(stateFromMenus(m(true, true)), 'running');
  assert.equal(stateFromMenus(m(false, true)), 'paused');
});
test('source replacement writes dollar signs literally', async () => {
  const f = path.join(testRoot, 'dollar.a51');
  await fs.writeFile(f, 'WAIT: OLD\n');
  const next = "MOV A,#'$$' ; $& $' $`";
  await sourceReplace(f, 'OLD', next, (await sourceRead(f)).sha256);
  assert.equal((await sourceRead(f)).text, `WAIT: ${next}\n`);
});
test('encoding, backup and stale edit protection on Chinese/space path', async () => {
  const dir = path.join(testRoot, '测试 source');
  await fs.mkdir(dir, { recursive: true });
  const f = path.join(dir, 'test.c');
  const original = iconv.encode('// 中文\r\nint value=1;\r\n', 'gbk');
  await fs.writeFile(f, original);
  await assert.rejects(sourceRead(f), /encoding/);
  const before = await sourceRead(f, 'gbk');
  const r = await sourceReplace(f, 'value=1', 'value=2', before.sha256, 'gbk');
  assert.deepEqual(await fs.readFile(r.backup), original);
  assert.equal((await sourceRead(f, 'gbk')).text, '// 中文\r\nint value=2;\r\n');
  await assert.rejects(sourceReplace(f, 'value=2', 'value=3', before.sha256, 'gbk'), /changed/);
  await assert.rejects(sourceReplace(f, 'value=2', 'value="😀"', r.sha256, 'gbk'), /encoding/);
});
test('deny outside allowedRoots and preserve UTF16 BOM', async () => {
  await assert.rejects(allowed(path.join(ROOT, 'package.json')), /outside/);
  const b = Buffer.concat([Buffer.from([255, 254]), iconv.encode('你好', 'utf16le')]);
  assert.equal(decode(b).text, '你好');
  assert.equal(decode(b).bom.length, 2);
});
test('timeout terminates an owned child process', async () => {
  const r = await run(process.execPath, ['-e', 'setInterval(()=>{},1000)'], 100);
  assert.equal(r.timedOut, true);
});
test('failed build receipts and modified artifacts are rejected', async () => {
  const buildId = id();
  const receipt = path.join(ARTIFACTS, `build-${buildId}.json`);
  await fs.writeFile(receipt, JSON.stringify({ success: false, artifactVerified: false }));
  await assert.rejects(checkArtifact(buildId), /no verified/);
  const file = path.join(testRoot, 'test-stale.hex');
  await fs.writeFile(file, ':00000001FF\n');
  await fs.writeFile(
    receipt,
    JSON.stringify({
      success: true,
      artifactVerified: true,
      artifact: { path: file, sha256: hash('different') },
    }),
  );
  await assert.rejects(checkArtifact(buildId), /changed/);
  await fs.unlink(receipt);
  await fs.unlink(file);
});
test('Program File input is found when its container repeats the label', () => {
  // Geometry recorded from the AT89C51 dialog in Proteus 8.9 SP2.
  const c = (
    cls: string,
    automationId: string,
    name: string,
    x: number,
    y: number,
    width: number,
  ) => ({
    class: cls,
    automationId,
    name,
    x,
    y,
    width,
    height: 24,
    enabled: true,
    offscreen: false,
  });
  const controls = [
    c('Edit', '1001', 'DIL40', 821, 431, 180),
    c('Static', '3584', 'Program File:', 626, 458, 184),
    c('Static', '3585', 'Program File:', 818, 455, 232),
    c('Edit', '256', '', 818, 455, 207),
    c('Static', '3840', 'Clock Frequency:', 626, 485, 184),
    c('Edit', '3841', 'Clock Frequency:', 818, 482, 232),
  ];
  const find = (list: any[], label: RegExp) => property({ controls: list } as any, label);
  assert.equal(find(controls, /Program File/i).automationId, '256');
  assert.equal(find(controls, /Clock Frequency/i).automationId, '3841');
  assert.throws(() => find(controls, /程序文件/), /label not found/);
  assert.throws(
    () => find([...controls, c('Edit', '999', '', 1060, 455, 80)], /Program File/i),
    /input not uniquely found/,
  );
});
test('only versions exercised end to end are reported as tested', () => {
  assert.equal(isTestedVersion('8.9.28501'), true);
  assert.equal(isTestedVersion('8.13.31525'), false);
  assert.equal(isTestedVersion('8.1.0'), false);
  assert.equal(isTestedVersion('8.90.1'), false);
  assert.equal(isTestedVersion('9.2.46216'), false);
});
test('unexpected dialogs including a missing-model error block inputs', () => {
  assert.throws(
    () =>
      noDialog({
        controls: [{ class: '#32770', enabled: true, name: 'Missing simulation model' }],
      } as any),
    /Unexpected dialog/,
  );
  assert.throws(
    () =>
      noDialog({
        controls: [{ class: 'QtWindow', type: 'ControlType.Window', enabled: false }],
      } as any),
    /Unexpected dialog/,
  );
});
