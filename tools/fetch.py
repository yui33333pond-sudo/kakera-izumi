"""JICPA から今の版の PDF を取ってきて文にする（content/kanki/<code>/ に置く。content/ は公開しない）
python3 tools/fetch.py 300 315 …（なしなら全部）"""
import json, os, subprocess, sys
import jicpa

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'content', 'kanki')
BIN = os.path.join(ROOT, 'content', '.bin', 'pdf2txt')

def pdf2txt(pdf, txt):
    if not os.path.exists(BIN):
        os.makedirs(os.path.dirname(BIN), exist_ok=True)
        subprocess.run(['swiftc', '-O', os.path.join(ROOT, 'tools', 'pdf2txt.swift'), '-o', BIN], check=True)
    with open(txt, 'w', encoding='utf-8') as f: subprocess.run([BIN, pdf], check=True, stdout=f)

def fetch(codes=None):
    cur = jicpa.current()
    os.makedirs(OUT, exist_ok=True)
    json.dump(cur, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for code in codes or list(cur):
        v = cur[code]; d = os.path.join(OUT, code); os.makedirs(d, exist_ok=True)
        pdf = os.path.join(d, v['file'])
        if not os.path.exists(pdf): open(pdf, 'wb').write(jicpa.get(v['url']))
        txt = pdf[:-4] + '.txt'
        if not os.path.exists(txt): pdf2txt(pdf, txt)
        print(code, v['file'])
    return cur

if __name__ == '__main__': fetch(sys.argv[1:] or None)
