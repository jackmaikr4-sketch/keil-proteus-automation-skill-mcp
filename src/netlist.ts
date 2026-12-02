import iconv from 'iconv-lite';
export type Netlist = {
  parts: Record<string, { type: string; value: string }>;
  nets: Record<string, [string, string][]>;
};
export function csvRow(line: string) {
  const cells: string[] = [];
  let value = '',
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      cells.push(value);
      value = '';
    } else value += c;
  }
  if (quoted) throw new Error('Unclosed SDF CSV quote');
  cells.push(value);
  return cells;
}
export function parseSdf(data: Buffer | string): Netlist {
  const text = Buffer.isBuffer(data) ? iconv.decode(data, 'gbk') : data;
  const parts: Netlist['parts'] = Object.create(null),
    nets: Netlist['nets'] = Object.create(null);
  const lines = text.replace(/\r/g, '').split('\n');
  let section = '',
    net = '',
    partCount = -1,
    netCount = -1,
    remaining = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('*')) {
      if (remaining) throw new Error('Truncated SDF net');
      const [tag, count] = csvRow(line);
      section = tag;
      if (tag === '*PARTLIST') partCount = Number(count);
      if (tag === '*NETLIST') netCount = Number(count);
      continue;
    }
    if (section === '*PARTLIST') {
      const row = csvRow(line);
      if (row.length < 3 || !row[0] || Object.hasOwn(parts, row[0]))
        throw new Error('Invalid SDF part');
      parts[row[0]] = { type: row[1], value: row[2] };
    } else if (section === '*NETLIST') {
      const row = csvRow(line);
      if (!remaining) {
        if (row.length < 2 || !/^\d+$/.test(row[1]) || Object.hasOwn(nets, row[0]))
          throw new Error('Invalid SDF net header');
        net = row[0];
        remaining = Number(row[1]);
        nets[net] = [];
      } else {
        if (row.length === 2 && /^(PT|PR|GT)$/.test(row[1])) {
          remaining--;
          continue;
        }
        if (row.length < 3 || !Object.hasOwn(parts, row[0]) || !row[2])
          throw new Error('Invalid SDF pin');
        nets[net].push([row[0], row[2]]);
        remaining--;
      }
    }
  }
  if (remaining || partCount !== Object.keys(parts).length || netCount !== Object.keys(nets).length)
    throw new Error('Missing or truncated SDF sections');
  return { parts, nets };
}
export function exportMenu<T extends { name: string; enabled: boolean }>(menus: T[]): T {
  const found = menus.filter((m) =>
    /导出.*(?:网表|网络表)|输出.*(?:网表|网络表)|Export.*Net\s*list|编译.*(?:网表|网络表)|Compile.*Net\s*list/i.test(
      m.name.replace(/&/g, ''),
    ),
  );
  if (found.length !== 1 || !found[0].enabled)
    throw new Error('Export netlist menu missing, disabled or ambiguous');
  return found[0];
}
export function pinMatches(expected: string, actual: string) {
  const norm = (s: string) => s.trim().toUpperCase();
  expected = norm(expected);
  actual = norm(actual);
  return expected === actual || (!expected.includes('/') && actual.split('/').includes(expected));
}
export function verifyConnections(netlist: Netlist, expected: { pins: string[] }[]) {
  if (!expected.length || expected.some((g) => g.pins.length < 2))
    throw new Error('Expected non-empty groups of at least two pins');
  const missing: string[] = [],
    unknownPins: { pin: string; reason: string }[] = [],
    isolatedPins: string[] = [],
    wrongNet: { pins: string[]; nets: string[] }[] = [];
  for (const group of expected) {
    const resolved: string[] = [];
    for (const pin of group.pins) {
      const dot = pin.indexOf('.');
      if (dot < 1 || dot === pin.length - 1) throw new Error('Invalid pin: ' + pin);
      const ref = pin.slice(0, dot),
        name = pin.slice(dot + 1);
      const refs = Object.keys(netlist.parts).filter((r) => r.toUpperCase() === ref.toUpperCase());
      if (refs.length !== 1) {
        missing.push(pin);
        continue;
      }
      const matches = Object.entries(netlist.nets).flatMap(([net, nodes]) =>
        nodes
          .filter(([r, p]) => r === refs[0] && pinMatches(name, p))
          .map(([r, p]) => ({ net, pin: r + '.' + p })),
      );
      if (matches.length !== 1) {
        unknownPins.push({
          pin,
          reason: matches.length
            ? 'ambiguous pin alias or duplicate membership'
            : 'pin absent from exported netlist',
        });
        continue;
      }
      resolved.push(matches[0].net);
      if (new Set(netlist.nets[matches[0].net].map((p) => JSON.stringify(p))).size === 1)
        isolatedPins.push(pin);
    }
    if (resolved.length === group.pins.length && new Set(resolved).size > 1)
      wrongNet.push({ pins: group.pins, nets: resolved });
  }
  return {
    verified: !missing.length && !unknownPins.length && !wrongNet.length && !isolatedPins.length,
    missing: [...new Set(missing)],
    wrongNet,
    isolatedPins: [...new Set(isolatedPins)],
    unknownPins,
  };
}
