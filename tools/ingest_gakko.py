"""学校法人会計の実務指針・研究報告（JICPA 非営利法人委員会＝旧学校法人委員会）と文科省の通知・Q&A を取り込む。ルールブック gakko
python3 tools/ingest_gakko.py          全部
python3 tools/ingest_gakko.py list     一覧だけ"""
import json, os, re, sys, unicodedata
sys.path.insert(0, os.path.dirname(__file__))
import jicpa
from fetch import pdf2txt
from sb import SB
import ingest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'content', 'gakko')
MEXT = 'https://www.mext.go.jp'
# 文科省（2025年4月の改正後の基準に関わるもの中心）: (番号, 名前, PDF)
MEXT_DOCS = [
 ('文科省Q&A', '学校法人会計基準等のQ＆A（文部科学省）', MEXT + '/content/20260323-mxt_sigsanji-000038973_1.pdf'),
 ('通知R7.3.27', '学校法人会計基準の一部改正に伴う計算書類の作成等について（6高私参第27号）', MEXT + '/content/20250526-mxt_sigsanji-000038973_15.pdf'),
 ('通知R5.9.30', '学校法人会計基準の一部改正等について（6文科高第1045号）', MEXT + '/content/20250526-mxt_sigsanji-000038973_13.pdf'),
 ('裁定 恒常的資金', '学校法人会計基準第13条第1項第4号に規定する恒常的に保持すべき資金の額について', MEXT + '/content/20250526-mxt_sigsanji-000038973_14.pdf'),
 ('通知 助成法14条4項', '私立学校振興助成法第14条第4項に基づく書類の提出等について（6文科高第1457号）', MEXT + '/content/20250530-mxt_sigsanji-000038973_04.pdf'),
 ('通知 有価証券時価', '大学の資産運用の促進・高度化に向けたガイドブック及び有価証券の時価情報等に関する情報提供の充実について', MEXT + '/content/20260722-mxt_sigsanji-000038973_1.pdf'),
 ('報告 基本金', '基本金設定の対象となる資産及び基本金の組入れについて（報告）', MEXT + '/content/20250526-mxt_sigsanji-000038973_03.pdf'),
 ('報告 小規模法人', '小規模法人における会計処理等の簡略化について（報告）', MEXT + '/content/20250526-mxt_sigsanji-000038973_04.pdf'),
 ('通知 部門別計上', '資金収支内訳表等の部門別計上及び配分について', MEXT + '/content/20250530-mxt_sigsanji-000038973_02.pdf'),
]
# JICPA 非営利法人委員会の新しいもの（一覧の表に載っていないもの）
JICPA_NEW = [
 ('実務指針(非営利)44', '私立学校法及び私立学校振興助成法に基づく会計監査に係る監査上の取扱い及び監査報告書の文例', 'https://jicpa.or.jp/specialized_field/20250528aez.html', '44'),
 ('研究報告(非営利)44', '学校法人の理事者確認書に関するＱ＆Ａ', 'https://jicpa.or.jp/specialized_field/20260129igf.html', '44'),
 ('研究報告(非営利)46', '学校法人の計算関係書類等の様式等に関するチェックリスト', 'https://jicpa.or.jp/specialized_field/20260327jeb.html', '46'),
]

def jicpa_list():
    out = []
    for sec in ['practical_guidelines', 'research_report']:
        s = jicpa.get(f'https://jicpa.or.jp/specialized_field/publication/{sec}/').decode('utf-8', 'ignore')
        i = s.find('【非営利法人委員会'); j = s.find('【', i + 5)
        for tr in re.findall(r'<tr.*?</tr>', s[i: j if j > 0 else len(s)], re.S):
            cells = [re.sub(r'<[^>]+>|\s+', ' ', c).strip() for c in re.findall(r'<td.*?</td>', tr, re.S)]
            a = re.search(r'href="([^"]+)"', tr)
            if a and len(cells) >= 4:
                kind = {'実務指針': '実務指針', '委員会報告': '委員会報告', '研究報告': '研究報告', '学校法人会計問答集（Ｑ＆Ａ）': '問答集', '実務問答集': '実務問答集'}.get(cells[0], cells[0])
                out.append((f'{kind}{cells[1]}', f'{cells[2]}（{cells[3]}）', a[1], cells[1]))
    return out

def body_pdf(page, no):
    s = jicpa.get(page).decode('utf-8', 'ignore')
    links = [(m[1], re.sub(r'<[^>]+>|\s+', ' ', m[2]).strip()) for m in re.finditer(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.{0,300}?)</a>', s, re.S)]
    links = [(u, t) for u, t in links if 'tensai' not in u and '廃止' not in t]
    def ok(u, t):
        f = u.rsplit('/', 1)[1]
        return re.search(rf'-{re.escape(no)}-2a?-', f) or (('本文' in t) and (f'第{no}号' in unicodedata.normalize('NFKC', t) or '第' not in t))
    c = [x for x in links if ok(*x)]
    c.sort(key=lambda x: ('2a-' not in x[0], '訂正後' not in x[1]))
    if not c: c = [x for x in links if not re.search(r'-[01]-', x[0].rsplit('/', 1)[1])]
    if not c: return None
    u = c[0][0]
    return u if u.startswith('http') else 'https://jicpa.or.jp' + u

HEAD = re.compile(r'^\s*([0-9０-９]{1,2}[－\-][0-9０-９]{1,2}[ 　]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[ 　．.]|Ｑ[ 　]|Q[ 　]|Q\s*[0-9０-９]+[\-－]?[0-9０-９]*|Ｑ\s*[0-9０-９]+[\-－]?[0-9０-９]*|問\s*[0-9０-９]+|[0-9０-９]{1,2}[．.](?![0-9０-９])|第[一二三四五六七八九十]+[　 ]|[一二三四五六七八九十]+[　 、．]|（[0-9０-９]{1,2}）|\([0-9]{1,2}\))')
def split(text):
    """見出し（Q1、1．、（1）、一 など）で区切る。label は 1,2,3…、heading に見出しの行"""
    text = re.sub(r'[\u2e80-\u2fdf]', lambda m: unicodedata.normalize('NFKC', m[0]), text)  # 部首の字（⼈ など）を普通の漢字に
    lines = [l.rstrip() for l in text.split('\n')]
    lines = [l for l in lines if l.strip() and not l.startswith('=====PAGE') and not re.fullmatch(r'\s*([-－]\s*)*[0-9０-９]*\s*([-－]\s*)*|\s*\.+\s*', l)]
    paras, cur, head = [], [], ''
    def flush():
        b = '\n'.join(cur).strip()
        if b:
            for k in range(0, len(b), 3500):
                paras.append({'seq': len(paras) + 1, 'kind': 'req', 'label': f'その{len(paras) + 1}', 'heading': head[:120], 'body': b[k:k + 3500], 'page': None})
    for l in lines:
        if HEAD.match(l) and len('\n'.join(cur)) > 80:
            flush(); cur = []; head = l.strip()
        cur.append(l)
    flush()
    return paras

OCR_BIN = os.path.join(ROOT, 'content', '.bin', 'pdf_ocr')
def ocr(pdf, txt):
    """画像だけのPDFは Mac の文字認識（Vision）で読む"""
    import subprocess
    if not os.path.exists(OCR_BIN):
        os.makedirs(os.path.dirname(OCR_BIN), exist_ok=True)
        subprocess.run(['swiftc', '-O', os.path.join(ROOT, 'tools', 'pdf_ocr.swift'), '-o', OCR_BIN], check=True, capture_output=True)
    subprocess.run([OCR_BIN, pdf, txt], check=True)
    print('  文字認識で読んだ', os.path.basename(pdf))

def main(args):
    os.makedirs(OUT, exist_ok=True)
    items = [(c, n, None, None, u) for c, n, u in MEXT_DOCS] + [(c, n, p, no, None) for c, n, p, no in JICPA_NEW + jicpa_list()]
    if args[:1] == ['list']:
        for x in items: print(x[0], x[1])
        return
    sb = SB(); seen = set()
    for i, (code, name, page, no, url) in enumerate(items):
        if code in seen: continue
        seen.add(code)
        try:
            url = url or body_pdf(page, no)
        except Exception as e:
            print('ページが取れない', code, e); continue
        if not url: print('本文が見つからない', code, page); continue
        d = os.path.join(OUT, re.sub(r'[^\w.()-]', '_', code)); os.makedirs(d, exist_ok=True)
        file = url.rsplit('/', 1)[1]; pdf = os.path.join(d, file)
        try:
            if not os.path.exists(pdf): open(pdf, 'wb').write(jicpa.get(url))
            txt = pdf[:-4] + '.txt'
            if not os.path.exists(txt): pdf2txt(pdf, txt)
            if len(re.sub(r'=====PAGE \d+=====|\s', '', open(txt, encoding='utf-8').read())) < 200:
                ocr(pdf, txt)
        except Exception as e:
            print('取れない', code, e); continue
        paras = split(open(txt, encoding='utf-8').read())
        if not paras: print('切れない', code); continue
        r = {'name': name, 'paras': paras, 'version_label': '', 'version_date': None}
        ingest.write(sb, 'gakko', code, r, url, file, os.path.join(d, 'draft.json'), None, f'{5 + i:03d}')

if __name__ == '__main__': main(sys.argv[1:])
