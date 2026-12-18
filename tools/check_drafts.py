"""draft.json が要求事項と合っているか（足りない・余分・場面名の誤り）"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from kanki_parse import parse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sc = {s['key'] for s in json.load(open(os.path.join(ROOT, 'tools', 'scenes.json'), encoding='utf-8'))['scenes']}
for f in sorted(glob.glob(os.path.join(ROOT, 'content', 'kanki', '*', 'draft.json'))):
    code = f.split(os.sep)[-2]
    r = parse(open(glob.glob(os.path.dirname(f) + '/*.txt')[0], encoding='utf-8').read(), code)
    d = json.load(open(f, encoding='utf-8')); req = [x['label'] for x in r['paras'] if x['kind'] == 'req']
    bad = [k for v in d['scenes'].values() for k in v if k not in sc]
    print(code, '足りない', [l for l in req if l not in d['summaries']], '余分', [l for l in d['summaries'] if l not in req], '場面の誤り', bad)
