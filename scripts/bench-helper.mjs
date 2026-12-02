import { performance } from 'node:perf_hooks';
import { desktop, closeDesktopHelper } from '../dist/src/desktop.js';
const argv = process.argv.slice(2),
  includeInspect = argv.includes('--inspect');
if (includeInspect && !argv.includes('--claude-complete'))
  throw new Error(
    'Inspect requires --claude-complete, only after the user explicitly confirms Claude is finished.',
  );
const pid = Number(argv.find((a) => a.startsWith('--pid='))?.slice(6));
if (includeInspect && (!Number.isInteger(pid) || pid <= 0))
  throw new Error('Inspect requires --pid=<Proteus PID>');
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const results = [];
try {
  for (const action of ['dpi_probe', ...(includeInspect ? ['inspect'] : [])])
    for (const mode of ['oneshot', 'persistent']) {
      closeDesktopHelper();
      process.env.EDA_MCP_HELPER = mode;
      const wall = [],
        helper = [];
      for (let i = 0; i < 20; i++) {
        const start = performance.now(),
          r = await desktop(action, action === 'inspect' ? { pid } : {});
        wall.push(performance.now() - start);
        helper.push(r.helperElapsedMs);
      }
      results.push({
        action,
        mode,
        count: 20,
        firstMs: wall[0],
        medianMs: (percentile(wall, 0.5) + percentile(wall, 0.55)) / 2,
        p95Ms: percentile(wall, 0.95),
        wallMs: wall,
        helperElapsedMs: helper,
      });
    }
  console.log(
    JSON.stringify(
      {
        inspectRun: includeInspect,
        note: 'First request includes cold startup; P95 uses nearest-rank. GUI inspect requires explicit user confirmation.',
        results,
      },
      null,
      2,
    ),
  );
} finally {
  delete process.env.EDA_MCP_HELPER;
  closeDesktopHelper();
}
