import fs from 'node:fs/promises';
import path from 'node:path';
const base = 'D:/课程/任务/任务1-1/功能1';
const tasks = JSON.parse(await fs.readFile(path.join(base, '制作清单.json'), 'utf8'));
const rows = [],
  receipts = [];
for (const t of tasks) {
  let warnings = 0;
  for (const p of t.programs) {
    const r = JSON.parse(
      await fs.readFile(path.join(path.dirname(p.file), '编译凭证.json'), 'utf8'),
    );
    if (!r.success || !r.artifactVerified) throw Error('Build not verified ' + p.file);
    warnings += r.warningCount;
    receipts.push(r);
  }
  rows.push(`|${t.id}|${t.name}|已编译，0错误、${warnings}警告|已生成|尚未验证|`);
  const status = `# 任务${t.id} ${t.name}：已编译，仿真未完成\n\n2026-11-14安装官方C51工具链后，Keil MCP重编译成功，0错误、${warnings}条警告。HEX、build.log和编译凭证.json位于本题软件目录（双机分别在sender/receiver）。警告如有，均为未调用wait_ms函数的L16链接提示，未修改程序来隐藏警告。\n\n电路和实际仿真仍未完成；单灯题只有空白Proteus工程，其他题尚未绘制。此前C51缺失阻塞已解除，但不能据编译成功判定功能验收通过。\n`;
  for (const dir of [t.software, t.hardware])
    await fs.writeFile(path.join(dir, '验收状态_未完成.md'), status);
}
const index = `# 12项实验当前状态\n\n2026-11-14：C51工具链已补充至D:\\Keil_v5\\C51，保留现有ARM工具链及UV4。使用Keil MCP重编译13份工程全部成功并生成HEX。\n\n|题号|实验|编译|HEX|Proteus仿真|\n|---|---|---|---|---|\n${rows.join('\n')}\n\n7份工程各有1条L16警告，来自未使用的wait_ms函数。全部实际仿真尚未验收。\n\n下一步：绘制12项电路，设置时钟和新HEX，逐项验证行为、时序及按钮边界，保存截图与波形，保存重开确认。\n\n安装使用Keil官方C51 9.61评估包，编译器报告V9.60.7.0 Eval Version；评估版目标代码上限2KB。当前所有工程已成功生成固件。\n\n每题编译凭证含HEX SHA256；总凭证见 固件编译汇总.json。\n`;
for (const dir of [base, path.join(base, '软件'), path.join(base, '硬件')])
  await fs.writeFile(path.join(dir, '总索引_未完成.md'), index);
await fs.writeFile(path.join(base, '固件编译汇总.json'), JSON.stringify(receipts, null, 2));
const install = `# C51工具链安装记录\n\n- 日期：2026-11-14\n- 来源：https://www.keil.com/files/eval/C51V961.EXE\n- 官方MD5：8f0de26cd2613974defd3dd9aedc36ee，已核对一致。\n- Authenticode：Valid，ARM LIMITED。\n- 方式：安装向导以较高权限运行，自动控制不可用；从已校验官方安装包提取完整C51目录，按包内SETUP.INI的C51注册内容补充TOOLS.INI。没有替换原UV4或ARM文件。\n- 路径：D:\\Keil_v5\\C51\\BIN\\C51.exe\n- 原TOOLS.INI备份：D:\\codex-学习软件mcp\\artifacts\\TOOLS-before-C51.ini\n- 安装包：D:\\codex-学习软件mcp\\artifacts\\c51-install\\C51V961-verified.EXE\n- 验证：Keil MCP调用原D:\\Keil_v5\\UV4\\UV4.exe，13份工程均编译成功并生成新HEX。6份零警告、7份各1条未调用函数警告。\n- 限制：官方评估版2KB目标代码限制。本次未安装调试器USB驱动或额外购买许可证。\n- 安装向导可能仍停留在欢迎页；无需继续覆盖安装，可点击Cancel关闭。\n`;
await fs.writeFile(path.join(base, 'C51安装与验证.md'), install);
console.log('13 verified HEX files; status and installation record saved.');
