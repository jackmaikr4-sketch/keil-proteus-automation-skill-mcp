import fs from 'node:fs/promises';
import path from 'node:path';
const base = 'D:/课程/任务/任务1-1/功能1';
const template = await fs.readFile('examples/led-five-modes/led_blink.uvproj', 'utf8');
const tasks = [];
const header = '#include <REG51.H>\ntypedef unsigned char u8;\ntypedef unsigned int u16;\n';
function timer(extra = '', reload = 6) {
  const declaration = (extra.match(/^static u8 \w+=0;/) || [''])[0];
  extra = extra.slice(declaration.length);
  return `
volatile u16 ticks=0;
void timer0_isr(void) interrupt 1 {
 static u8 sub=0; ${declaration}
 if(++sub==4){sub=0; ticks++; ${extra}}
}
void timer_init(void){TMOD=(TMOD&0xF0)|2;TH0=${reload};TL0=${reload};ET0=1;EA=1;TR0=1;}
u16 now(void){u16 n;EA=0;n=ticks;EA=1;return n;}
void wait_ms(u16 n){u16 s=now();while((u16)(now()-s)<n);}
`;
}
const seg = 'u8 code segments[11]={0xC0,0xF9,0xA4,0xB0,0x99,0x92,0x82,0xF8,0x80,0x90,0xBF};\n';
function display(n, init, dp = 'P2', sp = 'P1', reload = 6) {
  return (
    seg +
    `volatile u8 digits[${n}]={${init}};\n` +
    timer(
      `static u8 pos=0;${dp}=0xFF;${sp}=segments[digits[pos]];${dp}=(u8)~(1<<pos);if(++pos==${n})pos=0;`,
      reload,
    )
  );
}
function add(id, name, pins, behavior, code, clock = 12000000, role = 'main') {
  let t = tasks.find((x) => x.id === id);
  if (!t) {
    t = { id, name, pins, behavior, clock, programs: [] };
    tasks.push(t);
  }
  t.programs.push({ role, code: header + code });
}
const ledPins = 'P1.0～P1.7分别接D1～D8阴极；每个阳极串330Ω到+5V，低电平亮。';
add(
  '1-2',
  '单灯闪烁',
  'P1.0接LED阴极；阳极串330Ω到+5V。',
  '亮、灭各500ms。',
  timer() + `void main(void){P1=0xFE;timer_init();while(1){wait_ms(500);P1^=1;}}`,
);
add(
  '3-1',
  '流水灯',
  ledPins,
  '按D1至D8顺序点亮，每步200ms。',
  timer() +
    `void main(void){u8 pos=0;timer_init();while(1){P1=(u8)~(1<<pos);wait_ms(200);pos=(pos+1)&7;}}`,
);
add(
  '3-2',
  '按键控制霓虹灯',
  ledPins + ' P0.0按键接地，外接10kΩ上拉。',
  '松开全亮；按住流水；松开恢复全亮。按键20ms去抖。',
  timer() +
    `
void main(void){u8 raw=0,stable=0,count=0,pos=0,s;u16 last,step=0;P0=0xFF;P1=0;timer_init();last=now();
 while(1){if(now()==last)continue;last=now();s=(P0&1)?0:1;if(s!=raw){raw=s;count=0;}else if(count<20)count++;
 if(count==20&&stable!=raw){stable=raw;pos=0;step=0;P1=stable?0xFE:0;}
 if(stable&&++step>=200){step=0;pos=(pos+1)&7;P1=(u8)~(1<<pos);}
 }}
`,
);
add(
  '3-3',
  '声光报警',
  'P0.0按键接地并10kΩ上拉；P1.1绿灯、P1.2红灯低有效；P1.0经1kΩ驱动NPN基极，发射极接地，集电极接有源蜂鸣器负端，正端+5V，基极10kΩ下拉。',
  '松开绿灯亮；按住红灯250ms翻转且有源蜂鸣器鸣叫。实际声音需另行确认。',
  timer() +
    `
void main(void){u8 raw=0,stable=0,c=0,s;u16 last,flash=0;P0=0xFF;P1=0xFC;timer_init();last=now();
 while(1){if(now()==last)continue;last=now();s=(P0&1)?0:1;if(s!=raw){raw=s;c=0;}else if(c<20)c++;
 if(c==20&&stable!=raw){stable=raw;flash=0;P1=stable?0xFB:0xFC;}
 if(stable&&++flash>=250){flash=0;P1^=4;}
 }}
`,
);
add(
  '3-4',
  'PWM调光',
  'P1.0接LED阴极，阳极串330Ω到+5V；P0.0增亮、P0.1减亮，按键接地并各自10kΩ上拉。',
  '10档10%～100%；上电10%；按住每200ms进一档并循环；释放保持，同时按下保持。',
  `
volatile u16 ticks=0;volatile u8 duty=1;
void pwm_isr(void) interrupt 1 {static u8 slot=0;P1=(slot<duty)?0xFE:0xFF;if(++slot==10){slot=0;ticks++;}}
u16 now(void){u16 n;EA=0;n=ticks;EA=1;return n;}
void main(void){u8 raw=0,stable=0,c=0,s;u16 last,held=0;P0=0xFF;P1=0xFF;TMOD=2;TH0=156;TL0=156;ET0=1;EA=1;TR0=1;last=now();
 while(1){if(now()==last)continue;last=now();s=(~P0)&3;if(s!=raw){raw=s;c=0;}else if(c<20)c++;
 if(c==20&&stable!=raw){stable=raw;held=0;}
 if(stable==1||stable==2){if(++held>=200){held=0;if(stable==1)duty=(duty==10)?1:duty+1;else duty=(duty==1)?10:duty-1;}}else held=0;
 }}
`,
);
add(
  '4-1',
  '八路抢答器',
  'P0.0～7按键接地、每路10kΩ上拉；P2.0～7对应LED低有效；P1.0～7经330Ω分别接共阳数码管a,b,c,d,e,f,g,dp；公共阳极+5V。RST为复位键。',
  '初始显示－；稳定20ms的单个按键锁定0～7并点亮对应灯；多键无胜者；复位清除。',
  seg +
    timer() +
    `
void main(void){u8 raw=0,c=0,s,k,won=0;u16 last;P0=0xFF;P2=0xFF;P1=segments[10];timer_init();last=now();while(1){if(now()==last)continue;last=now();if(won)continue;s=(u8)~P0;if(s!=raw){raw=s;c=0;}else if(c<20)c++;if(c==20&&s&&!(s&(s-1))){for(k=0;k<8;k++)if(s==(1<<k))break;P1=segments[k];P2=(u8)~s;won=1;}}}
`,
);
const sixPins =
  'P1.0～7经330Ω接共阳数码管a,b,c,d,e,f,g,dp；P2.0～5经4.7kΩ接六个PNP位驱动基极（10kΩ基极上拉），发射极+5V、集电极对应位公共阳极；位选低有效，自左向右为P2.0～5。';
add(
  '4-2',
  '生日显示',
  sixPins,
  '动态显示060807，保留首位0，1ms扫描一位。',
  display(6, '0,6,0,8,0,7') + 'void main(void){P1=0xFF;P2=0xFF;timer_init();while(1); }',
);
add(
  '4-3',
  '点阵广告牌',
  'P1.0～7接74LS245 A1～8，B1～8接点阵行阳极；DIR=1，OE=0；P0.0～7经330Ω接列阴极，P0外接上拉。74LS245供电+5V。',
  '行高有效、列低有效；每1ms扫描一行；0～9、心形、箭头各显示1秒。',
  `
u8 code patterns[12][8]={
 {0x3C,0x66,0x6E,0x76,0x66,0x66,0x3C,0},
 {0x18,0x38,0x18,0x18,0x18,0x18,0x7E,0},
 {0x3C,0x66,6,0x0C,0x30,0x60,0x7E,0},
 {0x3C,0x66,6,0x1C,6,0x66,0x3C,0},
 {0x0C,0x1C,0x3C,0x6C,0x7E,0x0C,0x0C,0},
 {0x7E,0x60,0x7C,6,6,0x66,0x3C,0},
 {0x1C,0x30,0x60,0x7C,0x66,0x66,0x3C,0},
 {0x7E,0x66,6,0x0C,0x18,0x18,0x18,0},
 {0x3C,0x66,0x66,0x3C,0x66,0x66,0x3C,0},
 {0x3C,0x66,0x66,0x3E,6,0x0C,0x38,0},
 {0,0x66,0xFF,0xFF,0x7E,0x3C,0x18,0},
 {0x10,0x18,0x1C,0xFE,0xFE,0x1C,0x18,0x10}};
volatile u8 frame=0;
` +
    timer('static u8 row=0;P1=0;P0=(u8)~patterns[frame][row];P1=1<<row;row=(row+1)&7;') +
    `void main(void){P1=0;P0=0xFF;timer_init();while(1){wait_ms(1000);if(++frame==12)frame=0;}}`,
);
add(
  '5-1',
  '简易秒表',
  'P1.0～7经330Ω接共阳数码管段线；P2.0十位/P2.1个位经PNP位驱动，低有效。',
  '硬件定时，00～99每秒加一，99后回到00。',
  display(2, '0,0') +
    `void main(void){u8 value=0;u16 last;P1=0xFF;P2=0xFF;timer_init();last=now();while(1){if((u16)(now()-last)>=1000){last+=1000;if(++value==100)value=0;EA=0;digits[0]=value/10;digits[1]=value%10;EA=1;}}}`,
);
add(
  '5-2',
  '交通灯',
  'P1.5 A红、P1.4 A黄、P1.3 A绿、P1.2 B红、P1.1 B黄、P1.0 B绿，均低有效；P3.2/INT0应急按键接地；P2.0～7段线；P0.0十位/P0.1个位经PNP位选驱动并上拉。',
  '10/3/2/10/3/2秒循环；绿灯闪烁500ms翻转；应急全红、显示－－、冻结阶段及剩余毫秒；松开恢复。',
  `
volatile bit emergency=0;
void emergency_isr(void) interrupt 0 {emergency=1;P1=0xDB;}
` +
    display(2, '1,0', 'P0', 'P2') +
    `
u8 code duration[6]={10,3,2,10,3,2};
void main(void){u8 phase=0,seconds,out;u16 left=10000,last;P0=0xFF;P1=0xF3;P2=0xFF;P3|=4;IT0=1;EX0=1;timer_init();last=now();while(1){if(now()==last)continue;last=now();if(!(P3&4)){emergency=1;}else emergency=0;
 if(emergency){P1=0xDB;EA=0;digits[0]=10;digits[1]=10;EA=1;continue;}
 if(--left==0){if(++phase==6)phase=0;left=(u16)duration[phase]*1000;}
 seconds=(left+999)/1000;EA=0;digits[0]=seconds/10;digits[1]=seconds%10;EA=1;
 switch(phase){case 0:out=0xF3;break;case 1:out=((left/500)&1)?0xF3:0xFB;break;case 2:out=0xEB;break;case 3:out=0xDE;break;case 4:out=((left/500)&1)?0xDE:0xDF;break;default:out=0xDD;}
 EA=0;P1=(!(P3&4)||emergency)?0xDB:out;EA=1;
 }}
`,
);
add(
  '6-1',
  '双机动态口令',
  '发送机P3.1/TXD→接收机P3.0/RXD，共地；两机11.0592MHz。接收机显示：' + sixPins,
  '发送帧STX+935467+ETX，9600bps/8N1；接收端校验完整六位数字帧再显示，初始－－－－－－，每2秒重发。',
  `
void send(u8 ch){SBUF=ch;while(!TI);TI=0;}
` +
    timer('', 26) +
    `
void main(void){u8 i;u8 code password[]="935467";TMOD=0x20;SCON=0x50;TH1=0xFD;TL1=0xFD;PCON&=0x7F;TR1=1;timer_init();wait_ms(200);while(1){send(2);for(i=0;i<6;i++)send(password[i]);send(3);wait_ms(2000);}}
`,
  11059200,
  'sender',
);
add(
  '6-1',
  '双机动态口令',
  '',
  '',
  display(6, '10,10,10,10,10,10', 'P2', 'P1', 26) +
    `
void main(void){u8 ch,count=0,i;u8 buf[6];bit receiving=0;P1=0xFF;P2=0xFF;TMOD=0x20;SCON=0x50;TH1=0xFD;TL1=0xFD;PCON&=0x7F;TR1=1;timer_init();while(1){if(RI){ch=SBUF;RI=0;if(ch==2){count=0;receiving=1;}else if(receiving&&ch==3){if(count==6){EA=0;for(i=0;i<6;i++)digits[i]=buf[i];EA=1;}receiving=0;}else if(receiving){if(ch>='0'&&ch<='9'&&count<6)buf[count++]=ch-'0';else receiving=0;}}}}
`,
  11059200,
  'receiver',
);
add(
  '6-3',
  '串行扩展显示',
  'P3.0/RXD→第一片74LS164 A，B=1；第一片QH→第二片A，B=1；P3.1/TXD→两片CLK；两片MR上拉；第一片QA～QH经330Ω接个位共阳数码管a～dp，第二片对应十位，公共阳极+5V。',
  '串口模式0；先发送十位5再发送个位4。74LS164移位方向与8051低位先发送相反，软件对每字节做位反转。显示54。',
  `
u8 reverse(u8 n){u8 i,r=0;for(i=0;i<8;i++){r=(r<<1)|(n&1);n>>=1;}return r;}
void shift(u8 n){SBUF=reverse(n);while(!TI);TI=0;}
void main(void){SCON=0;shift(0x92);shift(0x99);while(1);}
`,
);
for (const t of tasks) {
  const folder = `任务${t.id}_${t.name}`;
  t.software = path.join(base, '软件', folder);
  t.hardware = path.join(base, '硬件', folder);
  await fs.mkdir(t.software, { recursive: true });
  await fs.mkdir(t.hardware, { recursive: true });
  for (const p of t.programs) {
    const dir = t.programs.length === 1 ? t.software : path.join(t.software, p.role);
    await fs.mkdir(dir, { recursive: true });
    p.file = path.join(dir, 'project.uvproj');
    p.target = 'T' + t.id.replace('-', '_') + '_' + p.role;
    const xml = template
      .replace('<TargetName>LED_Blink</TargetName>', `<TargetName>${p.target}</TargetName>`)
      .replace('<OutputName>led_blink</OutputName>', '<OutputName>firmware</OutputName>')
      .replace('CLOCK(12000000)', `CLOCK(${t.clock})`);
    await fs.writeFile(p.file, xml, { flag: 'wx' });
    await fs.writeFile(path.join(dir, 'main.c'), p.code, { flag: 'wx' });
  }
  const readme = `# 任务${t.id} ${t.name}\n\n状态：源码已生成；编译与实际仿真状态请查验收记录，不代表已验收。\n\n## 行为\n${t.behavior}\n\n## 引脚\n${t.pins}\n\n## 最小系统\nAT89C51，${t.clock}Hz，+5V，VCC/40脚接+5V，GND/20脚接地，EA/31脚接+5V。RST/9脚10kΩ下拉、10µF接+5V，复位按钮接+5V；晶振接18/19脚，各22pF对地。Proteus芯片Clock Frequency也设为${t.clock}。\n\n## 操作\n1. 用Keil打开project.uvproj（双机分别打开sender和receiver）。\n2. Rebuild全部重建，确认0错误并生成firmware.hex。\n3. Proteus停止仿真，在MCU属性中选择对应新HEX；双机分别加载。\n4. 程序文件建议使用从本题硬件目录到软件目录的相对路径。\n5. 运行后按本题行为逐项检查，未通过不能作为已完成实验提交。\n\n## 验证要求\n核对时钟、引脚、LED/数码管极性；保存完整周期与按钮边界状态。定时参数来自12T标准8051。计时和PWM仍需通过Proteus波形实测。\n`;
  await fs.writeFile(path.join(t.software, '使用说明.md'), readme, { flag: 'wx' });
  await fs.writeFile(path.join(t.hardware, '接线与状态.md'), readme, { flag: 'wx' });
}
await fs.writeFile(path.join(base, '制作清单.json'), JSON.stringify(tasks, null, 2));
console.log(
  'Created ' +
    tasks.length +
    ' tasks and ' +
    tasks.reduce((n, t) => n + t.programs.length, 0) +
    ' C51 projects.',
);
