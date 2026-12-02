import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const phase = process.argv[2] || '1234';
if (!['1234', '5678'].includes(phase)) throw new Error('phase must be 1234 or 5678');
const clients = {};
const evidence = [];
async function call(app, name, args = {}) {
  const r = await clients[app].callTool({ name, arguments: args }, undefined, { timeout: 180000 });
  const value = JSON.parse(r.content.find((x) => x.type === 'text').text);
  evidence.push({ name, value });
  console.log(JSON.stringify({ name, ...value }));
  if (r.isError) throw new Error(value.error);
  return value;
}
try {
  for (const app of ['keil', 'proteus']) {
    clients[app] = new Client({ name: 'acceptance', version: '1.0.0' });
    await clients[app].connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(root, 'dist/src/server.js'), app],
        stderr: 'inherit',
      }),
    );
  }
  await call('proteus', 'proteus_simulation', { action: 'stop' });
  let s = await call('proteus', 'proteus_screenshot', { maximize: true });
  // Installed Proteus 8.13: schematic tab at this position in the current maximized screenshot.
  // The click remains snapshot-bound and is checked by subsequent component dialog identity.
  await call('proteus', 'proteus_click', { snapshotId: s.snapshotId, x: 90, y: 117 });
  const source = path.join(root, 'examples/c51-display/main.c');
  const read = await call('keil', 'keil_read_source', { file: source });
  const current = read.text.match(/digits\[4\] = \{([^}]+)\}/)[0];
  const next = `digits[4] = {${[...phase].join(', ')}}`;
  if (current !== next)
    await call('keil', 'keil_replace_source', {
      file: source,
      oldText: current,
      newText: next,
      expectedSha256: read.sha256,
    });
  const b = await call('keil', 'keil_build', {
    file: path.join(root, 'examples/c51-display/display.uvproj'),
    target: 'Display',
    rebuild: true,
  });
  if (!b.artifactVerified) throw new Error('No verified build artifact');
  await call('proteus', 'proteus_set_firmware', {
    projectFile: path.join(root, 'examples/8051 Timer.pdsprj'),
    reference: 'U1',
    buildId: b.buildId,
    clockHz: 12000000,
  });
  const sim = await call('proteus', 'proteus_simulation', { action: 'start' });
  if (!sim.verified) throw new Error('Simulation start not verified');
  // Starting VSM Studio can select its source tab; show the schematic again.
  s = await call('proteus', 'proteus_screenshot', {});
  await call('proteus', 'proteus_click', { snapshotId: s.snapshotId, x: 90, y: 117 });
  await new Promise((r) => setTimeout(r, 2000));
  s = await call('proteus', 'proteus_screenshot', {});
  await fs.copyFile(s.path, path.join(root, `artifacts/acceptance-${phase}.png`));
  await call('proteus', 'proteus_simulation', { action: 'pause' });
  await call('proteus', 'proteus_simulation', { action: 'stop' });
  await call('proteus', 'proteus_save_project', {
    file: path.join(root, 'examples/8051 Timer.pdsprj'),
  });
} finally {
  await fs.writeFile(
    path.join(root, `artifacts/acceptance-${phase}.json`),
    JSON.stringify(
      { phase, evidence, visualVerification: 'pending human/agent inspection of screenshot' },
      null,
      2,
    ),
  );
  for (const client of Object.values(clients)) await client.close();
}
