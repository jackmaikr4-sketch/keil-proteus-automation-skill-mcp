// Builds an EDIF spec that surrounds each target device with single-pin probes on a 100th grid.
// Usage: node scripts/edif-probe.mjs out.json DEVICE:halfW:halfH [...]
import fs from 'node:fs';
const [out, ...targets] = process.argv.slice(2);
const parts = [],
  nets = [];
let ox = -4000;
for (const t of targets) {
  const [device, hw, hh] = t.split(':');
  const W = Number(hw),
    H = Number(hh);
  const ref = 'T' + parts.filter((p) => p.ref.startsWith('T')).length;
  parts.push({ ref, device, x: ox, y: 0, pins: { ZZZ: [W + 300, H + 300, '999'] } });
  for (let x = -W; x <= W; x += 100)
    for (let y = -H; y <= H; y += 100) {
      const r = `${ref}X${(x + W) / 100}Y${(y + H) / 100}`;
      parts.push({ ref: r, device: 'PRB', x: ox + x + 40, y, pins: { 1: [0, 0, '1'] } });
      nets.push({ name: 'W' + r, pins: [r + '.1'], wireTo: [ox + x, y] });
    }
  ox += 2 * W + 1000;
}
fs.writeFileSync(
  out,
  JSON.stringify(
    { units: { scale: 1, mantissa: 254, exponent: -7 }, page: [10000, 7000], parts, nets, targets },
    null,
    0,
  ),
);
console.log('parts', parts.length);
