from pathlib import Path
import csv,re,json,hashlib
ROOT=Path('D:/课程/任务')
IDS=['1-2','3-1','3-2','3-3','3-4','4-1','4-2','4-3','5-1','5-2','6-1','6-3']
results=[]
for id in IDS:
 hard=ROOT/('任务'+id)/'功能1/硬件'; out=hard/'接线复核_20261115'; f=out/'current.SDF'
 if not f.exists():continue
 s=f.read_text(encoding='gbk'); parts={}
 for row in csv.reader(s.split('*PARTLIST,')[1].split('\n',1)[1].split('*NETLIST,')[0].strip().splitlines()):
  if row:parts[row[0]]={'type':row[1],'value':row[2],'raw':','.join(row[3:])}
 nets={}; lookup={}; checks=[]
 for b in re.split(r'\n\s*\n',s.split('*NETLIST,')[1].split('\n',1)[1].strip()):
  ls=b.splitlines(); name=ls[0].split(',')[0]; nodes=[]
  for row in csv.reader(ls[1:]):
   if len(row)>=3 and row[0] in parts:
    p=(row[0],row[2]);nodes.append(p);lookup[p]=name
  nets[name]=nodes
 def ck(label,ok):checks.append({'check':label,'passed':bool(ok)})
 def net(p):return lookup.get(tuple(p))
 def same(*ps):return bool(ps) and net(ps[0]) is not None and len({net(p) for p in ps})==1
 def power(p,kind):return (net(p) or '').startswith(kind)
 def respath(a,b,value=None):
  return any((not value or d['value']==value) and (same(a,(r,'1')) and same(b,(r,'2')) or same(a,(r,'2')) and same(b,(r,'1'))) for r,d in parts.items() if d['type']=='RES')
 def port(n,i):return f'P{n}.{i}'+(f'/AD{i}' if n==0 else f'/A{i+8}' if n==2 else '')
 def typeparts(t):return [r for r,d in parts.items() if d['type']==t]
 mcus=[r for r,d in parts.items() if d['type'].startswith('AT89')]
 for name,ps in nets.items():
  ios=[(r,p) for r,p in ps if r in mcus and re.match(r'P[0-3]\.',p)]
  if ios:
   allowed=id=='6-1' and set(ios)=={('U1','P3.0/RXD'),('U2','P3.1/TXD')}
   ck(name+'无IO互短或直接短接电源',not name.startswith(('VCC','GND')) and (len(ios)==1 or allowed))
 for u in mcus:
  ck(u+'电源、地、EA',power((u,'VCC'),'VCC') and power((u,'GND'),'GND') and power((u,'$EA$'),'VCC'))
  for pin in ['XTAL1','XTAL2']:
   ns=nets.get(net((u,pin)),[])
   ck(u+pin+'晶振及接地电容',any(parts[r]['type']=='CRYSTAL' for r,p in ns) and any(parts[r]['type']=='CAP' and power((r,'2' if p=='1' else '1'),'GND') for r,p in ns))
  ns=nets.get(net((u,'RST')),[])
  ck(u+'复位RC',any(parts[r]['type']=='RES' and power((r,'2' if p=='1' else '1'),'GND') for r,p in ns) and any(parts[r]['type']=='CAP' and power((r,'2' if p=='1' else '1'),'VCC') for r,p in ns))
  raw=parts[u]['raw']; firmware=re.search(r'PROGRAM=([^,]+)',raw); clk=re.search(r'CLOCK=([^,]+)',raw)
  expected=hard.parent/'软件'/('receiver' if u=='U1' else 'sender')/'firmware.hex' if id=='6-1' else hard.parent/'软件/firmware.hex'
  ck(u+'对应固件存在且题号匹配',firmware and Path(firmware[1]).resolve()==expected.resolve() and expected.exists())
  ck(u+'时钟',clk and int(clk[1])==(11059200 if id=='6-1' else 12000000))
 # Every exported physical pin: explicitly classify legitimate unconnected terminals.
 unused=[]; suspect=[]
 for name,nodes in nets.items():
  if len(nodes)==1:
   r,p=nodes[0];typ=parts[r]['type']
   if r in mcus or typ.startswith('$') or (typ=='74LS164' and p=='Q7'):unused.append(f'{r}.{p} ({name})')
   else:suspect.append(f'{r}.{p} ({name})')
 ck('无非预期孤立元件引脚',not suspect)
 # All resistors/capacitors/transistors/LEDs must have each pin in connected nets.
 for r,d in parts.items():
  pins={'RES':['1','2'],'CAP':['1','2'],'CRYSTAL':['1','2'],'BUTTON':['1','2'],'BUZZER':['1','2'],'BC547':['B','C','E'],'BC557':['B','C','E']}.get(d['type'],['A','K'] if d['type'].startswith('LED-') else [])
  for p in pins:ck(r+'.'+p+'连接完整',len(nets.get(net((r,p)),[]))>=2)
 # LED mapping and current limiting.
 ledmap={}
 if id in ['1-2','3-1','3-2','3-4']:
  ledmap={f'D{i+1}':('U1',port(1,i)) for i in range(8 if id in ['3-1','3-2'] else 1)}
 if id=='3-3':ledmap={'D1':('U1','P1.2'),'D2':('U1','P1.1')}
 if id=='4-1':ledmap={('D8' if i==0 else f'D{i}'):('U1',port(2,i)) for i in range(8)}
 if id=='5-2':ledmap={d:('U1',f'P1.{i}') for d,i in [('D1',5),('D2',4),('D5',3),('D4',2),('D3',1),('D6',0)]}
 for d,p in ledmap.items():
  ck(d+'阴极至对应IO',same((d,'K'),p) or respath((d,'K'),p,'330'))
  ck(d+'限流至VCC',any(parts[r]['type']=='RES' and parts[r]['value']=='330' and power((r,'2' if pin=='1' else '1'),'VCC') for r,pin in nets.get(net((d,'A')),[])) or (power((d,'A'),'VCC') and respath((d,'K'),p,'330')))
 # Inputs including P0 pullups.
 inputpins={'3-2':[('P0.0/AD0',True)],'3-3':[('P0.0/AD0',True)],'3-4':[('P0.0/AD0',True),('P0.1/AD1',True)],'4-1':[(port(0,i),True) for i in range(8)],'5-2':[('P3.2/$INT0$',False)]}.get(id,[])
 for pin,pull in inputpins:
  ns=nets.get(net(('U1',pin)),[])
  ck(pin+'按键接地',any(parts[r]['type']=='BUTTON' and power((r,'2' if p=='1' else '1'),'GND') for r,p in ns))
  if pull:ck(pin+'上拉',any((parts[r]['type']=='RES' and power((r,'2' if p=='1' else '1'),'VCC')) or (parts[r]['type']=='RESPACK-8' and power((r,'C'),'VCC')) for r,p in ns))
 if id=='3-3':
  ck('蜂鸣器三极管驱动',respath(('U1','P1.0'),('Q1','B'),'1k') and power(('Q1','E'),'GND') and same(('Q1','C'),('BUZ1','2')) and power(('BUZ1','1'),'VCC'))
 # Dynamic displays: independently follow segment resistor and digit transistor paths.
 displays=[r for r,d in parts.items() if d['type'].startswith('7SEG-MPX')]
 for disp in displays:
  n=6 if 'MPX6' in parts[disp]['type'] else 2; sp=2 if id=='5-2' else 1; dp=0 if id=='5-2' else 2
  for i,ch in enumerate('ABCDEFGH'):ck('数码管段'+ch,respath(('U1',port(sp,i)),(disp,ch),'330'))
  for i in range(n):
   q=f'Q{i+1}'
   ck('数码管位'+str(i+1),parts.get(q,{}).get('type')=='BC557' and respath(('U1',port(dp,i)),(q,'B'),'1k') and power((q,'E'),'VCC') and same((q,'C'),(disp,str(i+1))))
 if id=='4-1':
  disp=typeparts('7SEG-COM-ANODE')[0]
  for i,ch in enumerate('ABCDEFG'):ck('抢答数码管'+ch,respath(('U1',port(1,i)),(disp,ch),'330'))
  ck('抢答数码管公共阳极',power((disp,'COM'),'VCC'))
 if id=='4-3':
  disp=typeparts('MATRIX-8X8-RED')[0]
  for i in range(8):
   ck('点阵行'+str(i),same(('U1',port(1,i)),('U2',f'A{i}')) and same(('U2',f'B{i}'),(disp,str(8-i))))
   ck('点阵列'+str(i),respath(('U1',port(0,i)),(disp,'HGFEDCBA'[i]),'330') and same(('U1',port(0,i)),('RP1',f'R{i+1}')))
  ck('245方向、使能、电源',power(('U2','AB/$BA$'),'VCC') and power(('U2','$CE$'),'GND') and power(('U2','VCC'),'VCC') and power(('U2','GND'),'GND') and power(('RP1','C'),'VCC'))
 if id=='6-1':ck('发送TX至接收RX',same(('U2','P3.1/TXD'),('U1','P3.0/RXD')))
 if id=='6-3':
  ck('串行数据与级联',same(('U1','P3.0/RXD'),('U2','A')) and same(('U2','Q7'),('U3','A')))
  ck('共享时钟',same(('U1','P3.1/TXD'),('U2','CLK'),('U3','CLK')))
  for u in ['U2','U3']:
   ck(u+'电源使能',all(power((u,p),'VCC') for p in ['VCC','B','MR']) and power((u,'GND'),'GND'))
   ds=[d for d in typeparts('7SEG-COM-ANODE') if respath((u,'Q0'),(d,'A'),'330')]
   ck(u+'独立数码管',len(ds)==1)
   if ds:
    for i,ch in enumerate('ABCDEFG'):ck(u+'段'+ch,respath((u,f'Q{i}'),(ds[0],ch),'330'))
    ck(u+'共阳电源',power((ds[0],'COM'),'VCC'))
 failed=[c for c in checks if not c['passed']]
 result={'task':id,'checks':checks,'failed':failed,'unusedPins':unused,'suspectPins':suspect,'netCount':len(nets),'pinCount':len(lookup),'sourceSha256':hashlib.sha256(f.read_bytes()).hexdigest()}
 (out/'连接核对.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
 lines=['# 逐网络连接清单','','依据本次从正式Proteus工程导出的current.SDF；同名标号属于同一电气网络。','','|网络|实际连接的元件引脚|','|---|---|']
 lines += [f'|{n}|'+ '、'.join(r+'.'+p for r,p in ps)+'|' for n,ps in nets.items()]
 lines += ['','## 检查项','']+[('通过' if c['passed'] else '待修复')+'：'+c['check']+'  ' for c in checks]
 lines += ['','## 合理未使用的引脚','','这些引脚不参与本题功能，不应为了画满线而随意短接。']+unused
 (out/'逐线检查.md').write_text('\n'.join(lines),encoding='utf-8')
 results.append({k:result[k] for k in ['task','failed','netCount','pinCount']})
 print(id,'checks',len(checks),'FAILED',json.dumps(failed,ensure_ascii=True))
(ROOT/'接线复核汇总_20261115.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
