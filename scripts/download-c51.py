import concurrent.futures, urllib.request, pathlib, hashlib, time
root=pathlib.Path('artifacts/c51-download-parts');root.mkdir(exist_ok=True)
size=109869064
chunk=1024*1024
def get(i):
 start=i*chunk;end=min(size-1,start+chunk-1);p=root/str(i)
 if p.exists() and p.stat().st_size==end-start+1:return
 for attempt in range(4):
  try:
   req=urllib.request.Request('https://www.keil.com/files/eval/C51V961.EXE',headers={'Range':f'bytes={start}-{end}'})
   with urllib.request.urlopen(req,timeout=180) as r:
    if r.status!=206:raise RuntimeError('Expected partial content')
    data=r.read()
   if len(data)!=end-start+1:raise RuntimeError('Wrong size')
   p.write_bytes(data);return
  except Exception:
   if attempt==3:raise
   time.sleep(2)
with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
 for n,_ in enumerate(pool.map(get,range((size+chunk-1)//chunk))):
  if n%8==0:print(f'Completed {n+1} / 105 chunks',flush=True)
data=b''.join((root/str(i)).read_bytes() for i in range((size+chunk-1)//chunk))
assert hashlib.md5(data).hexdigest()=='8f0de26cd2613974defd3dd9aedc36ee','Official checksum mismatch'
out=pathlib.Path('artifacts/c51-install/C51V961-verified.EXE');out.write_bytes(data)
print('Verified official MD5; saved '+str(out),flush=True)
