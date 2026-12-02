import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const base = 'D:/课程/任务';
const tasks = JSON.parse(await fs.readFile(path.join(base, '制作清单.json'), 'utf8'));
const client = new Client({ name: 'course-build', version: '1.0.0' });
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve('dist/src/server.js'), 'keil'],
      stderr: 'inherit',
    }),
  );
  for (const t of tasks)
    for (const p of t.programs) {
      const r = await client.callTool(
        { name: 'keil_build', arguments: { file: p.file, target: p.target, rebuild: true } },
        undefined,
        { timeout: 180000 },
      );
      const text = r.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text)
        .join('\n');
      await fs.writeFile(path.join(path.dirname(p.file), '编译凭证.json'), text);
      let result;
      try {
        result = JSON.parse(text);
      } catch {
        result = { error: text };
      }
      if (result.logPath)
        await fs.copyFile(result.logPath, path.join(path.dirname(p.file), 'build.log'));
      console.log(t.id, p.role, JSON.stringify(result));
    }
} finally {
  await client.close();
}
