// Real C51 negative test in an isolated copy; does not alter the accepted demo.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = await fs.mkdtemp(path.join(root, 'examples', '编译失败 test-'));
for (const f of ['main.c', 'display.uvproj'])
  await fs.copyFile(path.join(root, 'examples/c51-display', f), path.join(dir, f));
const c = new Client({ name: 'build-failure-acceptance', version: '1' });
const evidence = [];
async function call(name, args) {
  const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 180000 });
  assert.notEqual(r.isError, true);
  const v = JSON.parse(r.content.find((x) => x.type === 'text').text);
  evidence.push({ name, value: v });
  return v;
}
try {
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [path.join(root, 'dist/src/server.js'), 'keil'],
      stderr: 'inherit',
    }),
  );
  const args = { file: path.join(dir, 'display.uvproj'), target: 'Display', rebuild: true };
  const good = await call('keil_build', args);
  assert.equal(good.artifactVerified, true);
  const source = await call('keil_read_source', { file: path.join(dir, 'main.c') });
  await call('keil_replace_source', {
    file: source.file,
    expectedSha256: source.sha256,
    oldText: 'void main(void)',
    newText: 'void main(BROKEN SYNTAX)',
  });
  const bad = await call('keil_build', args);
  assert.equal(bad.success, false);
  assert.equal(bad.artifact, null);
  assert.equal(bad.artifactVerified, false);
  console.log(
    JSON.stringify({
      verified: true,
      goodBuild: good.buildId,
      failedBuild: bad.buildId,
      errorCount: bad.errorCount,
      staleHexRejected: true,
      project: args.file,
    }),
  );
} finally {
  await fs.writeFile(
    path.join(root, 'artifacts/build-failure-acceptance.json'),
    JSON.stringify(evidence, null, 2),
  );
  await c.close();
}
