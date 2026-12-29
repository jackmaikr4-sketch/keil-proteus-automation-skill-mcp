import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { ROOT, delay, processGone } from '../src/common.js';
test('native helper exits after normal parent shutdown and abrupt parent death', async () => {
  for (const abrupt of [false, true]) {
    const module = pathToFileURL(path.join(ROOT, 'dist/src/desktop.js')).href;
    const code = `import {desktop} from ${JSON.stringify(module)};const r=await desktop('mutex_probe');console.log(r.pid);${abrupt ? 'setInterval(()=>{},1000);' : ''}`;
    const parent = spawn(process.execPath, ['--input-type=module', '-e', code], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, EDA_MCP_HELPER: 'persistent' },
    });
    let helperPid: number | undefined;
    try {
      helperPid = await new Promise<number>((resolve, reject) => {
        let out = '',
          err = '';
        const timer = setTimeout(() => reject(new Error('Parent probe timed out: ' + err)), 10000);
        parent.stderr.on('data', (x) => (err += x));
        parent.stdout.on('data', (x) => {
          out += x;
          if (out.includes('\n')) {
            clearTimeout(timer);
            resolve(Number(out.trim()));
          }
        });
        parent.on('error', (e) => {
          clearTimeout(timer);
          reject(e);
        });
      });
      assert.ok(Number.isSafeInteger(helperPid) && helperPid! > 0);
      if (abrupt) parent.kill('SIGKILL');
      for (let i = 0; i < 100 && !processGone(helperPid!); i++) await delay(50);
      assert.ok(processGone(helperPid!), `Orphan helper ${helperPid}`);
    } finally {
      parent.kill();
      if (helperPid && !processGone(helperPid)) process.kill(helperPid);
    }
  }
});
