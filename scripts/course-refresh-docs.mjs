import fs from 'node:fs';
import path from 'node:path';
const root = 'D:/课程/任务';
const tasks = JSON.parse(fs.readFileSync(root + '/制作清单.json', 'utf8'));
const status = {
  '1-2':
    '已观察多个亮灭周期，示波器100ms/格时脉冲约5格，支持亮灭各约500ms；属于栅格读数，未做游标误差测量。',
  '3-1':
    '八灯完整流水循环已实测，示波器100ms/格时P1.0低脉冲约2格，对应点亮约200ms；未做游标误差测量。',
  '3-2': '松开全亮、按住流水、释放恢复全亮已实测。',
  '3-3':
    '正常绿灯、按住红灯闪烁、释放恢复已实测。BC547驱动有源蜂鸣器，实测正常0.00V、报警约4.69V、释放0.00V；实际扬声器听音未确认。',
  '3-4': '示波器观察约1kHz PWM；增亮、减亮、长按循环、释放保持、双键保持已实测。',
  '4-1': '八路编号0～7、对应灯、首次锁定、复位及多键拒绝已实测，逐路截图读数已核对。',
  '4-2': '六位共阳动态显示060807已实测，保留首位0。',
  '4-3': '0～9、心形及箭头十二幅完整循环已实测，64个像素逐点匹配通过。',
  '5-1': '00～99计数、09→10、99→00及仿真时间已实测。',
  '5-2': '完整灯序与倒计时、应急全红显示－－、保持与释放恢复已实测；剩余毫秒冻结尚未做精确测量。',
  '6-1':
    '双机实际接收并显示935467；改发123456时显示同步改变，五位残缺帧被拒绝。发送端硬件UART，接收端定时器软件UART，9600bps/8N1；不是双端硬件串口实现。',
  '6-3':
    '两片74LS164级联及实际显示54已实测；诊断重复发送时测得模式0时钟约1μs周期，最终程序已恢复单次写入。',
};
const pnps =
  'PNP位选实际使用BC557，基极串1kΩ、基极10kΩ上拉、集电极10kΩ下拉，发射极+5V，集电极连接对应位公共阳极。';
for (const t of tasks) {
  t.pins = t.pins.replaceAll('4.7kΩ', '1kΩ');
  if (t.id === '3-3')
    t.pins = t.pins.replace('，基极10kΩ下拉', '') + ' 蜂鸣器两端并联直流电压表，用于检查驱动电压。';
  if (t.id === '4-1') t.pins = t.pins.replace('每路10kΩ上拉', 'RESPACK-8数字上拉');
  if (['4-2', '5-1', '5-2', '6-1'].includes(t.id)) t.pins += ' ' + pnps;
  if (t.id === '4-3')
    t.pins =
      'P1.0～7接74LS245 A0～7，B0～7接ROW0～7；DIR接VCC、CE接GND。点阵旋转90°，8～1脚分别接ROW0～7；H～A脚分别经330Ω接P0.0～7，P0使用RESPACK-8数字上拉。';
  if (t.id === '5-2') t.pins += ' P0.0和P0.1各使用1kΩ上拉。';
  if (t.id === '6-1')
    t.pins +=
      ' 实际最终实现：发送端使用Timer1产生硬件UART波特率；接收端Timer0以96个机器周期为一个串行位进行软件采样，Timer1用于数码管扫描。接收端未硬编码口令。帧为STX、六位ASCII数字、ETX，字节间隔2ms。';
  const hard = path.join(root, '任务' + t.id, '功能1', '硬件'),
    soft = path.join(root, '任务' + t.id, '功能1', '软件');
  let reopen = '最终重新打开检查尚未完成。';
  const rec = path.join(hard, '验证_最终重开', '重开记录.json');
  if (fs.existsSync(rec)) {
    const r = JSON.parse(fs.readFileSync(rec, 'utf8'));
    reopen = r.error
      ? '最终重开检查存在异常：' + r.error
      : '已在新启动的Proteus窗口重新打开并启动仿真；启动状态不替代各项功能检查。';
  }
  const text = `# 任务${t.id}：${t.name}\n\n## 当前状态\n${status[t.id]}\n\n${reopen}\n\n## 目标行为\n${t.behavior}\n\n## 实际接线\n${t.pins}\n\nAT89C51，时钟${t.clock}Hz，5V供电；EA接VCC，RST采用1kΩ下拉、10µF接VCC；晶振两端各22pF接地。芯片隐藏电源脚由VCC/GND电源网络连接。复位按钮以实际图中配置为准，没有按钮时停止再运行可重新上电。\n\n## 文件与运行\n软件保存在本功能的“软件”目录，电路保存在“硬件”目录的T${t.id.replace('-', '_')}.pdsprj。${t.id === '6-1' ? '软件分sender和receiver两个独立工程；U2为发送端，U1为接收端。' : 'Keil工程为project.uvproj。'}\n\n1. 打开Keil工程，重新编译并确认零错误。\n2. 打开Proteus工程，停止仿真，核对单片机Program File与时钟。固件使用本功能软件目录中的firmware.hex；双机分别指定对应子目录。\n3. 点击运行，按目标行为测试。修改代码后需重新编译，并停止再启动仿真。\n4. 实测证据见硬件目录各“验证”子目录和加载凭证；早期失败截图保留用于追溯，不代表最终结果。\n\n## 验收说明\n${status[t.id]}\n本记录区分实际观察与待测项目，不将编译或启动成功等同于功能验收。\n`;
  fs.writeFileSync(path.join(hard, '接线与状态.md'), text);
  fs.writeFileSync(path.join(soft, '使用说明.md'), text);
  fs.writeFileSync(path.join(path.dirname(hard), '功能说明.md'), text);
  for (const dir of [hard, soft]) {
    const stale = path.join(dir, '验收状态_未完成.md');
    if (fs.existsSync(stale))
      fs.writeFileSync(
        stale,
        '# 验收状态索引\n\n此文件名为早期制作阶段保留。当前状态以本题功能说明和硬件目录各验证记录为准。\n\n' +
          status[t.id] +
          '\n\n' +
          reopen +
          '\n',
      );
  }
  const oldReport = path.join(hard, '仿真验证记录.md');
  if (
    fs.existsSync(oldReport) &&
    fs.existsSync(rec) &&
    !JSON.parse(fs.readFileSync(rec, 'utf8')).error
  ) {
    let s = fs.readFileSync(oldReport, 'utf8');
    s = s
      .replaceAll('待完成最终重开复测。', '已完成最终重新打开复测，证据见验证_最终重开。')
      .replaceAll('最终保存后重新打开复测待完成', '最终保存后已重新打开复测')
      .replaceAll('最终重开待测', '最终重开已完成')
      .replaceAll('最终重开复测待完成。', '已完成最终重开复测。');
    fs.writeFileSync(oldReport, s);
  }
}
const lines = [
  '# 课程任务总索引',
  '',
  '保存结构：任务编号 / 功能1 / 软件、硬件。后续新增功能按功能2、功能3分别建立。',
  '',
  '任务1-1为软件基本操作，见任务1-1/功能1/操作说明.md。',
  '',
  '|任务|名称|当前实测状态|',
  '|---|---|---|',
  ...tasks.map((t) => `|[任务${t.id}](./任务${t.id}/功能1/功能说明.md)|${t.name}|${status[t.id]}|`),
  '',
  '每项的软件与硬件均已放入对应任务目录。双机有两份程序，总计13份Keil程序。构建记录见固件编译汇总.json；具体截图、重开记录、加载凭证位于各题硬件目录。',
  '没有标注为通过的测量或功能仍未验收。任务6-1接收端采用软件UART，不能作为双端硬件串口实验验收。',
];
fs.writeFileSync(root + '/总索引.md', lines.join('\n'));
console.log('Updated current documentation without changing projects or historical evidence.');
