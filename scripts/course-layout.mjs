import fs from 'node:fs/promises';
import path from 'node:path';
const root = 'D:/课程/任务';
for (const file of ['config.json', root + '/制作清单.json', root + '/目录迁移凭证.json']) {
  const s = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, s.replace(/^\uFEFF/, ''));
}
const tasks = JSON.parse(await fs.readFile(root + '/制作清单.json', 'utf8'));
const lines = [
  '# 课程任务总索引',
  '',
  '目录格式：任务题号 / 功能1 / 软件、硬件。同题新增不同功能时使用功能2、功能3。',
  '',
  '|任务|名称|软件|硬件与实测状态|',
  '|---|---|---|---|',
];
for (const t of tasks) {
  lines.push(
    `|${t.id}|${t.name}|[软件](./任务${t.id}/功能1/软件/)|[硬件](./任务${t.id}/功能1/硬件/)：${t.id === '1-2' ? '已观察亮灭循环；迁移后重新运行待确认' : t.id === '3-1' ? '电路绘制中，未验收' : '电路待制作，未验收'}|`,
  );
  await fs.writeFile(
    path.join(path.dirname(t.software), '功能说明.md'),
    `# 任务${t.id} 功能1：${t.name}\n\n${t.behavior}\n\n接线：${t.pins}\n\n软件在软件文件夹，Proteus工程在硬件文件夹。编译通过不等于仿真验收通过。\n`,
  );
}
lines.push(
  '',
  '全部13份程序在迁移前编译通过。原始编译凭证保留当时路径，迁移后将重新编译生成新凭证。目录迁移凭证记录文件指纹。',
  '单灯已保存30张连续实拍截图，其余实验尚未完成实际验收。',
);
await fs.writeFile(root + '/总索引.md', lines.join('\n'));
const old = root + '/任务1-1/功能1';
await fs.mkdir(old + '/软件', { recursive: true });
await fs.mkdir(old + '/硬件', { recursive: true });
await fs.writeFile(
  old + '/操作说明.md',
  '# 任务1-1 功能1：软件基本操作\n\n各功能实验已按题号迁移到 D:\\课程\\任务\\任务题号\\功能1。此题为软件使用操作说明，不将其他题工程混放于此。\n\n1. 在对应题的软件目录打开 project.uvproj，执行重新编译，确认0错误和新HEX。\n2. 在硬件目录打开Proteus工程，停止仿真，双击单片机，设置Program File为对应软件目录HEX，核对时钟。\n3. 启动仿真并按功能说明操作，核对结果后保存。\n4. 修改代码后必须重新编译，再停止并启动仿真加载新固件。\n\n旧汇总记录仅供追溯，以课程任务根目录的总索引.md为准。\n',
);
let build = await fs.readFile('scripts/course-build.mjs', 'utf8');
build = build.replace("const base='D:/课程/任务/任务1-1/功能1';", "const base='D:/课程/任务';");
await fs.writeFile('scripts/course-build.mjs', build);
console.log('Updated task layout, manifest, index and future build paths.');
