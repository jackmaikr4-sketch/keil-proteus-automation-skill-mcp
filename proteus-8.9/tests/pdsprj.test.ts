import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import iconv from 'iconv-lite';
import { hasProgram, readEntry, storedPrograms } from '../src/pdsprj.js';

function archive(entries: [string, string, boolean][]) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text, deflate] of entries) {
    const raw = iconv.encode(text, 'gbk');
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(deflate ? 8 : 0, 10);
    head.writeUInt32LE(data.length, 20);
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    central.push(head, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}
const file = 'D:\\课程\\硬件\\a.pdsprj';
const hex = 'D:\\课程\\软件\\led.hex';

test('a HEX path present only in the drawing is not treated as saved', () => {
  const stale = archive([
    ['ROOT.DSN', `{PROGRAM=${hex}}`, true],
    ['ROOT.CDB', '{CLOCK=12MHz}', true],
  ]);
  assert.deepEqual(storedPrograms(stale), []);
  assert.equal(hasProgram(stale, file, hex), false);
});
test('absolute, relative and stored entries resolve to the loaded HEX', () => {
  for (const [value, deflate] of [
    [hex, true],
    ['..\\软件\\LED.hex', false],
  ] as const)
    assert.equal(
      hasProgram(archive([['ROOT.CDB', `{PROGRAM=${value}}`, deflate]]), file, hex),
      true,
    );
  assert.equal(hasProgram(archive([['ROOT.CDB', '{PROGRAM=}', true]]), file, hex), false);
  assert.equal(hasProgram(archive([['ROOT.CDB', '{PROGRAM=b.hex}', true]]), file, hex), false);
});
test('non-archives and missing databases are rejected', () => {
  assert.throws(() => readEntry(Buffer.from('not a project'), 'ROOT.CDB'), /Not a Proteus/);
  assert.throws(() => storedPrograms(archive([['ROOT.DSN', '', false]])), /no component database/);
});
