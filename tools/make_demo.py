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
# 開示：財規・連結財規・計算規則（論点で使う条だけ）
from law_parse import parse as lparse
KD = json.load(open(os.path.join(ROOT, 'data', 'kaiji.json'), encoding='utf-8'))
for code, f in [('財規', 'zaiki'), ('連結財規', 'renketsu'), ('計算規則', 'keisan')]:
    lr = lparse(os.path.join(ROOT, 'content', 'kaiji', f + '.json'))
    st = next((x for x in T['standards'] if x['rulebook'] == 'kaiji' and x['code'] == code), None)
    if not st: st = {'id': u(), 'rulebook': 'kaiji', 'code': code, 'sort': code, 'is_current': True}; T['standards'].append(st)
    st.update(name=lr['name'], version_label=lr['version_label'])
    want = {r['label'] for t in KD['topics'] for r in t['refs'] if r['law'] == code}
    for p in lr['paras']:
        if p['label'] in want: T['paragraphs'].append({'id': u(), 'standard_id': st['id'], 'seq': p['seq'], 'kind': 'req', 'label': p['label'], 'heading': p['heading'], 'body': p['body'], 'page': None})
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
import uuid as _u
_n = lambda: str(_u.uuid4())
m11, m12, pb, wb, bk = _n(), _n(), _n(), _n(), _n()
T['shelf'] = {
  'nodes': [
    {'id': m11, 'shelf': 'nichijo', 'key': 'nichijo/2026-11', 'title': '2026年11月', 'sort': '005.2026-11'},
    {'id': m12, 'shelf': 'nichijo', 'key': 'nichijo/2026-12', 'title': '2026年12月', 'sort': '005.2026-12'},
    {'id': pb, 'shelf': 'eigo', 'key': 'eigo/英字新聞', 'title': '英字新聞', 'sort': '004.1'},
    {'id': wb, 'shelf': 'eigo', 'key': 'eigo/単語帳', 'title': '単語帳', 'sort': '004.2'},
    {'id': bk, 'shelf': 'hon', 'key': 'hon/demo', 'title': '監査の基本がわかる本（例）', 'sort': '003.2026-12-01'},
  ],
  'cards': [
    {'id': _n(), 'box_id': m12, 'kind': 'note', 'body': 'しゃぶ葉で友だちとごはん。\n・野菜をたくさん\n・デザートまで食べた', 'labels': [], 'created_at': '2026-12-14T19:00:00Z', 'ok_at': None},
    {'id': _n(), 'box_id': m11, 'kind': 'note', 'body': '研修の帰りに本屋に寄った。', 'labels': [], 'created_at': '2026-11-28T18:00:00Z', 'ok_at': None},
    {'id': _n(), 'box_id': pb, 'kind': 'note', 'body': '【Daily News】Auditors face new rules\nRegulators announced that auditors will need to document their assessment of internal controls more carefully. The accrual of liabilities was also discussed.\n\nCompanies have until next year to comply.', 'labels': [], 'created_at': '2026-12-10T08:00:00Z', 'ok_at': None},
    {'id': _n(), 'box_id': wb, 'kind': 'row', 'labels': ['word'], 'body': 'accrual\n発生（主義）、未払い計上\nThe accrual of liabilities was also discussed.\nAuditors face new rules', 'created_at': '2026-12-10T08:10:00Z', 'ok_at': None},
    {'id': _n(), 'box_id': wb, 'kind': 'row', 'labels': ['word'], 'body': 'comply\n従う、応じる\n\n', 'created_at': '2026-12-11T08:10:00Z', 'ok_at': '2026-12-12T00:00:00Z'},
    {'id': _n(), 'box_id': bk, 'kind': 'trans', 'labels': [], 'body': '■ 残したいこと\n①リスクから考える\n②証拠は十分かつ適切に', 'created_at': '2026-12-02T00:00:00Z', 'ok_at': None},
  ],
  'kv': {'books': {bk: {'author': '（例）', 'start': '2026-12-01', 'end': ''}}},
  'kakera': [],
}
json.dump(T, open(os.path.join(ROOT, 'demo-yuri.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('demo-yuri.json', os.path.getsize(os.path.join(ROOT, 'demo-yuri.json')) // 1024, 'KB')
