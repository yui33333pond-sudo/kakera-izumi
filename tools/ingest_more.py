"""監基報以外の JICPA の報告書（品質管理・期中レビュー・保証業務など）を取り込む。ルールブック hosho
python3 tools/ingest_more.py            一覧の全部
python3 tools/ingest_more.py rkh1 hnk1  指定したものだけ"""
import os, re, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import jicpa
from fetch import pdf2txt
from kanki_parse import parse
from sb import SB
import ingest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'content', 'hosho')
# (ファイルの記号, 表に出す番号, 並び)
WANT = [('hnk1', '品基報1', '01'), ('hnk2', '品基報2', '02'), ('rkh1', '期中レビュー1', '11'), ('rkh2', '期中レビュー2', '12'),
        ('2400', '2400', '21'), ('3000', '3000', '31'), ('3402', '3402', '32'), ('4400', '4400', '41')]
NAMES = {'2400': '過去財務情報のレビュー業務', '3000': '監査及びレビュー業務以外の保証業務', '3402': '受託業務に係る内部統制の保証報告書', '4400': '合意された手続業務'}
RB = {'key': 'hosho', 'name': '品質管理・レビュー・保証', 'kind': 'rule', 'color': '#FFB547', 'sort': 2}

def files():
    s = jicpa.get(jicpa.INDEX).decode('utf-8', 'ignore')
    out = {}
    for href in re.findall(r'href="([^"]+\.pdf)"', s):
        m = re.search(r'2-24-([0-9a-z]+)-2-(\d{8})', href)
        if m: out.setdefault(m[1], href if href.startswith('http') else 'https://jicpa.or.jp' + href)
    return out

def main(args):
    sb = SB()
    sb.upsert('rulebooks', [RB], 'user_id,key')
    fs = files()
    for key, code, sort in WANT:
        if args and key not in args: continue
        url = fs.get(key)
        if not url: print('見つからない', key); continue
        d = os.path.join(OUT, key); os.makedirs(d, exist_ok=True)
        file = url.rsplit('/', 1)[1]; pdf = os.path.join(d, file)
        if not os.path.exists(pdf): open(pdf, 'wb').write(jicpa.get(url))
        txt = pdf[:-4] + '.txt'
        if not os.path.exists(txt): pdf2txt(pdf, txt)
        r = parse(open(txt, encoding='utf-8').read(), code)
        if not r['paras']: print('切れない', key); continue
        r['name'] = r['name'] or NAMES.get(key, code)
        ingest.write(sb, 'hosho', code, r, url, file, os.path.join(d, 'draft.json'), None, sort)

if __name__ == '__main__': main(sys.argv[1:])
