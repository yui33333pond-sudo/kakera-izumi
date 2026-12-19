"""お試し（?demo）用の demo-yuri.json を作る。監基報（公開情報）と、作り話の疑問だけ"""
import glob, json, os, uuid, sys
sys.path.insert(0, os.path.dirname(__file__))
from kanki_parse import parse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
K = os.path.join(ROOT, 'content', 'kanki')
C = json.load(open(os.path.join(ROOT, 'tools', 'scenes.json'), encoding='utf-8'))
idx = json.load(open(os.path.join(K, 'index.json'), encoding='utf-8'))
u = lambda: str(uuid.uuid4())
T = {k: [] for k in ['standards', 'paragraphs', 'summaries', 'scene_paragraphs', 'scene_standards', 'questions', 'question_links', 'encounters', 'revisions', 'checks']}
T['rulebooks'] = C['rulebooks']
T['scenes'] = [dict(s, id=u(), sort=i) for i, s in enumerate(C['scenes'])]
sk = {s['key']: s['id'] for s in T['scenes']}
for x in C['skeleton']: T['standards'].append(dict(x, id=u(), is_current=True))
done_some = {'300': ['5', '6', '7'], '320': ['9', '10']}
for code in sorted(idx, key=lambda c: c):
    v = idx[code]; sid = u()
    have = code in ('200', '210', '220', '230', '300', '320', '315', '330') and os.path.exists(os.path.join(K, code, 'draft.json'))
    r = parse(open(glob.glob(os.path.join(K, code, '*.txt'))[0], encoding='utf-8').read(), code)
    T['standards'].append({'id': sid, 'rulebook': 'kanki', 'code': code, 'name': r['name'] or v['name'], 'version_label': r['version_label'], 'effective_note': r['effective_note'][:2000], 'is_current': True, 'pdf_url': v['url'], 'sort': code})
    if not have: continue
    dr = json.load(open(os.path.join(K, code, 'draft.json'), encoding='utf-8'))
    ids = {}
    for p in r['paras']:
        pid = u(); ids[p['label']] = pid
        T['paragraphs'].append({'id': pid, 'standard_id': sid, 'seq': p['seq'], 'kind': p['kind'], 'label': p['label'], 'heading': p['heading'], 'body': p['body'], 'page': p['page'], 'parent': p.get('parent')})
    for p in T['paragraphs']:
        if p.get('parent') and p['standard_id'] == sid: p['parent_id'] = ids.get(p.pop('parent'))
    for l, b in dr['summaries'].items():
        T['summaries'].append({'paragraph_id': ids[l], 'body': b, 'state': 'done' if l in done_some.get(code, []) else 'draft'})
    for l, ks in dr['scenes'].items():
        for k in ks: T['scene_paragraphs'].append({'scene_id': sk[k], 'paragraph_id': ids[l]})
# J-SOX（内基報1号）と比べるカード1枚
nk = parse(open(os.path.join(ROOT, 'content', 'jsox', 'nkh1.txt'), encoding='utf-8').read(), 'nkh1')
jid = next(x['id'] for x in T['standards'] if x['rulebook'] == 'jsox' and x['code'] == '報告書第1号')
jdr = json.load(open(os.path.join(ROOT, 'content', 'jsox', '報告書第1号.draft.json'), encoding='utf-8'))
for p in nk['paras']:
    i = u(); T['paragraphs'].append({'id': i, 'standard_id': jid, 'seq': p['seq'], 'kind': p['kind'], 'label': p['label'], 'heading': p['heading'], 'body': p['body'], 'page': p['page']})
    if p['label'] in jdr['summaries'] and p['kind'] == 'req':
        T['summaries'].append({'paragraph_id': i, 'body': jdr['summaries'][p['label']], 'state': 'draft'})
        for k in jdr['scenes'].get(p['label'], []): T['scene_paragraphs'].append({'scene_id': sk[k], 'paragraph_id': i})
for p in T['paragraphs']: p.pop('parent', None)
std = {s['code']: s['id'] for s in T['standards'] if s['rulebook'] == 'kanki'}
para = lambda c, l: next(p['id'] for p in T['paragraphs'] if p['standard_id'] == std[c] and p['label'] == l)
q1, q2 = u(), u()
T['questions'] = [
  {'id': q1, 'body': '重要性の基準値は、いつ決めて、途中で変えていい？', 'answer': '基本的な方針を作るときに決める。途中で知った情報で変えるべきなら改訂する。下げたら手続の範囲も見直す。', 'scene_id': sk['juyosei'], 'count': 3, 'last_at': '2026-12-10', 'created_at': '2026-10-01'},
  {'id': q2, 'body': '基本的な方針と詳細な監査計画の違いは？', 'answer': None, 'scene_id': sk['houshin'], 'count': 1, 'last_at': '2026-12-01', 'created_at': '2026-12-01'},
]
T['question_links'] = [
  {'id': u(), 'question_id': q1, 'paragraph_id': para('320', '9'), 'what': 'いつ決めるか', 'sort': 0},
  {'id': u(), 'question_id': q1, 'paragraph_id': para('320', '11'), 'what': '改訂', 'sort': 1},
  {'id': u(), 'question_id': q1, 'manual': True, 'what': '指標と割合の決め方', 'sort': 2},
  {'id': u(), 'question_id': q2, 'paragraph_id': para('300', '6'), 'what': '基本的な方針', 'sort': 0},
]
jp = lambda l: next(p['id'] for p in T['paragraphs'] if p['standard_id'] == jid and p['label'] == l)
q3 = u()
T['questions'].append({'id': q3, 'body': 'ウォークスルーは必須？', 'answer': 'どちらも「必ずやれ」とは書いていない。整備を確かめる手続の一つ。毎年やるかは法人の決め。', 'scene_id': sk['seibi'], 'count': 1, 'last_at': '2026-12-19', 'created_at': '2026-12-19'})
T['question_links'] += [
  {'id': u(), 'question_id': q3, 'paragraph_id': para('315', '25'), 'what': '財表：統制のデザインと業務への適用を評価する', 'sort': 0},
  {'id': u(), 'question_id': q3, 'paragraph_id': jp('A118'), 'what': 'J-SOX：整備の検討手続に、質問・観察・閲覧・ウォークスルー', 'sort': 1},
  {'id': u(), 'question_id': q3, 'paragraph_id': jp('A120'), 'what': 'J-SOX：ウォークスルーは「有用な手続の一つ」', 'sort': 2},
  {'id': u(), 'question_id': q3, 'manual': True, 'what': 'ウォークスルーを毎年やるか', 'sort': 3},
]
T['encounters'] = [{'question_id': q1, 'at': '2026-10-01'}, {'question_id': q1, 'at': '2026-11-14', 'memo': '期中で見直しの話が出た'}, {'question_id': q1, 'at': '2026-12-10'}, {'question_id': q2, 'at': '2026-12-01'}]
T['revisions'] = [{'id': u(), 'rulebook': 'kanki', 'code': '315', 'published_on': '2026-12-12', 'effective_note': '2027年4月1日以後開始する事業年度から', 'state': 'new', 'detected_at': '2026-12-14'}]
T['checks'] = [{'at': '2026-12-14T00:00:00Z', 'ok': True}]
json.dump(T, open(os.path.join(ROOT, 'demo-yuri.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('demo-yuri.json', os.path.getsize(os.path.join(ROOT, 'demo-yuri.json')) // 1024, 'KB')
