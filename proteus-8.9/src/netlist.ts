import iconv from 'iconv-lite';
export type Netlist = {
  parts: Record<string, { type: string; value: string }>;
  nets: Record<string, [string, string][]>;
  powerNets?: string[];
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
  const powerNets = new Set<string>();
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
        if (row.slice(2).some((field) => /^CLASS=POWER$/i.test(field.trim()))) powerNets.add(net);
        remaining = Number(row[1]);
        nets[net] = [];
      } else {
        // Labels and terminals count toward the SDF node count, but have no component pin.
        if (row.length === 2 && row[0] && /^(PT|PR|GT|LBL)$/.test(row[1])) {
          if (row[1] !== 'LBL') powerNets.add(net);
          remaining--;
          continue;
        }
        if (row.length < 3 || !Object.hasOwn(parts, row[0]) || !row[2])
          throw new Error(`Invalid SDF pin in net ${net} (${row[1] || 'missing type'})`);
        nets[net].push([row[0], row[2]]);
        remaining--;
      }
    }
  }
  if (remaining || partCount !== Object.keys(parts).length || netCount !== Object.keys(nets).length)
    throw new Error('Missing or truncated SDF sections');
  return { parts, nets, powerNets: [...powerNets] };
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
export function verifyConnections(
  netlist: Netlist,
  expected: { pins: string[] }[],
  strictSignals = false,
) {
  if (!expected.length || expected.some((g) => g.pins.length < 2))
    throw new Error('Expected non-empty groups of at least two pins');
  const missing: string[] = [],
    unknownPins: { pin: string; reason: string }[] = [],
    isolatedPins: string[] = [],
    wrongNet: { pins: string[]; nets: string[] }[] = [];
  // Index all names once. Retain collisions instead of picking the first alias.
  const refs = new Map<string, string | null>();
  for (const ref of Object.keys(netlist.parts)) {
    const key = ref.toUpperCase();
    refs.set(key, refs.has(key) ? null : ref);
  }
  type Hit = { net: string; pin: string };
  const index = new Map<string, Hit | null>();
  for (const [net, nodes] of Object.entries(netlist.nets)) {
    for (const [ref, name] of nodes) {
      const full = name.trim().toUpperCase();
      const hit = { net, pin: ref + '.' + name };
      for (const alias of new Set([full, ...full.split('/')])) {
        if (!alias) continue;
        const key = ref + '.' + alias;
        index.set(key, index.has(key) ? null : hit);
      }
    }
  }
  const unexpectedPins: { net: string; pins: string[] }[] = [];
  const power = new Set(netlist.powerNets);
  const powerConflicts = new Set<string>();
  const checked = new Set<string>();
  for (const group of expected) {
    const resolved: string[] = [];
    const physical = new Set<string>();
    for (const pin of group.pins) {
      const dot = pin.indexOf('.');
      if (dot < 1 || dot === pin.length - 1) throw new Error('Invalid pin: ' + pin);
      const ref = pin.slice(0, dot),
        name = pin.slice(dot + 1);
      const actual = refs.get(ref.toUpperCase());
      if (!actual) {
        missing.push(pin);
        continue;
      }
      const hit = index.get(actual + '.' + name.trim().toUpperCase());
      if (!hit) {
        unknownPins.push({
          pin,
          reason:
            hit === null
              ? 'ambiguous pin alias or duplicate membership'
              : 'pin absent from exported netlist',
        });
        continue;
      }
      if (physical.has(hit.pin) || (strictSignals && checked.has(hit.pin))) {
        unknownPins.push({ pin, reason: 'same physical pin requested more than once' });
        continue;
      }
      physical.add(hit.pin);
      checked.add(hit.pin);
      resolved.push(hit.net);
      if (netlist.nets[hit.net].length === 1) isolatedPins.push(pin);
    }
    if (resolved.length !== group.pins.length) continue;
    if (new Set(resolved).size > 1) wrongNet.push({ pins: group.pins, nets: resolved });
    else if (strictSignals) {
      const net = resolved[0];
      if (power.has(net)) powerConflicts.add(net);
      const extra = netlist.nets[net].map(([r, p]) => r + '.' + p).filter((p) => !physical.has(p));
      if (extra.length) unexpectedPins.push({ net, pins: extra });
    }
  }
  return {
    verified:
      !missing.length &&
      !unknownPins.length &&
      !wrongNet.length &&
      !isolatedPins.length &&
      !unexpectedPins.length &&
      !powerConflicts.size,
    unexpectedPins,
    powerConflicts: [...powerConflicts],
    missing: [...new Set(missing)],
    wrongNet,
    isolatedPins: [...new Set(isolatedPins)],
    unknownPins,
  };
}
