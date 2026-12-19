"""監基報の PDF から取り出した文（pdf2txt.swift の出力）を、項ごとに切り分ける。
出力：{code, name, version_label, version_date, effective_note, draft, paras:[{seq, kind, label, heading, body, page, parent}]}
kind：intro（範囲・目的・定義・適用）／req（要求事項）／app（A項）／appx（付録）。parent は A項・付録がぶら下がる要求事項の label
"""
import re, sys, json

Z2H = str.maketrans('０１２３４５６７８９', '0123456789')
PARA = re.compile(r'^((?:F?A|F)?\d{1,3}(?:-\d{1,2})?(?:JP)?)[．.](?!\d)\s*(.*)$')
FOOT = re.compile(r'^-\s*\d+\s*-$')
HEAD = re.compile(r'^《(.+?)》\s*(.*)$')
APPX = re.compile(r'^《?\s*付録\s*(\d*)\s*(.*?)》?$')

def kdate(s):   # 「2022 年 10月 13日」→ (2022-10-13)
    s = re.sub(r'\s+', '', s.translate(Z2H))
    m = re.search(r'(\d{4})年(\d{1,2})月(\d{1,2})日', s)
    return f'{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}' if m else None

def parse(text, code):
    pages = re.split(r'=====PAGE (\d+)=====\n', text)[1:]
    first = pages[1] if len(pages) > 1 else ''
    draft = '公開草案' in first[:200]
    head_lines = [re.sub(r'\s+', '', l.translate(Z2H)) for l in first.split('\n')[:30]]
    name = ''
    for i, l in enumerate(head_lines):
        if (l == f'監査基準報告書{code}' or re.fullmatch(r'.+基準報告書第\d+号', l)) and i + 1 < len(head_lines) and not name: name = head_lines[i + 1]
    ver = [l for l in head_lines if '改正' in l and re.search(r'\d{4}年', l)]
    pub = [l for l in head_lines if re.match(r'^\d{4}年\d{1,2}月\d{1,2}日', l)]
    last = [l for l in ver if '最終改正' in l]
    vlabel = last[0] if last else ver[-1] if ver else (pub[0] + '公表' if pub else None)
    # 本文の行（ページの頭の「監基報NNN」と足の「- N -」を除く）。本文は《Ⅰ から
    lines = []
    for k in range(0, len(pages), 2):
        pno = int(pages[k])
        for l in pages[k + 1].split('\n'):
            t = l.strip()
            if not t or FOOT.match(t) or t == f'監基報{code}': continue
            lines.append((pno, t))
    start = next((i for i, (_, t) in enumerate(lines) if t.startswith('《Ⅰ')), 0)
    lines = lines[start:]
    paras, part, h1, h2, cur = [], 'intro', '', '', None
    def push(kind, label, body, page):
        nonlocal cur
        cur = {'seq': len(paras) + 1, 'kind': kind, 'label': label, 'heading': ' › '.join(x for x in (h1, h2) if x), 'body': body, 'page': page}
        paras.append(cur)
    for page, t in lines:
        t2 = t.translate(Z2H)
        m = HEAD.match(t)
        a = APPX.match(t2)
        if a and (t2.startswith('《付録') or (t2.startswith('付録') and len(t2) < 60 and cur and cur['kind'] in ('app', 'appx'))):
            part = '付録'; h1 = f'付録{a[1]}'; h2 = a[2].strip('《》 ')
            push('appx', f'付録{a[1] or ""}', '', page); continue
        if m:
            title = m[1].strip()
            if re.match(r'^[ⅠⅡⅢⅣⅤⅥⅦ]', title):
                h1 = re.sub(r'^[ⅠⅡⅢⅣⅤⅥⅦ]\s*', '', title); h2 = ''
                part = 'req' if '要求事項' in h1 else 'app' if '適用指針' in h1 else 'end' if h1 in ('適用', '適用時期') else 'intro'
                if part == 'end': push('intro', '適用', '', page)
                else: cur = None
            else:
                h2 = title; cur = None if part != '付録' else cur
            continue
        p = PARA.match(t2)
        if p and part in ('intro', 'req', 'app') and (bool(re.match(r'^F?A', p[1])) == (part == 'app')):
            push(part, p[1], p[2], page); continue
        if cur is None: continue
        # 続きの行：箇条（(1) ①・－）は改行、それ以外はつなぐ
        if re.match(r'^(\(\d+\)|（\d+）|[①-⑳]|・|－|-\s)', t2) or not cur['body']:
            cur['body'] += ('\n' if cur['body'] else '') + t
        else:
            cur['body'] += t
    # 適用の項から「以上」より後を落とす
    for x in paras:
        x['body'] = x['body'].strip()
        if x['label'] == '適用': x['body'] = re.split(r'\n?以\s*上\s*', x['body'])[0].strip()
    # A項・付録の親：要求事項の「（A1項からA3項参照）」から
    order = [x['label'] for x in paras if x['kind'] == 'app']
    parent = {}
    for x in paras:
        if x['kind'] not in ('req', 'intro'): continue
        for seg in re.findall(r'（([^（）]*?参照)）', x['body'].translate(Z2H)):
            for r in re.finditer(r'(F?A\d+(?:-\d+)?(?:JP)?)項?(?:から(F?A\d+(?:-\d+)?(?:JP)?)項)?', seg):
                s, e = r[1], r[2] or r[1]
                if s in order and e in order:
                    for lab in order[order.index(s): order.index(e) + 1]: parent.setdefault(lab, x['label'])
            for r in re.finditer(r'付録\s*(\d*)', seg): parent.setdefault('付録' + r[1], x['label'])
    last = None
    for x in paras:
        if x['kind'] in ('app', 'appx'):
            x['parent'] = parent.get(x['label']) or (last if x['kind'] == 'app' else None)   # 参照が見つからない A項は、ひとつ前の A項と同じ親
            if x['kind'] == 'app': last = x['parent']
    eff = next((x['body'] for x in paras if x['label'] == '適用'), '') or '\n'.join(x['body'] for x in paras if '適用時期' in (x['heading'] or ''))
    return {'code': code, 'name': name, 'version_label': vlabel, 'version_date': kdate(vlabel or ''), 'effective_note': eff, 'draft': draft, 'paras': paras}

if __name__ == '__main__':
    out = parse(open(sys.argv[1], encoding='utf-8').read(), sys.argv[2])
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
