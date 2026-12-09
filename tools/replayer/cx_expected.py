"""Extract the CX run 52872 outcome per test case (result + deepest failing step) into cx_expected.json.
usage: python3 -I cx_expected.py ../../reference/raw cx_expected.json"""
import json, sys, glob, re, pathlib
raw = pathlib.Path(sys.argv[1])
def clean(m): return re.sub(r'<[^>]+>|Please visit.*|https?://\S+|Check step results for more details\.?|Major Test step failed \.', '', m or '').strip()
def deep(steps, path=''):
    for s in steps or []:
        if s.get('r') not in ('SUCCESS', 'NOT_EXECUTED', None):
            ch = s.get('children') or []
            if ch and any(c.get('r') not in ('SUCCESS', 'NOT_EXECUTED', None) for c in ch): yield from deep(ch, path + s['n'] + '>')
            else: yield path + s['n'], s
dd = json.loads((raw / 'datadriven.json').read_text())['iterations']
out = {}
for f in sorted(glob.glob(str(raw / 'tc_*.json'))):
    d = json.loads(open(f).read())
    e = {'tc': d['tcId'], 'name': d['name'], 'result': 'PASS' if d['result'] == 'SUCCESS' else 'FAIL', 'message': clean(d['msg'])[:300], 'step': None, 'action': None}
    steps = d['steps']
    its = dd.get(str(d['rid']))
    if its:  # data-driven: the executed iteration
        it = next((x for x in its if x['result'] != 'NOT_EXECUTED'), None)
        if it: e['iteration'] = it['set']; steps = it.get('steps') or steps
    fail = next(deep(steps), None)
    if fail: e['step'], e['action'] = fail[0], fail[1].get('a'); e['message'] = clean(fail[1].get('m'))[:300] or e['message']
    out[str(d['tcId'])] = e
pathlib.Path(sys.argv[2]).write_text(json.dumps(out, indent=1))
print(sum(v['result'] == 'PASS' for v in out.values()), 'pass /', len(out))
