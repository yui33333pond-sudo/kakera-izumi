"""e-Gov 法令API から法令を取ってきて、条ごとに取り込む（今の版）
python3 tools/ingest_laws.py            全部
python3 tools/ingest_laws.py gakkokaikei  指定したものだけ"""
import json, os, sys, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from law_parse import parse
from sb import SB
import ingest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'content', 'laws')
# (ファイル名, ルールブック, 表に出す番号, 法令ID, 並び)
LAWS = [
 ('gakkokaikei', 'gakko', '会計基準', '346M50000080018', '1'),
 ('shigaku', 'gakko', '私立学校法', '324AC0000000270', '2'),
 ('josei', 'gakko', '助成法', '350AC1000000061', '3'),
 ('josei_ki', 'gakko', '助成法施行規則', '506M60000080029', '4'),
 ('kinsho', 'kaiji', '金商法', '323AC0000000025', '4'),
 ('kaiji_fu', 'kaiji', '開示府令', '348M50000040005', '5'),
 ('kaisha', 'kaiji', '会社法', '417AC0000000086', '6'),
 ('kaisha_ki', 'kaiji', '会社法施行規則', '418M60000010012', '7'),
 ('boei', 'zei', '防衛財源確保法', '505AC0000000069', '1'),
]

def get(law_id, path):
    if os.path.exists(path): return
    url = f'https://laws.e-gov.go.jp/api/2/law_data/{law_id}?law_full_text_format=json'
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'yuri-study-app'}), timeout=120) as r:
        open(path, 'wb').write(r.read())

def main(args):
    os.makedirs(DIR, exist_ok=True)
    sb = SB()
    for f, rb, code, law_id, sort in LAWS:
        if args and f not in args: continue
        path = os.path.join(DIR, f + '.json')
        get(law_id, path)
        r = parse(path)
        r['effective_note'] = r['version_label']
        ingest.write(sb, rb, code, r, f"https://laws.e-gov.go.jp/law/{r['law_id']}", f"{r['law_id']}@{r['version_date']}", os.path.join(DIR, f + '.draft.json'), sort=sort)
        print('  ', r['name'])

if __name__ == '__main__': main(sys.argv[1:])
