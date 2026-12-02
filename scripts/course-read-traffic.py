from PIL import Image
from pathlib import Path
import json,sys
folder=Path(sys.argv[1])
out=[]
for f in sorted(folder.glob('frame-*.png')):
    im=Image.open(f).convert('RGB')
    lights=[]
    for name,x,color in [('A红',802,'r'),('A黄',954,'y'),('A绿',1105,'g'),('B红',1256,'r'),('B黄',1401,'y'),('B绿',1552,'g')]:
        pixels=list(im.crop((x-21,348,x+3,372)).getdata())
        count=sum((r>200 and g<80 and b<80) if color=='r' else (r>200 and g>200 and b<80) if color=='y' else (g>200 and r<80 and b<80) for r,g,b in pixels)
        if count>30: lights.append(name)
    out.append({'file':f.name,'lights':lights})
(folder/'灯态读数.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
changes=[]
for row in out:
    if not changes or row['lights']!=changes[-1]['lights']:changes.append(row)
print(json.dumps(changes,ensure_ascii=False))
