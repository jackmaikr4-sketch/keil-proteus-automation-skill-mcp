import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { desktop } from '../dist/src/desktop.js';
const client = new Client({ name: 'course-reopen-check', version: '1.0.0' });
async function call(name, args) {
  const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 180000 });
  const t = r.content
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n');
  if (r.isError) throw new Error(t);
  return JSON.parse(t);
}
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve('dist/src/server.js'), 'proteus'],
    stderr: 'inherit',
  }),
);
try {
  for (const id of process.argv.slice(2)) {
    const dir = path.join('D:\\课程\\任务', '任务' + id, '功能1', '硬件');
    const file = path.join(dir, 'T' + id.replace('-', '_') + '.pdsprj');
    const record = { task: id, file, startedAt: new Date().toISOString() };
    const out = path.join(dir, '验证_最终重开');
    fs.mkdirSync(out, { recursive: true });
    try {
      record.open = await call('proteus_open_project', { file });
      if (!record.open.verified) throw new Error('Open not verified');
      const pid = record.open.pid;
      await desktop('menu', { pid, command: 331 });
      record.run = await call('proteus_simulation', { pid, action: 'start' });
      if (!record.run.verified) throw new Error('Simulation not running');
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'scripts/course-capture.ps1',
          '-Output',
          out,
          '-Count',
          '15',
          '-Interval',
          '250',
        ],
        { windowsHide: true, stdio: 'pipe' },
      );
      record.stop = await call('proteus_simulation', { pid, action: 'stop' });
      record.functionalVerification =
        'Screenshots require visual review; running state alone is not acceptance.';
    } catch (e) {
      record.error = String(e);
    }
    fs.writeFileSync(path.join(out, '重开记录.json'), JSON.stringify(record, null, 2));
    console.log(
      JSON.stringify({
        task: id,
        pid: record.open?.pid,
        running: record.run?.verified,
        error: record.error,
        out,
      }),
    );
    if (record.error) break;
  }
} finally {
  await client.close();
}
