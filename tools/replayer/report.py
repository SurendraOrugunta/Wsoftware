"""Build docs/06-locator-conformance.md and docs/07-verification-results.md from a full replay
(verification/results.json, steps.jsonl, locators.jsonl). usage: python3 -I report.py <repo root>"""
import json, sys, pathlib, collections, datetime
root = pathlib.Path(sys.argv[1])
ver = root / 'verification'
results = json.loads((ver / 'results.json').read_text())
steps = [json.loads(l) for l in (ver / 'steps.jsonl').read_text().splitlines() if l.strip()]
locs = [json.loads(l) for l in (ver / 'locators.jsonl').read_text().splitlines() if l.strip()]
cases = json.loads((root / 'tools/replayer/cases.json').read_text())
subs = json.loads((root / 'arcus/substitutions.json').read_text())
def sub(s):
    s = str(s or '')
    for a, b in subs['urls'] + subs['text']: s = s.replace(a, b)
    return s

# ---- elements referenced by the 39 cases (incl. prerequisites and step groups) ----
run_ids = [r['tc'] for r in results]
need, order = set(), []
def walk(t):
    t = str(t)
    if t in need or t not in cases: return
    need.add(t); c = cases[t]
    if c['prereq']: walk(c['prereq'])
    for s in c['steps']:
        if s['group']: walk(s['group'])
for i in dict.fromkeys(run_ids): walk(i)
elements = {}
for t in need:
    for s in cases[t]['steps']:
        if s['disabled']: continue
        for e in s['elements']:
            key = (e['locatorType'], sub(e['definition']))
            el = elements.setdefault(key, {'names': set(), 'used': set()})
            el['names'].add(sub(e['name'])); el['used'].add(f"{t}:{s['num']}")
seen = collections.defaultdict(lambda: {'ok': 0, 'fail': 0, 'optional_absent': 0})
for l in locs:
    k = (l['locatorType'], l['definition'])
    if l.get('optional') and not l['ok']: seen[k]['optional_absent'] += 1
    elif l['ok']: seen[k]['ok'] += 1
    else: seen[k]['fail'] += 1
rows, cnt = [], collections.Counter()
for (lt, d), el in sorted(elements.items(), key=lambda x: sorted(x[1]['names'])[0].lower()):
    s = seen.get((lt, d))
    if not s: st = 'Not reached'
    elif s['ok']: st = 'Resolved'
    elif s['fail']: st = 'Not resolved'
    else: st = 'Optional, absent'
    cnt[st] += 1
    rows.append((st, '; '.join(sorted(el['names']))[:80], lt, d.replace('|', '\\|')[:160], ', '.join(sorted(el['used']))[:60], s['ok'] if s else 0, s['fail'] if s else 0))
md = [f"# Locator conformance report\n\nGenerated {datetime.datetime.now():%Y-%m-%d %H:%M} from the local replay in `verification/`.\n",
      "Each distinct locator (locator type + definition, after the fictional-name substitution in `arcus/substitutions.json`) used by the 39 test cases, their prerequisites and step groups.\n",
      "- **Resolved**: the locator found its element in Helio at least once during the replay.\n- **Not resolved**: the replay reached the step and the locator found nothing.\n- **Not reached**: the step was never executed (an earlier step of that case failed, or it sits in a condition branch that did not run).\n- **Optional, absent**: used only by \"click if visible\" steps and the element was not shown.\n",
      "| Status | Count |\n|---|---|"] + [f"| {k} | {v} |" for k, v in cnt.most_common()] + [f"| **Total distinct locators** | **{sum(cnt.values())}** |\n",
      "| Status | Element name(s) | Type | Definition (substituted) | Used in (TC:step) | Hits | Misses |", "|---|---|---|---|---|---|---|"]
md += [f"| {a} | {b} | {c} | `{d}` | {e} | {f} | {g} |" for a, b, c, d, e, f, g in rows]
(root / 'docs/06-locator-conformance.md').write_text('\n'.join(md) + '\n')

# ---- verification results ----
v = ["# Verification results\n", f"Generated {datetime.datetime.now():%Y-%m-%d %H:%M}. Each case ran in a fresh browser context after `POST /__admin/reset` (database reset to the seed), with its prerequisite chain first. All traffic was restricted to localhost.\n",
     f"**{sum(r['status']=='PASS' for r in results)} of {len(results)} runs passed** (data-driven cases contribute one run per data set).\n",
     "| # | CX TC ID | Name | Iteration | Started (UTC) | Steps pass / fail / ignored-fail | Result | Failure (step: actual) |", "|---|---|---|---|---|---|---|---|"]
for i, r in enumerate(results, 1):
    s = r['steps']
    v.append(f"| {i} | {r['tc']} | {r['name'][:70]} | {r['iteration']} | {r['started'][:19]} | {s.get('pass',0)} / {s.get('fail',0)} / {s.get('fail-ignored',0)} | {r['status']} | {r['reason'].replace('|','/')[:180]} |")
v += ["\nStep-level evidence (TC ID, timestamp, step, input, expected, actual, pass/fail) for every executed step is in `verification/steps.jsonl`; failure screenshots are `verification/fail-<tc>-<n>.png`.\n"]
(root / 'docs/07-verification-results.md').write_text('\n'.join(v) + '\n')
print(dict(cnt), sum(r['status'] == 'PASS' for r in results), '/', len(results))
