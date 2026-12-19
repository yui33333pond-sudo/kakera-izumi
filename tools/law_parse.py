"""e-Gov 法令API（v2・JSON）の本文を、条ごとに切る。附則は入れない。
label は「8の2」のような条番号、heading は 章 › 節 › （見出し）"""
import json, re, sys

KAN = {'〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}
def kan2num(s):
    n, cur = 0, 0
    for ch in s:
        if ch in KAN: cur = KAN[ch]
        elif ch == '十': n += (cur or 1) * 10; cur = 0
        elif ch == '百': n += (cur or 1) * 100; cur = 0
        elif ch == '千': n += (cur or 1) * 1000; cur = 0
    return n + cur

def label_of(title):   # 第八条の六の二 → 8の6の2
    m = re.match(r'第(.+?)条((?:の[一二三四五六七八九十百]+)*)', title)
    if not m: return title
    return str(kan2num(m.group(1))) + ''.join('の' + str(kan2num(x)) for x in re.findall(r'の([一二三四五六七八九十百]+)', m.group(2)))

def text(node):
    if isinstance(node, str): return node
    if node.get('tag') in ('Rt',): return ''
    return ''.join(text(c) for c in node.get('children', []))

def body_of(art):
    out = []
    def walk(n, depth):
        if isinstance(n, str): return
        t = n.get('tag')
        if t == 'Paragraph':
            num = next((text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag') == 'ParagraphNum'), '')
            sent = ''.join(text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag') == 'ParagraphSentence')
            out.append(((num + '　') if num else '') + sent)
            for c in n['children']:
                if isinstance(c, dict) and c.get('tag') not in ('ParagraphNum', 'ParagraphSentence'): walk(c, depth + 1)
        elif t in ('Item', 'Subitem1', 'Subitem2', 'Subitem3'):
            title = next((text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag', '').endswith('Title')), '')
            sent = ''.join(text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag', '').endswith('Sentence'))
            out.append('　' * depth + title + '　' + sent)
            for c in n['children']:
                if isinstance(c, dict) and not (c.get('tag', '').endswith('Title') or c.get('tag', '').endswith('Sentence')): walk(c, depth + 1)
        elif t in ('TableStruct', 'Table'):
            out.append('　' * depth + '（表）' + re.sub(r'\s+', ' ', text(n))[:400])
        else:
            for c in n.get('children', []): walk(c, depth)
    for c in art['children']:
        if isinstance(c, dict) and c.get('tag') == 'Paragraph': walk(c, 0)
    return '\n'.join(out)

def parse(path):
    d = json.load(open(path, encoding='utf-8'))
    rev = d['revision_info']
    paras, seen = [], {}
    def walk(n, heads):
        if isinstance(n, str): return
        t = n.get('tag')
        if t == 'SupplProvision': return
        if t in ('Part', 'Chapter', 'Section', 'Subsection', 'Division'):
            title = next((text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag', '').endswith('Title')), '')
            heads = heads + [re.sub(r'\s+', ' ', title)]
        if t == 'Article':
            title = next((text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag') == 'ArticleTitle'), '')
            cap = next((text(c) for c in n['children'] if isinstance(c, dict) and c.get('tag') == 'ArticleCaption'), '')
            lab = label_of(title)
            if lab in seen: seen[lab] += 1; lab = f'{lab}-{seen[lab]}'
            else: seen[lab] = 1
            paras.append({'seq': len(paras) + 1, 'kind': 'req', 'label': lab, 'heading': ' › '.join(heads[-2:] + ([cap] if cap else [])), 'caption': cap, 'title': title, 'body': body_of(n), 'page': None})
            return
        for c in n.get('children', []): walk(c, heads)
    walk(d['law_full_text'], [])
    return {'name': rev['law_title'], 'law_id': d['law_info']['law_id'], 'version_date': rev.get('amendment_enforcement_date'),
            'version_label': f"{rev.get('amendment_enforcement_date', '')}施行の版", 'paras': paras}

if __name__ == '__main__':
    r = parse(sys.argv[1])
    print(r['name'], r['version_label'], len(r['paras']))
    for p in r['paras'][:3] + [x for x in r['paras'] if x['label'] in ('8の6の2', '8の2')]: print(p['label'], p['heading'], '|', p['body'][:200].replace('\n', ' / '))
