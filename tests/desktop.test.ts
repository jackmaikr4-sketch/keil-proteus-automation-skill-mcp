import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { desktop, closeDesktopHelper } from '../src/desktop.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, run } from '../src/common.js';
after(closeDesktopHelper);
test('persistent JSON preserves empty and one-element arrays', async () => {
  assert.deepEqual(await desktop('array_probe', { empty: true }), []);
  assert.deepEqual(await desktop('array_probe'), [{ name: '中文' }]);
  assert.deepEqual(await desktop('array_probe', { text: '中文 路径' }), [{ name: '中文 路径' }]);
});
test('native mutex is released between requests and oneshot can coexist with idle persistent helper', async () => {
  const r = await desktop('mutex_probe');
  assert.equal(r.acquired, true);
  process.env.EDA_MCP_HELPER = 'oneshot';
  try {
    assert.equal((await desktop('mutex_probe')).acquired, true);
  } finally {
    delete process.env.EDA_MCP_HELPER;
  }
  assert.equal((await desktop('mutex_probe')).acquired, true);
});
test('PowerShell single click and single-element batch remain arrays without GUI input', async () => {
  for (const mode of ['persistent', 'oneshot']) {
    process.env.EDA_MCP_HELPER = mode;
    try {
      const single = await desktop('click', { dryRun: true, x: 1, y: 2 });
      assert.equal(single.count, 1);
      assert.equal(single.helperMode, mode);
      const batch = await desktop('batch', {
        dryRun: true,
        actions: [{ kind: 'click', x: 1, y: 2 }],
      });
      assert.equal(batch.count, 1);
      assert.equal(single.inputSent, false);
      assert.equal(batch.inputSent, false);
      await assert.rejects(
        desktop('batch', { dryRun: true, actions: [] }),
        /Expected 1..24 actions/,
      );
    } finally {
      delete process.env.EDA_MCP_HELPER;
    }
  }
});
test('double-click guard applies only to nearby same-button clicks within time window', async () => {
  const base = {
    x: 100,
    y: 100,
    button: 'left',
    previousX: 100,
    previousY: 100,
    previousButton: 'left',
    elapsed: 100,
    width: 4,
    height: 4,
    doubleTime: 500,
  };
  assert.equal((await desktop('guard_probe', base)).waitMs, 401);
  for (const change of [{ x: 103 }, { y: 103 }, { button: 'right' }, { elapsed: 501 }])
    assert.equal((await desktop('guard_probe', { ...base, ...change })).waitMs, 0);
  assert.ok((await desktop('guard_probe', { ...base, x: 102 })).waitMs > 0);
});
test('native bitmap check detects fully black and even one non-black pixel', async () => {
  const r = await desktop('black_probe');
  assert.equal(r.black, true);
  assert.equal(r.nonBlack, false);
});
test('desktop script parses and inspect uses cached fields and a generic list', async () => {
  const script = await fs.readFile(path.join(ROOT, 'scripts/desktop.ps1'), 'utf8');
  assert.match(script, /\$c=\$el\.Cached/);
  assert.match(script, /\$items = \[Collections.Generic.List\[object\]\]/);
  for (const field of [
    'Name',
    'AutomationId',
    'ControlType',
    'ClassName',
    'IsEnabled',
    'IsOffscreen',
    'BoundingRectangle',
    'NativeWindowHandle',
  ])
    assert.ok(script.includes("'" + field + "'"));
  const command =
    "$t=$null;$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('scripts/desktop.ps1',[ref]$t,[ref]$e);if($e.Count){$e|Out-String|Write-Error;exit 1}";
  const r = await run('powershell.exe', ['-NoProfile', '-Command', command]);
  assert.equal(r.code, 0, r.stderr);
});
test('native DPI initialization runs before coordinate queries', async () => {
  const r = await desktop('dpi_probe');
  assert.equal(r.dpiAware, true);
  assert.ok(r.width > 0 && r.height > 0);
});
