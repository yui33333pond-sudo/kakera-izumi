"""JICPA の監基報の一覧ページから、今効いている版の本文 PDF を拾う（取り込みと改正の検知で共通）"""
import re, urllib.request

INDEX = 'https://jicpa.or.jp/specialized_field/publication/kansa/'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60) as r: return r.read()

def current():
    """{code: {name, file, url, news:[{date, url, title}]}}"""
    s = get(INDEX).decode('utf-8', 'ignore')
    out = {}
    for m in re.finditer(r'id="(\d{3})"', s):
        code = m[1]
        if code == '000': continue
        seg = s[m.start(): s.find('id="', m.end()) if s.find('id="', m.end()) > 0 else len(s)]
        name = re.search(r'監査基準報告書\d{3}「([^」]+)」', seg)
        pdf = re.search(r'href="([^"]*2-24-' + code + r'-2-\d{8}\.pdf)"', s)
        news = [{'date': d, 'url': u, 'title': re.sub(r'<[^>]+>|\s+', ' ', t).strip()} for d, u, t in re.findall(r'(\d{4}年[０-９\d]+月[０-９\d]+日)(?:改正|公表)\s*(?:<br>)?\s*<a href="([^"]+)"[^>]*>(.*?)</a>', seg, re.S)]
        if not pdf: continue
        href = pdf[1]
        out[code] = {'name': name[1] if name else '', 'file': href.rsplit('/', 1)[1], 'url': href if href.startswith('http') else 'https://jicpa.or.jp' + href, 'news': news}
    return out

if __name__ == '__main__':
    for k, v in current().items(): print(k, v['file'], v['name'], len(v['news']))
