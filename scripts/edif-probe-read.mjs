// Usage: node scripts/edif-probe-read.mjs run-output.txt probe.json out.json
import fs from 'node:fs';
const [runFile, specFile, out] = process.argv.slice(2);
const raw = fs.readFileSync(runFile);
const text =
  raw[0] === 0xff && raw[1] === 0xfe ? raw.subarray(2).toString('utf16le') : raw.toString('utf8');
const line = text.split(/\r?\n/).find((l) => l.startsWith('{"parts'));
const n = JSON.parse(line);
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const strip = (r) => r.replace(/^\{|\}$/g, '');
const geo = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
const report = {};
spec.targets.forEach((t, i) => {
  const ref = 'T' + i;
  const [device, W, H] = [t.split(':')[0], ...t.split(':').slice(1).map(Number)];
  const pins = {};
  const bad = [];
  for (const nodes of Object.values(n.nets)) {
    const mine = nodes.filter(([r]) => strip(r) === ref);
    if (!mine.length) continue;
    const probes = nodes.filter(([r]) => strip(r).startsWith(ref + 'X'));
    for (const [, pin] of mine) {
      if (probes.length === 1) {
        const m = strip(probes[0][0]).match(/X(\d+)Y(\d+)$/);
        pins[pin] = [Number(m[1]) * 100 - W, Number(m[2]) * 100 - H];
      } else bad.push(`${pin}(${probes.length} probes)`);
    }
  }
  geo[device] = pins;
  report[device] = { found: Object.keys(pins).length, unmatched: bad };
});
fs.writeFileSync(out, JSON.stringify(geo, null, 1));
console.log(JSON.stringify(report));
for (const [d, p] of Object.entries(geo)) console.log(d, JSON.stringify(p));
