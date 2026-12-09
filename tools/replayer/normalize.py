"""Normalise the CX test-case definitions into tools/replayer/cases.json (read-only input: reference/raw)."""
import ast, json, sys, pathlib
raw = pathlib.Path(sys.argv[1])
d = json.loads((raw / 'definitions.json').read_text())
dd = json.loads((raw / 'datadriven.json').read_text())
profiles = json.loads((raw / 'testdata_profiles_used.json').read_text())
api_steps = {str(a.get('stepId') or a['api'].get('stepId')): a for a in json.loads((raw / 'api_steps.json').read_text())}

def lit(v):
    if v in (None, 'None', ''): return None
    if isinstance(v, (dict, list)): return v
    try: return ast.literal_eval(v)
    except Exception: return v

def data_of(s):
    out = {}
    for x in lit(s.get('stepDataList')) or []:
        e = {'type': x.get('type'), 'value': x.get('value')}
        if x.get('type') == 'function' and x.get('testDataFunction'):
            e['fn'] = x['value']; e['args'] = [a['argumentValue'] for a in x['testDataFunction']['arguments']]
        out[x['key']] = e
    return out

cases = {}
for tid, t in d.items():
    steps = []
    for s in sorted(t['steps'] or [], key=lambda s: int(s['stepOrder'])):
        els = []
        for e in lit(s.get('testStepElements')) or []:
            el = e.get('element') or {}
            els.append({'name': e.get('name'), 'locatorType': el.get('locatorType'), 'definition': el.get('definition')})
        api = None
        if s['type'] == 'API_STEP':
            a = lit(s.get('apiStep')) or {}
            api = {'method': a.get('requestType'), 'url': a.get('url'), 'auth': a.get('authenticationType'), 'bodyType': a.get('bodyType'),
                   'form': [(x.get('keyName'), x.get('keyValue'), x.get('type') or x.get('valueType')) for x in (a.get('formDataBodyDetails') or []) if x.get('keyName')],
                   'formRaw': a.get('formDataBodyDetails') or [],
                   'vars': [(v['variableName'], v.get('variableToken')) for v in (a.get('responseVariablesDetails') or [])],
                   'bearer': a.get('bearerAuthenticationDetails'), 'headers': a.get('headers'),
                   'headersRaw': [{'headerName': x.get('headerName'), 'headerValue': x.get('headerValue'), 'headerType': x.get('headerType'), 'args': [g.get('argumentValue') for g in (x.get('dataGeneratorArguments') or [])]} for x in (a.get('headers') or []) if not x.get('isDisabled')]}
        steps.append({'id': str(s['id']), 'num': s['stepNumber'], 'type': s['type'], 'tpl': s.get('templateId') if s.get('templateId') not in (None, 'None') else None,
                      'action': s.get('action') or '', 'cond': s.get('conditionType') if s.get('conditionType') not in (None, 'None') else None,
                      'parent': s.get('parentId') if s.get('parentId') not in (None, 'None') else None, 'disabled': str(s.get('disabled')) == 'True',
                      'ignore': str(s.get('ignoreStepResult')) == 'True', 'maxIter': lit(s.get('maxIterations')),
                      'group': s.get('stepGroupId') if s.get('stepGroupId') not in (None, 'None') else None,
                      'data': data_of(s), 'plugin': (lit(s.get('kibbutzPluginNlpData')) or {}).get('testData') if s.get('kibbutzPluginNlpData') not in (None, 'None') else None,
                      'elements': els, 'api': api})
    cases[tid] = {'id': tid, 'name': t['name'], 'isGroup': str(t.get('isStepGroup')) == 'True', 'prereq': t.get('preRequisite') if t.get('preRequisite') not in (None, 'None') else None,
                  'dataDriven': str(t.get('isDataDriven')) == 'True', 'testDataId': t.get('testDataId') if t.get('testDataId') not in (None, 'None') else None, 'steps': steps}
for tid, c in dd['conds'].items():
    if tid in cases:
        p = profiles.get(str(c['testDataProfileId']))
        sets = p['sets'] if p else []
        a, b = c['testDataIndex'], c['testDataEndIndex']
        cases[tid]['dataSets'] = sets if a < 0 else sets[a:b + 1]
p63 = raw / 'testdata_profile_63.json'
if p63.exists():
    prof = json.loads(p63.read_text())
    for c in cases.values():
        if str(c.get('testDataId')) == '63' and 'dataSets' not in c: c['dataSets'] = prof['sets'][:1]
out = pathlib.Path(sys.argv[2]); out.write_text(json.dumps(cases, indent=1))
print(len(cases), 'cases;', sum(len(c['steps']) for c in cases.values()), 'steps')
