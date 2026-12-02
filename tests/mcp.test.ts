import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT } from '../src/common.js';
for (const app of ['keil', 'proteus'])
  test(`${app}: real stdio handshake, tools and call`, async () => {
    const client = new Client({ name: 'integration-test', version: '1.0.0' });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(ROOT, 'dist/src/server.js'), app],
      stderr: 'pipe',
      env: process.env.EDA_MCP_CONFIG ? { EDA_MCP_CONFIG: process.env.EDA_MCP_CONFIG } : undefined,
    });
    try {
      await client.connect(transport);
      const list = await client.listTools();
      assert.ok(list.tools.length >= 6);
      assert.equal(new Set(list.tools.map((t) => t.name)).size, list.tools.length);
      if (app === 'proteus') {
        assert.ok(list.tools.some((t) => t.name === 'proteus_batch_actions'));
        const batch = list.tools.find((t) => t.name === 'proteus_batch_actions')!;
        assert.equal((batch.inputSchema.properties!.settleMs as any).default, 60);
        assert.equal((batch.inputSchema.properties!.settleMs as any).minimum, 20);
        const click = list.tools.find((t) => t.name === 'proteus_click')!;
        assert.equal((click.inputSchema.properties!.inspectAfter as any).default, false);
        const shot = list.tools.find((t) => t.name === 'proteus_screenshot')!;
        assert.equal((shot.inputSchema.properties!.captureMode as any).default, 'screen');
        const invalidMode = await client.callTool({
          name: 'proteus_screenshot',
          arguments: { captureMode: 'invalid' },
        });
        assert.equal(invalidMode.isError, true);
        assert.ok(list.tools.some((t) => t.name === 'proteus_export_netlist'));
        assert.ok(list.tools.some((t) => t.name === 'proteus_verify_connections'));
        const bad = await client.callTool({
          name: 'proteus_batch_actions',
          arguments: {
            snapshotId: '00000000-0000-4000-8000-000000000000',
            actions: [{ kind: 'escape' }],
          },
        });
        assert.equal(bad.isError, true);
      }
      const r = await client.callTool({ name: `${app}_installation_check`, arguments: {} });
      assert.notEqual(r.isError, true);
      const invalid = await client.callTool({
        name: app === 'keil' ? 'keil_read_project' : 'proteus_open_project',
        arguments: { file: path.join(ROOT, 'package.json') },
      });
      assert.equal(invalid.isError, true);
    } finally {
      await client.close();
    }
  });
