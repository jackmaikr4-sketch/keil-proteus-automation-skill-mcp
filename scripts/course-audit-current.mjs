import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { desktop } from '../dist/src/desktop.js';
const client = new Client({ name: 'circuit-audit', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve('dist/src/server.js'), 'proteus'],
    stderr: 'inherit',
  }),
);
const root = 'D:/课程/任务';
try {
  for (const id of process.argv.slice(2)) {
    const hard = path.join(root, '任务' + id, '功能1', '硬件');
    const out = path.join(hard, '接线复核_20261115');
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(hard, 'T' + id.replace('-', '_') + '.pdsprj');
    const r = await client.callTool(
      { name: 'proteus_open_project', arguments: { file } },
      undefined,
      { timeout: 180000 },
    );
    if (r.isError) throw new Error(JSON.stringify(r));
    const opened = JSON.parse(
      r.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text)
        .join('\n'),
    );
    if (!opened.verified) throw new Error('Open unverified');
    const pid = opened.pid;
    await desktop('menu', { pid, command: 331 });
    const screenshot = await desktop('screenshot', { pid, output: path.join(out, '电路原图.png') });
    execFileSync(
      process.execPath,
      ['scripts/course-netlist.mjs', String(pid), path.join(out, 'current.SDF')],
      { windowsHide: true },
    );
    fs.writeFileSync(
      path.join(out, '打开记录.json'),
      JSON.stringify({ file, pid, screenshot }, null, 2),
    );
    console.log(JSON.stringify({ id, pid, out, screenshot }));
  }
} finally {
  await client.close();
}
