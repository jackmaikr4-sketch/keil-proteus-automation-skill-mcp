import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'node:path';
const [service, name, json] = process.argv.slice(2);
const client = new Client({ name: 'course-operator', version: '1.0.0' });
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve('dist/src/server.js'), service],
      stderr: 'inherit',
    }),
  );
  const calls = name === 'batch' ? JSON.parse(json) : [{ name, arguments: JSON.parse(json) }];
  for (const call of calls) {
    const result = await client.callTool(call, undefined, { timeout: 180000 });
    console.log(JSON.stringify(result.content.filter((c) => c.type === 'text')));
    if (result.isError) break;
  }
} finally {
  await client.close();
}
