"""金融庁「財務報告に係る内部統制の評価及び監査の基準・実施基準」を見出しごとに切る
基準と実施基準は項番号がないので、見出しの番号をつないだもの（例：Ⅱ3(3)④）を項の名前にする。
（参考１〜３・参考図は入れない）"""
import re

ROMAN = 'ⅠⅡⅢ'
Z = str.maketrans('０１２３４５６７８９', '0123456789')
H1 = re.compile(r'^([ⅠⅡⅢ])[．.]\s*(.+)$')
H2 = re.compile(r'^([0-9０-９]{1,2})[．.]\s*(.+)$')
H3 = re.compile(r'^[（(]([0-9０-９]{1,2})[）)]\s*(.+)$')
H4 = re.compile(r'^([①-⑳])\s*(.+)$')

def is_title(t):
    t = t.strip()
    return 1 < len(t) <= 46 and '。' not in t and not re.match(r'^[ア-ンハ]．', t) and not re.match(r'^[①-⑳（(]', t)

def split(lines, start, end, levels=4):
    """lines[start:end] を見出しで切る → [{label, heading, body, page}]"""
    out, cur, path, page = [], None, ['', '', '', ''], 1
    names = ['', '', '', '']
    def label(): return path[0] + path[1] + (f'({path[2]})' if path[2] else '') + path[3]
    for raw in lines[start:end]:
        m = re.match(r'=====PAGE (\d+)=====', raw)
        if m: page = int(m[1]); continue
        l = raw.strip()
        if not l or re.fullmatch(r'\d{1,3}', l): continue
        lvl = None
        for i, rx in enumerate((H1, H2, H3, H4)[:levels]):
            mm = rx.match(l)
            if mm and is_title(mm[2]): lvl, num, title = i, mm[1].translate(Z), mm[2].strip(); break
        if lvl is not None:
            path[lvl] = num; names[lvl] = title
            for j in range(lvl + 1, 4): path[j] = ''; names[j] = ''
            cur = {'label': label(), 'heading': ' › '.join(n for n in names if n), 'body': '', 'page': page}
            out.append(cur); continue
        if cur is None: continue
        sep = '\n' if re.match(r'^([（(][0-9０-９]+[）)]|[①-⑳]|[イロハニホヘトチ]．|・|○|（注）)', l) else ''
        cur['body'] = (cur['body'] + sep + l) if cur['body'] else l
    # 中身のない見出し（すぐ下に小見出しが続くもの）は落とす。同じ名前が重なったら -2, -3
    seen, res = {}, []
    for x in out:
        if not x['body'].strip(): continue
        n = seen.get(x['label'], 0) + 1; seen[x['label']] = n
        if n > 1: x['label'] += f'-{n}'
        res.append(x)
    return res

def parse_fsa(text):
    lines = text.split('\n')
    idx = [i for i, l in enumerate(lines) if l.strip() == '財務報告に係る内部統制の評価及び監査に関する実施基準']
    first_body = next(i for i, l in enumerate(lines) if l.startswith('Ⅰ．') and i > 20)
    jis_start = idx[-1] + 1
    ref1 = next(i for i, l in enumerate(lines) if l.strip().startswith('（参考１）'))
    part3 = next(i for i, l in enumerate(lines) if i > ref1 and re.match(r'^Ⅲ[．.]', l))
    fig = next(i for i, l in enumerate(lines) if l.strip().startswith('（参考図１）'))
    kijun = split(lines, first_body, idx[0], levels=3)
    jissi = split(lines, jis_start, ref1) + split(lines, part3, fig)
    mk = lambda xs: [dict(x, seq=i + 1, kind='req', parent=None) for i, x in enumerate(xs)]
    return {
        '基準': {'name': '財務報告に係る内部統制の評価及び監査の基準', 'paras': mk(kijun)},
        '実施基準': {'name': '財務報告に係る内部統制の評価及び監査に関する実施基準', 'paras': mk(jissi)},
    }

if __name__ == '__main__':
    import sys
    r = parse_fsa(open(sys.argv[1], encoding='utf-8').read())
    for k, v in r.items():
        print('####', k, len(v['paras']))
        for p in v['paras']: print(p['label'], '|', p['heading'][-30:], '|', len(p['body']), p['body'][:40].replace('\n', ' '))
