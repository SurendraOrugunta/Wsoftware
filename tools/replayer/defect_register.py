"""Build docs/08-defect-register.md: each intentional Helio defect, the CX failures it reproduces,
and how the last full Helio run compares with the CX run, case by case.
usage: python3 -I defect_register.py <repo root>   (needs defects.json from: node -e "import('./app/server/src/defects.js').then(m=>console.log(JSON.stringify(m.DEFECTS)))")"""
import json, sys, pathlib, datetime
root = pathlib.Path(sys.argv[1])
defects = json.loads((root / 'tools/replayer/defects.json').read_text())
cx = json.loads((root / 'tools/replayer/cx_expected.json').read_text())
res = json.loads((root / 'verification/results.json').read_text())
by = {}
for r in res: by.setdefault(str(r['tc']), []).append(r)
d_of = {str(t): d['id'] for d in defects for t in d['tcs']}
def helio(tc):
    rs = by.get(tc, [])
    if not rs: return 'NOT RUN', ''
    st = 'PASS' if all(r['status'] == 'PASS' for r in rs) else 'FAIL'
    return st, next((r['reason'] for r in rs if r['status'] != 'PASS'), '')
esc = lambda s: str(s or '').replace('|', '/').replace('\n', ' ')
rows = []; match = 0
for tc, e in cx.items():
    h, why = helio(tc); m = h == e['result']; match += m
    rows.append(f"| {tc} | {esc(e['name'])[:60]} | {e['result']} | {h} | {'Yes' if m else '**No**'} | {d_of.get(tc, '-')} | {esc(e.get('step'))} {esc(e.get('message'))[:110]} | {esc(why)[:150]} |")
cxf = sum(e['result'] == 'FAIL' for e in cx.values()); hf = sum(helio(t)[0] == 'FAIL' for t in cx)
md = [f"# Defect register (intentional defects)\n",
      f"Generated {datetime.datetime.now():%Y-%m-%d %H:%M}. Reference: CX run 52872 (39 cases: {len(cx)-cxf} passed, {cxf} failed). "
      f"Last full Helio run: {len(cx)-hf} passed, {hf} failed. **Result matches CX for {match} of {len(cx)} cases.**\n",
      "Helio contains intentional defects so that the CX cases that failed fail in Helio too, at the same step, for the same visible reason. "
      "They are switched by `HELIO_CX_DEFECTS` in `app/.env`: `on` (default), `off` (a defect-free Helio), or a comma list such as `HD-01,HD-09`. "
      "Restart the server after changing it. `GET http://localhost:4100/__admin/defects` shows which are active. Code: `app/server/src/defects.js`; each use is marked with its ID.\n",
      "## Defects\n", "| ID | Defect | CX cases | CX failure it reproduces |", "|---|---|---|---|"]
md += [f"| {d['id']} | {esc(d['title'])} | {', '.join(map(str, d['tcs']))} | {esc(d['cx'])} |" for d in defects]
md += ["\nReal CX names in the CX messages were mapped to the dummy names used in Helio (for example the admin persona is *Demo Admin*).\n",
       "## Case-by-case comparison\n", "| CX TC | Name | CX | Helio | Same result | Defect | CX failing step and message | Helio failing step and message |", "|---|---|---|---|---|---|---|---|"] + rows
(root / 'docs/08-defect-register.md').write_text('\n'.join(md) + '\n')
print(match, '/', len(cx))
