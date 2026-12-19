"""今あるメルマガから単語を拾って単語帳へ（アプリの英語ページと同じルール）。
拾ったメールは kv 'eigo_scan' に記録するので、二重には入らない。"""
import json, os, re, sys, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(__file__))
from sb import SB, ROOT

BASE = 'https://cdn.jsdelivr.net/gh/kujirahand/EJDict@2dd9e71ffcefce89b4d946ce07bf51fa0573aac0/src/'
JS = open(os.path.join(ROOT, 'yuri.js'), encoding='utf-8').read()
STOPW = set(re.search(r"const STOPW = new Set\(`([^`]*)`", JS)[1].split())
BASIC_URL = 'https://cdn.jsdelivr.net/gh/first20hours/google-10000-english@master/google-10000-english-usa-no-swears.txt'
BASIC = set(urllib.request.urlopen(BASIC_URL, timeout=60).read().decode().split()[:2500])
PER = 15

def is_english(t):
    if re.match(r'^【[^】]*(英字|英語|English)', t, re.I): return True
    en = len(re.findall(r'[A-Za-z]', t)); ja = len(re.findall(r'[\u3040-\u30ff\u4e00-\u9fff]', t))
    return en > 40 and en > ja * 4
def head(body):
    m = re.match(r'^【([^】]*)】([^\n]*)\n*([\s\S]*)$', body)
    return (m[1], m[2].strip() or '（件名なし）', m[3]) if m else ('', body.split('\n')[0][:60], body)
toks = lambda t: list(dict.fromkeys(w.lower() for w in re.findall(r'\b[A-Za-z][a-z]{4,}\b', t)))
def sentence(t, w):
    for s in re.split(r'(?<=[.!?])\s+', re.sub(r'\s+', ' ', t)):
        if w in s.lower(): return s[:220]
    return ''

DICT = {}
def lookup(w):
    L = w[0]
    if L not in DICT:
        DICT[L] = {}
        for line in urllib.request.urlopen(BASE + L + '.txt', timeout=60).read().decode().splitlines():
            if '\t' in line:
                k, v = line.split('\t', 1)
                for kk in k.split(','): DICT[L].setdefault(kk.strip().lower(), v)
    out = [w]
    add = lambda x: x and len(x) > 2 and x not in out and out.append(x)
    if w.endswith(('ies', 'ied')): add(w[:-3] + 'y')
    if w.endswith('es'): add(w[:-2])
    if w.endswith('s'): add(w[:-1])
    for suf in ('ing', 'ed'):
        if w.endswith(suf):
            st = w[:-len(suf)]; add(st); add(st + 'e')
            if re.search(r'([b-df-hj-np-tv-z])\1$', st): add(st[:-1])
    if w.endswith('d'): add(w[:-1])
    for f in out:
        v = DICT[L].get(f)
        if v:
            ss = [re.sub(r'〈[CU]〉|《\+[^》]*》|[『』]', '', x).strip() for x in v.split(' / ')]
            return f, [x for x in ss if x]
    return None

sb = SB()
q = urllib.parse.quote
nodes = sb.select('nodes', 'select=id,key&shelf=eq.eigo')
nk = {n['key']: n['id'] for n in nodes}
box = nk.get('eigo/単語帳') or sb.insert('nodes', [{'shelf': 'eigo', 'key': 'eigo/単語帳', 'parent_key': 'eigo', 'title': '単語帳', 'sort': '004.2', 'is_box': True}])[0]['id']
inbox = [k for k in sb.select('kakera', 'select=id,body,created_at,group_id&seq=eq.0&filed_at=is.null&source=in.(gmail,yahoo)&order=created_at.desc') if is_english(k['body'])]
filed = []
if nk.get('eigo/英字新聞'):
    filed = [{'id': 'c:' + c['id'], 'body': c['body'], 'created_at': c['created_at']} for c in sb.select('cards', f"select=id,body,created_at&kind=eq.note&box_id=eq.{nk['eigo/英字新聞']}")]
letters = inbox + filed
# 続きのかけら（seq>0）も本文に足す
for k in inbox:
    if k.get('group_id'):
        sib = sb.select('kakera', f"select=body,seq&group_id=eq.{k['group_id']}&order=seq")
        k['body'] = '\n\n'.join(x['body'] for x in sib)

if '--clean' in sys.argv:   # 自動で入った単語の重複・簡単な語・固有名詞を外し、拾い直す
    cs = sb.select('cards', f"select=id,body,ok_at,created_at&kind=eq.row&box_id=eq.{box}&order=created_at")
    alltext = ' '.join(k['body'] for k in letters)
    lowall = set(re.findall(r'\b[a-z]{3,}\b', alltext))
    seen, drop = set(), []
    for c in cs:
        w = c['body'].split('\n')[0].lower()
        if c['ok_at']: seen.add(w); continue
        if w in seen or w in BASIC or w in STOPW or (w not in lowall and not any(f.startswith(w[:4]) for f in lowall if len(f) > 4)): drop.append(c['id'])
        else: seen.add(w)
    for i in range(0, len(drop), 100):
        sb._req('DELETE', '/rest/v1/cards?id=in.(' + ','.join(drop[i:i + 100]) + ')')
    print(f'外した {len(drop)}枚・残り {len(cs) - len(drop)}枚')
    sb._req('DELETE', '/rest/v1/kv?key=eq.eigo_scan')
kvr = sb.select('kv', 'select=value&key=eq.eigo_scan')
done = set(kvr[0]['value'] if kvr else [])
todo = [k for k in letters if k['id'] not in done]
words = sb.select('cards', f"select=body&kind=eq.row&box_id=eq.{box}")
have = {w['body'].split('\n')[0].lower() for w in words}
df = {}
for k in letters:
    for w in toks(k['body']): df[w] = df.get(w, 0) + 1
lim = max(2, -(-len(letters) * 12 // 100))
print(f'メルマガ {len(letters)}通（新しく見る {len(todo)}通）・単語帳 {len(have)}語')
JST = timezone(timedelta(hours=9))
add = []
for k in todo:
    _, subj, rest = head(k['body'])
    d = datetime.fromisoformat(k['created_at'].replace('Z', '+00:00')).astimezone(JST)
    src = f"{d.month}/{d.day} {subj}"[:80]
    low = set(re.findall(r'\b[a-z]{5,}\b', rest))   # 小文字でも出る語だけ（地名・人名を外す）
    cand = sorted([w for w in toks(rest) if w in low and w not in STOPW and w not in BASIC and w not in have and df.get(w, 0) <= lim], key=lambda w: (df[w], -len(w)))
    n = 0
    for w in cand:
        if n >= PER: break
        r = lookup(w); have.add(w)
        if not r or r[0] in have or r[0] in STOPW or r[0] in BASIC: continue
        have.add(r[0])
        add.append({'box_id': box, 'kind': 'row', 'seq': 0, 'labels': ['word'], 'tags': [], 'body': '\n'.join([r[0], ' / '.join(r[1][:2])[:80], sentence(rest, w), src])})
        n += 1
    done.add(k['id'])
for i in range(0, len(add), 200):
    sb._req('POST', '/rest/v1/cards', add[i:i + 200], prefer='return=minimal')
sb._req('POST', '/rest/v1/kv?on_conflict=user_id,key', {'key': 'eigo_scan', 'value': sorted(done)}, prefer='resolution=merge-duplicates,return=minimal')
print(f'足した単語 {len(add)}語')
print(', '.join(sorted(a['body'].split('\n')[0] for a in add))[:1500])
