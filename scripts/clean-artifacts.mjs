import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pattern = /^(?:screen-[a-f0-9-]+\.png|build-[a-f0-9-]+\.(?:json|log))$/i;
export function cleanupCandidate(name, mtimeMs, now = Date.now()) {
  return pattern.test(name) && mtimeMs < now - 14 * 86400000;
}
export async function cleanArtifacts(dir, { remove = false, now = Date.now() } = {}) {
  const real = await fs.realpath(dir),
    names = await fs.readdir(real),
    results = [];
  // Conservatively keep all records while any workflow/build lock is present.
  if (names.some((n) => n.endsWith('.lock') || n.endsWith('.lock.reap')))
    return { deleted: false, skipped: 'lock present', files: [] };
  for (const name of names) {
    const file = path.join(real, name),
      st = await fs.lstat(file);
    if (!st.isFile() || st.isSymbolicLink() || !cleanupCandidate(name, st.mtimeMs, now)) continue;
    if (remove) {
      if ((await fs.readdir(real)).some((n) => n.endsWith('.lock') || n.endsWith('.lock.reap')))
        break;
      const current = await fs.lstat(file);
      if (
        !current.isFile() ||
        current.isSymbolicLink() ||
        current.mtimeMs !== st.mtimeMs ||
        current.ino !== st.ino
      )
        continue;
      await fs.unlink(file);
    }
    results.push({ file, mtime: new Date(st.mtimeMs).toISOString(), deleted: remove });
  }
  return { deleted: remove, files: results };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).some((x) => x !== '--delete'))
    throw new Error('Usage: node scripts/clean-artifacts.mjs [--delete]');
  console.log(
    JSON.stringify(
      await cleanArtifacts(path.join(root, 'artifacts'), {
        remove: process.argv.includes('--delete'),
      }),
      null,
      2,
    ),
  );
}
