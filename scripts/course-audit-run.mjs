import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const c = new Client({ name: 'audit-runtime', version: '1.0.0' });
await c.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve('dist/src/server.js'), 'proteus'],
    stderr: 'inherit',
  }),
);
try {
  for (const id of process.argv.slice(2)) {
    const out = path.join('D:/课程/任务', '任务' + id, '功能1/硬件/接线复核_20261115');
    const { pid } = JSON.parse(fs.readFileSync(path.join(out, '打开记录.json')));
    const r = await c.callTool(
      { name: 'proteus_simulation', arguments: { pid, action: 'start' } },
      undefined,
      { timeout: 180000 },
    );
    const run = JSON.parse(
      r.content
        .filter((x) => x.type === 'text')
        .map((x) => x.text)
        .join('\n'),
    );
    if (!run.verified) throw Error(JSON.stringify(run));
    const count = { '4-3': 75, '5-1': 50, '5-2': 90 }[id] ?? 8;
    const interval = { '4-3': 250, '5-1': 300, '5-2': 400 }[id] ?? 250;
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        'scripts/course-capture.ps1',
        '-Output',
        path.join(out, '运行'),
        '-Count',
        String(count),
        '-Interval',
        String(interval),
      ],
      { windowsHide: true },
    );
    const stop = await c.callTool(
      { name: 'proteus_simulation', arguments: { pid, action: 'stop' } },
      undefined,
      { timeout: 180000 },
    );
    fs.writeFileSync(
      path.join(out, '运行记录.json'),
      JSON.stringify({ run, stop, visualReviewRequired: true }, null, 2),
    );
    console.log(id + ' captured ' + count + ' frames');
  }
} finally {
  await c.close();
}
