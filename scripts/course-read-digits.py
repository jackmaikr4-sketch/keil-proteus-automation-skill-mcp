from PIL import Image
from pathlib import Path
import json,sys
folder=Path(sys.argv[1])
patterns={0x3f:'0',0x06:'1',0x5b:'2',0x4f:'3',0x66:'4',0x6d:'5',0x7d:'6',0x07:'7',0x7f:'8',0x6f:'9',0x40:'-'}
pts=[(539,339),(562,360),(562,405),(539,424),(515,405),(515,360),(539,382)]
out=[]
for f in sorted(folder.glob('*.png')):
 im=Image.open(f).convert('RGB');s=''
 for offset in [0,82]:
  mask=0
  for i,(x,y) in enumerate(pts):
   pix=list(im.crop((x+offset-2,y-2,x+offset+3,y+3)).getdata())
   if sum(r>200 and g<80 and b<80 for r,g,b in pix)>12:mask|=1<<i
  s+=patterns.get(mask,'?')
 out.append({'file':f.name,'display':s})
changes=[]
for row in out:
 if not changes or row['display']!=changes[-1]['display']: changes.append(row)
print(json.dumps(changes,ensure_ascii=False))
(folder/'显示读数.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
