"""Compare a Helio replay (verification/results*.json) with the CX run outcome (cx_expected.json).
usage: python3 -I compare.py <results.json> cx_expected.json"""
import json, sys
res = json.load(open(sys.argv[1])); cx = json.load(open(sys.argv[2]))
by = {}
for r in res: by.setdefault(str(r['tc']), []).append(r)
ok = 0
for tc, e in cx.items():
    rs = by.get(tc)
    if not rs: print(f'{tc:>6} CX {e["result"]:4} | Helio NOT RUN'); continue
    h = 'PASS' if all(r['status'] == 'PASS' for r in rs) else 'FAIL'
    reason = next((r['reason'] for r in rs if r['status'] != 'PASS'), '')
    m = h == e['result']; ok += m
    print(f'{tc:>6} CX {e["result"]:4} Helio {h:4} {"MATCH" if m else "DIFF "} | CX: {(e.get("step") or "")} {(e.get("message") or "")[:70]} | H: {reason[:110]}')
print(f'\n{ok}/{len(cx)} match')
