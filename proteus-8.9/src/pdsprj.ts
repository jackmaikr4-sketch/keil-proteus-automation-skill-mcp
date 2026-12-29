import path from 'node:path';
import zlib from 'node:zlib';
import iconv from 'iconv-lite';

// A .pdsprj is a ZIP archive. Return one entry, or undefined when it is absent.
export function readEntry(zip: Buffer, wanted: string): Buffer | undefined {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a Proteus 8 project archive');
  let offset = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('Damaged project archive');
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const local = zip.readUInt32LE(offset + 42);
    if (zip.toString('utf8', offset + 46, offset + 46 + nameLength) === wanted) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error('Unsupported project compression');
    }
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  return undefined;
}

// Proteus reloads component properties from ROOT.CDB, not from the drawing in ROOT.DSN.
export function storedPrograms(project: Buffer): string[] {
  const cdb = readEntry(project, 'ROOT.CDB');
  if (!cdb) throw new Error('Project has no component database');
  return [...iconv.decode(cdb, 'gbk').matchAll(/\{PROGRAM=([^}\r\n]*)\}/g)].map((m) => m[1]);
}

export function hasProgram(project: Buffer, projectFile: string, hex: string) {
  const dir = path.dirname(projectFile);
  return storedPrograms(project).some(
    (p) => p !== '' && path.resolve(dir, p).toLowerCase() === path.resolve(hex).toLowerCase(),
  );
}
