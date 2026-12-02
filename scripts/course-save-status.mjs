import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const base = 'D:/课程/任务/任务1-1/功能1';
const tasks = JSON.parse(await fs.readFile(path.join(base, '制作清单.json'), 'utf8'));
const index = [
  '# 12项实验制作记录（未完成）',
  '',
  '本次停止原因：当前 D:\\Keil_v5 中缺少 C51 工具链。Keil MCP 实际构建13份工程均报告 requires C51 Toolchain which is not installed，未生成HEX。',
  '',
  '依据用户要求“遇到问题也关机”，保存现有成果后执行关机。不得将源码草稿或空白原理图作为已完成仿真提交。',
  '',
  '## 已保存内容',
  '',
  '- 12项实验对应13份C51源码和独立Keil工程（双机实验2份）。',
  '- 每题中文说明、引脚连接说明。',
  '- 每份工程的真实编译日志build.log、编译凭证.json。',
  '- 单灯实验通过Proteus界面新建了空白工程T1_2.pdsprj，仅有工程容器，尚未布置器件。',
  '',
  '## 逐题状态',
  '',
  '|题号|名称|代码/工程|编译|电路与仿真|',
  '|---|---|---|---|---|',
];
const manifest = [];
for (const t of tasks) {
  for (const p of t.programs) {
    const file = path.join(path.dirname(p.file), 'main.c');
    let code = await fs.readFile(file, 'utf8');
    const match = code.match(/if\(\+\+sub==4\)\{sub=0; ticks\+\+; (static u8 \w+=0;)/);
    if (match) {
      code = code
        .replace('static u8 sub=0;', 'static u8 sub=0; ' + match[1])
        .replace(match[0], match[0].replace(match[1], ''));
      await fs.writeFile(file, code);
    }
    p.code = code;
    manifest.push({
      task: t.id,
      role: p.role,
      file,
      sha256: crypto.createHash('sha256').update(code).digest('hex'),
      status: 'uncompiled: C51 toolchain missing',
    });
  }
  const status = `# 未完成：任务${t.id} ${t.name}\n\n源码与Keil工程已保存，但未通过编译，未生成HEX，未进行实际仿真。\n\n阻塞原因：Keil提示C51 Toolchain is not installed，D:\\Keil_v5\\C51\\BIN不存在。\n\n${t.id === '1-2' ? 'T1_2.pdsprj是通过Proteus界面新建的空白工程，尚未放置元件，不是可运行电路。' : '尚未创建本题Proteus电路工程。'}\n\n恢复工作：安装或恢复合法Keil C51工具链后重新编译，处理编译错误/警告，再按接线说明通过Proteus界面绘制电路、设置新HEX、验证完整行为。全部验收点仍待检查。\n`;
  await fs.writeFile(path.join(t.software, '验收状态_未完成.md'), status);
  await fs.writeFile(path.join(t.hardware, '验收状态_未完成.md'), status);
  index.push(
    `|${t.id}|${t.name}|草稿已保存|C51缺失，失败|${t.id === '1-2' ? '仅空白工程' : '未绘制'}，未验收|`,
  );
}
index.push(
  '',
  '## 继续工作',
  '',
  '1. 恢复合法C51编译器和Keil集成；本次没有升级软件、购买服务或改变许可证。',
  '2. 重新构建13份工程，修正源码错误并确认新HEX。当前代码未经编译，可能还需修正。',
  '3. 完成全部12张电路图，逐题加载新HEX。',
  '4. 实测灯光、按键、显示、定时、PWM和串口，保存截图/波形/日志。',
  '5. 保存重开工程，核对相对HEX路径。',
  '',
  '软件目录：`' + path.join(base, '软件') + '`',
  '硬件目录：`' + path.join(base, '硬件') + '`',
  '',
  '本次源代码指纹在 源码指纹.json。没有固件指纹，因为没有HEX。',
);
await fs.writeFile(path.join(base, '总索引_未完成.md'), index.join('\n'));
await fs.writeFile(path.join(base, '源码指纹.json'), JSON.stringify(manifest, null, 2));
await fs.writeFile(path.join(base, '制作清单.json'), JSON.stringify(tasks, null, 2));
for (const folder of ['软件', '硬件'])
  await fs.writeFile(path.join(base, folder, '总索引_未完成.md'), index.join('\n'));
console.log(
  'Saved source drafts, 13 build failure receipts and incomplete status for all 12 tasks.',
);
