"""基準・法令の更新チェック（公開情報だけ見る。パスワード・キー不要）
python3 tools/check_updates.py           出元と比べて見つかったものを表示（DBには書かない）
python3 tools/check_updates.py --accept  JICPA・文科省の一覧の今の状態を data/sources.json に控える（取り込み直したあとに）
毎週の実行は detect.py（Mac の launchd）から collect() を呼び、revisions に「改正が出ました」で入れる。
法令は DB に入っている版（source_file の施行日）と e-Gov の今の版を比べるので控えは要らない。"""
import json, os, re, sys, urllib.request, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, 'data', 'sources.json')
UA = 'Mozilla/5.0 (Macintosh) yuri-update-check'

# 法令: (表示名, DBのcode, e-Gov の法令ID)
LAWS = [
    ('財務諸表等規則', '財規', '338M50000040059'), ('連結財務諸表規則', '連結財規', '351M50000040028'),
    ('会社計算規則', '計算規則', '418M60000010013'), ('金融商品取引法', '金商法', '323AC0000000025'),
    ('開示府令', '開示府令', '348M50000040005'), ('会社法', '会社法', '417AC0000000086'),
    ('会社法施行規則', '会社法施行規則', '418M60000010012'), ('学校法人会計基準', '会計基準', '346M50000080018'),
    ('私立学校法', '私立学校法', '324AC0000000270'), ('私立学校振興助成法', '助成法', '350AC1000000061'),
    ('私立学校振興助成法施行規則', '助成法施行規則', '506M60000080029'),
    ('防衛財源確保法（防衛特別法人税）', '防衛財源確保法', '505AC0000000069'),
    # 条文は入れず、改正の施行・施行予定だけ見る（code なし。控えは data/sources.json の laws）
    ('法人税法', None, '340AC0000000034'), ('地方法人税法', None, '426AC0000000011'), ('地方税法', None, '325AC0000000226'),
]
J = 'https://jicpa.or.jp/specialized_field/publication/'
# 一覧ページ: (key, 表示名, URL, 見る委員会（表の【】見出し）。None は全部のリンク)
PAGES = [
    ('jicpa_kansa', 'JICPA 監査実務指針等（監基報・品質管理・保証・J-SOX）', J + 'kansa/', None),
    ('jicpa_guide', 'JICPA 実務指針', J + 'practical_guidelines/', ('監査・保証', '非営利法人委員会')),
    ('jicpa_report', 'JICPA 研究報告', J + 'research_report/', ('監査・保証', '非営利法人委員会')),
    ('mext_gakko', '文科省 学校法人会計基準等', 'https://www.mext.go.jp/a_menu/koutou/shinkou/1362110.htm', None),
]
RB = {'財規': 'kaiji', '連結財規': 'kaiji', '計算規則': 'kaiji', '金商法': 'kaiji', '開示府令': 'kaiji', '会社法': 'kaiji', '会社法施行規則': 'kaiji',
      '会計基準': 'gakko', '私立学校法': 'gakko', '助成法': 'gakko', '助成法施行規則': 'gakko', '防衛財源確保法': 'zei', None: 'zei'}
KEEP = re.compile(r'監査|品質管理|保証|レビュー|内部統制|学校|通知|Ｑ＆Ａ|Q＆A|Q&A|会計基準')

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60) as r:
        return r.read().decode('utf-8', 'ignore')

def clean(x): return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>|&nbsp;', ' ', x)).strip()

def page_rows(url, secs):
    """一覧ページを「行」の集合にする。表がある所は 委員会｜種類｜番号｜名称｜最終公表日、ない所はリンクの文字"""
    s = get(url)
    rows = set()
    if secs:
        parts = re.split(r'(【[^】]{2,40}】)', s)
        cur = ''
        for p in parts:
            if re.fullmatch(r'【[^】]{2,40}】', p): cur = p; continue
            if not any(k in cur for k in secs): continue
            for tr in re.findall(r'<tr.*?</tr>', p, re.S):
                cells = [clean(c) for c in re.findall(r'<td.*?</td>', tr, re.S)]
                if len(cells) >= 4: rows.add(' ｜ '.join([cur.strip('【】')] + cells[:4]))
    else:
        body = s[s.find('<main'):] if '<main' in s else s
        for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>(.{0,400}?)</a>', body, re.S):
            t = clean(m[2])
            if len(t) >= 8 and KEEP.search(t) and 'tensai' not in m[1]: rows.add(t)
    if not rows: raise RuntimeError('一覧が読めない（ページの作りが変わったかも）')
    return sorted(rows)

def law_state(law_id):
    d = json.loads(get(f'https://laws.e-gov.go.jp/api/2/law_revisions/{law_id}'))
    revs = d['revisions']
    cur = next((r for r in revs if r['current_revision_status'] == 'CurrentEnforced'), None)
    up = sorted({(r['amendment_enforcement_date'] or r.get('amendment_scheduled_enforcement_date') or '', r['amendment_law_title'] or r['amendment_law_num'] or '')
                 for r in revs if r['current_revision_status'] == 'UnEnforced'})
    return cur, up

def page_rb(key, row):
    return 'gakko' if key == 'mext_gakko' or '非営利法人' in row else 'kanki'

def short(row):
    cells = [c.strip() for c in row.split('｜')]
    return (cells[3] if len(cells) >= 5 else row)[:80]

def accept():
    base = {'pages': {key: page_rows(url, secs) for key, name, url, secs in PAGES},
            'laws': {name: (law_state(law_id)[0] or {}).get('amendment_enforcement_date', '') for name, code, law_id in LAWS if not code}}
    json.dump(base, open(BASE, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('控えを更新した', {k: len(v) for k, v in base['pages'].items()})

def collect(have, base_path=BASE):
    """have: {DBのcode: source_file}。見つかったものを revisions の行の形で返す。読めなかったものは errors に"""
    base = json.load(open(base_path, encoding='utf-8')) if os.path.exists(base_path) else {'pages': {}}
    today = datetime.date.today().isoformat()
    out, errors = [], []
    for name, code, law_id in LAWS:
        try:
            cur, up = law_state(law_id)
            mine = (have.get(code) or '').split('@')[-1] if code else base.get('laws', {}).get(name, '')
            if cur and mine and cur['amendment_enforcement_date'] != mine:
                d = cur['amendment_enforcement_date']
                out.append({'rulebook': RB[code], 'code': code or name, 'source_file': f'{law_id}@{d}', 'pdf_url': f'https://laws.e-gov.go.jp/law/{law_id}', 'compare_url': f'https://laws.e-gov.go.jp/law/{law_id}',
                            'published_on': d, 'effective_note': f"{d}施行の版が出ている（入っているのは{mine}施行）{('・' + cur['amendment_law_title']) if cur.get('amendment_law_title') else ''}"})
            for d, t in [x for x in up if x[0] and x[0] > today][:1]:  # いちばん近い施行予定だけ
                if True:
                    out.append({'rulebook': RB[code], 'code': code or name, 'source_file': f'{law_id}@{d}', 'pdf_url': f'https://laws.e-gov.go.jp/law/{law_id}', 'compare_url': f'https://laws.e-gov.go.jp/law/{law_id}',
                                'published_on': None, 'effective_note': f'{d}施行予定{("（" + t + "）") if t else ""}'})
        except Exception as e:
            errors.append(f'{name}: {e}')
    for key, name, url, secs in PAGES:
        try:
            old = set(base['pages'].get(key, []))
            if not old: continue
            for r in page_rows(url, secs):
                if r in old: continue
                d = (re.findall(r'(\d{4})/(\d{1,2})/(\d{1,2})', r) or [None])[-1]
                out.append({'rulebook': page_rb(key, r), 'code': short(r), 'source_file': 'row:' + r[:300], 'pdf_url': url, 'compare_url': url,
                            'published_on': f'{d[0]}-{int(d[1]):02d}-{int(d[2]):02d}' if d else None, 'effective_note': f'{name}に新しく載った／更新された'})
        except Exception as e:
            errors.append(f'{name}: {e}')
    return out, errors

if __name__ == '__main__':
    if '--accept' in sys.argv: accept()
    sys.path.insert(0, os.path.dirname(__file__))
    from sb import SB
    have = {s['code']: s['source_file'] for s in SB().select('standards', 'select=code,source_file&is_current=eq.true&source_file=like.*@*')}
    rows, errors = collect(have)
    for r in rows: print(r['rulebook'], r['code'], '|', r['effective_note'])
    print('読めない:', errors)
