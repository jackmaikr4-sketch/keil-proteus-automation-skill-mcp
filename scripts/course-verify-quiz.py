from pathlib import Path
from PIL import Image
import json,sys,re
folder=Path(sys.argv[1]);out=[]
patterns={0x3f:'0',0x06:'1',0x5b:'2',0x4f:'3',0x66:'4',0x6d:'5',0x7d:'6',0x07:'7',0x7f:'8',0x6f:'9',0x40:'-'}
pts=[(1088,619),(1111,640),(1111,683),(1088,704),(1067,683),(1067,640),(1088,662)]
for f in sorted(folder.glob('*.png')):
 im=Image.open(f).convert('RGB');mask=0;led=[]
 for i,(x,y) in enumerate(pts):
  pix=list(im.crop((x-11,y-11,x-6,y-6)).getdata())
  if sum(r>200 and g<80 and b<80 for r,g,b in pix)>12:mask|=1<<i
 for i,x in enumerate([506,651,802,954,1105,1256,1401,1552]):
  pix=list(im.crop((x-21,348,x+3,372)).getdata())
  if sum(g>200 and r<80 and b<80 for r,g,b in pix)>30:led.append(i)
 digit=patterns.get(mask,'?');m=re.match(r'route-(\d)-(reset|winner|locked)',f.stem)
 expected='-' if m and m[2]=='reset' else m[1] if m else None
 passed= (digit==expected and led==([] if expected=='-' else [int(expected)])) if expected is not None else None
 out.append({'file':f.name,'display':digit,'lit_leds':led,'expected':expected,'passed':passed})
(folder/'逐路核对.json').write_text(json.dumps(out,indent=2),encoding='utf8')
print(json.dumps(out))
