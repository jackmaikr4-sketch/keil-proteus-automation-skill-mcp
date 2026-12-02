from pathlib import Path
import json,re,sys
folder=Path(sys.argv[1]);src=Path(sys.argv[2]).read_text()
body=src.split('patterns[12][8]={',1)[1].split('};',1)[0]
patterns=[[int(v.strip(),0) for v in row.split(',')] for row in re.findall(r'\{([^{}]+)\}',body)]
rows=json.loads((folder/'点阵读数.json').read_text())
matches={str(i):[] for i in range(12)}
unknown=[]
for row in rows:
 if row['rows'] in patterns: matches[str(patterns.index(row['rows']))].append(row['file'])
 else:unknown.append(row['file'])
result={'all_12_observed':all(matches.values()),'matched_screenshots':matches,'transition_or_unmatched':unknown,'method':'Actual screenshot LED pixels compared to source patterns'}
(folder/'十二幅逐点核对.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'all_12_observed':result['all_12_observed'],'counts':{k:len(v) for k,v in matches.items()},'unmatched':unknown}))
