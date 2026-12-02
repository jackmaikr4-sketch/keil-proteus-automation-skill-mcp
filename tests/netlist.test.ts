import { test } from 'node:test';
import assert from 'node:assert/strict';
import iconv from 'iconv-lite';
import { parseSdf, exportMenu, pinMatches, verifyConnections } from '../src/netlist.js';
export const sample =
  '*PARTLIST,2\nU1,AT89C51,"中文,芯片"\nR1,RES,1k\n\n*NETLIST,2\nN1,2\nU1,IO,P0.0/AD0\nR1,PS,1\n\nN2,1\nR1,PS,2\n';
test('GBK SDF parses quoted part values and composite pins', () => {
  const r = parseSdf(iconv.encode(sample, 'gbk'));
  assert.equal(r.parts.U1.value, '中文,芯片');
  assert.deepEqual(r.nets.N1, [
    ['U1', 'P0.0/AD0'],
    ['R1', '1'],
  ]);
  assert.throws(() => parseSdf(sample.replace('N2,1', 'N2,2')), /truncated/i);
  assert.throws(() => parseSdf(''), /sections/);
});
test('pin aliases match whole slash segments and reject prefixes', () => {
  assert.ok(pinMatches('P0.0', 'P0.0/AD0'));
  assert.ok(pinMatches('AD0', 'P0.0/AD0'));
  assert.ok(!pinMatches('P0.0', 'P0.01/AD1'));
  assert.ok(!pinMatches('P0.0/WRONG', 'P0.0/AD0'));
});
test('connection verifier distinguishes missing, unknown, isolated and wrong networks', () => {
  const n = parseSdf(sample);
  assert.equal(verifyConnections(n, [{ pins: ['U1.P0.0', 'R1.1'] }]).verified, true);
  const bad = verifyConnections(n, [
    { pins: ['U1.P0.0', 'R1.2'] },
    { pins: ['U2.P1.0', 'U1.P9.9'] },
  ]);
  assert.equal(bad.verified, false);
  assert.deepEqual(bad.missing, ['U2.P1.0']);
  assert.equal(bad.wrongNet.length, 1);
  assert.deepEqual(bad.isolatedPins, ['R1.2']);
  assert.equal(bad.unknownPins[0].pin, 'U1.P9.9');
  n.nets.N3 = [['U1', 'P0.0/OTHER']];
  assert.equal(verifyConnections(n, [{ pins: ['U1.P0.0', 'R1.1'] }]).unknownPins.length, 1);
});
test('export menu resolves localized names without a command constant', () => {
  for (const name of [
    '导出网表',
    'Export Netlist...',
    'Export &Netlist',
    '编译网络表',
    'Compile Netlist',
  ])
    assert.equal(exportMenu([{ name, enabled: true, command: 123 }]).command, 123);
  assert.throws(() => exportMenu([{ name: 'Export Netlist', enabled: false }]));
  assert.throws(() =>
    exportMenu([
      { name: 'Export Netlist', enabled: true },
      { name: '导出网表', enabled: true },
    ]),
  );
});

test('power net attributes and terminal/reference rows are not component pins', () => {
  const text = sample.replace(
    'N2,1\nR1,PS,2',
    'VCC/VDD,4,CLASS=POWER\nLABEL,GT\nVCC,PT\nVCC/VDD,PR\nR1,PS,2',
  );
  assert.deepEqual(parseSdf(text).nets['VCC/VDD'], [['R1', '2']]);
});
