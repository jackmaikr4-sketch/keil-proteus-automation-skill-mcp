from pathlib import Path
from PIL import Image
import json,sys,re
folder=Path(sys.argv[1]);out=[]
xs=[651,664,676,689,702,714,727,739]
ys=[421,433,446,458,471,483,496,508]
if '--rotated' in sys.argv:
 xs=[720,733,746,758,771,783,796,809]
 ys=[363,376,388,401,413,426,439,451]
for f in sorted(folder.glob('frame-*.png')):
 im=Image.open(f).convert('RGB');rows=[]
 for y in ys:
  row=0
  for x in xs:
   pix=list(im.crop((x-11,y-11,x-6,y-6)).getdata())
   row=(row<<1)|int(sum(r>230 and g<100 and b<100 for r,g,b in pix)>10)
  rows.append(row)
 out.append({'file':f.name,'rows':rows})
(folder/'点阵读数.json').write_text(json.dumps(out,indent=2),encoding='utf8')
changes=[]
for row in out:
 if not changes or row['rows']!=changes[-1]['rows']:changes.append(row)
print(json.dumps(changes))
