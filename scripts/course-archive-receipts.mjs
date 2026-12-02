import fs from 'node:fs';
import path from 'node:path';
const root = 'D:\\课程\\任务';
let count = 0;
for (const name of fs
  .readdirSync('artifacts')
  .filter((n) => n.startsWith('firmware-') && n.endsWith('.json'))) {
  let r;
  try {
    r = JSON.parse(fs.readFileSync(path.join('artifacts', name), 'utf8'));
  } catch {
    continue;
  }
  if (!r.verified || !r.project || !/^D:\\课程\\任务\\任务[^\\]+\\功能\d+\\硬件\\/.test(r.project))
    continue;
  if (!fs.existsSync(r.project)) continue;
  const dir = path.join(path.dirname(r.project), '加载凭证');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join('artifacts', name), path.join(dir, name));
  count++;
}
console.log('Copied verified load receipts:', count);
