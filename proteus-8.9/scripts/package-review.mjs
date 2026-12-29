import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function includeInPackage(relative) {
  const p = relative.replaceAll('\\', '/').toLowerCase();
  if (p === 'tia-portal/artifacts/admin-token.txt' || p.endsWith('/admin-token.txt')) return false;
  return (
    /^(src|tests|dist)\//.test(p) ||
    [
      '.gitignore',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'readme.md',
      'performance-review-2026-12-02.md',
      'upgrade-report-2026-12-02.md',
      'scripts/desktop.ps1',
      'scripts/install.ps1',
      'scripts/register-codex.ps1',
      'scripts/setup-review-package.ps1',
      'scripts/clean-artifacts.mjs',
      'scripts/package-review.mjs',
      'scripts/probe-canvas.ps1',
      'scripts/create-sequence-sources.ps1',
    ].includes(p)
  );
}
export async function packageFiles(dir = root, prefix = '') {
  const files = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix + e.name;
    if (e.isSymbolicLink()) continue;
    if (
      e.isDirectory() &&
      ['src', 'tests', 'dist', 'scripts'].some((n) => rel === n || rel.startsWith(n + '/'))
    )
      files.push(...(await packageFiles(path.join(dir, e.name), rel + '/')));
    else if (e.isFile() && includeInPackage(rel)) files.push(rel);
  }
  return files;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = await packageFiles();
  if (process.argv.includes('--list')) console.log(JSON.stringify(files, null, 2));
  else {
    const target = path.join(root, 'releases', 'Keil-Proteus-MCP-0.3.0-review');
    await fs.mkdir(target); // Refuse overwriting a previous review package.
    for (const f of files) {
      await fs.mkdir(path.dirname(path.join(target, f)), { recursive: true });
      await fs.copyFile(path.join(root, f), path.join(target, f));
    }
    await fs.mkdir(path.join(target, 'examples'));
    const cfg = {
      keilExe: 'D:\\Keil_v5\\UV4\\UV4.exe',
      proteusExe:
        'D:\\Program Files (x86)\\Labcenter Electronics\\Proteus 8 Professional\\BIN\\PDS.EXE',
      allowedRoots: [path.join(target, 'examples')],
      buildTimeoutMs: 120000,
      desktopTimeoutMs: 30000,
    };
    await fs.writeFile(path.join(target, 'config.json'), JSON.stringify(cfg, null, 2));
    await fs.writeFile(
      path.join(target, 'START-HERE.txt'),
      'Read UPGRADE-REPORT-2026-12-02.md. After extraction run scripts/setup-review-package.ps1 to regenerate local config and install/build/test. No personal projects or node_modules included.',
    );
    const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
    const command = `$ProgressPreference='SilentlyContinue'; Compress-Archive -LiteralPath ${quote(target)} -DestinationPath ${quote(target + '.zip')}`;
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
      { windowsHide: true },
    );
    console.log(target + '.zip');
  }
}
