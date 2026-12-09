#!/bin/sh
# show the last N step rows of the latest partial run
python3 -c "
import json,sys
rows=[json.loads(l) for l in open('../../verification/steps-partial.jsonl')]
n=int(sys.argv[1]) if len(sys.argv)>1 else 15
for r in rows[-n:]: print(r['tc'],r['step'],r['status'],'|',r['action'][:90],'|',str(r.get('expected') or r.get('input') or '')[:50],'|',str(r.get('actual') or '')[:120])
" "$@"
