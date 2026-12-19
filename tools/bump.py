"""公開の前に1回：部品（js/css）の読み込みに版の印 ?v=N をつけ直す。古い部品が混ざって動かなくなるのを防ぐ"""
import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sw = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
n = int(re.search(r"yuri-shell-v(\d+)", sw).group(1)) + 1
open(os.path.join(ROOT, 'sw.js'), 'w', encoding='utf-8').write(re.sub(r"yuri-shell-v\d+", f'yuri-shell-v{n}', sw))
PAT = re.compile(r"""((?:from |import\(|href=|src=)['"]\.?/?(?:api|data|shelf|yuri|dict)\.(?:js|css))(?:\?v=\d+)?(['"])""")
for f in ['index.html', 'yuri.js', 'data.js', 'shelf.js']:
    p = os.path.join(ROOT, f); s = open(p, encoding='utf-8').read()
    open(p, 'w', encoding='utf-8').write(PAT.sub(lambda m: f'{m.group(1)}?v={n}{m.group(2)}', s))
print('v', n)
