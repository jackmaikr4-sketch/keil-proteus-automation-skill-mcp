// Usage: node scripts/edif-gen.mjs spec.json out.edf
// spec: {units?:{scale:number,mantissa:number,exponent:number}|null, parts:[{ref,device,x,y,value?,pins:{name:[dx,dy]}}], nets:[{name,pins:["U1.P1.0",...]}]}
import fs from 'node:fs';
const [specFile, out] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const id = (s) => 'N_' + Buffer.from(s).toString('hex');
const q = (s) => JSON.stringify(String(s));
const devices = new Map();
for (const p of spec.parts) {
  const d = devices.get(p.device) || {};
  for (const [n, xy] of Object.entries(p.pins)) d[n] = xy;
  devices.set(p.device, d);
}
const tech =
  spec.units === null
    ? ''
    : `  (technology (numberDefinition (scale ${spec.units?.scale ?? 1} (e ${spec.units?.mantissa ?? 1} ${spec.units?.exponent ?? 0}) (unit DISTANCE))))\n`;
let s = `(edif top\n (edifVersion 2 0 0)\n (edifLevel 0)\n (keywordMap (keywordLevel 0))\n (status (written (timeStamp 2026 12 2 0 0 0) (program "edif-gen")))\n (library parts\n  (edifLevel 0)\n${tech}`;
for (const [dev, pins] of devices) {
  const xs = Object.values(pins).map((p) => p[0]),
    ys = Object.values(pins).map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const bx0 = minX + 10,
    bx1 = Math.max(maxX - 10, bx0 + 10),
    by0 = minY - 10,
    by1 = maxY + 10;
  s += `  (cell ${id(dev)} (rename ${id(dev)} ${q(dev)}) (cellType GENERIC)\n   (view Normal (viewType SCHEMATIC)\n    (interface\n`;
  for (const [n, p] of Object.entries(pins))
    s += `     (port (rename ${id(n)} ${q(n)})${p[2] ? ` (designator ${q(p[2])})` : ''} (direction INOUT))\n`;
  s += `     (symbol\n`;
  for (const [n, [x, y]] of Object.entries(pins)) {
    const ix = x <= minX ? x + 10 : x >= maxX ? x - 10 : x;
    const iy = ix === x ? (y <= minY ? y + 10 : y - 10) : y;
    s += `      (portImplementation ${id(n)} (figure WIRE (path (pointList (pt ${x} ${y}) (pt ${ix} ${iy})))) (connectLocation (figure WIRE (dot (pt ${x} ${y})))))\n`;
  }
  s += `      (figure BODY (rectangle (pt ${bx0} ${by0}) (pt ${bx1} ${by1})))))))\n`;
}
s += ` )\n (library sheets\n  (edifLevel 0)\n${tech}  (cell top (cellType GENERIC)\n   (view Normal (viewType SCHEMATIC)\n    (interface)\n    (contents\n     (page SHEET1\n      (pageSize (rectangle (pt 0 0) (pt ${spec.page?.[0] ?? 1100} ${spec.page?.[1] ?? 850})))\n`;
const where = new Map();
for (const p of spec.parts) {
  s += `      (instance ${id(p.ref)} (viewRef Normal (cellRef ${id(p.device)} (libraryRef parts))) (transform (origin (pt ${p.x} ${p.y}))) (designator ${q(p.ref)})${p.value ? ` (property VALUE (string ${q(p.value)}))` : ''})\n`;
  for (const [n, [dx, dy]] of Object.entries(p.pins))
    where.set(p.ref + '.' + n, [p.x + dx, p.y + dy]);
}
for (const net of spec.nets) {
  const pts = net.pins.map((k) => {
    const [r, ...rest] = k.split('.');
    const n = rest.join('.');
    const xy = where.get(r + '.' + n);
    if (!xy) throw new Error('Unknown pin ' + k);
    return { r, n, xy };
  });
  s += `      (net ${id(net.name)} (rename ${id(net.name)} ${q(net.name)})\n       (joined ${pts.map((p) => `(portRef ${id(p.n)} (instanceRef ${id(p.r)}))`).join(' ')})\n`;
  if (net.wireTo) {
    const a = pts[0].xy;
    s += `       (figure WIRE (path (pointList (pt ${a[0]} ${a[1]}) (pt ${net.wireTo[0]} ${net.wireTo[1]}))))\n`;
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1].xy,
      b = pts[i].xy;
    const path =
      a[0] === b[0] || a[1] === b[1]
        ? `(pt ${a[0]} ${a[1]}) (pt ${b[0]} ${b[1]})`
        : `(pt ${a[0]} ${a[1]}) (pt ${b[0]} ${a[1]}) (pt ${b[0]} ${b[1]})`;
    s += `       (figure WIRE (path (pointList ${path})))\n`;
  }
  s += `      )\n`;
}
s += `     ))))\n )\n (design top (cellRef top (libraryRef sheets))))\n`;
const depth = [...s].reduce((d, c) => d + (c === '(' ? 1 : c === ')' ? -1 : 0), 0);
if (depth !== 0) throw new Error('Unbalanced parentheses: ' + depth);
fs.writeFileSync(out, s);
console.log('wrote', out, s.length, 'bytes');
